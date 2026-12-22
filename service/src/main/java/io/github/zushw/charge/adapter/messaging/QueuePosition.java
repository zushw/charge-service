package io.github.zushw.charge.adapter.messaging;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.stream.Collectors;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.admin.OffsetSpec;
import org.apache.kafka.common.TopicPartition;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * For each partition of a topic, how far the group has read it and how many messages are past that.
 * Asked of the broker, not of the consumers: a consumer that dropped a partition it still owns knows
 * nothing about it, which is how messages once waited unread with nothing saying so. A number that
 * could not be read shows as NaN, and {@code charge.queue.unreadable} is 1 while the last try failed,
 * which covers a broker that was away from the start and so left no partition to show.
 */
class QueuePosition implements AutoCloseable {

    private static final Logger LOG = LoggerFactory.getLogger(QueuePosition.class);

    private final MeterRegistry meters;
    private final Map<String, Object> broker;
    private final String group;
    private final String topic;
    private final Map<Integer, Position> partitions = new ConcurrentHashMap<>();
    private Admin admin;
    private volatile int unreadable;

    QueuePosition(MeterRegistry meters, Map<String, Object> broker, String group, String topic) {
        this.meters = meters;
        this.broker = broker;
        this.group = group;
        this.topic = topic;
        Gauge.builder("charge.queue.unreadable", this, position -> position.unreadable).register(meters);
    }

    synchronized void refresh() {
        try {
            if (admin == null) {
                admin = Admin.create(broker);
            }
            var wanted = admin.describeTopics(List.of(topic)).allTopicNames().get().get(topic)
                    .partitions().stream()
                    .map(partition -> new TopicPartition(topic, partition.partition()))
                    .toList();
            var ends = admin.listOffsets(wanted.stream()
                    .collect(Collectors.toMap(partition -> partition, partition -> OffsetSpec.latest()))).all().get();
            // Where a group that never committed starts reading (auto-offset-reset: earliest).
            var starts = admin.listOffsets(wanted.stream()
                    .collect(Collectors.toMap(partition -> partition, partition -> OffsetSpec.earliest()))).all().get();
            var committed = admin.listConsumerGroupOffsets(group).partitionsToOffsetAndMetadata().get();
            for (var partition : wanted) {
                var mark = committed.get(partition);
                long read = mark == null ? starts.get(partition).offset() : mark.offset();
                var position = position(partition.partition());
                position.read = read;
                position.waiting = Math.max(0, ends.get(partition).offset() - read);
            }
            unreadable = 0;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (ExecutionException | RuntimeException e) {
            LOG.debug("the position in {} could not be read", topic, e);
            unreadable = 1;
            partitions.values().forEach(position -> {
                position.read = Double.NaN;
                position.waiting = Double.NaN;
            });
        }
    }

    private Position position(int partition) {
        return partitions.computeIfAbsent(partition, number -> {
            var position = new Position();
            var tag = String.valueOf(number);
            Gauge.builder("charge.queue.read", position, p -> p.read).tag("partition", tag).register(meters);
            Gauge.builder("charge.queue.waiting", position, p -> p.waiting).tag("partition", tag).register(meters);
            return position;
        });
    }

    @Override
    public synchronized void close() {
        if (admin != null) {
            admin.close();
            admin = null;
        }
    }

    private static final class Position {

        private volatile double read;
        private volatile double waiting;
    }
}
