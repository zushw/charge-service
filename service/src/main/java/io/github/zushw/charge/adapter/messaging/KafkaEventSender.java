package io.github.zushw.charge.adapter.messaging;

import io.github.zushw.charge.application.EventSender;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.kafka.core.KafkaAdmin;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;

@Component
class KafkaEventSender implements EventSender {

    static final String TOPIC = "charge.created";

    private final KafkaTemplate<Object, Object> kafka;
    private final KafkaAdmin admin;
    private volatile boolean topicReady;

    KafkaEventSender(KafkaTemplate<Object, Object> kafka, KafkaAdmin admin) {
        this.kafka = kafka;
        this.admin = admin;
    }

    @Override
    public void send(UUID chargeId, String payload) {
        // Spring declares topics only at start. If Kafka was away then, the topic is declared here,
        // before a send could make the broker create it with its own defaults.
        if (!topicReady) {
            topicReady = admin.initialize();
            if (!topicReady) {
                throw new IllegalStateException("Kafka is not reachable to declare " + TOPIC);
            }
        }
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
