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
import org.junit.jupiter.api.Test;

class ArchiveSentEventsTest {

    private static final Instant NOW = Instant.parse("2026-12-22T12:00:00Z");

    private final InMemoryOutbox outbox = new InMemoryOutbox();
    private final ArchiveSentEvents archive =
            new ArchiveSentEvents(outbox, Clock.fixed(NOW, ZoneOffset.UTC), Duration.ofDays(7));

    @Test
    void archivesWhatWasSentLongerAgoThanItIsKept() {
        var old = sent(NOW.minus(Duration.ofDays(7)).minusMillis(1));
        var recent = sent(NOW.minus(Duration.ofDays(7)));

        assertThat(archive.archive()).isOne();
        assertThat(outbox.archived).containsExactly(old);
        assertThat(outbox.published).containsOnlyKeys(recent);
    }

    private UUID sent(Instant at) {
        var charge = new Charge(UUID.randomUUID(), UUID.randomUUID(), Money.of("1", "BRL"), null,
                ChargeStatus.PENDING, Instant.EPOCH);
        var event = new ChargeCreated(UUID.randomUUID(), charge);
        outbox.add(event);
        outbox.markPublished(event.eventId(), at);
        return event.eventId();
    }
}
