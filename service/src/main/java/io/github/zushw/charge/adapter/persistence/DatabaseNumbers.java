package io.github.zushw.charge.adapter.persistence;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Duration;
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
 * which is when the other numbers matter most. A read that failed shows as NaN, and so does a number
 * not read for a minute (a query that hangs, or the scheduler's one thread held elsewhere), never the
 * last value that worked. Read from the tables, so they are right after a restart and across instances.
 */
@Component
public class DatabaseNumbers {

    private static final Logger LOG = LoggerFactory.getLogger(DatabaseNumbers.class);

    private static final long STALE_AFTER = Duration.ofMinutes(1).toNanos();

    private final LongSupplier nanos;
    private final Number pendingEvents;
    private final Number parkedCharges;

    @Autowired
    DatabaseNumbers(MeterRegistry meters, JdbcClient jdbc) {
        this(meters,
                () -> jdbc.sql("select count(*) from outbox where published_at is null").query(Long.class).single(),
                () -> jdbc.sql("""
                        select count(*) from parked_charge p join charge c on c.id = p.charge_id
                        where c.status in ('PENDING', 'PROCESSING')""").query(Long.class).single(),
                System::nanoTime);
    }

    DatabaseNumbers(MeterRegistry meters, LongSupplier pendingEvents, LongSupplier parkedCharges, LongSupplier nanos) {
        this.nanos = nanos;
        this.pendingEvents = new Number(pendingEvents);
        this.parkedCharges = new Number(parkedCharges);
        Gauge.builder("charge.outbox.pending", this.pendingEvents, Number::value).register(meters);
        Gauge.builder("charge.parked", this.parkedCharges, Number::value).register(meters);
    }

    @Scheduled(fixedDelayString = "${charge.metrics.refresh:10s}")
    public void refresh() {
        pendingEvents.read();
        parkedCharges.read();
    }

    private final class Number {

        private final LongSupplier query;
        private volatile double last = Double.NaN;
        private volatile long readAt;

        Number(LongSupplier query) {
            this.query = query;
        }

        double value() {
            return nanos.getAsLong() - readAt > STALE_AFTER ? Double.NaN : last;
        }

        void read() {
            try {
                last = query.getAsLong();
                readAt = nanos.getAsLong();
            } catch (RuntimeException e) {
                last = Double.NaN;
                LOG.debug("a number could not be read from the database", e);
            }
        }
    }
}
