package io.github.zushw.charge.adapter.messaging;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.kafka.autoconfigure.KafkaConnectionDetails;

class KafkaSettingsCheckTest {

    private final KafkaSettingsCheck check = new KafkaSettingsCheck();

    @Test
    void namesTheVariableThatIsMissing() {
        assertThatThrownBy(() -> check.postProcessAfterInitialization(details("${KAFKA_BOOTSTRAP_SERVERS}"), "kafka"))
                .hasMessage("environment variable KAFKA_BOOTSTRAP_SERVERS is not set");
    }

    @Test
    void acceptsAServerList() {
        assertThatCode(() -> check.postProcessAfterInitialization(details("localhost:9092"), "kafka"))
                .doesNotThrowAnyException();
    }

    private static KafkaConnectionDetails details(String server) {
        return new KafkaConnectionDetails() {
            @Override
            public List<String> getBootstrapServers() {
                return List.of(server);
            }
        };
    }
}
