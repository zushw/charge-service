package io.github.zushw.charge.application;

import io.github.zushw.charge.domain.ChargeStatus;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Takes the money of an announced charge, at most once, however often it is called. It throws when
 * it could not finish, so that it is called again.
 */
public class ProcessCharge {

    private static final Logger LOG = LoggerFactory.getLogger(ProcessCharge.class);

    private final Charges charges;
    private final PaymentProvider provider;

    public ProcessCharge(Charges charges, PaymentProvider provider) {
        this.charges = charges;
        this.provider = provider;
    }

    public void process(UUID chargeId) {
        var found = charges.findToProcess(chargeId);
        if (found.isEmpty()) {
            // Trying again would not create it.
            LOG.error("charge {} was announced and does not exist", chargeId);
            return;
        }
        var charge = found.get();
        // Saved before the call: whatever happens next, the charge is known to be in flight.
        if (charge.status().isFinal() || !charges.markProcessing(chargeId)) {
            return;
        }
        // Asked first: an earlier attempt may have been charged and its answer lost.
        var answer = provider.find(chargeId).orElseGet(() -> provider.charge(chargeId, charge.money()));
        var result = answer.approved() ? ChargeStatus.SUCCEEDED : ChargeStatus.FAILED;
        if (charges.finish(chargeId, result, answer.reference(), answer.declineReason())) {
            LOG.info("charge {} is {}", chargeId, result);
        }
    }
}
