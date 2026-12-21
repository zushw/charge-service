package io.github.zushw.charge.adapter.messaging;

import io.micrometer.core.instrument.MeterRegistry;
import java.time.Duration;
import java.time.Instant;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Supplier;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.clients.producer.RecordMetadata;
import org.apache.kafka.common.errors.InvalidProducerEpochException;
import org.apache.kafka.common.errors.OutOfOrderSequenceException;
import org.apache.kafka.common.errors.UnknownProducerIdException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.core.ProducerFactory;
import org.springframework.kafka.support.LoggingProducerListener;

/**
 * Takes a new producer when Kafka refuses the identity of the one in use. The idempotent producer
 * numbers its messages under an identity Kafka handed out; Kafka recreated without its data forgets
 * the identities and gives the same number to a new copy of the service, and an old copy still holding
 * it is refused, and so is the new one, taking turns (seen on the cluster: Kafka's log showed producer 0
 * with epoch 16, then 17, then 18). The sends in that state fail until a new producer is made, which
 * gets an identity of its own.
 *
 * <p>Spring Kafka already replaces the producer on {@link OutOfOrderSequenceException}, of which
 * {@link UnknownProducerIdException} is a kind, so those are only counted here. A refused batch calls back once per record, and {@code reset()} closes whatever
 * producer is current, so at most one is taken every ten seconds. Sends caught in the closing fail and
 * are tried again: the outbox keeps their rows until Kafka accepts them.
 */
class ProducerIdentityGuard extends LoggingProducerListener<Object, Object> {

    private static final Logger LOG = LoggerFactory.getLogger(ProducerIdentityGuard.class);
    private static final Set<Class<? extends Throwable>> IDENTITY_REFUSALS = Set.of(
            OutOfOrderSequenceException.class, InvalidProducerEpochException.class,
            UnknownProducerIdException.class);
    private static final Duration BETWEEN_RESETS = Duration.ofSeconds(10);

    private final ProducerFactory<Object, Object> producers;
    private final MeterRegistry meters;
    private final Supplier<Instant> clock;
    private final AtomicReference<Instant> lastReset = new AtomicReference<>(Instant.MIN);

    ProducerIdentityGuard(ProducerFactory<Object, Object> producers, MeterRegistry meters,
            Supplier<Instant> clock) {
        this.producers = producers;
        this.meters = meters;
        this.clock = clock;
    }

    @Override
    public void onError(ProducerRecord<Object, Object> record, RecordMetadata metadata, Exception exception) {
        var refusal = refusalIn(exception);
        if (refusal == null) {
            super.onError(record, metadata, exception);
            return;
        }
        meters.counter("charge.producer.refused", "reason", refusal.getClass().getSimpleName()).increment();
        if (!(refusal instanceof OutOfOrderSequenceException) && resetIsDue()) {
            LOG.warn("Kafka refused the identity of the producer ({}); taking a new producer", refusal.toString());
            producers.reset();
        }
    }

    /** True for one caller in each window of ten seconds. */
    private boolean resetIsDue() {
        var now = clock.get();
        var last = lastReset.get();
        return !now.isBefore(last.equals(Instant.MIN) ? now : last.plus(BETWEEN_RESETS))
                && lastReset.compareAndSet(last, now);
    }

    private static Throwable refusalIn(Throwable error) {
        for (var cause = error; cause != null; cause = cause.getCause()) {
            if (IDENTITY_REFUSALS.contains(cause.getClass())) {
                return cause;
            }
            if (cause.getCause() == cause) {
                break;
            }
        }
        return null;
    }
}
