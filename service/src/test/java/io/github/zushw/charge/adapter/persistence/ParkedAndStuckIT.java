package io.github.zushw.charge.adapter.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.zushw.charge.Containers;
import io.github.zushw.charge.TestClients;
import io.github.zushw.charge.application.ChargeCreated;
import io.github.zushw.charge.application.Charges;
import io.github.zushw.charge.application.Outbox;
import io.github.zushw.charge.application.ParkedCharges;
import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.Money;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

/** Each case runs in a transaction that is rolled back. */
@SpringBootTest
@Import(Containers.class)
@Transactional
class ParkedAndStuckIT {

    private final Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
    private final Instant longAgo = now.minus(Duration.ofHours(2));
    private final Instant idleSince = now.minus(Duration.ofMinutes(30));

    @Autowired
    Charges charges;

    @Autowired
    ParkedCharges parked;

    @Autowired
    Outbox outbox;

    @Autowired
    JdbcClient jdbc;

    private UUID client;

    @BeforeEach
    void client() {
        jdbc.sql("delete from parked_charge").update();
        jdbc.sql("delete from outbox").update();
        jdbc.sql("delete from charge").update();
        client = TestClients.create(jdbc, UUID.randomUUID().toString());
    }

    @Test
    void parksAnUnfinishedChargeListsItAndRemovesItOnce() {
        var id = charge(longAgo).id();

        parked.park(id, "first", longAgo);
        parked.park(id, "x".repeat(300), now);

        assertThat(parked.list(10)).singleElement().satisfies(p -> {
            assertThat(p.chargeId()).isEqualTo(id);
            assertThat(p.reason()).isEqualTo("x".repeat(200));
            assertThat(p.parkedAt()).isEqualTo(now);
        });
        assertThat(parked.remove(id)).isTrue();
        assertThat(parked.remove(id)).isFalse();
    }

    @Test
    void neverParksOrListsAFinishedCharge() {
        var finishedBefore = charge(longAgo).id();
        finish(finishedBefore);
        var finishedAfter = charge(longAgo).id();

        parked.park(finishedBefore, "late", now);
        parked.park(finishedAfter, "early", now);
        finish(finishedAfter);
        parked.park(UUID.randomUUID(), "no such charge", now);

        assertThat(parked.list(10)).isEmpty();
    }

    @Test
    void claimsAChargeWithoutMovementOnlyOncePerPeriod() {
        var old = charge(longAgo);
        charge(now);

        assertThat(charges.claimStuck(idleSince, now, 10)).extracting(Charge::id).containsExactly(old.id());
        assertThat(charges.claimStuck(idleSince, now, 10)).isEmpty();
    }

    @Test
    void leavesAloneWhatIsFinishedParkedOrStillToBeSent() {
        finish(charge(longAgo).id());
        parked.park(charge(longAgo).id(), "given up", now);
        outbox.add(new ChargeCreated(UUID.randomUUID(), charge(longAgo)));
        var moving = charge(longAgo);
        charges.markProcessing(moving.id());

        assertThat(charges.claimStuck(idleSince, now, 10)).isEmpty();
    }

    private Charge charge(Instant createdAt) {
        var charge = new Charge(UUID.randomUUID(), client, Money.of("1", "BRL"), null,
                ChargeStatus.PENDING, createdAt);
        charges.insert(charge, charge.id().toString(), "a".repeat(64));
        return charge;
    }

    private void finish(UUID id) {
        charges.markProcessing(id);
        charges.finish(id, ChargeStatus.SUCCEEDED, "p", null);
    }
}
