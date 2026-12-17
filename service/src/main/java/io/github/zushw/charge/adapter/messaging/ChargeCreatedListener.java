package io.github.zushw.charge.adapter.messaging;

import io.github.zushw.charge.application.ProcessCharge;
import java.util.UUID;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Returning commits the message; throwing has it delivered again. */
@Component
class ChargeCreatedListener {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final ProcessCharge processing;

    ChargeCreatedListener(ProcessCharge processing) {
        this.processing = processing;
    }

    @KafkaListener(topics = KafkaEventSender.TOPIC)
    void on(String payload) {
        var chargeId = JSON.readTree(payload).required("chargeId").asString();
        processing.process(UUID.fromString(chargeId));
    }
}
