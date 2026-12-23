package io.github.zushw.charge.adapter.messaging;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.zushw.charge.Containers;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.admin.NewTopic;
import org.junit.jupiter.api.Test;
import org.springframework.context.support.GenericApplicationContext;
import org.springframework.kafka.core.KafkaAdmin;

/** What Kafka made of a topic while the service was not there to say how it should be made. */
class TopicsInPlaceIT {

    private static final Map<String, Object> BROKER = Map.of("bootstrap.servers",
            Containers.KAFKA.getBootstrapServers());

    @Test
    void addsThePartitionsOfATopicTheBrokerMadeAloneAndCreatesTheMissingOne() throws Exception {
        var made = "made-alone-" + UUID.randomUUID();
        var missing = "missing-" + UUID.randomUUID();
        try (var admin = Admin.create(BROKER)) {
            admin.createTopics(List.of(new NewTopic(made, 1, (short) 1))).all().get();
            var wanted = List.of(new NewTopic(made, 3, (short) 1), new NewTopic(missing, 3, (short) 1));

            assertThat(new TopicsInPlace(adminFor(BROKER, wanted)).ensure()).isTrue();

            // The broker shows new partitions a moment after it accepted them.
            long deadline = System.nanoTime() + Duration.ofSeconds(10).toNanos();
            Map<String, org.apache.kafka.clients.admin.TopicDescription> found;
            do {
                found = admin.describeTopics(List.of(made, missing)).allTopicNames().get();
                if (found.get(made).partitions().size() == 3 && found.get(missing).partitions().size() == 3) {
                    break;
                }
                Thread.sleep(100);
            } while (System.nanoTime() < deadline);
            assertThat(found.get(made).partitions()).hasSize(3);
            assertThat(found.get(missing).partitions()).hasSize(3);
        }
    }

    @Test
    void saysSoWhenKafkaCannotBeReachedInsteadOfFailing() {
        var away = Map.<String, Object>of("bootstrap.servers", "localhost:1", "request.timeout.ms", 1000,
                "default.api.timeout.ms", 1500);

        var done = new TopicsInPlace(adminFor(away, List.of(new NewTopic("any", 3, (short) 1)))).ensure();

        assertThat(done).isFalse();
    }

    private static KafkaAdmin adminFor(Map<String, Object> broker, List<NewTopic> wanted) {
        var context = new GenericApplicationContext();
        wanted.forEach(topic -> context.registerBean(topic.name(), NewTopic.class, () -> topic));
        context.refresh();
        var admin = new KafkaAdmin(broker);
        admin.setApplicationContext(context);
        return admin;
    }
}
