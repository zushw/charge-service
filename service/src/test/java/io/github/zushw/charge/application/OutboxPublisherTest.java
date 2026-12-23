package io.github.zushw.charge.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.Money;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;

class OutboxPublisherTest {

    private static final Instant NOW = Instant.parse("2026-12-17T12:00:00Z");

    private final InMemoryOutbox outbox = new InMemoryOutbox();
    private final List<UUID> sent = new ArrayList<>();
    private UUID refused;

    private final OutboxPublisher publisher = new OutboxPublisher(outbox, (chargeId, payload) -> {
        if (chargeId.equals(refused)) {
            throw new IllegalStateException("not sent", new RuntimeException("broker is away"));
        }
        sent.add(chargeId);
    }, new Transactions() {
        @Override
        public <T> T run(Supplier<T> work) {
            return work.get();
        }
    }, Clock.fixed(NOW, ZoneOffset.UTC));

    @Test
    void sendsEveryPendingEventOnceAndMarksIt() {
        var first = pending();
        var second = pending();

        assertThat(publisher.publishPending()).isEqualTo(2);
        assertThat(publisher.publishPending()).isZero();

        assertThat(sent).containsExactly(first.charge().id(), second.charge().id());
        assertThat(outbox.published).containsOnlyKeys(first.eventId(), second.eventId()).containsValue(NOW);
    }

    @Test
    void keepsAFailedEventPendingRecordsWhyAndStopsTheRound() {
        var first = pending();
        var second = pending();
        var third = pending();
        refused = second.charge().id();

        assertThat(publisher.publishPending()).isOne();

        assertThat(sent).containsExactly(first.charge().id());
        assertThat(outbox.published).containsOnlyKeys(first.eventId());
        assertThat(outbox.failed).containsOnlyKeys(second.eventId());
        assertThat(outbox.failed.get(second.eventId())).contains("broker is away");

        refused = null;
        assertThat(publisher.publishPending()).isEqualTo(2);
        assertThat(outbox.published).containsKeys(second.eventId(), third.eventId());
    }

    private ChargeCreated pending() {
        var event = new ChargeCreated(UUID.randomUUID(), new Charge(UUID.randomUUID(), UUID.randomUUID(),
                Money.of("1", "BRL"), null, ChargeStatus.PENDING, NOW));
        outbox.add(event);
        return event;
    }
}
