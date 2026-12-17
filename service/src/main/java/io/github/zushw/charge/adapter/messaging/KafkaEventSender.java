package io.github.zushw.charge.adapter.messaging;

import io.github.zushw.charge.application.EventSender;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;

@Component
class KafkaEventSender implements EventSender {

    static final String TOPIC = "charge.created";

    private final KafkaTemplate<Object, Object> kafka;

    KafkaEventSender(KafkaTemplate<Object, Object> kafka) {
        this.kafka = kafka;
    }

    @Override
    public void send(UUID chargeId, String payload) {
        try {
            // A little longer than delivery.timeout.ms, so the producer gives up first.
            kafka.send(TOPIC, chargeId.toString(), payload).get(6, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("interrupted while sending to " + TOPIC, e);
        } catch (ExecutionException | TimeoutException e) {
            throw new IllegalStateException("Kafka did not accept the message on " + TOPIC, e);
        }
    }
}
