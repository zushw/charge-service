package io.github.zushw.charge;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistrar;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * One real PostgreSQL and one real Kafka for the whole test run. They are not Spring beans, so
 * closing one test context does not stop what the others are using.
 */
@TestConfiguration(proxyBeanMethods = false)
public class Containers {

    public static final KafkaContainer KAFKA = new KafkaContainer("apache/kafka-native:4.1.0");

    private static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:17-alpine");

    static {
        POSTGRES.start();
        KAFKA.start();
    }

    @Bean
    DynamicPropertyRegistrar containerSettings() {
        return settings -> {
            settings.add("spring.datasource.url", POSTGRES::getJdbcUrl);
            settings.add("spring.datasource.username", POSTGRES::getUsername);
            settings.add("spring.datasource.password", POSTGRES::getPassword);
            settings.add("spring.kafka.bootstrap-servers", KAFKA::getBootstrapServers);
        };
    }
}
