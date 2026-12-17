package io.github.zushw.charge.adapter.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import io.github.zushw.charge.PostgresContainer;
import io.github.zushw.charge.TestClients;
import io.github.zushw.charge.application.Charges;
import io.github.zushw.charge.application.Transactions;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@Import(PostgresContainer.class)
class ConcurrentRequestsIT {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    Charges charges;

    @Autowired
    Transactions transactions;

    @Test
    void answersConflictWhileAnotherRequestHoldsTheKey() throws Exception {
        String key = UUID.randomUUID().toString();
        UUID client = TestClients.create(jdbc, key);
        var held = new CountDownLatch(1);
        var release = new CountDownLatch(1);

        try (var threads = Executors.newSingleThreadExecutor()) {
            var holder = threads.submit(() -> transactions.run(() -> {
                boolean locked = charges.tryLock(client, "order-1");
                held.countDown();
                await(release);
                return locked;
            }));
            try {
                await(held);
                assertThat(create(key, "order-1").getStatus()).isEqualTo(409);
                assertThat(rows(client)).isZero();
            } finally {
                release.countDown();
            }
            assertThat(holder.get()).isTrue();
        }

        assertThat(create(key, "order-1").getStatus()).isEqualTo(201);
    }

    @Test
    void createsOneChargeForManyRequestsAtOnce() throws Exception {
        for (int round = 0; round < 10; round++) {
            String key = UUID.randomUUID().toString();
            UUID client = TestClients.create(jdbc, key);
            var start = new CountDownLatch(1);
            var answers = new ArrayList<Future<MockHttpServletResponse>>();

            try (var threads = Executors.newFixedThreadPool(8)) {
                for (int i = 0; i < 8; i++) {
                    answers.add(threads.submit(() -> {
                        await(start);
                        return create(key, "order-1");
                    }));
                }
                start.countDown();
            }

            var locations = new ArrayList<String>();
            for (var answer : answers) {
                var response = answer.get();
                assertThat(response.getStatus()).isIn(201, 409);
                if (response.getStatus() == 201) {
                    locations.add(response.getHeader(HttpHeaders.LOCATION));
                }
            }
            assertThat(List.copyOf(locations)).isNotEmpty().containsOnly(locations.getFirst());
            assertThat(rows(client)).isOne();
        }
    }

    private MockHttpServletResponse create(String apiKey, String idempotencyKey) throws Exception {
        return mvc.perform(post("/v1/charges")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + apiKey)
                        .header("Idempotency-Key", idempotencyKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\": \"1\", \"currency\": \"BRL\"}"))
                .andReturn()
                .getResponse();
    }

    private long rows(UUID client) {
        return jdbc.sql("select count(*) from charge where client_id = ?").param(client).query(Long.class).single();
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
