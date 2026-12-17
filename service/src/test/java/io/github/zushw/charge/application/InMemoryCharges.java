package io.github.zushw.charge.application;

import io.github.zushw.charge.domain.Charge;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Behaves like the table: reads are scoped by client and a key is unique per client. */
class InMemoryCharges implements Charges {

    record Row(Charge charge, String key, String hash) {
    }

    final List<Row> rows = new ArrayList<>();
    boolean keyHeldElsewhere;

    @Override
    public boolean tryLock(UUID clientId, String idempotencyKey) {
        return !keyHeldElsewhere;
    }

    @Override
    public void insert(Charge charge, String idempotencyKey, String requestHash) {
        if (findByIdempotencyKey(charge.clientId(), idempotencyKey).isPresent()) {
            throw new IllegalStateException("duplicate key");
        }
        rows.add(new Row(charge, idempotencyKey, requestHash));
    }

    @Override
    public Optional<Charge> findById(UUID clientId, UUID id) {
        return rows.stream().map(Row::charge)
                .filter(c -> c.clientId().equals(clientId) && c.id().equals(id))
                .findFirst();
    }

    @Override
    public Optional<Stored> findByIdempotencyKey(UUID clientId, String idempotencyKey) {
        return rows.stream()
                .filter(r -> r.charge().clientId().equals(clientId) && r.key().equals(idempotencyKey))
                .map(r -> new Stored(r.charge(), r.hash()))
                .findFirst();
    }
}
