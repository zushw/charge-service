package io.github.zushw.charge.adapter.persistence;

import io.github.zushw.charge.application.ParkedCharges;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class JdbcParkedCharges implements ParkedCharges {

    private static final int MAX_REASON = 200;

    private final JdbcClient jdbc;
    private final MeterRegistry meters;

    JdbcParkedCharges(JdbcClient jdbc, MeterRegistry meters) {
        this.jdbc = jdbc;
        this.meters = meters;
        // Read from the table when scraped, so it is right after a restart and across instances.
        Gauge.builder("charge.parked", jdbc, db -> db.sql("""
                select count(*) from parked_charge p join charge c on c.id = p.charge_id
                where c.status in ('PENDING', 'PROCESSING')""").query(Long.class).single()).register(meters);
    }

    @Override
    public void park(UUID chargeId, String reason, Instant at) {
        jdbc.sql("""
                insert into parked_charge (charge_id, reason, parked_at)
                select id, ?, ? from charge where id = ? and status in ('PENDING', 'PROCESSING')
                on conflict (charge_id) do update set reason = excluded.reason, parked_at = excluded.parked_at""")
                .params(reason.length() > MAX_REASON ? reason.substring(0, MAX_REASON) : reason,
                        at.atOffset(ZoneOffset.UTC), chargeId)
                .update();
        meters.counter("charge.parked.total").increment();
    }

    @Override
    public List<Parked> list(int limit) {
        return jdbc.sql("""
                select p.charge_id, p.reason, p.parked_at
                from parked_charge p join charge c on c.id = p.charge_id
                where c.status in ('PENDING', 'PROCESSING')
                order by p.parked_at, p.charge_id
                limit ?""")
                .param(limit)
                .query((row, n) -> new Parked(row.getObject("charge_id", UUID.class), row.getString("reason"),
                        row.getObject("parked_at", OffsetDateTime.class).toInstant()))
                .list();
    }

    @Override
    public boolean remove(UUID chargeId) {
        return jdbc.sql("delete from parked_charge where charge_id = ?").param(chargeId).update() == 1;
    }
}
