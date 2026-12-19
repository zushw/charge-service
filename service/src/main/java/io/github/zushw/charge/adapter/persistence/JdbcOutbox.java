package io.github.zushw.charge.adapter.persistence;

import io.github.zushw.charge.application.ChargeCreated;
import io.github.zushw.charge.application.Outbox;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.tracing.Tracer;
import io.micrometer.tracing.propagation.Propagator;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class JdbcOutbox implements Outbox {

    private static final int MAX_ERROR = 500;

    private final JdbcClient jdbc;
    private final ObjectProvider<Tracer> tracer;
    private final ObjectProvider<Propagator> propagator;

    JdbcOutbox(JdbcClient jdbc, MeterRegistry meters, ObjectProvider<Tracer> tracer,
            ObjectProvider<Propagator> propagator) {
        this.jdbc = jdbc;
        this.tracer = tracer;
        this.propagator = propagator;
        Gauge.builder("charge.outbox.pending", jdbc, db ->
                db.sql("select count(*) from outbox where published_at is null").query(Long.class).single())
                .register(meters);
    }

    @Override
    public void add(ChargeCreated event) {
        jdbc.sql("""
                insert into outbox (event_id, charge_id, payload, created_at, traceparent)
                values (?, ?, ?, ?, ?)""")
                .params(event.eventId(), event.charge().id(), ChargeCreatedJson.write(event),
                        event.charge().createdAt().atOffset(ZoneOffset.UTC), currentTrace())
                .update();
    }

    /** The W3C traceparent of the span that is running, or null when nothing is being traced. */
    private String currentTrace() {
        var tracing = tracer.getIfAvailable();
        var propagation = propagator.getIfAvailable();
        if (tracing == null || propagation == null || tracing.currentSpan() == null) {
            return null;
        }
        var carrier = new HashMap<String, String>();
        propagation.inject(tracing.currentSpan().context(), carrier, HashMap::put);
        return carrier.get("traceparent");
    }

    @Override
    public List<Pending> lockPending(int limit) {
        return jdbc.sql("""
                select event_id, charge_id, payload, traceparent from outbox
                where published_at is null
                order by attempts, seq
                limit ?
                for update skip locked""")
                .param(limit)
                .query((row, n) -> new Pending(row.getObject("event_id", UUID.class),
                        row.getObject("charge_id", UUID.class), row.getString("payload"),
                        row.getString("traceparent")))
                .list();
    }

    @Override
    public void markPublished(UUID eventId, Instant at) {
        jdbc.sql("update outbox set published_at = ? where event_id = ?")
                .params(at.atOffset(ZoneOffset.UTC), eventId)
                .update();
    }

    @Override
    public void markFailed(UUID eventId, String error) {
        jdbc.sql("update outbox set attempts = attempts + 1, last_error = ? where event_id = ?")
                .params(error.length() > MAX_ERROR ? error.substring(0, MAX_ERROR) : error, eventId)
                .update();
    }
}
