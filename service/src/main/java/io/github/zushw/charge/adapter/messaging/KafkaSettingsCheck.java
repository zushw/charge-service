package io.github.zushw.charge.adapter.messaging;

import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.kafka.autoconfigure.KafkaConnectionDetails;
import org.springframework.stereotype.Component;

/** Spring leaves an unset variable as the literal placeholder; this stops the start and names it. */
@Component
class KafkaSettingsCheck implements BeanPostProcessor {

    @Override
    public Object postProcessAfterInitialization(Object bean, String beanName) {
        if (bean instanceof KafkaConnectionDetails details
                && details.getBootstrapServers().stream().anyMatch(server -> server.startsWith("${"))) {
            throw new IllegalStateException("environment variable KAFKA_BOOTSTRAP_SERVERS is not set");
        }
        return bean;
    }
}
