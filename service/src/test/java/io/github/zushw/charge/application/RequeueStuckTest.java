package io.github.zushw.charge.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.Money;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;

class RequeueStuckTest {

    private final InMemoryCharges charges = new InMemoryCharges();
    private final InMemoryOutbox outbox = new InMemoryOutbox();
    private boolean down;
    private final RequeueStuck requeue = new RequeueStuck(charges, outbox, new Transactions() {
        @Override
        public <T> T run(Supplier<T> work) {
            return work.get();
        }
    }, () -> down, Clock.fixed(Instant.EPOCH, ZoneOffset.UTC), Duration.ofMinutes(30));

    @Test
    void announcesEachStuckChargeAgain() {
        var charge = stuck();

        assertThat(requeue.requeue()).isOne();
        assertThat(outbox.added).extracting(ChargeCreated::charge).containsExactly(charge);
    }

    @Test
    void leavesEverythingWhileTheProviderIsDown() {
        stuck();
        down = true;

        assertThat(requeue.requeue()).isZero();
        assertThat(outbox.added).isEmpty();
        assertThat(charges.stuck).hasSize(1);
    }

    private Charge stuck() {
        var charge = new Charge(UUID.randomUUID(), UUID.randomUUID(), Money.of("1", "BRL"), null,
                ChargeStatus.PROCESSING, Instant.EPOCH);
        charges.stuck.add(charge);
        return charge;
    }
}
