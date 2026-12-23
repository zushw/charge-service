package io.github.zushw.charge.adapter.messaging;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.zushw.charge.Containers;
import io.github.zushw.charge.TestClients;
import io.github.zushw.charge.application.ChargeService;
import io.github.zushw.charge.domain.Money;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.annotation.DirtiesContext;

@SpringBootTest(properties = "charge.outbox.schedule=true")
@Import(Containers.class)
@DirtiesContext
class OutboxScheduleIT {

    @Autowired
    ChargeService service;

    @Autowired
    JdbcClient jdbc;

    @Test
    void publishesWithoutBeingAsked() throws InterruptedException {
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());
        var charge = service.create(client, "key", Money.of("1", "BRL"), null);

        long deadline = System.nanoTime() + Duration.ofSeconds(30).toNanos();
        while (!published(charge.id()) && System.nanoTime() < deadline) {
            Thread.sleep(200);
        }
        assertThat(published(charge.id())).isTrue();
    }

    private boolean published(UUID charge) {
        return jdbc.sql("select published_at is not null from outbox where charge_id = ?")
                .param(charge)
                .query(Boolean.class)
                .single();
    }
}
