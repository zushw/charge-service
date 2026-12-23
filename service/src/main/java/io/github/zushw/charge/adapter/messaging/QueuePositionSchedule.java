package io.github.zushw.charge.adapter.messaging;

import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.kafka.core.KafkaAdmin;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Reads the position of the group in {@code charge.created} every 15 seconds. Only that topic: in the
 * retry topics messages wait on purpose.
 */
@Component
@ConditionalOnProperty(name = "charge.queue.schedule", havingValue = "true", matchIfMissing = true)
class QueuePositionSchedule implements DisposableBean {

    private final QueuePosition position;

    QueuePositionSchedule(MeterRegistry meters, KafkaAdmin kafka,
            @Value("${spring.kafka.consumer.group-id}") String group) {
        this.position = new QueuePosition(meters, kafka.getConfigurationProperties(), group, KafkaEventSender.TOPIC);
    }

    @Scheduled(fixedDelayString = "15s")
    void refresh() {
        position.refresh();
    }

    @Override
    public void destroy() {
        position.close();
    }
}
