package io.github.zushw.charge.adapter.provider;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.zushw.charge.application.PaymentProvider;
import io.github.zushw.charge.application.ProviderUnavailableException;
import io.github.zushw.charge.domain.Money;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.HttpClientErrorException;

class GuardedPaymentProviderTest {

    private static final Duration PAUSE = Duration.ofMillis(200);

    private boolean failing;
    private RuntimeException failure = new IllegalStateException("no answer");
    private int calls;
    private final SimpleMeterRegistry meters = new SimpleMeterRegistry();
    private final GuardedPaymentProvider guarded = new GuardedPaymentProvider(new PaymentProvider() {
        @Override
        public Optional<Answer> find(UUID code) {
            calls++;
            if (failing) {
                throw failure;
            }
            return Optional.empty();
        }

        @Override
        public Answer charge(UUID code, Money money) {
            find(code);
            return new Answer(false, "p", "insufficient funds");
        }
    }, PAUSE, meters);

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

    @Test
    void takesAnAnswerThatRefusesTheRequestAsAnAnswerAndNeverAsADownProvider() {
        failure = refused(HttpStatus.UNPROCESSABLE_ENTITY);

        for (int i = 0; i < 20; i++) {
            failing = true;
            assertThatThrownBy(() -> guarded.find(UUID.randomUUID())).isSameAs(failure);
        }

        assertThat(guarded.isDown()).isFalse();
    }

    @Test
    void takesTooManyRequestsAsAProviderThatCannotCope() {
        failure = refused(HttpStatus.TOO_MANY_REQUESTS);

        fail(10);

        assertThat(guarded.isDown()).isTrue();
    }

    @Test
    void leavesTheBlameOnTheChargeWhenTheOnlyCallsAfterAnOutageAreRefused() throws InterruptedException {
        fail(10);
        Thread.sleep(PAUSE.multipliedBy(3));
        failure = refused(HttpStatus.UNPROCESSABLE_ENTITY);

        // The trial calls: the provider answers each, so each failure is the charge's.
        for (int i = 0; i < 3; i++) {
            assertThatThrownBy(() -> guarded.find(UUID.randomUUID())).isSameAs(failure);
        }

        assertThat(guarded.isDown()).isFalse();
    }

    @Test
    void countsEveryCallByWhatCameOfIt() {
        guarded.find(UUID.randomUUID());
        guarded.charge(UUID.randomUUID(), Money.of("1", "BRL"));
        failure = refused(HttpStatus.UNPROCESSABLE_ENTITY);
        failing = true;
        assertThatThrownBy(() -> guarded.find(UUID.randomUUID())).isSameAs(failure);
        failure = new IllegalStateException("no answer");
        for (int i = 0; i < 5; i++) {
            assertThatThrownBy(() -> guarded.find(UUID.randomUUID())).isInstanceOf(IllegalStateException.class);
        }
        // Down by now: the next call is not even tried.
        failing = false;
        for (int i = 0; i < 20 && !guarded.isDown(); i++) {
            failing = true;
            assertThatThrownBy(() -> guarded.find(UUID.randomUUID())).isInstanceOf(RuntimeException.class);
        }
        assertThatThrownBy(() -> guarded.find(UUID.randomUUID())).isInstanceOf(ProviderUnavailableException.class);

        assertThat(calls("answered")).isEqualTo(1);
        assertThat(calls("declined")).isEqualTo(1);
        assertThat(calls("refused")).isEqualTo(1);
        assertThat(calls("failed")).isGreaterThanOrEqualTo(5);
        assertThat(calls("skipped")).isEqualTo(1);
        assertThat(meters.get("charge.provider.duration").timer().count()).isEqualTo(
                (long) (calls("answered") + calls("declined") + calls("refused") + calls("failed")));
    }

    @Test
    void showsWhetherTheProviderIsTakenAsDown() throws InterruptedException {
        assertThat(meters.get("charge.provider.down").gauge().value()).isZero();

        fail(10);

        assertThat(meters.get("charge.provider.down").gauge().value()).isEqualTo(1);
        Thread.sleep(PAUSE.multipliedBy(3));
        assertThat(meters.get("charge.provider.down").gauge().value()).isZero();
    }

    private double calls(String outcome) {
        var counter = meters.find("charge.provider.calls").tag("outcome", outcome).counter();
        return counter == null ? 0 : counter.count();
    }

    private static HttpClientErrorException refused(HttpStatus status) {
        return HttpClientErrorException.create(status, status.getReasonPhrase(), HttpHeaders.EMPTY, new byte[0], null);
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
