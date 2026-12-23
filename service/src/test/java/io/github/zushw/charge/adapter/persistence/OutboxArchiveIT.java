package io.github.zushw.charge.adapter.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.zushw.charge.Containers;
import io.github.zushw.charge.TestClients;
import io.github.zushw.charge.application.ChargeCreated;
import io.github.zushw.charge.application.Charges;
import io.github.zushw.charge.application.Outbox;
import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.Money;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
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
class OutboxArchiveIT {

    private final Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
    private final Instant limit = now.minus(Duration.ofDays(7));

    @Autowired
    Outbox outbox;

    @Autowired
    Charges charges;

    @Autowired
    JdbcClient jdbc;

    private UUID client;

    @BeforeEach
    void client() {
        jdbc.sql("delete from outbox").update();
        client = TestClients.create(jdbc, UUID.randomUUID().toString());
    }

    @Test
    void movesWholeAnEventSentBeforeTheLimitAndNothingElse() {
        var old = event();
        outbox.markFailed(old, "Kafka was away");
        outbox.markPublished(old, limit.minusSeconds(1));
        var recent = event();
        outbox.markPublished(recent, limit);
        var waiting = event();
        var before = row("outbox", old);

        assertThat(outbox.archivePublished(limit, 10)).isOne();

        assertThat(row("outbox_archive", old)).isEqualTo(before);
        assertThat(events("outbox_archive")).containsExactly(old);
        assertThat(events("outbox")).containsExactly(recent, waiting);
        assertThat(outbox.archivePublished(limit, 10)).isZero();
    }

    @Test
    void movesTheLongestSentFirstUpToTheLimitOfOneRound() {
        var second = event();
        outbox.markPublished(second, limit.minusSeconds(10));
        var first = event();
        outbox.markPublished(first, limit.minusSeconds(20));

        assertThat(outbox.archivePublished(limit, 1)).isOne();

        assertThat(events("outbox_archive")).containsExactly(first);
        assertThat(events("outbox")).containsExactly(second);
    }

    private UUID event() {
        var charge = new Charge(UUID.randomUUID(), client, Money.of("1", "BRL"), null,
                ChargeStatus.PENDING, now.minus(Duration.ofDays(30)));
        charges.insert(charge, charge.id().toString(), "a".repeat(64));
        var event = new ChargeCreated(UUID.randomUUID(), charge);
        outbox.add(event);
        return event.eventId();
    }

    private Map<String, Object> row(String table, UUID event) {
        return jdbc.sql("select * from " + table + " where event_id = ?").param(event).query().singleRow();
    }

    private List<UUID> events(String table) {
        return jdbc.sql("select event_id from " + table + " order by seq").query(UUID.class).list();
    }
}
