package io.github.zushw.charge.domain;

import java.time.Instant;
import java.util.UUID;

public record Charge(
        UUID id, UUID clientId, Money money, String description, ChargeStatus status, Instant createdAt) {

    private static final int MAX_DESCRIPTION = 200;

    /** The charge as its creation answered, whatever happened to it since. */
    public Charge asCreated() {
        return new Charge(id, clientId, money, description, ChargeStatus.PENDING, createdAt);
    }

    public Charge {
        if (description != null) {
            if (description.codePointCount(0, description.length()) > MAX_DESCRIPTION) {
                throw new InvalidChargeException("description has more than " + MAX_DESCRIPTION + " characters");
            }
            // NUL cannot be stored, and half of a surrogate pair would come back as another character.
            if (description.indexOf('\0') >= 0
                    || description.codePoints().anyMatch(c -> Character.getType(c) == Character.SURROGATE)) {
                throw new InvalidChargeException("description has a character that cannot be stored");
            }
        }
    }
}
