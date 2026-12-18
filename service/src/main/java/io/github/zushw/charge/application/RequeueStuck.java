package io.github.zushw.charge.application;

import java.time.Clock;
import java.time.Duration;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Announces again the charges that nothing is moving: no final status, not parked, not waiting to be
 * sent, and untouched for {@code idle}. Safe to do wrongly, the provider taking money once per code.
 */
public class RequeueStuck {

    private static final Logger LOG = LoggerFactory.getLogger(RequeueStuck.class);
    private static final int MOST_AT_ONCE = 100;

    private final Charges charges;
    private final Outbox outbox;
    private final Transactions transactions;
    private final ProviderHealth health;
    private final Clock clock;
    private final Duration idle;

    public RequeueStuck(Charges charges, Outbox outbox, Transactions transactions, ProviderHealth health,
            Clock clock, Duration idle) {
        this.charges = charges;
        this.outbox = outbox;
        this.transactions = transactions;
        this.health = health;
        this.clock = clock;
        this.idle = idle;
    }

    /** How many were announced again. */
    public int requeue() {
        // While the provider is down charges stand still on purpose.
        if (health.isDown()) {
            return 0;
        }
        var now = clock.instant();
        var stuck = transactions.run(() -> {
            var claimed = charges.claimStuck(now.minus(idle), now, MOST_AT_ONCE);
            claimed.forEach(charge -> outbox.add(new ChargeCreated(UUID.randomUUID(), charge)));
            return claimed;
        });
        stuck.forEach(charge -> LOG.warn("charge {} was stuck in {} and is announced again",
                charge.id(), charge.status()));
        return stuck.size();
    }
}
