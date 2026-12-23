package io.github.zushw.provider;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.io.IOException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.time.Duration;
import java.util.Collections;
import java.util.Map;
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
    void saysHowManyPaymentsItRecordedAndHowOftenItWasAskedToChargeOneOfThemAgain() throws Exception {
        assertThat(totals()).isEqualTo("{\"approved\":0,\"declined\":0,\"askedAgain\":0}");

        post(PAYMENT);
        provider.failNext(Fault.DECLINE);
        post(PAYMENT.replace("c-1", "c-2"));
        assertThat(totals()).isEqualTo("{\"approved\":1,\"declined\":1,\"askedAgain\":0}");

        // A refusal for being down records nothing, so asking again after it is no repeat.
        provider.failNext(Fault.ERROR);
        post(PAYMENT.replace("c-1", "c-3"));
        post(PAYMENT.replace("c-1", "c-3"));
        post(PAYMENT);

        assertThat(totals()).isEqualTo("{\"approved\":2,\"declined\":1,\"askedAgain\":1}");

        // Down or not, being asked for a recorded payment again is a repeat.
        provider.failNext(Fault.ERROR);
        post(PAYMENT);
        assertThat(totals()).isEqualTo("{\"approved\":2,\"declined\":1,\"askedAgain\":2}");
    }

    private String totals() throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + provider.port() + "/payments")).build();
        return http.send(request, HttpResponse.BodyHandlers.ofString()).body();
    }

    @Test
    void listensOnThisMachineOnlyUnlessToldOtherwise() {
        assertThat(provider.address().isLoopbackAddress()).isTrue();
    }

    @Test
    void listensOnTheAddressItIsGivenSoAnotherPodCanReachIt() throws Exception {
        var elsewhere = addressOfAnotherInterface();
        assumeTrue(elsewhere != null, "this machine has no address besides the loopback");

        try (var open = FakeProvider.start(InetAddress.getByName("0.0.0.0"), 0, Map.of())) {
            assertThat(canConnect(elsewhere, open.port())).as("given 0.0.0.0").isTrue();
        }
        assertThat(canConnect(elsewhere, provider.port())).as("by default").isFalse();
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

    @Test
    void takesNothingWhenItFailsWithAnError() throws Exception {
        provider.failNext(Fault.ERROR);

        assertThat(post(PAYMENT).statusCode()).isEqualTo(503);
        assertThat(get("c-1").statusCode()).isEqualTo(404);
        assertThat(post(PAYMENT).statusCode()).isEqualTo(201);
    }

    @Test
    void canTakeTheMoneyAndLoseTheAnswer() throws Exception {
        provider.failNext(Fault.LOST_ANSWER);

        assertThatThrownBy(() -> post(PAYMENT)).isInstanceOf(IOException.class);
        assertThat(provider.paymentsTaken()).isOne();
        assertThat(get("c-1").body()).contains("APPROVED");
    }

    @Test
    void canTakeTheMoneyAndAnswerLate() throws Exception {
        provider.failNext(Fault.SLOW);
        var impatient = HttpRequest.newBuilder(uri("/payments")).timeout(Duration.ofMillis(300))
                .POST(HttpRequest.BodyPublishers.ofString(PAYMENT));

        assertThatThrownBy(() -> send(impatient)).isInstanceOf(HttpTimeoutException.class);
        assertThat(provider.paymentsTaken()).isOne();
    }

    @Test
    void canDeclineAndRemembersThatItDid() throws Exception {
        provider.failNext(Fault.DECLINE);

        assertThat(post(PAYMENT).body()).contains("\"status\":\"DECLINED\"", "\"reason\"");
        assertThat(get("c-1").body()).contains("DECLINED");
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

    /** An IPv4 address of this machine that is not the loopback, as another pod would reach it, or null. */
    private static InetAddress addressOfAnotherInterface() throws IOException {
        for (var iface : Collections.list(NetworkInterface.getNetworkInterfaces())) {
            if (!iface.isUp() || iface.isLoopback()) {
                continue;
            }
            for (var address : Collections.list(iface.getInetAddresses())) {
                if (address instanceof Inet4Address && !address.isLoopbackAddress() && !address.isLinkLocalAddress()) {
                    return address;
                }
            }
        }
        return null;
    }

    private static boolean canConnect(InetAddress address, int port) {
        try (var socket = new Socket()) {
            socket.connect(new InetSocketAddress(address, port), 1000);
            return true;
        } catch (IOException refused) {
            return false;
        }
    }
}
