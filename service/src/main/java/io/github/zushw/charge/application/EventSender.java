package io.github.zushw.charge.application;

import java.util.UUID;

/** Returns only once the message is safely stored on the other side; throws otherwise. */
public interface EventSender {

    void send(UUID chargeId, String payload);

    /** Sends as part of the trace saved with the event; a sender that does not trace ignores it. */
    default void send(UUID chargeId, String payload, String traceparent) {
        send(chargeId, payload);
    }
}
