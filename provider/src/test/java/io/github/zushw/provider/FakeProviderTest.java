package io.github.zushw.provider;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class FakeProviderTest {

    private static final String PAYMENT = """
            {"code": "c-1", "amount": "10.50", "currency": "BRL"}""";

    private final HttpClient http = HttpClient.newHttpClient();
    private FakeProvider provider;

    @BeforeEach
    void start() throws IOException {
        provider = FakeProvider.start(0);
    }

    @AfterEach
    void stop() {
        provider.close();
    }

    @Test
    void takesMoneyOnceHoweverOftenACodeArrives() throws Exception {
        var first = post(PAYMENT);
        var second = post(PAYMENT);

        assertThat(first.statusCode()).isEqualTo(201);
        assertThat(first.body()).contains("\"code\":\"c-1\"", "\"status\":\"APPROVED\"", "\"paymentId\"");
        assertThat(second.statusCode()).isEqualTo(200);
        assertThat(second.body()).isEqualTo(first.body());
        assertThat(provider.paymentsTaken()).isOne();
        assertThat(provider.requestsToCharge("c-1")).isEqualTo(2);
    }

    @Test
    void answersWhatItKnowsAboutACode() throws Exception {
        assertThat(get("c-1").statusCode()).isEqualTo(404);

        var taken = post(PAYMENT);

        assertThat(get("c-1").statusCode()).isEqualTo(200);
        assertThat(get("c-1").body()).isEqualTo(taken.body());
    }

    @Test
    void refusesACodeReusedForAnotherAmount() throws Exception {
        post(PAYMENT);

        assertThat(post(PAYMENT.replace("10.50", "99.00")).statusCode()).isEqualTo(409);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "nonsense", "{}", "{\"code\": \"c-1\"}"})
    void refusesAnIncompleteRequest(String body) throws Exception {
        assertThat(post(body).statusCode()).isEqualTo(400);
        assertThat(provider.paymentsTaken()).isZero();
    }

    private HttpResponse<String> post(String body) throws Exception {
        return send(HttpRequest.newBuilder(uri("/payments")).POST(HttpRequest.BodyPublishers.ofString(body)));
    }

    private HttpResponse<String> get(String code) throws Exception {
        return send(HttpRequest.newBuilder(uri("/payments/" + code)));
    }

    private HttpResponse<String> send(HttpRequest.Builder request) throws Exception {
        return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private URI uri(String path) {
        return URI.create("http://localhost:" + provider.port() + path);
    }
}
