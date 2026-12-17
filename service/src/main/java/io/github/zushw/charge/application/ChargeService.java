package io.github.zushw.charge.application;

import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.InvalidChargeException;
import io.github.zushw.charge.domain.Money;
import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.UUID;

public class ChargeService {

    private static final int MAX_KEY = 255;

    private final Charges charges;
    private final Clock clock;

    public ChargeService(Charges charges, Clock clock) {
        this.charges = charges;
        this.clock = clock;
    }

    /** Creates a charge, or returns the one this client already created with the same key. */
    public Charge create(UUID clientId, String idempotencyKey, Money money, String description) {
        requireKey(idempotencyKey);
        var charge = new Charge(UUID.randomUUID(), clientId, money, description, ChargeStatus.PENDING,
                clock.instant().truncatedTo(ChronoUnit.MICROS));
        String requestHash = fingerprint(money, description);

        var existing = charges.findByIdempotencyKey(clientId, idempotencyKey);
        if (existing.isPresent()) {
            if (!existing.get().requestHash().equals(requestHash)) {
                throw new IdempotencyKeyReusedException();
            }
            return existing.get().charge();
        }
        charges.insert(charge, idempotencyKey, requestHash);
        return charge;
    }

    public Optional<Charge> find(UUID clientId, UUID id) {
        return charges.findById(clientId, id);
    }

    private static void requireKey(String key) {
        if (key == null || key.isBlank() || key.length() > MAX_KEY || key.indexOf('\0') >= 0) {
            throw new InvalidChargeException("Idempotency-Key header with 1 to " + MAX_KEY + " characters is required");
        }
    }

    /** Compares requests by value. The description comes last, so no two requests can collide. */
    private static String fingerprint(Money money, String description) {
        return Sha256.hex(money.amount().toPlainString() + '\n' + money.currency().getCurrencyCode() + '\n'
                + (description == null ? "-" : "+" + description));
    }
}
