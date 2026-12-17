package io.github.zushw.charge.adapter.messaging;

import io.github.zushw.charge.application.OutboxPublisher;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "charge.outbox.schedule", havingValue = "true", matchIfMissing = true)
class OutboxSchedule {

    private final OutboxPublisher publisher;

    OutboxSchedule(OutboxPublisher publisher) {
        this.publisher = publisher;
    }

    @Scheduled(fixedDelayString = "500ms")
    void publish() {
        publisher.publishPending();
    }
}
