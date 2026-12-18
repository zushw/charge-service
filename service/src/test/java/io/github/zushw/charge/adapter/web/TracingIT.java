package io.github.zushw.charge.adapter.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.zushw.charge.Containers;
import io.github.zushw.charge.TestClients;
import io.github.zushw.provider.FakeProvider;
import io.opentelemetry.api.trace.SpanKind;
import io.opentelemetry.sdk.testing.exporter.InMemorySpanExporter;
import io.opentelemetry.sdk.trace.data.SpanData;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/** One charge, from the request that created it to the call to the provider, in one trace. */
@SpringBootTest(properties = {
        "charge.outbox.schedule=true",
        "spring.kafka.listener.auto-startup=true",
        "management.tracing.sampling.probability=1.0",
        "management.opentelemetry.tracing.export.schedule-delay=100ms"})
@AutoConfigureMockMvc
@Import({Containers.class, TracingIT.Spans.class})
@DirtiesContext
class TracingIT {

    private static final FakeProvider PROVIDER = start();

    @TestConfiguration(proxyBeanMethods = false)
    static class Spans {

        @Bean
        InMemorySpanExporter spanExporter() {
            return InMemorySpanExporter.create();
        }
    }

    @DynamicPropertySource
    static void pointToTheFake(DynamicPropertyRegistry settings) {
        settings.add("charge.provider.url", () -> "http://localhost:" + PROVIDER.port());
    }

    @AfterAll
    static void stop() {
        PROVIDER.close();
    }

    private static FakeProvider start() {
        try {
            return FakeProvider.start(0);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    InMemorySpanExporter spans;

    @Test
    void followsOneChargeFromTheRequestThroughKafkaToTheProvider() throws Exception {
        var key = UUID.randomUUID().toString();
        TestClients.create(jdbc, key);

        mvc.perform(post("/v1/charges")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + key)
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"amount\":\"7.00\",\"currency\":\"BRL\"}"))
                .andExpect(status().isCreated());

        await(() -> traceOfTheRequest() != null && kindsIn(traceOfTheRequest()).containsAll(
                List.of(SpanKind.SERVER, SpanKind.PRODUCER, SpanKind.CONSUMER, SpanKind.CLIENT)));
        assertThat(kindsIn(traceOfTheRequest()))
                .contains(SpanKind.SERVER, SpanKind.PRODUCER, SpanKind.CONSUMER, SpanKind.CLIENT);
    }

    private String traceOfTheRequest() {
        return spans.getFinishedSpanItems().stream()
                .filter(span -> span.getKind() == SpanKind.SERVER && span.getName().contains("/v1/charges"))
                .map(SpanData::getTraceId).findFirst().orElse(null);
    }

    private List<SpanKind> kindsIn(String traceId) {
        return spans.getFinishedSpanItems().stream().filter(span -> span.getTraceId().equals(traceId))
                .map(SpanData::getKind).toList();
    }

    private static void await(BooleanSupplier condition) {
        long deadline = System.nanoTime() + Duration.ofSeconds(30).toNanos();
        while (!condition.getAsBoolean()) {
            if (System.nanoTime() > deadline) {
                throw new AssertionError("did not happen in time");
            }
            try {
                Thread.sleep(100);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
        }
    }
}
