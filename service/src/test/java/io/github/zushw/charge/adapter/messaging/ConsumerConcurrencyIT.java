package io.github.zushw.charge.adapter.messaging;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.zushw.charge.Containers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.kafka.config.KafkaListenerEndpointRegistry;
import org.springframework.kafka.listener.ConcurrentMessageListenerContainer;

/**
 * One thread reads each partition of a topic. With one thread for three partitions, the load test
 * measured about 500 charges finished a minute against 1500 arriving.
 */
@SpringBootTest
@Import(Containers.class)
class ConsumerConcurrencyIT {

    @Autowired
    KafkaListenerEndpointRegistry registry;

    @Test
    void everyConsumerOfTheChargeTopicsHasOneThreadForEachPartition() {
        var containers = registry.getListenerContainers().stream()
                .filter(c -> c.getContainerProperties().getTopics() != null
                        && java.util.Arrays.stream(c.getContainerProperties().getTopics())
                                .anyMatch(t -> t.startsWith("charge.created")))
                .toList();

        // The main topic, six retry topics and the dead letter topic.
        assertThat(containers).hasSizeGreaterThanOrEqualTo(8);
        assertThat(containers).allSatisfy(c -> assertThat(((ConcurrentMessageListenerContainer<?, ?>) c)
                .getConcurrency()).isEqualTo(3));
    }
}
