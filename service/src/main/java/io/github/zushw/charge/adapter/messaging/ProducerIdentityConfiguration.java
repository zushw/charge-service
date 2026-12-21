package io.github.zushw.charge.adapter.messaging;

import io.micrometer.core.instrument.MeterRegistry;
import java.time.Instant;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.core.ProducerFactory;
import org.springframework.kafka.support.ProducerListener;

@Configuration(proxyBeanMethods = false)
class ProducerIdentityConfiguration {

    @Bean
    ProducerListener<Object, Object> producerIdentityGuard(ProducerFactory<Object, Object> producers,
            MeterRegistry meters) {
        return new ProducerIdentityGuard(producers, meters, Instant::now);
    }
}
