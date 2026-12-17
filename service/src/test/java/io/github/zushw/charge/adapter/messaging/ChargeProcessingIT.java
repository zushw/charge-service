package io.github.zushw.charge.adapter.messaging;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.zushw.charge.Containers;
import io.github.zushw.charge.TestClients;
import io.github.zushw.charge.application.ChargeService;
import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.Money;
import io.github.zushw.provider.FakeProvider;
import io.github.zushw.provider.Fault;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.admin.OffsetSpec;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** From a created charge to its final status, through the outbox, Kafka and the fake provider. */
@SpringBootTest(properties = {"charge.outbox.schedule=true", "spring.kafka.listener.auto-startup=true"})
@Import(Containers.class)
@DirtiesContext
@ExtendWith(OutputCaptureExtension.class)
class ChargeProcessingIT {

    private static FakeProvider provider = start(0);
    private static final int PORT = provider.port();

    @DynamicPropertySource
    static void pointToTheFake(DynamicPropertyRegistry settings) {
        settings.add("charge.provider.url", () -> "http://localhost:" + PORT);
    }

    @AfterAll
    static void stop() {
        provider.close();
    }

    @Autowired
    ChargeService service;

    @Autowired
    KafkaTemplate<Object, Object> kafka;

    @Autowired
    JdbcClient jdbc;

    /** A forced fault hits the next request, so nothing older may still be on its way. */
    @BeforeEach
    void waitForEarlierChargesToBeDone() {
        await(this::nothingIsInFlight);
    }

    @Test
    void chargesACreatedCharge() {
        var id = create();

        await(() -> status(id) == ChargeStatus.SUCCEEDED);
        assertThat(provider.requestsToCharge(id.toString())).isOne();
    }

    @Test
    void recordsADecline() {
        provider.failNext(Fault.DECLINE);

        var id = create();

        await(() -> status(id) == ChargeStatus.FAILED);
    }

    @Test
    void chargesOnceWhenTheSameMessageArrivesTwice() {
        var id = create();
        await(() -> status(id) == ChargeStatus.SUCCEEDED);
        var payload = jdbc.sql("select payload from outbox where charge_id = ?").param(id)
                .query(String.class).single();

        kafka.send(KafkaEventSender.TOPIC, id.toString(), payload);
        await(this::nothingIsInFlight);

        assertThat(provider.requestsToCharge(id.toString())).isOne();
        assertThat(status(id)).isEqualTo(ChargeStatus.SUCCEEDED);
    }

    @Test
    void chargesOnceWhenTheAnswerIsLost(CapturedOutput output) {
        provider.failNext(Fault.LOST_ANSWER);

        var id = create();

        await(() -> status(id) == ChargeStatus.SUCCEEDED);
        assertThat(provider.requestsToCharge(id.toString())).isOne();
        assertThat(output).contains("charge " + id + " was not processed; it will be tried again");
    }

    @Test
    void waitsForAProviderThatIsDownAndThenCharges() {
        provider.close();
        UUID id;
        try {
            id = create();
            var waiting = id;
            await(() -> status(waiting) == ChargeStatus.PROCESSING);
        } finally {
            provider = start(PORT);
        }

        var charged = id;
        await(() -> status(charged) == ChargeStatus.SUCCEEDED);
        assertThat(provider.requestsToCharge(charged.toString())).isOne();
    }

    private UUID create() {
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());
        return service.create(client, "key", Money.of("10.50", "BRL"), null).id();
    }

    private ChargeStatus status(UUID id) {
        return ChargeStatus.valueOf(jdbc.sql("select status from charge where id = ?").param(id)
                .query(String.class).single());
    }

    /** Every event was sent, and the consumer has moved past every message. */
    private boolean nothingIsInFlight() {
        if (jdbc.sql("select count(*) from outbox where published_at is null").query(Long.class).single() > 0) {
            return false;
        }
        try (var admin = Admin.create(Map.<String, Object>of("bootstrap.servers",
                Containers.KAFKA.getBootstrapServers()))) {
            // The retry topics are read by the same group as the first one.
            var names = admin.listTopics().names().get().stream()
                    .filter(name -> name.startsWith(KafkaEventSender.TOPIC)).toList();
            var read = admin.listConsumerGroupOffsets("charge-service").partitionsToOffsetAndMetadata().get();
            for (var topic : admin.describeTopics(names).allTopicNames().get().values()) {
                for (var partition : topic.partitions()) {
                    var at = new org.apache.kafka.common.TopicPartition(topic.name(), partition.partition());
                    long end = admin.listOffsets(Map.of(at, OffsetSpec.latest())).partitionResult(at).get().offset();
                    var done = read.get(at);
                    if (end > 0 && (done == null || done.offset() < end)) {
                        return false;
                    }
                }
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static void await(BooleanSupplier condition) {
        long deadline = System.nanoTime() + Duration.ofSeconds(60).toNanos();
        while (!condition.getAsBoolean()) {
            if (System.nanoTime() > deadline) {
                throw new AssertionError("did not happen within a minute");
            }
            try {
                Thread.sleep(200);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
        }
    }

    private static FakeProvider start(int port) {
        try {
            return FakeProvider.start(port);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
