package io.github.zushw.charge.adapter.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.zushw.charge.Containers;
import io.github.zushw.charge.TestClients;
import io.github.zushw.charge.application.Charges;
import io.github.zushw.charge.application.PaymentProvider;
import io.github.zushw.charge.application.ProcessCharge;
import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.Money;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

/** The service dies after the provider answered and before the answer was saved. */
@SpringBootTest
@Import(Containers.class)
class ProcessingCrashIT {

    @Autowired
    Charges charges;

    @Autowired
    JdbcClient jdbc;

    @Test
    void chargesOnceWhenItDiesBetweenTheCallAndTheSave() {
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());
        var charge = new Charge(UUID.randomUUID(), client, Money.of("1", "BRL"), null,
                ChargeStatus.PENDING, Instant.now());
        charges.insert(charge, "key", "a".repeat(64));
        var requests = new AtomicInteger();
        var provider = remembering(requests);

        var dying = new ProcessCharge(failingToFinish(), provider, Clock.systemUTC(), Duration.ofHours(1));
        assertThatThrownBy(() -> dying.process(charge.id())).hasMessage("the process died here");
        assertThat(status(charge.id())).isEqualTo(ChargeStatus.PROCESSING);

        new ProcessCharge(charges, provider, Clock.systemUTC(), Duration.ofHours(1)).process(charge.id());

        assertThat(status(charge.id())).isEqualTo(ChargeStatus.SUCCEEDED);
        assertThat(requests).hasValue(1);
    }

    private ChargeStatus status(UUID id) {
        return charges.findToProcess(id).orElseThrow().status();
    }

    private static PaymentProvider remembering(AtomicInteger requests) {
        Map<UUID, PaymentProvider.Answer> taken = new HashMap<>();
        return new PaymentProvider() {
            @Override
            public Optional<Answer> find(UUID code) {
                return Optional.ofNullable(taken.get(code));
            }

            @Override
            public Answer charge(UUID code, Money money) {
                requests.incrementAndGet();
                return taken.computeIfAbsent(code, c -> new Answer(true, "p-1", null));
            }
        };
    }

    /** The real table, except that the save of the answer never happens. */
    private Charges failingToFinish() {
        return (Charges) java.lang.reflect.Proxy.newProxyInstance(Charges.class.getClassLoader(),
                new Class<?>[] {Charges.class}, (proxy, method, args) -> {
                    if (method.getName().equals("finish")) {
                        throw new IllegalStateException("the process died here");
                    }
                    return method.invoke(charges, args);
                });
    }
}
