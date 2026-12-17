package io.github.zushw.charge.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ChargeTest {

    @Test
    void acceptsADescriptionOfUpToTwoHundredCharactersOrNone() {
        assertThat(charge("a".repeat(200)).description()).hasSize(200);
        assertThat(charge("\uD83D\uDCB3").description()).isEqualTo("\uD83D\uDCB3");
        assertThat(charge(null).description()).isNull();
    }

    @Test
    void refusesADescriptionThatIsTooLongOrCannotBeStored() {
        assertThatThrownBy(() -> charge("a".repeat(201))).isInstanceOf(InvalidChargeException.class);
        assertThatThrownBy(() -> charge("a\u0000b")).isInstanceOf(InvalidChargeException.class);
        assertThatThrownBy(() -> charge("half a pair: " + (char) 0xD800)).isInstanceOf(InvalidChargeException.class);
    }

    private static Charge charge(String description) {
        return new Charge(UUID.randomUUID(), UUID.randomUUID(), Money.of("1", "BRL"), description,
                ChargeStatus.PENDING, Instant.EPOCH);
    }
}
