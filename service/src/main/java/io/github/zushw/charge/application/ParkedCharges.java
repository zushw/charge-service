package io.github.zushw.charge.application;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Charges given up on. Not scoped by client: parking is the service's own work and listing is the
 * operator's.
 */
public interface ParkedCharges {

    /** Does nothing for a charge that already has a final status, or does not exist. */
    void park(UUID chargeId, String reason, Instant at);

    /** The longest parked first; only charges still without a final status. */
    List<Parked> list(int limit);

    /** False when it was not parked. */
    boolean remove(UUID chargeId);

    record Parked(UUID chargeId, String reason, Instant parkedAt) {
    }
}
