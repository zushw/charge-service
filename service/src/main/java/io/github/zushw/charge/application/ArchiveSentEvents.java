package io.github.zushw.charge.application;

import java.time.Clock;
import java.time.Duration;

/**
 * Keeps the outbox small: an event sent more than {@code keep} ago moves to the archive, where it can
 * still be looked up. One still waiting to be sent stays, however old it is.
 */
public class ArchiveSentEvents {

    private static final int MOST_AT_ONCE = 1000;

    private final Outbox outbox;
    private final Clock clock;
    private final Duration keep;

    public ArchiveSentEvents(Outbox outbox, Clock clock, Duration keep) {
        this.outbox = outbox;
        this.clock = clock;
        this.keep = keep;
    }

    /** How many were moved. */
    public int archive() {
        return outbox.archivePublished(clock.instant().minus(keep), MOST_AT_ONCE);
    }
}
