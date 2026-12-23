package io.github.zushw.charge;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.zushw.charge.application.ChargeService;
import io.github.zushw.charge.domain.Money;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Duration;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

/** The numbers the alerts read are refreshed by themselves: nothing here asks for a refresh. */
@SpringBootTest(properties = {"charge.metrics.refresh=200ms", "charge.outbox.schedule=false"})
@Import(Containers.class)
class ScheduledReadingsIT {

    @Autowired
    MeterRegistry meters;

    @Autowired
    ChargeService service;

    @Autowired
    JdbcClient jdbc;

    @Test
    void readsTheDatabaseNumbersAndTheQueuePositionOnItsOwn() throws InterruptedException {
        await(() -> !Double.isNaN(pending()));
        double before = pending();
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());

        service.create(client, "key-" + UUID.randomUUID(), Money.of("5.00", "BRL"), null);

        await(() -> pending() > before);
        await(() -> meters.find("charge.queue.waiting").gauge() != null);
    }

    private double pending() {
        return meters.get("charge.outbox.pending").gauge().value();
    }

    private static void await(BooleanSupplier condition) throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(30).toNanos();
        while (!condition.getAsBoolean() && System.nanoTime() < deadline) {
            Thread.sleep(100);
        }
        assertThat(condition.getAsBoolean()).isTrue();
    }
}
