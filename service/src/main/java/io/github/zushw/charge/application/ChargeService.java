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
    private final Outbox outbox;
    private final Transactions transactions;
    private final Clock clock;

    public ChargeService(Charges charges, Outbox outbox, Transactions transactions, Clock clock) {
        this.charges = charges;
        this.outbox = outbox;
        this.transactions = transactions;
        this.clock = clock;
    }

    /** Creates a charge, or returns the one this client already created with the same key. */
    public Charge create(UUID clientId, String idempotencyKey, Money money, String description) {
        requireKey(idempotencyKey);
        var charge = new Charge(UUID.randomUUID(), clientId, money, description, ChargeStatus.PENDING,
                clock.instant().truncatedTo(ChronoUnit.MICROS));
        String requestHash = fingerprint(money, description);

        return replay(clientId, idempotencyKey, requestHash).orElseGet(() -> transactions.run(() -> {
            if (!charges.tryLock(clientId, idempotencyKey)) {
                throw new RequestInProgressException();
            }
            // Looked up again: the holder of the lock may have committed since the first look.
            return replay(clientId, idempotencyKey, requestHash).orElseGet(() -> {
                charges.insert(charge, idempotencyKey, requestHash);
                outbox.add(new ChargeCreated(UUID.randomUUID(), charge));
                return charge;
            });
        }));
    }

    public Optional<Charge> find(UUID clientId, UUID id) {
        return charges.findById(clientId, id);
    }

    private Optional<Charge> replay(UUID clientId, String idempotencyKey, String requestHash) {
        return charges.findByIdempotencyKey(clientId, idempotencyKey).map(existing -> {
            if (!existing.requestHash().equals(requestHash)) {
                throw new IdempotencyKeyReusedException();
            }
            return existing.charge().asCreated();
        });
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
