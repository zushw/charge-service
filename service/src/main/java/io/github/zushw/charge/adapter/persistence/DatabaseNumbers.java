package io.github.zushw.charge.adapter.persistence;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.function.LongSupplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * The two numbers that live in the database. They are read in the background and served from memory:
 * read while Prometheus waits, they held the whole numbers page for as long as the database was away,
 * which is when the other numbers matter most. A read that failed shows as NaN, not as the last value
 * that worked. Read from the tables, so they are right after a restart and across instances.
 */
@Component
public class DatabaseNumbers {

    private static final Logger LOG = LoggerFactory.getLogger(DatabaseNumbers.class);

    private final Number pendingEvents;
    private final Number parkedCharges;

    @Autowired
    DatabaseNumbers(MeterRegistry meters, JdbcClient jdbc) {
        this(meters,
                () -> jdbc.sql("select count(*) from outbox where published_at is null").query(Long.class).single(),
                () -> jdbc.sql("""
                        select count(*) from parked_charge p join charge c on c.id = p.charge_id
                        where c.status in ('PENDING', 'PROCESSING')""").query(Long.class).single());
    }

    DatabaseNumbers(MeterRegistry meters, LongSupplier pendingEvents, LongSupplier parkedCharges) {
        this.pendingEvents = new Number(pendingEvents);
        this.parkedCharges = new Number(parkedCharges);
        Gauge.builder("charge.outbox.pending", this.pendingEvents, number -> number.last).register(meters);
        Gauge.builder("charge.parked", this.parkedCharges, number -> number.last).register(meters);
    }

    @Scheduled(fixedDelayString = "${charge.metrics.refresh:10s}")
    public void refresh() {
        pendingEvents.read();
        parkedCharges.read();
    }

    private static final class Number {

        private final LongSupplier query;
        private volatile double last = Double.NaN;

        Number(LongSupplier query) {
            this.query = query;
        }

        void read() {
            try {
                last = query.getAsLong();
            } catch (RuntimeException e) {
                last = Double.NaN;
                LOG.debug("a number could not be read from the database", e);
            }
        }
    }
}
