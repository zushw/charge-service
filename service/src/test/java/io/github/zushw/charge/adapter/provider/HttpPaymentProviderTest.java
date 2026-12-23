package io.github.zushw.charge.adapter.provider;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.zushw.charge.domain.Money;
import io.github.zushw.provider.Fault;
import io.github.zushw.provider.FakeProvider;
import java.io.IOException;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

/** Runs against the provider's own program, so a change in what it answers fails here. */
class HttpPaymentProviderTest {

    private final UUID code = UUID.randomUUID();
    private FakeProvider fake;
    private HttpPaymentProvider client;

    @BeforeEach
    void start() throws IOException {
        fake = FakeProvider.start(0);
        client = new HttpPaymentProvider("http://localhost:" + fake.port(), Duration.ofSeconds(1));
    }

    @AfterEach
    void stop() {
        fake.close();
    }

    @Test
    void chargesAndThenFindsTheSameAnswer() {
        assertThat(client.find(code)).isEmpty();

        var answer = client.charge(code, Money.of("10.50", "BRL"));

        assertThat(answer.approved()).isTrue();
        assertThat(answer.reference()).isNotBlank();
        assertThat(answer.declineReason()).isNull();
        assertThat(client.find(code)).contains(answer);
    }

    @Test
    void readsADeclineAsAnAnswer() {
        fake.failNext(Fault.DECLINE);

        var answer = client.charge(code, Money.of("1", "BRL"));

        assertThat(answer.approved()).isFalse();
        assertThat(answer.declineReason()).isEqualTo("insufficient funds");
    }

    @ParameterizedTest
    @EnumSource(value = Fault.class, names = {"ERROR", "LOST_ANSWER", "SLOW"})
    void throwsWhenThereIsNoAnswer(Fault fault) {
        fake.failNext(fault);

        assertThatThrownBy(() -> client.charge(code, Money.of("1", "BRL")))
                .isInstanceOf(RuntimeException.class);
    }

    @Test
    void throwsWhenTheProviderIsDown() {
        fake.close();

        assertThatThrownBy(() -> client.find(code)).isInstanceOf(RuntimeException.class);
    }
}
