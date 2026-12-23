package io.github.zushw.charge.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

class MoneyTest {

    @ParameterizedTest
    @CsvSource({
        "10.50, BRL, 10.50",
        "10.5, BRL, 10.50",
        "10, BRL, 10.00",
        "10.500, BRL, 10.50",
        "7, JPY, 7",
        "1.234, BHD, 1.234",
        "999999999999999.99, BRL, 999999999999999.99",
    })
    void writesTheAmountWithThePlacesOfItsCurrency(String amount, String currency, String written) {
        assertThat(Money.of(amount, currency).amount().toPlainString()).isEqualTo(written);
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "0", "0.00", "-1", "+1", "1e3", "1,50", " 1", "abc", "1.001", "1000000000000000"})
    void refusesAnAmountThatIsNotAPositiveDecimalOfTheCurrency(String amount) {
        assertThatThrownBy(() -> Money.of(amount, "BRL")).isInstanceOf(InvalidChargeException.class);
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "brl", "REAL", "ZZZ", "XXX"})
    void refusesWhatIsNotACurrency(String currency) {
        assertThatThrownBy(() -> Money.of("1", currency)).isInstanceOf(InvalidChargeException.class);
    }
}
