package io.github.zushw.charge.adapter.messaging;

import io.github.zushw.charge.application.ProcessCharge;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.KafkaHeaders;
import org.springframework.messaging.handler.annotation.Header;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Returning commits the message; throwing has it delivered again. */
@Component
class ChargeCreatedListener {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private static final Logger LOG = LoggerFactory.getLogger(ChargeCreatedListener.class);

    private final ProcessCharge processing;

    ChargeCreatedListener(ProcessCharge processing) {
        this.processing = processing;
    }

    @KafkaListener(topics = KafkaEventSender.TOPIC)
    void on(String payload, @Header(KafkaHeaders.RECEIVED_KEY) String key) {
        try {
            var chargeId = JSON.readTree(payload).required("chargeId").asString();
            processing.process(UUID.fromString(chargeId));
        } catch (RuntimeException e) {
            // The retries themselves are silent; this is what says a charge is stuck, and why.
            LOG.warn("charge {} was not processed; it will be tried again", key, e);
            throw e;
        }
    }
}
