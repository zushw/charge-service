package io.github.zushw.charge.adapter.messaging;

import io.github.zushw.charge.application.GaveUpException;
import io.github.zushw.charge.application.ParkedCharges;
import io.github.zushw.charge.application.ProcessCharge;
import io.github.zushw.charge.application.ProviderUnavailableException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.KafkaHeaders;
import org.springframework.messaging.handler.annotation.Header;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Returning commits the message; throwing sends it to the next retry topic. */
@Component
class ChargeCreatedListener {

    private static final Logger LOG = LoggerFactory.getLogger(ChargeCreatedListener.class);
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final ProcessCharge processing;
    private final ParkedCharges parked;

    ChargeCreatedListener(ProcessCharge processing, ParkedCharges parked) {
        this.processing = processing;
        this.parked = parked;
    }

    @KafkaListener(topics = KafkaEventSender.TOPIC)
    void on(String payload, @Header(name = KafkaHeaders.RECEIVED_KEY, required = false) String key,
            @Header(KafkaHeaders.RECEIVED_TIMESTAMP) long arrivedAt) {
        var chargeId = chargeId(payload);
        try {
            processing.process(chargeId, Instant.ofEpochMilli(arrivedAt));
        } catch (ProviderUnavailableException | GaveUpException e) {
            // No line for each one: the change to down is what gets logged, and giving up, below.
            throw e;
        } catch (RuntimeException e) {
            // The retries themselves are silent; this is what says a charge is waiting, and why.
            LOG.warn("charge {} was not processed; it will be tried again or parked", chargeId, e);
            throw e;
        }
    }

    /** The end of the dead letter topic: nothing tries this message again by itself. */
    void giveUp(ConsumerRecord<Object, String> message) {
        UUID chargeId;
        try {
            chargeId = chargeId(message.value());
        } catch (UnreadableMessageException e) {
            LOG.error("a message cannot be read and stays in the dead letter topic: partition {}, offset {}",
                    message.partition(), message.offset(), e);
            return;
        }
        var cause = header(message, KafkaHeaders.EXCEPTION_CAUSE_FQCN);
        var reason = cause.substring(cause.lastIndexOf('.') + 1) + ": "
                + header(message, KafkaHeaders.EXCEPTION_MESSAGE);
        try {
            parked.park(chargeId, reason, Clock.systemUTC().instant());
        } catch (RuntimeException e) {
            LOG.error("charge {} could not be recorded as parked; trying again", chargeId, e);
            throw new ParkingFailedException(e);
        }
        LOG.error("charge {} was given up on and is parked: {}", chargeId, reason);
    }

    private static UUID chargeId(String payload) {
        try {
            return UUID.fromString(JSON.readTree(payload).required("chargeId").asString());
        } catch (RuntimeException e) {
            throw new UnreadableMessageException(e);
        }
    }

    private static String header(ConsumerRecord<?, ?> message, String name) {
        var header = message.headers().lastHeader(name);
        return header == null ? "unknown" : new String(header.value(), StandardCharsets.UTF_8);
    }
}
