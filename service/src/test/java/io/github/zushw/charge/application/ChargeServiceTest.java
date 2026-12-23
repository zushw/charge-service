package io.github.zushw.charge.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.InvalidChargeException;
import io.github.zushw.charge.domain.Money;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

class ChargeServiceTest {

    private static final UUID CLIENT = UUID.randomUUID();

    private final InMemoryCharges charges = new InMemoryCharges();
    private final InMemoryOutbox outbox = new InMemoryOutbox();
    private final ChargeService service = new ChargeService(
            charges, outbox, new Transactions() {
                @Override
                public <T> T run(java.util.function.Supplier<T> work) {
                    return work.get();
                }
            }, Clock.fixed(Instant.parse("2026-12-17T12:00:00.123456789Z"), ZoneOffset.UTC));

    @Test
    void createsAPendingChargeDatedToTheMicrosecondTheDatabaseKeeps() {
        var charge = service.create(CLIENT, "key", Money.of("10", "BRL"), "fee");

        assertThat(charge.status()).isEqualTo(ChargeStatus.PENDING);
        assertThat(charge.createdAt()).isEqualTo(Instant.parse("2026-12-17T12:00:00.123456Z"));
        assertThat(service.find(CLIENT, charge.id())).contains(charge);
    }

    @Test
    void answersARepeatedRequestWithTheSameChargeAndCreatesNothing() {
        var first = service.create(CLIENT, "key", Money.of("10.5", "BRL"), "fee");
        var second = service.create(CLIENT, "key", Money.of("10.50", "BRL"), "fee");

        assertThat(second).isEqualTo(first);
        assertThat(charges.rows).hasSize(1);
    }

    @ParameterizedTest
    @CsvSource(value = {
        "10.51, BRL, fee",
        "10.50, USD, fee",
        "10.50, BRL, other",
        "10.50, BRL, null",
        "10.50, BRL, ''",
    }, nullValues = "null")
    void refusesTheKeyOfAnotherRequest(String amount, String currency, String description) {
        service.create(CLIENT, "key", Money.of("10.50", "BRL"), "fee");

        assertThatThrownBy(() -> service.create(CLIENT, "key", Money.of(amount, currency), description))
                .isInstanceOf(IdempotencyKeyReusedException.class);
        assertThat(charges.rows).hasSize(1);
    }

    @Test
    void tellsNoDescriptionFromAnEmptyOne() {
        service.create(CLIENT, "key", Money.of("1", "BRL"), null);

        assertThatThrownBy(() -> service.create(CLIENT, "key", Money.of("1", "BRL"), ""))
                .isInstanceOf(IdempotencyKeyReusedException.class);
    }

    @Test
    void refusesToCreateWhileAnotherRequestHoldsTheKey() {
        charges.keyHeldElsewhere = true;

        assertThatThrownBy(() -> service.create(CLIENT, "key", Money.of("1", "BRL"), null))
                .isInstanceOf(RequestInProgressException.class);
        assertThat(charges.rows).isEmpty();
    }

    @Test
    void repliesToAFinishedRequestWithoutNeedingTheKey() {
        var first = service.create(CLIENT, "key", Money.of("1", "BRL"), null);
        charges.keyHeldElsewhere = true;

        assertThat(service.create(CLIENT, "key", Money.of("1", "BRL"), null)).isEqualTo(first);
    }

    @Test
    void announcesACreatedChargeOnceHoweverOftenItIsRequested() {
        var charge = service.create(CLIENT, "key", Money.of("1", "BRL"), null);
        service.create(CLIENT, "key", Money.of("1", "BRL"), null);

        assertThat(outbox.added).extracting(ChargeCreated::charge).containsExactly(charge);
    }

    @Test
    void answersARepetitionAsTheFirstRequestWasAnsweredEvenAfterProcessing() {
        var first = service.create(CLIENT, "key", Money.of("1", "BRL"), null);
        charges.markProcessing(first.id());

        assertThat(service.create(CLIENT, "key", Money.of("1", "BRL"), null)).isEqualTo(first);
        assertThat(service.find(CLIENT, first.id())).get()
                .extracting(c -> c.status()).isEqualTo(ChargeStatus.PROCESSING);
    }

    @Test
    void keepsTheKeysOfEachClientApart() {
        var mine = service.create(CLIENT, "key", Money.of("1", "BRL"), null);
        var theirs = service.create(UUID.randomUUID(), "key", Money.of("1", "BRL"), null);

        assertThat(theirs.id()).isNotEqualTo(mine.id());
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "   ", "a\u0000b"})
    void requiresAnIdempotencyKey(String key) {
        assertThatThrownBy(() -> service.create(CLIENT, key, Money.of("1", "BRL"), null))
                .isInstanceOf(InvalidChargeException.class);
    }

    @Test
    void limitsTheKeyToTwoHundredAndFiftyFiveCharacters() {
        service.create(CLIENT, "k".repeat(255), Money.of("1", "BRL"), null);

        assertThatThrownBy(() -> service.create(CLIENT, "k".repeat(256), Money.of("1", "BRL"), null))
                .isInstanceOf(InvalidChargeException.class);
    }
}
