package io.github.zushw.charge.adapter.persistence;

import io.github.zushw.charge.application.ChargeCreated;
import java.util.LinkedHashMap;
import tools.jackson.databind.json.JsonMapper;

/** The message of the {@code charge.created} topic, version 1. Its shape is a contract. */
final class ChargeCreatedJson {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    static String write(ChargeCreated event) {
        var charge = event.charge();
        var message = new LinkedHashMap<String, Object>();
        message.put("eventId", event.eventId().toString());
        message.put("version", 1);
        message.put("chargeId", charge.id().toString());
        message.put("clientId", charge.clientId().toString());
        message.put("amount", charge.money().amount().toPlainString());
        message.put("currency", charge.money().currency().getCurrencyCode());
        message.put("occurredAt", charge.createdAt().toString());
        return JSON.writeValueAsString(message);
    }
}
