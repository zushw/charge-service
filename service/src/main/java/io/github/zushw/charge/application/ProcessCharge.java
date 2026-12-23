package io.github.zushw.charge.application;

import io.github.zushw.charge.application.PaymentProvider.Answer;
import io.github.zushw.charge.domain.ChargeStatus;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Takes the money of an announced charge, at most once, however often it is called. It throws when
 * it could not finish, so that it is called again; except when the provider has been unavailable
 * for longer than a message may wait, which gives the charge up.
 */
public class ProcessCharge {

    private static final Logger LOG = LoggerFactory.getLogger(ProcessCharge.class);

    private final Charges charges;
    private final PaymentProvider provider;
    private final Clock clock;
    private final Duration giveUpAfter;

    public ProcessCharge(Charges charges, PaymentProvider provider, Clock clock, Duration giveUpAfter) {
        this.charges = charges;
        this.provider = provider;
        this.clock = clock;
        this.giveUpAfter = giveUpAfter;
    }

    /** For a charge announced just now. */
    public void process(UUID chargeId) {
        process(chargeId, clock.instant());
    }

    /**
     * {@code announcedAt} is when the message that brought the charge here arrived. Waiting for an
     * unavailable provider redelivers the same message, so it ages; a replay is a new message.
     */
    public void process(UUID chargeId, Instant announcedAt) {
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
        Answer answer;
        try {
            // Asked first: an earlier attempt may have been charged and its answer lost.
            answer = provider.find(chargeId).orElseGet(() -> provider.charge(chargeId, charge.money()));
        } catch (ProviderUnavailableException e) {
            // Such a failure spends no attempt, so only the age of the message bounds the wait.
            if (Duration.between(announcedAt, clock.instant()).compareTo(giveUpAfter) > 0) {
                throw new GaveUpException(giveUpAfter);
            }
            throw e;
        }
        var result = answer.approved() ? ChargeStatus.SUCCEEDED : ChargeStatus.FAILED;
        if (charges.finish(chargeId, result, answer.reference(), answer.declineReason())) {
            LOG.info("charge {} is {}", chargeId, result);
        }
    }
}
