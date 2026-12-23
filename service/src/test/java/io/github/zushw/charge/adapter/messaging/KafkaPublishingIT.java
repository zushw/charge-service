package io.github.zushw.charge.adapter.messaging;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.zushw.charge.Containers;
import io.github.zushw.charge.TestClients;
import io.github.zushw.charge.application.ChargeService;
import io.github.zushw.charge.application.OutboxPublisher;
import io.github.zushw.charge.domain.Money;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaAdmin;
import org.springframework.kafka.core.KafkaTemplate;

@SpringBootTest
@Import(Containers.class)
class KafkaPublishingIT {

    @Autowired
    ChargeService service;

    @Autowired
    OutboxPublisher publisher;

    @Autowired
    KafkaTemplate<Object, Object> template;

    @Autowired
    KafkaAdmin admin;

    @Autowired
    JdbcClient jdbc;

    @BeforeEach
    void forgetWhatOtherTestsLeftPending() {
        jdbc.sql("update outbox set published_at = now() where published_at is null").update();
    }

    @Test
    void putsACommittedChargeOnItsTopicUnderItsId() {
        var charge = create();

        assertThat(publisher.publishPending()).isOne();

        assertThat(messagesOf(charge)).singleElement().satisfies(record ->
                assertThat(record.value()).contains("\"chargeId\":\"" + charge + "\"", "\"amount\":\"10.50\""));
        assertThat(pending()).isZero();
    }

    @Test
    void keepsTheEventWhileKafkaIsAwayAndSendsItAfterwards() {
        var kafka = Containers.KAFKA;
        var docker = kafka.getDockerClient();
        UUID charge;
        docker.pauseContainerCmd(kafka.getContainerId()).exec();
        try {
            charge = create();
            assertThat(publisher.publishPending()).isZero();
            assertThat(pending()).isOne();
            assertThat(jdbc.sql("select attempts from outbox where charge_id = ?").param(charge)
                    .query(Integer.class).single()).isOne();
        } finally {
            docker.unpauseContainerCmd(kafka.getContainerId()).exec();
        }

        assertThat(publisher.publishPending()).isOne();
        assertThat(messagesOf(charge)).isNotEmpty();
    }

    /** Kafka may be away when the service starts, and would then create the topic on its own terms. */
    @Test
    void createsTheTopicAsDeclaredBeforeTheFirstSend() throws Exception {
        try (var client = Admin.create(Map.<String, Object>of("bootstrap.servers", Containers.KAFKA.getBootstrapServers()))) {
            client.deleteTopics(List.of("charge.created")).all().get();
            while (client.listTopics().names().get().contains("charge.created")) {
                Thread.sleep(100);
            }

            new KafkaEventSender(template, admin).send(UUID.randomUUID(), "{\"chargeId\":\"" + UUID.randomUUID() + "\"}");

            var topic = client.describeTopics(List.of("charge.created")).allTopicNames().get().get("charge.created");
            assertThat(topic.partitions()).hasSize(3);
        }
    }

    private UUID create() {
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());
        return service.create(client, "key", Money.of("10.50", "BRL"), null).id();
    }

    private long pending() {
        return jdbc.sql("select count(*) from outbox where published_at is null").query(Long.class).single();
    }

    private List<ConsumerRecord<String, String>> messagesOf(UUID charge) {
        Map<String, Object> settings = Map.of(
                "bootstrap.servers", Containers.KAFKA.getBootstrapServers(),
                "group.id", UUID.randomUUID().toString(),
                "auto.offset.reset", "earliest");
        var found = new ArrayList<ConsumerRecord<String, String>>();
        try (var consumer = new KafkaConsumer<>(settings, new StringDeserializer(), new StringDeserializer())) {
            consumer.subscribe(List.of("charge.created"));
            long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
            while (found.isEmpty() && System.nanoTime() < deadline) {
                consumer.poll(Duration.ofMillis(500)).forEach(record -> {
                    if (record.key().equals(charge.toString())) {
                        found.add(record);
                    }
                });
            }
        }
        return found;
    }
}
