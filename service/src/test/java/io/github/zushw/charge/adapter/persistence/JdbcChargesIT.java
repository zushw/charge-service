package io.github.zushw.charge.adapter.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.zushw.charge.PostgresContainer;
import io.github.zushw.charge.TestClients;
import io.github.zushw.charge.application.Charges;
import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.Money;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;

@SpringBootTest
@Import(PostgresContainer.class)
class JdbcChargesIT {

    private static final String HASH = "a".repeat(64);

    @Autowired
    Charges charges;

    @Autowired
    JdbcClient jdbc;

    @Test
    void readsACreatedChargeBackWithTheSameValues() {
        var charge = charge(newClient(), "10.50", "monthly fee");
        charges.insert(charge, "key-1", HASH);

        assertThat(charges.findById(charge.clientId(), charge.id())).contains(charge);
        assertThat(charges.findByIdempotencyKey(charge.clientId(), "key-1"))
                .contains(new Charges.Stored(charge, HASH));
    }

    @Test
    void showsNothingToAnotherClient() {
        var charge = charge(newClient(), "1", null);
        charges.insert(charge, "key-1", HASH);
        var other = newClient();

        assertThat(charges.findById(other, charge.id())).isEmpty();
        assertThat(charges.findByIdempotencyKey(other, "key-1")).isEmpty();
    }

    @Test
    void refusesASecondChargeWithTheSameKeyOfTheSameClient() {
        var client = newClient();
        charges.insert(charge(client, "1", null), "key-1", HASH);

        assertThatThrownBy(() -> charges.insert(charge(client, "2", null), "key-1", HASH))
                .isInstanceOf(DuplicateKeyException.class);
    }

    private UUID newClient() {
        return TestClients.create(jdbc, UUID.randomUUID().toString());
    }

    private static Charge charge(UUID client, String amount, String description) {
        return new Charge(UUID.randomUUID(), client, Money.of(amount, "BRL"), description,
                ChargeStatus.PENDING, Instant.parse("2026-12-17T12:00:00.123456Z"));
    }
}
