package io.github.zushw.charge.application;

import java.time.Duration;

/**
 * The announcement of a charge has waited longer than it may, only because the provider has been unavailable: it is
 * given up on and parked, where a person can replay it, instead of being held for as long as the
 * provider stays away.
 */
public class GaveUpException extends RuntimeException {

    /**
     * Carries no cause on purpose: the listener's error handling looks through the causes of a
     * failure, and finding the unavailable provider there would have it retried in place again.
     */
    public GaveUpException(Duration limit) {
        super("the provider stayed unavailable for more than " + limit);
    }
}
