package io.github.zushw.charge.adapter.messaging;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.kafka.autoconfigure.KafkaAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.kafka.core.DefaultKafkaConsumerFactory;

/**
 * A consumer that started when a topic had one partition learns of the others only when it refreshes
 * its picture of the cluster. Given a partition it does not know yet it cannot find the position to
 * read from, gives up after 60 seconds, drops the partition on its side and stays in the group:
 * Kafka still counts it as the owner and nobody reads it (seen on the cluster, 333 charges). The
 * picture has to be refreshed well inside those 60 seconds.
 */
class ConsumerMetadataTest {

    @Test
    void theConsumersRefreshWhatTheyKnowOfTheClusterWellInsideTheTimeTheyWaitForAPosition() {
        new ApplicationContextRunner()
                .withInitializer(new ConfigDataApplicationContextInitializer())
                .withConfiguration(AutoConfigurations.of(KafkaAutoConfiguration.class))
                .withPropertyValues("KAFKA_BOOTSTRAP_SERVERS=localhost:1")
                .run(context -> {
                    var factory = (DefaultKafkaConsumerFactory<?, ?>) context.getBean("kafkaConsumerFactory");
                    var age = factory.getConfigurationProperties().get("metadata.max.age.ms");

                    assertThat(age).isNotNull();
                    assertThat(Long.parseLong(age.toString())).isLessThanOrEqualTo(15_000L);
                });
    }
}
