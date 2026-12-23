package io.github.zushw.charge.adapter.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.zushw.charge.Containers;
import io.github.zushw.charge.TestClients;
import io.github.zushw.charge.application.ChargeCreated;
import io.github.zushw.charge.application.ChargeService;
import io.github.zushw.charge.application.Charges;
import io.github.zushw.charge.application.Outbox;
import io.github.zushw.charge.application.Transactions;
import io.github.zushw.charge.domain.Money;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

@SpringBootTest
@Import(Containers.class)
class OutboxAtomicityIT {

    @Autowired
    ChargeService service;

    @Autowired
    Charges charges;

    @Autowired
    Transactions transactions;

    @Autowired
    JdbcClient jdbc;

    @Test
    void savesTheChargeAndItsEventTogether() {
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());

        var charge = service.create(client, "key", Money.of("10.50", "BRL"), "secret note");

        var payload = jdbc.sql("select payload from outbox where charge_id = ? and published_at is null")
                .param(charge.id())
                .query(String.class)
                .single();
        assertThat(payload).contains(charge.id().toString(), "\"amount\":\"10.50\"").doesNotContain("secret note");
    }

    @Test
    void savesNeitherWhenTheEventCannotBeSaved() {
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());
        var failing = new ChargeService(charges, new BrokenOutbox(), transactions, Clock.systemUTC());

        assertThatThrownBy(() -> failing.create(client, "key", Money.of("1", "BRL"), null))
                .hasMessage("outbox is broken");
        assertThat(jdbc.sql("select count(*) from charge where client_id = ?").param(client)
                .query(Long.class).single()).isZero();
    }

    private static final class BrokenOutbox implements Outbox {

        @Override
        public void add(ChargeCreated event) {
            throw new IllegalStateException("outbox is broken");
        }

        @Override
        public List<Pending> lockPending(int limit) {
            throw new UnsupportedOperationException();
        }

        @Override
        public void markPublished(UUID eventId, Instant at) {
            throw new UnsupportedOperationException();
        }

        @Override
        public void markFailed(UUID eventId, String error) {
            throw new UnsupportedOperationException();
        }

        @Override
        public int archivePublished(Instant sentBefore, int limit) {
            throw new UnsupportedOperationException();
        }
    }
}
