package io.github.zushw.charge.adapter.messaging;

import io.github.zushw.charge.application.EventSender;
import io.micrometer.tracing.Tracer;
import io.micrometer.tracing.propagation.Propagator;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.kafka.core.KafkaAdmin;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;

@Component
class KafkaEventSender implements EventSender {

    static final String TOPIC = "charge.created";

    private final KafkaTemplate<Object, Object> kafka;
    private final KafkaAdmin admin;
    private final Tracer tracer;
    private final Propagator propagator;
    private volatile boolean topicReady;

    KafkaEventSender(KafkaTemplate<Object, Object> kafka, KafkaAdmin admin) {
        this(kafka, admin, (Tracer) null, (Propagator) null);
    }

    @Autowired
    KafkaEventSender(KafkaTemplate<Object, Object> kafka, KafkaAdmin admin, ObjectProvider<Tracer> tracer,
            ObjectProvider<Propagator> propagator) {
        this(kafka, admin, tracer.getIfAvailable(), propagator.getIfAvailable());
    }

    private KafkaEventSender(KafkaTemplate<Object, Object> kafka, KafkaAdmin admin, Tracer tracer,
            Propagator propagator) {
        this.kafka = kafka;
        this.admin = admin;
        this.tracer = tracer;
        this.propagator = propagator;
    }

    @Override
    public void send(UUID chargeId, String payload, String traceparent) {
        if (traceparent == null || tracer == null || propagator == null) {
            send(chargeId, payload);
            return;
        }
        // The send happens later than the request, so the request's trace is picked up again here.
        var span = propagator.<Map<String, String>>extract(Map.of("traceparent", traceparent), Map::get)
                .name("outbox publish").start();
        try (var scope = tracer.withSpan(span)) {
            send(chargeId, payload);
        } catch (RuntimeException e) {
            span.error(e);
            throw e;
        } finally {
            span.end();
        }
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
