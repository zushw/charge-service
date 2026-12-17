package io.github.zushw.charge.adapter.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.zushw.charge.application.ChargeCreated;
import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.Money;
import java.io.IOException;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/**
 * The example in {@code contracts/} is what consumers of {@code charge.created} are built against.
 * A change here is a change for them: it needs a new version, not a new example.
 */
class ChargeCreatedContractTest {

    @Test
    void writesExactlyTheMessageOfTheExample() throws IOException {
        var event = new ChargeCreated(UUID.fromString("11111111-1111-1111-1111-111111111111"), new Charge(
                UUID.fromString("22222222-2222-2222-2222-222222222222"),
                UUID.fromString("33333333-3333-3333-3333-333333333333"),
                Money.of("10.5", "BRL"), "not part of the message", ChargeStatus.PENDING,
                Instant.parse("2026-12-17T12:00:00.123456Z")));
        var json = JsonMapper.builder().build();

        try (var example = getClass().getResourceAsStream("/contracts/charge-created.v1.json")) {
            assertThat(json.readTree(ChargeCreatedJson.write(event))).isEqualTo(json.readTree(example));
        }
    }
}
