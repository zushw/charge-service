package io.github.zushw.charge.application;

import io.github.zushw.charge.domain.Money;
import java.util.Optional;
import java.util.UUID;

/**
 * Who actually takes the money. It takes it at most once per code. A call that throws says nothing
 * about whether the money was taken: ask with {@link #find}.
 */
public interface PaymentProvider {

    Optional<Answer> find(UUID code);

    Answer charge(UUID code, Money money);

    record Answer(boolean approved, String reference, String declineReason) {
    }
}
