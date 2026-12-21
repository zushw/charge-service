package io.github.zushw.charge.adapter.messaging;

import static org.assertj.core.api.Assertions.assertThat;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.errors.InvalidProducerEpochException;
import org.apache.kafka.common.errors.OutOfOrderSequenceException;
import org.apache.kafka.common.errors.UnknownProducerIdException;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.kafka.autoconfigure.KafkaAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.beans.DirectFieldAccessor;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.kafka.core.KafkaTemplate;

/**
 * Kafka refuses a producer whose identity it does not recognise: after it lost its data, or when two
 * producers hold the same one. Nothing mends that but a new identity, which a new producer gets.
 */
class ProducerIdentityGuardTest {

    private final AtomicInteger resets = new AtomicInteger();
    private final SimpleMeterRegistry meters = new SimpleMeterRegistry();
    private final AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2026-12-21T00:00:00Z"));
    private final ProducerIdentityGuard guard = new ProducerIdentityGuard(new DefaultKafkaProducerFactory<>(Map.of()) {
        @Override
        public void reset() {
            resets.incrementAndGet();
        }
    }, meters, now::get);
    private final ProducerRecord<Object, Object> record = new ProducerRecord<>("charge.created", "k", "v");

    /** Spring Kafka already closes and replaces the producer on this one, before the listener runs. */
    @Test
    void countsARefusedSequenceAndLeavesTheReplacingToSpring() {
        guard.onError(record, null, new OutOfOrderSequenceException("out of order"));

        assertThat(resets).hasValue(0);
        assertThat(refused("OutOfOrderSequenceException")).isEqualTo(1.0);
    }

    /** A refused batch calls back once per record; the producer made for the first must not be closed. */
    @Test
    void takesOneNewProducerForABatchOfRefusalsAndCountsEach() {
        for (int i = 0; i < 5; i++) {
            guard.onError(record, null, new InvalidProducerEpochException("old epoch"));
        }

        assertThat(resets).hasValue(1);
        assertThat(refused("InvalidProducerEpochException")).isEqualTo(5.0);
    }

    @Test
    void takesANewProducerAgainWhenTheRefusalComesBackLater() {
        guard.onError(record, null, new InvalidProducerEpochException("old epoch"));
        now.set(now.get().plusSeconds(11));
        guard.onError(record, null, new InvalidProducerEpochException("old epoch"));

        assertThat(resets).hasValue(2);
    }

    @Test
    void takesANewProducerWhenKafkaRefusesTheEpoch() {
        guard.onError(record, null, new InvalidProducerEpochException("old epoch"));

        assertThat(resets).hasValue(1);
    }

    /** A kind of refused sequence in Kafka's own class tree, so Spring replaces the producer for it too. */
    @Test
    void countsAnUnknownProducerAndLeavesTheReplacingToSpring() {
        guard.onError(record, null, new UnknownProducerIdException("unknown"));

        assertThat(resets).hasValue(0);
        assertThat(refused("UnknownProducerIdException")).isEqualTo(1.0);
    }

    @Test
    void findsTheRefusalBehindAWrappingException() {
        guard.onError(record, null, new IllegalStateException("send failed", new InvalidProducerEpochException("x")));

        assertThat(resets).hasValue(1);
    }

    @Test
    void leavesTheProducerAloneForAnyOtherError() {
        guard.onError(record, null, new org.apache.kafka.common.errors.TimeoutException("slow broker"));
        guard.onError(record, null, new IllegalStateException("x", new TimeoutException()));

        assertThat(resets).hasValue(0);
    }

    private double refused(String reason) {
        return meters.counter("charge.producer.refused", "reason", reason).count();
    }

    @Test
    void theTemplateTheServiceSendsWithUsesIt() {
        new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(KafkaAutoConfiguration.class))
                .withUserConfiguration(ProducerIdentityConfiguration.class)
                .withBean(io.micrometer.core.instrument.MeterRegistry.class, SimpleMeterRegistry::new)
                .withPropertyValues("spring.kafka.bootstrap-servers=localhost:1")
                .run(context -> {
                    var template = context.getBean(KafkaTemplate.class);
                    var listener = new DirectFieldAccessor(template).getPropertyValue("producerListener");
                    assertThat(listener).isInstanceOf(ProducerIdentityGuard.class);
                });
    }
}
