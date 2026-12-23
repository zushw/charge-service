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

    /**
     * Moves to the archive the events sent before {@code sentBefore}, the longest sent first and at
     * most {@code limit}; returns how many. An event still waiting to be sent never moves.
     */
    int archivePublished(Instant sentBefore, int limit);

    /** {@code traceparent} is the trace context saved with the event, or null. */
    record Pending(UUID eventId, UUID chargeId, String payload, String traceparent) {

        public Pending(UUID eventId, UUID chargeId, String payload) {
            this(eventId, chargeId, payload, null);
        }
    }
}
