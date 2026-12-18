package io.github.zushw.charge.adapter.messaging;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.core.KafkaAdmin;

/**
 * Makes sure every topic the service uses exists with at least the partitions it asks for. Spring
 * does this once, at start; with Kafka away then it gives up, and the broker later makes a topic
 * alone, with one partition, the first time something reads or writes it. This asks Spring again.
 */
class TopicsInPlace {

    private static final Logger LOG = LoggerFactory.getLogger(TopicsInPlace.class);

    private final KafkaAdmin kafka;

    TopicsInPlace(KafkaAdmin kafka) {
        this.kafka = kafka;
    }

    /** Returns true when every topic is in place, false when Kafka could not be reached or asked. */
    boolean ensure() {
        try {
            return kafka.initialize();
        } catch (RuntimeException e) {
            LOG.debug("the topics could not be checked yet", e);
            return false;
        }
    }
}
