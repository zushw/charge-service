package io.github.zushw.charge.adapter.provider;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.zushw.charge.application.PaymentProvider;
import io.github.zushw.charge.application.ProviderUnavailableException;
import io.github.zushw.charge.domain.Money;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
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
    private final List<Boolean> changes = new ArrayList<>();

    @Test
    void staysUpWithFewerThanFiveFailuresInTen() {
        succeed(6);
        fail(4);

        assertThat(guarded.isDown()).isFalse();
    }

    @Test
    void takesTheProviderAsDownWhenHalfOfTheLastTenCallsFailed() {
        guarded.onChange(changes::add);
        succeed(5);
        fail(5);

        assertThat(guarded.isDown()).isTrue();
        assertThat(changes).containsExactly(true);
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
        guarded.onChange(changes::add);
        fail(10);
        Thread.sleep(PAUSE.multipliedBy(3));
        assertThat(guarded.isDown()).isFalse();

        succeed(3);

        assertThat(changes).containsExactly(true, false);
    }

    @Test
    void goesDownAgainWhenTheTrialCallsFail() throws InterruptedException {
        guarded.onChange(changes::add);
        fail(10);
        Thread.sleep(PAUSE.multipliedBy(3));

        fail(3);

        assertThat(guarded.isDown()).isTrue();
        assertThat(changes).containsExactly(true, false, true);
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
            assertThatThrownBy(() -> guarded.find(UUID.randomUUID())).hasMessage("no answer");
        }
    }
}
