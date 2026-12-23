package io.github.zushw.charge.adapter.messaging;

import java.util.function.BooleanSupplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.kafka.core.KafkaAdmin;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Checks the topics every 30 seconds, for as long as the service lives. It does not stop once they were
 * in place: a Kafka recreated without its data has no topics, or has them with one partition, which
 * the broker made alone on first use, and the service would otherwise keep that until it restarted.
 */
@Component
@ConditionalOnProperty(name = "charge.topics.schedule", havingValue = "true", matchIfMissing = true)
class TopicsSchedule {

    private final BooleanSupplier ensure;

    @Autowired
    TopicsSchedule(KafkaAdmin kafka) {
        this(new TopicsInPlace(kafka)::ensure);
    }

    TopicsSchedule(BooleanSupplier ensure) {
        this.ensure = ensure;
    }

    @Scheduled(fixedDelayString = "30s", initialDelayString = "10s")
    void check() {
        ensure.getAsBoolean();
    }
}
