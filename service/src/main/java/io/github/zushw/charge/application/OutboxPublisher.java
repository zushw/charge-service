package io.github.zushw.charge.application;

import java.time.Clock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class OutboxPublisher {

    private static final Logger LOG = LoggerFactory.getLogger(OutboxPublisher.class);
    private static final int BATCH = 100;

    private final Outbox outbox;
    private final EventSender sender;
    private final Transactions transactions;
    private final Clock clock;

    public OutboxPublisher(Outbox outbox, EventSender sender, Transactions transactions, Clock clock) {
        this.outbox = outbox;
        this.sender = sender;
        this.transactions = transactions;
        this.clock = clock;
    }

    /**
     * Sends a batch of pending events and returns how many left. An event is marked only after it was
     * accepted, so a crash in between sends it again: delivery is at least once.
     */
    public int publishPending() {
        return transactions.run(() -> {
            int sent = 0;
            for (var event : outbox.lockPending(BATCH)) {
                try {
                    sender.send(event.chargeId(), event.payload(), event.traceparent());
                } catch (RuntimeException e) {
                    LOG.error("event {} of charge {} was not sent; it stays pending",
                            event.eventId(), event.chargeId(), e);
                    outbox.markFailed(event.eventId(), rootCause(e).toString());
                    // The next ones would most likely wait for the same broker.
                    break;
                }
                outbox.markPublished(event.eventId(), clock.instant());
                sent++;
            }
            return sent;
        });
    }

    /** What went wrong underneath says more than the wrapper around it. */
    private static Throwable rootCause(Throwable error) {
        while (error.getCause() != null && error.getCause() != error) {
            error = error.getCause();
        }
        return error;
    }
}
