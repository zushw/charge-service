package io.github.zushw.charge.application;

import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** What an operator does with the charges given up on. */
public class Replays {

    private static final Logger LOG = LoggerFactory.getLogger(Replays.class);
    private static final int MOST_AT_ONCE = 1000;

    private final ParkedCharges parked;
    private final Charges charges;
    private final Outbox outbox;
    private final Transactions transactions;

    public Replays(ParkedCharges parked, Charges charges, Outbox outbox, Transactions transactions) {
        this.parked = parked;
        this.charges = charges;
        this.outbox = outbox;
        this.transactions = transactions;
    }

    public List<ParkedCharges.Parked> list() {
        return parked.list(MOST_AT_ONCE);
    }

    /** Announces the charge again; false when it was not parked. */
    public boolean replay(UUID chargeId) {
        // Both or neither: a charge is never taken off the list without being announced.
        boolean replayed = transactions.run(() -> {
            if (!parked.remove(chargeId)) {
                return false;
            }
            var charge = charges.findToProcess(chargeId).orElseThrow();
            outbox.add(new ChargeCreated(UUID.randomUUID(), charge));
            return true;
        });
        if (replayed) {
            LOG.info("charge {} is replayed", chargeId);
        }
        return replayed;
    }

    /** How many were replayed, up to the most one list holds. */
    public int replayAll() {
        return (int) list().stream().filter(p -> replay(p.chargeId())).count();
    }
}
