package io.github.zushw.charge.adapter.messaging;

import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.kafka.core.KafkaAdmin;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Checks the topics every 10 seconds until they are all in place once, then stops. */
@Component
@ConditionalOnProperty(name = "charge.topics.schedule", havingValue = "true", matchIfMissing = true)
class TopicsSchedule {

    private final TopicsInPlace topics;
    private final AtomicBoolean done = new AtomicBoolean();

    TopicsSchedule(KafkaAdmin kafka) {
        this.topics = new TopicsInPlace(kafka);
    }

    @Scheduled(fixedDelayString = "10s", initialDelayString = "10s")
    void check() {
        if (!done.get() && topics.ensure()) {
            done.set(true);
        }
    }
}
