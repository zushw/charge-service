package io.github.zushw.charge.adapter.persistence;

import io.github.zushw.charge.application.Charges;
import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.Money;
import io.micrometer.core.instrument.MeterRegistry;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Currency;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class JdbcCharges implements Charges {

    private static final String SELECT_ANY = """
            select id, client_id, amount, currency, description, status, created_at, request_hash
            from charge""";
    private static final String SELECT = SELECT_ANY + " where client_id = ?";

    private final JdbcClient jdbc;
    private final MeterRegistry meters;

    JdbcCharges(JdbcClient jdbc, MeterRegistry meters) {
        this.jdbc = jdbc;
        this.meters = meters;
    }

    @Override
    public boolean tryLock(UUID clientId, String idempotencyKey) {
        // Released by PostgreSQL when the transaction ends, also if this process dies.
        return jdbc.sql("select pg_try_advisory_xact_lock(hashtextextended(?, 0))")
                .param(clientId + ":" + idempotencyKey)
                .query(Boolean.class)
                .single();
    }

    @Override
    public void insert(Charge charge, String idempotencyKey, String requestHash) {
        jdbc.sql("""
                insert into charge (id, client_id, amount, currency, description, status,
                                    idempotency_key, request_hash, created_at)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?)""")
                .params(charge.id(), charge.clientId(), charge.money().amount(),
                        charge.money().currency().getCurrencyCode(), charge.description(),
                        charge.status().name(), idempotencyKey, requestHash,
                        charge.createdAt().atOffset(ZoneOffset.UTC))
                .update();
        // Counted at the insert: a rollback of the same transaction would not take it back.
        meters.counter("charge.accepted").increment();
    }

    @Override
    public Optional<Charge> findById(UUID clientId, UUID id) {
        return jdbc.sql(SELECT + " and id = ?")
                .params(clientId, id)
                .query((row, n) -> charge(row))
                .optional();
    }

    @Override
    public Optional<Stored> findByIdempotencyKey(UUID clientId, String idempotencyKey) {
        return jdbc.sql(SELECT + " and idempotency_key = ?")
                .params(clientId, idempotencyKey)
                .query((row, n) -> new Stored(charge(row), row.getString("request_hash")))
                .optional();
    }

    @Override
    public Optional<Charge> findToProcess(UUID id) {
        return jdbc.sql(SELECT_ANY + " where id = ?")
                .param(id)
                .query((row, n) -> charge(row))
                .optional();
    }

    @Override
    public boolean markProcessing(UUID id) {
        return jdbc.sql("update charge set status = 'PROCESSING', last_attempt_at = now() where id = ? and status in ('PENDING', 'PROCESSING')")
                .param(id)
                .update() == 1;
    }

    @Override
    public boolean finish(UUID id, ChargeStatus result, String providerReference, String declineReason) {
        boolean finished = jdbc.sql("""
                update charge set status = ?, provider_reference = ?, decline_reason = ?
                where id = ? and status = 'PROCESSING'""")
                .params(result.name(), providerReference, declineReason, id)
                .update() == 1;
        if (finished) {
            meters.counter("charge.finished", "status", result.name()).increment();
        }
        return finished;
    }

    @Override
    public List<Charge> claimStuck(Instant idleSince, Instant at, int limit) {
        return jdbc.sql("""
                update charge set last_attempt_at = ?
                where id in (
                    select c.id from charge c
                    where c.status in ('PENDING', 'PROCESSING')
                      and coalesce(c.last_attempt_at, c.created_at) < ?
                      and not exists (select 1 from parked_charge p where p.charge_id = c.id)
                      and not exists (select 1 from outbox o where o.charge_id = c.id and o.published_at is null)
                    order by coalesce(c.last_attempt_at, c.created_at)
                    limit ?
                    for update skip locked)
                returning id, client_id, amount, currency, description, status, created_at""")
                .params(at.atOffset(ZoneOffset.UTC), idleSince.atOffset(ZoneOffset.UTC), limit)
                .query((row, n) -> charge(row))
                .list();
    }

    private static Charge charge(ResultSet row) throws SQLException {
        return new Charge(
                row.getObject("id", UUID.class),
                row.getObject("client_id", UUID.class),
                new Money(row.getBigDecimal("amount"), Currency.getInstance(row.getString("currency"))),
                row.getString("description"),
                ChargeStatus.valueOf(row.getString("status")),
                row.getObject("created_at", OffsetDateTime.class).toInstant());
    }
}
