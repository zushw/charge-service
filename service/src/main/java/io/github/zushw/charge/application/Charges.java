package io.github.zushw.charge.application;

import io.github.zushw.charge.domain.Charge;
import java.util.Optional;
import java.util.UUID;

/** Where charges are kept. Every read is scoped to the API client that owns the charge. */
public interface Charges {

    void insert(Charge charge, String idempotencyKey, String requestHash);

    Optional<Charge> findById(UUID clientId, UUID id);

    Optional<Stored> findByIdempotencyKey(UUID clientId, String idempotencyKey);

    record Stored(Charge charge, String requestHash) {
    }
}
