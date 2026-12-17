package io.github.zushw.charge.adapter.provider;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.zushw.charge.application.PaymentProvider;
import io.github.zushw.charge.application.ProviderUnavailableException;
import io.github.zushw.charge.domain.Money;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class GuardedPaymentProviderTest {

    private static final Duration PAUSE = Duration.ofMillis(200);

    private boolean failing;
    private int calls;
    private final GuardedPaymentProvider guarded = new GuardedPaymentProvider(new PaymentProvider() {
        @Override
        public Optional<Answer> find(UUID code) {
            calls++;
            if (failing) {
                throw new IllegalStateException("no answer");
            }
            return Optional.empty();
        }

        @Override
        public Answer charge(UUID code, Money money) {
            find(code);
            return new Answer(false, "p", "insufficient funds");
        }
    }, PAUSE);

    @Test
    void staysUpWithFewerThanFiveFailuresInTen() {
        succeed(6);
        fail(4);

        assertThat(guarded.isDown()).isFalse();
    }

    @Test
    void takesTheProviderAsDownWhenHalfOfTheLastTenCallsFailed() {
        succeed(5);
        fail(5);

        assertThat(guarded.isDown()).isTrue();
        assertThatThrownBy(() -> guarded.find(UUID.randomUUID())).isInstanceOf(ProviderUnavailableException.class);
        assertThatThrownBy(() -> guarded.charge(UUID.randomUUID(), Money.of("1", "BRL")))
                .isInstanceOf(ProviderUnavailableException.class);
        assertThat(calls).isEqualTo(10);
    }

    @Test
    void countsADeclineAsAnAnswer() {
        for (int i = 0; i < 20; i++) {
            guarded.charge(UUID.randomUUID(), Money.of("1", "BRL"));
        }

        assertThat(guarded.isDown()).isFalse();
    }

    @Test
    void triesAgainAfterThePauseAndResumesWhenTheProviderAnswers() throws InterruptedException {
        fail(10);
        Thread.sleep(PAUSE.multipliedBy(3));
        assertThat(guarded.isDown()).isFalse();

        succeed(3);
        // Up again: a failure is the charge's once more.
        fail(1);
    }

    @Test
    void goesDownAgainWhenTheTrialCallsFail() throws InterruptedException {
        fail(10);
        Thread.sleep(PAUSE.multipliedBy(3));

        fail(3);

        assertThat(guarded.isDown()).isTrue();
    }

    @Test
    void blamesTheProviderAndNotTheChargeFromTheFailureThatTripsIt() {
        succeed(5);
        fail(4);

        assertThatThrownBy(() -> guarded.find(UUID.randomUUID())).isInstanceOf(ProviderUnavailableException.class);
    }

    private void succeed(int times) {
        failing = false;
        for (int i = 0; i < times; i++) {
            guarded.find(UUID.randomUUID());
        }
    }

    private void fail(int times) {
        failing = true;
        for (int i = 0; i < times; i++) {
            assertThatThrownBy(() -> guarded.find(UUID.randomUUID())).isInstanceOf(RuntimeException.class);
        }
    }
}
