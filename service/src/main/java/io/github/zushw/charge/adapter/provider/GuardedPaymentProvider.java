package io.github.zushw.charge.adapter.provider;

import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig.SlidingWindowType;
import io.github.zushw.charge.application.PaymentProvider;
import io.github.zushw.charge.application.ProviderHealth;
import io.github.zushw.charge.application.ProviderUnavailableException;
import io.github.zushw.charge.domain.Money;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.client.HttpClientErrorException;

/**
 * Stops calling a provider that fails for many charges: at least 5 of the last 10 calls. After the
 * pause 3 calls are let through, and 2 of them have to answer for it to be up again. A decline is
 * an answer, and so is a refusal of the request (the 4xx family): the provider is up and the
 * charge is what it dislikes. Only silence, errors of its own and a call to slow down count against
 * it. The count is this instance's own.
 */
class GuardedPaymentProvider implements PaymentProvider, ProviderHealth {

    private static final Logger LOG = LoggerFactory.getLogger(GuardedPaymentProvider.class);

    private final PaymentProvider provider;
    private final CircuitBreaker breaker;
    private final MeterRegistry meters;
    private final Timer duration;

    GuardedPaymentProvider(PaymentProvider provider, Duration pause, MeterRegistry meters) {
        this.provider = provider;
        this.meters = meters;
        this.duration = Timer.builder("charge.provider.duration").publishPercentileHistogram().register(meters);
        this.breaker = CircuitBreaker.of("provider", CircuitBreakerConfig.custom()
                .slidingWindowType(SlidingWindowType.COUNT_BASED)
                .slidingWindowSize(10)
                .minimumNumberOfCalls(10)
                .failureRateThreshold(50)
                .permittedNumberOfCallsInHalfOpenState(3)
                .recordException(GuardedPaymentProvider::isTheProvidersFault)
                .waitDurationInOpenState(pause)
                // Without this it would wait for a call, and nothing calls while consumption is paused.
                .automaticTransitionFromOpenToHalfOpenEnabled(true)
                .build());
        Gauge.builder("charge.provider.down", this, guard -> guard.isDown() ? 1 : 0).register(meters);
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

    private <T> T guarded(Supplier<T> call) {
        try {
            return breaker.executeSupplier(() -> timed(call));
        } catch (CallNotPermittedException e) {
            meters.counter("charge.provider.calls", "outcome", "skipped").increment();
            throw new ProviderUnavailableException(e);
        } catch (RuntimeException e) {
            // The failure that trips the count, or a failed trial call, is the provider's and not
            // the charge's: it must not spend one of the charge's attempts.
            if (isTheProvidersFault(e) && breaker.getState() != CircuitBreaker.State.CLOSED) {
                throw new ProviderUnavailableException(e);
            }
            throw e;
        }
    }

    /** A refusal of the request says the provider is there; 408 and 429 say it is not coping. */
    private static boolean isTheProvidersFault(Throwable failure) {
        if (failure instanceof HttpClientErrorException refusal) {
            int status = refusal.getStatusCode().value();
            return status == 408 || status == 429;
        }
        return true;
    }

    /** Times the call and counts what came of it: answered, declined, refused, or failed. */
    private <T> T timed(Supplier<T> call) {
        var sample = Timer.start(meters);
        String outcome = "failed";
        try {
            T result = call.get();
            outcome = result instanceof Answer answer && !answer.approved() ? "declined" : "answered";
            return result;
        } catch (RuntimeException e) {
            outcome = isTheProvidersFault(e) ? "failed" : "refused";
            throw e;
        } finally {
            sample.stop(duration);
            meters.counter("charge.provider.calls", "outcome", outcome).increment();
        }
    }
}
