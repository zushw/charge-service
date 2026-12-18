package io.github.zushw.charge.adapter.messaging;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.zushw.charge.Containers;
import io.github.zushw.charge.TestClients;
import io.github.zushw.charge.application.ChargeService;
import io.github.zushw.charge.application.Charges;
import io.github.zushw.charge.application.ParkedCharges;
import io.github.zushw.charge.application.PaymentProvider;
import io.github.zushw.charge.application.Replays;
import io.github.zushw.charge.application.RequeueStuck;
import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.Money;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.annotation.DirtiesContext;

/** Waits between attempts, what is given up on, and what cannot be read. */
@SpringBootTest(properties = {"charge.outbox.schedule=true", "spring.kafka.listener.auto-startup=true",
        "charge.retry.waits=300ms,300ms,500ms,500ms,1s,1s"})
@Import({Containers.class, RetriesIT.FailingForSome.class})
@DirtiesContext
class RetriesIT {

    /** Every call about a charge of this amount fails, in a way Spring would not retry by itself. */
    private static final String POISON = "13.00";

    @TestConfiguration
    static class FailingForSome {

        static final Map<UUID, Integer> FAILURES = new ConcurrentHashMap<>();
        static final Map<UUID, Integer> CHARGES = new ConcurrentHashMap<>();
        /** Charges of the poisoned amount work again once their cause is "fixed". */
        static final Set<UUID> FIXED = ConcurrentHashMap.newKeySet();

        /** While set, the database refuses to record a parked charge. */
        static final AtomicBoolean PARKING_FAILS = new AtomicBoolean();
        static final AtomicInteger REFUSED_PARKINGS = new AtomicInteger();

        @Bean
        @Primary
        ParkedCharges refusingSometimes(@Qualifier("jdbcParkedCharges") ParkedCharges real) {
            return new ParkedCharges() {
                @Override
                public void park(UUID chargeId, String reason, Instant at) {
                    if (PARKING_FAILS.get()) {
                        REFUSED_PARKINGS.incrementAndGet();
                        throw new IllegalStateException("the database is away");
                    }
                    real.park(chargeId, reason, at);
                }

                @Override
                public List<Parked> list(int limit) {
                    return real.list(limit);
                }

                @Override
                public boolean remove(UUID chargeId) {
                    return real.remove(chargeId);
                }
            };
        }

        @Bean
        @Primary
        PaymentProvider failingForSome(JdbcClient jdbc) {
            return new PaymentProvider() {
                @Override
                public Optional<Answer> find(UUID code) {
                    var amount = jdbc.sql("select amount::numeric(19,2)::text from charge where id = ?")
                            .param(code).query(String.class).single();
                    if (amount.equals(POISON) && !FIXED.contains(code)) {
                        FAILURES.merge(code, 1, Integer::sum);
                        throw new ClassCastException("this one never works");
                    }
                    return Optional.empty();
                }

                @Override
                public Answer charge(UUID code, Money money) {
                    CHARGES.merge(code, 1, Integer::sum);
                    return new Answer(true, "p-" + code, null);
                }
            };
        }
    }

    @Autowired
    ChargeService service;

    @Autowired
    ParkedCharges parked;

    @Autowired
    Charges charges;

    @Autowired
    KafkaTemplate<Object, Object> kafka;

    @Autowired
    JdbcClient jdbc;

    @Test
    void retriesAsOftenAsThereAreWaitsAndThenParksWithoutDelayingOthers() {
        var bad = create(POISON);
        await(() -> FailingForSome.FAILURES.containsKey(bad));
        var good = create("1.00");

        await(() -> status(good) == ChargeStatus.SUCCEEDED);
        assertThat(isParked(bad)).isFalse();
        await(() -> isParked(bad));

        assertThat(FailingForSome.FAILURES.get(bad)).isEqualTo(7);
        assertThat(status(bad)).isEqualTo(ChargeStatus.PROCESSING);
        assertThat(parked.list(100)).filteredOn(p -> p.chargeId().equals(bad)).singleElement()
                .satisfies(p -> assertThat(p.reason()).contains("ClassCastException", "this one never works"));
    }

    @Autowired
    Replays replays;

    @Autowired
    RequeueStuck requeue;

    @Test
    void chargesAReplayedChargeOnce() {
        var id = create(POISON);
        await(() -> isParked(id));

        FailingForSome.FIXED.add(id);
        assertThat(replays.replay(id)).isTrue();

        await(() -> status(id) == ChargeStatus.SUCCEEDED);
        assertThat(FailingForSome.CHARGES.get(id)).isOne();
    }

    @Test
    void finishesAChargeWhoseMessageIsGone() {
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());
        var id = UUID.randomUUID();
        charges.insert(new Charge(id, client, Money.of("4.00", "BRL"), null, ChargeStatus.PENDING,
                Instant.now().minus(Duration.ofHours(1))), "key", "a".repeat(64));

        requeue.requeue();

        await(() -> status(id) == ChargeStatus.SUCCEEDED);
        assertThat(FailingForSome.CHARGES.get(id)).isOne();
    }

    @Test
    void keepsTryingToParkWithoutHammeringWhileTheDatabaseIsAway() throws InterruptedException {
        FailingForSome.PARKING_FAILS.set(true);
        UUID id;
        try {
            id = create(POISON);
            await(() -> FailingForSome.REFUSED_PARKINGS.get() > 0);
            int before = FailingForSome.REFUSED_PARKINGS.get();
            Thread.sleep(3000);
            // About one try a second, not as fast as Kafka can go round.
            assertThat(FailingForSome.REFUSED_PARKINGS.get() - before).isBetween(1, 6);
        } finally {
            FailingForSome.PARKING_FAILS.set(false);
        }

        await(() -> isParked(id));
    }

    @Test
    void doesNotLetAnUnreadableMessageHoldItsPartition() {
        var key = UUID.randomUUID().toString();
        kafka.send(KafkaEventSender.TOPIC, key, "not an event");
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());
        // Written without an outbox event, so the only announcement is the one behind the bad message.
        var good = UUID.randomUUID();
        charges.insert(new Charge(good, client, Money.of("2.00", "BRL"), null, ChargeStatus.PENDING,
                Instant.now()), "key", "a".repeat(64));
        kafka.send(KafkaEventSender.TOPIC, key, "{\"chargeId\":\"" + good + "\"}");

        await(() -> status(good) == ChargeStatus.SUCCEEDED);
    }

    private UUID create(String amount) {
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());
        return service.create(client, "key", Money.of(amount, "BRL"), null).id();
    }

    private boolean isParked(UUID id) {
        return parked.list(100).stream().anyMatch(p -> p.chargeId().equals(id));
    }

    private ChargeStatus status(UUID id) {
        return ChargeStatus.valueOf(jdbc.sql("select status from charge where id = ?").param(id)
                .query(String.class).single());
    }

    private static void await(BooleanSupplier condition) {
        long deadline = System.nanoTime() + Duration.ofSeconds(30).toNanos();
        while (!condition.getAsBoolean()) {
            if (System.nanoTime() > deadline) {
                throw new AssertionError("did not happen in time");
            }
            try {
                Thread.sleep(50);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
        }
    }
}
