package io.github.zushw.charge.adapter.provider;

import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig.SlidingWindowType;
import io.github.zushw.charge.application.PaymentProvider;
import io.github.zushw.charge.application.ProviderHealth;
import io.github.zushw.charge.application.ProviderUnavailableException;
import io.github.zushw.charge.domain.Money;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Stops calling a provider that fails for many charges: at least 5 of the last 10 calls. After the
 * pause 3 calls are let through, and 2 of them have to answer for it to be up again. A decline is
 * an answer. The count is this instance's own.
 */
class GuardedPaymentProvider implements PaymentProvider, ProviderHealth {

    private static final Logger LOG = LoggerFactory.getLogger(GuardedPaymentProvider.class);

    private final PaymentProvider provider;
    private final CircuitBreaker breaker;

    GuardedPaymentProvider(PaymentProvider provider, Duration pause) {
        this.provider = provider;
        this.breaker = CircuitBreaker.of("provider", CircuitBreakerConfig.custom()
                .slidingWindowType(SlidingWindowType.COUNT_BASED)
                .slidingWindowSize(10)
                .minimumNumberOfCalls(10)
                .failureRateThreshold(50)
                .permittedNumberOfCallsInHalfOpenState(3)
                .waitDurationInOpenState(pause)
                // Without this it would wait for a call, and nothing calls while consumption is paused.
                .automaticTransitionFromOpenToHalfOpenEnabled(true)
                .build());
        breaker.getEventPublisher().onStateTransition(event ->
                LOG.warn("calls to the provider: {}", event.getStateTransition()));
    }

    @Override
    public Optional<Answer> find(UUID code) {
        return guarded(() -> provider.find(code));
    }

    @Override
    public Answer charge(UUID code, Money money) {
        return guarded(() -> provider.charge(code, money));
    }

    @Override
    public boolean isDown() {
        return breaker.getState() == CircuitBreaker.State.OPEN;
    }

    @Override
    public void onChange(Consumer<Boolean> down) {
        breaker.getEventPublisher().onStateTransition(event -> {
            var transition = event.getStateTransition();
            boolean before = transition.getFromState() == CircuitBreaker.State.OPEN;
            boolean now = transition.getToState() == CircuitBreaker.State.OPEN;
            // Closing after the trial calls changes nothing for whoever only asks whether to call.
            if (before != now) {
                down.accept(now);
            }
        });
    }

    private <T> T guarded(Supplier<T> call) {
        try {
            return breaker.executeSupplier(call);
        } catch (CallNotPermittedException e) {
            throw new ProviderUnavailableException(e);
        }
    }
}
