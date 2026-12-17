package io.github.zushw.charge.application;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Events waiting to leave, saved in the same transaction as what they announce. */
public interface Outbox {

    void add(ChargeCreated event);

    /** The oldest untried first; rows stay claimed until the current transaction ends. */
    List<Pending> lockPending(int limit);

    void markPublished(UUID eventId, Instant at);

    void markFailed(UUID eventId, String error);

    record Pending(UUID eventId, UUID chargeId, String payload) {
    }
}
