package io.github.zushw.charge.adapter.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.LongSupplier;
import org.junit.jupiter.api.Test;

class DatabaseNumbersTest {

    private final SimpleMeterRegistry meters = new SimpleMeterRegistry();
    private final AtomicInteger queries = new AtomicInteger();
    private final AtomicReference<RuntimeException> failure = new AtomicReference<>();
    private long pending = 7;

    private final LongSupplier countPending = () -> {
        queries.incrementAndGet();
        if (failure.get() != null) {
            throw failure.get();
        }
        return pending;
    };
    private final DatabaseNumbers numbers = new DatabaseNumbers(meters, countPending, () -> 2);

    @Test
    void readingANumberNeverAsksTheDatabase() {
        numbers.refresh();
        int asked = queries.get();

        assertThat(value("charge.outbox.pending")).isEqualTo(7);
        assertThat(value("charge.outbox.pending")).isEqualTo(7);
        assertThat(value("charge.parked")).isEqualTo(2);
        assertThat(queries.get()).isEqualTo(asked);
    }

    @Test
    void aFailedReadShowsNoNumberUntilTheNextOneThatWorks() {
        numbers.refresh();
        failure.set(new IllegalStateException("the database is away"));
        numbers.refresh();

        assertThat(value("charge.outbox.pending")).isNaN();
        assertThat(value("charge.parked")).isEqualTo(2);

        failure.set(null);
        pending = 9;
        numbers.refresh();
        assertThat(value("charge.outbox.pending")).isEqualTo(9);
    }

    @Test
    void showsNoNumberBeforeTheFirstRead() {
        assertThat(value("charge.outbox.pending")).isNaN();
        assertThat(queries.get()).isZero();
    }

    private double value(String name) {
        return meters.get(name).gauge().value();
    }
}
