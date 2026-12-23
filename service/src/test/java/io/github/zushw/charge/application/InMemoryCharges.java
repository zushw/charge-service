package io.github.zushw.charge.application;

import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.ChargeStatus;
import java.time.Instant;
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
    public Optional<Charge> findToProcess(UUID id) {
        return rows.stream().map(Row::charge).filter(c -> c.id().equals(id)).findFirst();
    }

    @Override
    public boolean markProcessing(UUID id) {
        return change(id, ChargeStatus.PROCESSING, !findToProcess(id).orElseThrow().status().isFinal());
    }

    @Override
    public boolean finish(UUID id, ChargeStatus result, String providerReference, String declineReason) {
        return change(id, result, findToProcess(id).orElseThrow().status() == ChargeStatus.PROCESSING);
    }

    private boolean change(UUID id, ChargeStatus to, boolean allowed) {
        if (allowed) {
            rows.replaceAll(r -> r.charge().id().equals(id) ? new Row(withStatus(r.charge(), to), r.key(), r.hash()) : r);
        }
        return allowed;
    }

    private static Charge withStatus(Charge c, ChargeStatus status) {
        return new Charge(c.id(), c.clientId(), c.money(), c.description(), status, c.createdAt());
    }

    final List<Charge> stuck = new ArrayList<>();

    @Override
    public List<Charge> claimStuck(Instant idleSince, Instant at, int limit) {
        var claimed = List.copyOf(stuck);
        stuck.clear();
        return claimed;
    }

    @Override
    public Optional<Stored> findByIdempotencyKey(UUID clientId, String idempotencyKey) {
        return rows.stream()
                .filter(r -> r.charge().clientId().equals(clientId) && r.key().equals(idempotencyKey))
                .map(r -> new Stored(r.charge(), r.hash()))
                .findFirst();
    }
}
