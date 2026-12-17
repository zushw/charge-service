package io.github.zushw.charge.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.Money;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ProcessChargeTest {

    private final InMemoryCharges charges = new InMemoryCharges();
    private final InMemoryProvider provider = new InMemoryProvider();
    private final ProcessCharge processing = new ProcessCharge(charges, provider);

    @Test
    void chargesAPendingChargeAndRecordsTheApproval() {
        var id = pending();

        processing.process(id);

        assertThat(statusOf(id)).isEqualTo(ChargeStatus.SUCCEEDED);
        assertThat(provider.taken).containsOnlyKeys(id);
    }

    @Test
    void recordsADeclineAsFailed() {
        var id = pending();
        provider.declines = true;

        processing.process(id);

        assertThat(statusOf(id)).isEqualTo(ChargeStatus.FAILED);
    }

    @Test
    void doesNothingMoreForAChargeAlreadyFinished() {
        var id = pending();
        processing.process(id);

        processing.process(id);

        assertThat(provider.requestsToCharge).isOne();
    }

    @Test
    void asksBeforeChargingAgainAfterALostAnswer() {
        var id = pending();
        provider.losesTheNextAnswer = true;

        assertThatThrownBy(() -> processing.process(id)).hasMessage("no answer");
        assertThat(statusOf(id)).isEqualTo(ChargeStatus.PROCESSING);
        processing.process(id);

        assertThat(statusOf(id)).isEqualTo(ChargeStatus.SUCCEEDED);
        assertThat(provider.requestsToCharge).isOne();
    }

    @Test
    void leavesAloneAChargeThatDoesNotExist() {
        processing.process(UUID.randomUUID());

        assertThat(provider.requestsToCharge).isZero();
    }

    private UUID pending() {
        var charge = new Charge(UUID.randomUUID(), UUID.randomUUID(), Money.of("1", "BRL"), null,
                ChargeStatus.PENDING, Instant.EPOCH);
        charges.insert(charge, charge.id().toString(), "hash");
        return charge.id();
    }

    private ChargeStatus statusOf(UUID id) {
        return charges.findToProcess(id).orElseThrow().status();
    }
}
