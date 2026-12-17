package io.github.zushw.charge.application;

import io.github.zushw.charge.domain.Charge;
import java.util.UUID;

/** The fact that a charge was committed. The id stays the same however often it is sent. */
public record ChargeCreated(UUID eventId, Charge charge) {
}
