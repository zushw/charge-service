package io.github.zushw.charge.adapter.messaging;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.zushw.charge.Containers;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.admin.NewTopic;
import org.apache.kafka.clients.consumer.OffsetAndMetadata;
import org.apache.kafka.clients.producer.KafkaProducer;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.serialization.StringSerializer;
import org.junit.jupiter.api.Test;

/** What the service says about messages waiting in a partition, whoever is supposed to read it. */
class QueuePositionIT {

    private static final Map<String, Object> BROKER = Map.of("bootstrap.servers",
            Containers.KAFKA.getBootstrapServers());

    private final SimpleMeterRegistry meters = new SimpleMeterRegistry();
    private final String topic = "queue-" + UUID.randomUUID();
    private final String group = "group-" + UUID.randomUUID();

    @Test
    void showsMessagesNobodyReadsUntilTheGroupGetsPastThem() throws Exception {
        try (var admin = Admin.create(BROKER);
                var producer = new KafkaProducer<>(BROKER, new StringSerializer(), new StringSerializer());
                var position = new QueuePosition(meters, BROKER, group, topic)) {
            admin.createTopics(List.of(new NewTopic(topic, 3, (short) 1))).all().get();
            for (int i = 0; i < 4; i++) {
                producer.send(new ProducerRecord<>(topic, 1, "k", "v")).get();
            }

            position.refresh();
            assertThat(value("charge.queue.waiting", 1)).isEqualTo(4);
            assertThat(value("charge.queue.read", 1)).isZero();
            assertThat(value("charge.queue.waiting", 0)).isZero();

            admin.alterConsumerGroupOffsets(group,
                    Map.of(new TopicPartition(topic, 1), new OffsetAndMetadata(3))).all().get();
            position.refresh();
            assertThat(value("charge.queue.waiting", 1)).isEqualTo(1);
            assertThat(value("charge.queue.read", 1)).isEqualTo(3);
        }
    }

    @Test
    void showsNoNumberWhenTheTopicCannotBeRead() throws Exception {
        try (var admin = Admin.create(BROKER);
                var position = new QueuePosition(meters, BROKER, group, topic)) {
            admin.createTopics(List.of(new NewTopic(topic, 1, (short) 1))).all().get();
            position.refresh();
            assertThat(value("charge.queue.waiting", 0)).isZero();

            admin.deleteTopics(List.of(topic)).all().get();
            position.refresh();

            assertThat(value("charge.queue.waiting", 0)).isNaN();
            assertThat(value("charge.queue.read", 0)).isNaN();
        }
    }

    @Test
    void saysThatKafkaCannotBeReadEvenWhenItNeverCould() {
        var away = Map.<String, Object>of("bootstrap.servers", "localhost:1", "request.timeout.ms", 1000,
                "default.api.timeout.ms", 1500);

        try (var position = new QueuePosition(meters, away, group, topic)) {
            position.refresh();

            assertThat(meters.get("charge.queue.unreadable").gauge().value()).isEqualTo(1);
        }
        try (var position = new QueuePosition(new SimpleMeterRegistry(), BROKER, group, KafkaEventSender.TOPIC)) {
            position.refresh();
        }
    }

    private double value(String name, int partition) {
        return meters.get(name).tag("partition", String.valueOf(partition)).gauge().value();
    }
}
