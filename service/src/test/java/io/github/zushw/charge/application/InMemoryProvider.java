package io.github.zushw.charge.application;

import io.github.zushw.charge.domain.Money;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

class InMemoryProvider implements PaymentProvider {

    final Map<UUID, Answer> taken = new HashMap<>();
    int requestsToCharge;
    boolean declines;
    boolean losesTheNextAnswer;
    boolean unavailable;

    @Override
    public Optional<Answer> find(UUID code) {
        if (unavailable) {
            throw new ProviderUnavailableException(new IllegalStateException("no answer"));
        }
        return Optional.ofNullable(taken.get(code));
    }

    @Override
    public Answer charge(UUID code, Money money) {
        if (unavailable) {
            throw new ProviderUnavailableException(new IllegalStateException("no answer"));
        }
        requestsToCharge++;
        var answer = taken.computeIfAbsent(code,
                c -> new Answer(!declines, "p-" + c, declines ? "insufficient funds" : null));
        if (losesTheNextAnswer) {
            losesTheNextAnswer = false;
            throw new IllegalStateException("no answer");
        }
        return answer;
    }
}
