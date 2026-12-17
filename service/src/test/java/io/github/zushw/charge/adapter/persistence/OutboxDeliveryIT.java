package io.github.zushw.charge.adapter.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.zushw.charge.Containers;
import io.github.zushw.charge.TestClients;
import io.github.zushw.charge.application.ChargeService;
import io.github.zushw.charge.application.Outbox;
import io.github.zushw.charge.application.OutboxPublisher;
import io.github.zushw.charge.application.Transactions;
import io.github.zushw.charge.domain.Money;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

@SpringBootTest
@Import(Containers.class)
class OutboxDeliveryIT {

    @Autowired
    ChargeService service;

    @Autowired
    Outbox outbox;

    @Autowired
    Transactions transactions;

    @Autowired
    JdbcClient jdbc;

    @BeforeEach
    void forgetWhatOtherTestsLeftPending() {
        jdbc.sql("update outbox set published_at = now() where published_at is null").update();
    }

    @Test
    void sendsTheEventAgainWhenTheServiceDiesBeforeMarkingIt() {
        create();
        var sent = new ArrayList<String>();
        Transactions dying = new Transactions() {
            @Override
            public <T> T run(Supplier<T> work) {
                return transactions.run(() -> {
                    work.get();
                    throw new IllegalStateException("the process died here");
                });
            }
        };

        var doomed = publisher(sent, dying);
        assertThatThrownBy(doomed::publishPending).hasMessage("the process died here");
        assertThat(publisher(sent, transactions).publishPending()).isOne();

        assertThat(sent).hasSize(2);
        assertThat(sent.get(1)).isEqualTo(sent.get(0));
    }

    @Test
    void leavesAloneTheRowsAnotherRoutineIsSending() throws Exception {
        create();
        var sending = new CountDownLatch(1);
        var finish = new CountDownLatch(1);
        var slow = new OutboxPublisher(outbox, (chargeId, payload) -> {
            sending.countDown();
            await(finish);
        }, transactions, Clock.systemUTC());
        var sentByTheOther = new ArrayList<String>();

        try (var threads = Executors.newFixedThreadPool(2)) {
            var first = threads.submit(slow::publishPending);
            try {
                await(sending);
                var second = threads.submit(publisher(sentByTheOther, transactions)::publishPending);
                assertThat(second.get(10, TimeUnit.SECONDS)).isZero();
            } finally {
                finish.countDown();
            }
            assertThat(first.get()).isOne();
        }
        assertThat(sentByTheOther).isEmpty();
    }

    private OutboxPublisher publisher(List<String> sent, Transactions within) {
        return new OutboxPublisher(outbox, (chargeId, payload) -> sent.add(payload), within, Clock.systemUTC());
    }

    private void create() {
        var client = TestClients.create(jdbc, UUID.randomUUID().toString());
        service.create(client, "key", Money.of("1", "BRL"), null);
    }

    private static void await(CountDownLatch latch) {
        try {
            if (!latch.await(30, TimeUnit.SECONDS)) {
                throw new IllegalStateException("waited too long");
            }
        } catch (InterruptedException e) {
            throw new IllegalStateException(e);
        }
    }
}
