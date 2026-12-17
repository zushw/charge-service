package io.github.zushw.provider;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * A payment provider that exists only to be depended on. It takes money at most once per code, can
 * be asked what it knows about a code, and keeps everything in memory.
 */
public final class FakeProvider implements AutoCloseable {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final HttpServer server;
    private final Map<String, Payment> payments = new ConcurrentHashMap<>();
    private final Map<String, Integer> requests = new ConcurrentHashMap<>();

    private FakeProvider(HttpServer server) {
        this.server = server;
    }

    /** Listens on this machine only; port 0 picks a free one. */
    public static FakeProvider start(int port) throws IOException {
        var server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), port), 0);
        var provider = new FakeProvider(server);
        server.createContext("/payments", provider::handle);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.start();
        return provider;
    }

    public int port() {
        return server.getAddress().getPort();
    }

    public int paymentsTaken() {
        return payments.size();
    }

    /** How often it was asked to charge a code, which is not how often it took the money. */
    public int requestsToCharge(String code) {
        return requests.getOrDefault(code, 0);
    }

    @Override
    public void close() {
        server.stop(0);
    }

    private void handle(HttpExchange exchange) throws IOException {
        try (exchange) {
            var path = exchange.getRequestURI().getPath();
            if (exchange.getRequestMethod().equals("POST") && path.equals("/payments")) {
                charge(exchange);
            } else if (exchange.getRequestMethod().equals("GET") && path.startsWith("/payments/")) {
                var payment = payments.get(path.substring("/payments/".length()));
                answer(exchange, payment == null ? 404 : 200, payment);
            } else {
                answer(exchange, 404, null);
            }
        }
    }

    private void charge(HttpExchange exchange) throws IOException {
        Request request;
        try {
            request = JSON.readValue(exchange.getRequestBody().readAllBytes(), Request.class);
        } catch (JacksonException e) {
            request = null;
        }
        if (request == null || request.code() == null || request.amount() == null || request.currency() == null) {
            answer(exchange, 400, null);
            return;
        }
        requests.merge(request.code(), 1, Integer::sum);
        var candidate = new Payment(UUID.randomUUID().toString(), request.code(), request.amount(),
                request.currency(), "APPROVED", null);
        var known = payments.putIfAbsent(candidate.code(), candidate);
        if (known == null) {
            answer(exchange, 201, candidate);
        } else if (known.amount().equals(candidate.amount()) && known.currency().equals(candidate.currency())) {
            answer(exchange, 200, known);
        } else {
            answer(exchange, 409, null);
        }
    }

    private static void answer(HttpExchange exchange, int status, Payment payment) throws IOException {
        if (payment == null) {
            exchange.sendResponseHeaders(status, -1);
            return;
        }
        var body = JSON.writeValueAsString(payment).getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, body.length);
        exchange.getResponseBody().write(body);
    }

    record Request(String code, String amount, String currency) {
    }

    record Payment(String paymentId, String code, String amount, String currency, String status, String reason) {
    }
}
