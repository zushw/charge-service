package io.github.zushw.charge.adapter.messaging;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.zushw.charge.Containers;
import io.github.zushw.charge.TestClients;
import io.github.zushw.charge.application.ChargeService;
import io.github.zushw.charge.application.ParkedCharges;
import io.github.zushw.charge.application.ProviderHealth;
import io.github.zushw.charge.application.Replays;
import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.Money;
import io.github.zushw.provider.FakeProvider;
import java.io.IOException;
import java.net.ServerSocket;
import java.time.Duration;
import java.util.ArrayList;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** A provider that stays down for longer than a charge may wait for it. */
@SpringBootTest(properties = {"charge.outbox.schedule=true", "spring.kafka.listener.auto-startup=true",
        "charge.retry.waits=200ms,200ms,200ms,200ms,200ms,200ms", "charge.processing.give-up-after=3s"})
@Import(Containers.class)
@DirtiesContext
class GiveUpIT {

    /** Nothing listens here until the provider comes back. */
    private static final int PORT = freePort();

    @DynamicPropertySource
    static void pointToTheFake(DynamicPropertyRegistry settings) {
        settings.add("charge.provider.url", () -> "http://localhost:" + PORT);
    }

    @Autowired
    ChargeService service;

    @Autowired
    ParkedCharges parked;

    @Autowired
    Replays replays;

    @Autowired
    ProviderHealth health;

    @Autowired
    JdbcClient jdbc;

    @Test
    void parksWhatTheProviderHeldUpForTooLongAndChargesItOnceWhenReplayed() throws Exception {
        var ids = new ArrayList<UUID>();
        for (int i = 0; i < 12; i++) {
            var client = TestClients.create(jdbc, UUID.randomUUID().toString());
            ids.add(service.create(client, "key", Money.of("3.00", "BRL"), null).id());
        }
        await(health::isDown);

        await(() -> parked.list(1000).stream().map(ParkedCharges.Parked::chargeId).collect(Collectors.toSet())
                .containsAll(ids));
        assertThat(parked.list(1000)).filteredOn(p -> ids.contains(p.chargeId()))
                .allSatisfy(p -> assertThat(p.reason()).startsWith("GaveUpException"));

        try (var provider = FakeProvider.start(PORT)) {
            await(() -> !health.isDown());
            assertThat(replays.replayAll()).isGreaterThanOrEqualTo(ids.size());
            await(() -> ids.stream().allMatch(id -> status(id) == ChargeStatus.SUCCEEDED));
            assertThat(ids).allSatisfy(id -> assertThat(provider.requestsToCharge(id.toString())).isOne());
        }
    }

    private ChargeStatus status(UUID id) {
        return ChargeStatus.valueOf(jdbc.sql("select status from charge where id = ?").param(id)
                .query(String.class).single());
    }

    private static int freePort() {
        try (var socket = new ServerSocket(0)) {
            return socket.getLocalPort();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static void await(BooleanSupplier condition) {
        long deadline = System.nanoTime() + Duration.ofSeconds(60).toNanos();
        while (!condition.getAsBoolean()) {
            if (System.nanoTime() > deadline) {
                throw new AssertionError("did not happen in time");
            }
            try {
                Thread.sleep(50);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
        }
    }
}
