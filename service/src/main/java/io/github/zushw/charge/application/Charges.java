package io.github.zushw.charge.application;

import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.ChargeStatus;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Where charges are kept. Every read is scoped to the API client that owns the charge. */
public interface Charges {

    /** Claims a key until the current transaction ends; false when someone else holds it. */
    boolean tryLock(UUID clientId, String idempotencyKey);

    void insert(Charge charge, String idempotencyKey, String requestHash);

    Optional<Charge> findById(UUID clientId, UUID id);

    Optional<Stored> findByIdempotencyKey(UUID clientId, String idempotencyKey);

    /** Not scoped by client: for the service's own processing, never for a request. */
    Optional<Charge> findToProcess(UUID id);

    /** False when the charge already has a final status. */
    boolean markProcessing(UUID id);

    /** Records the provider's answer on a charge being processed; false when it was not. */
    boolean finish(UUID id, ChargeStatus result, String providerReference, String declineReason);

    /**
     * Claims, until the current transaction ends, charges to be announced again: no final status, no
     * movement since {@code idleSince}, not parked and no event still waiting to be sent. Claiming
     * one counts as movement at {@code at}.
     */
    List<Charge> claimStuck(Instant idleSince, Instant at, int limit);

    record Stored(Charge charge, String requestHash) {
    }
}
