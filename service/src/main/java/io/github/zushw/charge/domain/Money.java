package io.github.zushw.charge.domain;

import java.math.BigDecimal;
import java.util.Currency;
import java.util.regex.Pattern;

/** A positive amount, always carried with exactly the decimal places of its currency. */
public record Money(BigDecimal amount, Currency currency) {

    private static final int MAX_INTEGER_DIGITS = 15; // numeric(19,4)
    private static final Pattern PLAIN_DECIMAL = Pattern.compile("\\d{1,19}(\\.\\d{1,19})?");

    public Money {
        int places = currency.getDefaultFractionDigits();
        if (places < 0) {
            throw new InvalidChargeException("currency cannot be charged");
        }
        if (amount.signum() <= 0) {
            throw new InvalidChargeException("amount must be greater than zero");
        }
        if (amount.stripTrailingZeros().scale() > places) {
            throw new InvalidChargeException(
                    "amount has more decimal places than " + currency.getCurrencyCode() + " allows");
        }
        if (amount.precision() - amount.scale() > MAX_INTEGER_DIGITS) {
            throw new InvalidChargeException("amount is too large");
        }
        amount = amount.setScale(places);
    }

    public static Money of(String amount, String currency) {
        if (amount == null || !PLAIN_DECIMAL.matcher(amount).matches()) {
            throw new InvalidChargeException("amount must be a decimal number in a string, such as \"10.50\"");
        }
        return new Money(new BigDecimal(amount), currencyOf(currency));
    }

    private static Currency currencyOf(String code) {
        try {
            return Currency.getInstance(code);
        } catch (NullPointerException | IllegalArgumentException e) {
            throw new InvalidChargeException("currency must be an ISO 4217 code, such as \"BRL\"");
        }
    }
}
