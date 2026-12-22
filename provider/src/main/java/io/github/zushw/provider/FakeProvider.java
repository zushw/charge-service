package io.github.zushw.provider;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.Executors;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * A payment provider that exists only to be depended on. It takes money at most once per code, can
 * be asked what it knows about a code, and keeps everything in memory.
 */
public final class FakeProvider implements AutoCloseable {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private static final Duration SLOW_ANSWER = Duration.ofSeconds(5);

    private final HttpServer server;
    private final Map<Fault, Double> shares;
    private final AtomicReference<Fault> forced = new AtomicReference<>();
    private final Map<String, Payment> payments = new ConcurrentHashMap<>();
    private final Map<String, Integer> requests = new ConcurrentHashMap<>();
    private final AtomicInteger askedAgain = new AtomicInteger();

    private FakeProvider(HttpServer server, Map<Fault, Double> shares) {
        this.server = server;
        this.shares = shares;
    }

    /** Listens on this machine only; port 0 picks a free one. */
    public static FakeProvider start(int port) throws IOException {
        return start(port, Map.of());
    }

    /**
     * {@code shares} says which part of the requests to charge fails in each way, from 0 to 1.
     * Listens on this machine only: the provider has no authentication, so reaching it from outside
     * is something to ask for, with the overload below, and not the default.
     */
    public static FakeProvider start(int port, Map<Fault, Double> shares) throws IOException {
        return start(InetAddress.getLoopbackAddress(), port, shares);
    }

    /** As above, listening on {@code address}: {@code 0.0.0.0} for every interface, as another pod needs. */
    public static FakeProvider start(InetAddress address, int port, Map<Fault, Double> shares) throws IOException {
        var server = HttpServer.create(new InetSocketAddress(address, port), 0);
        var provider = new FakeProvider(server, Map.copyOf(shares));
        server.createContext("/payments", provider::handle);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.start();
        return provider;
    }

    public int port() {
        return server.getAddress().getPort();
    }

    /** The address it listens on. */
    public InetAddress address() {
        return server.getAddress().getAddress();
    }

    /** The next request to charge fails this way. */
    public void failNext(Fault fault) {
        forced.set(fault);
    }

    public int paymentsTaken() {
        return (int) payments.values().stream().filter(p -> p.status().equals("APPROVED")).count();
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
            } else if (exchange.getRequestMethod().equals("GET") && path.equals("/payments")) {
                totals(exchange);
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
        var fault = nextFault();
        if (fault == Fault.ERROR) {
            if (payments.containsKey(request.code())) {
                askedAgain.incrementAndGet();
            }
            answer(exchange, 503, null);
            return;
        }
        boolean declined = fault == Fault.DECLINE;
        var candidate = new Payment(UUID.randomUUID().toString(), request.code(), request.amount(),
                request.currency(), declined ? "DECLINED" : "APPROVED", declined ? "insufficient funds" : null);
        var known = payments.putIfAbsent(candidate.code(), candidate);
        if (known != null) {
            askedAgain.incrementAndGet();
        }
        if (fault == Fault.LOST_ANSWER) {
            return; // the exchange is closed with nothing sent
        }
        if (fault == Fault.SLOW) {
            pause(SLOW_ANSWER);
        }
        if (known == null) {
            answer(exchange, 201, candidate);
        } else if (known.amount().equals(candidate.amount()) && known.currency().equals(candidate.currency())) {
            answer(exchange, 200, known);
        } else {
            answer(exchange, 409, null);
        }
    }

    /**
     * What a load run is checked against: the payments recorded, and how often it was asked to charge
     * one it already had, which a caller that asks first never does.
     */
    private void totals(HttpExchange exchange) throws IOException {
        long approved = paymentsTaken();
        long declined = payments.values().stream().filter(p -> p.status().equals("DECLINED")).count();
        send(exchange, 200, new Totals(approved, declined, askedAgain.get()));
    }

    private Fault nextFault() {
        var fault = forced.getAndSet(null);
        if (fault != null) {
            return fault;
        }
        double draw = ThreadLocalRandom.current().nextDouble();
        for (var share : shares.entrySet()) {
            draw -= share.getValue();
            if (draw < 0) {
                return share.getKey();
            }
        }
        return null;
    }

    private static void pause(Duration time) {
        try {
            Thread.sleep(time);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private static void answer(HttpExchange exchange, int status, Payment payment) throws IOException {
        if (payment == null) {
            exchange.sendResponseHeaders(status, -1);
            return;
        }
        send(exchange, status, payment);
    }

    private static void send(HttpExchange exchange, int status, Object content) throws IOException {
        var body = JSON.writeValueAsString(content).getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, body.length);
        exchange.getResponseBody().write(body);
    }

    record Request(String code, String amount, String currency) {
    }

    record Totals(long approved, long declined, long askedAgain) {
    }

    record Payment(String paymentId, String code, String amount, String currency, String status, String reason) {
    }
}
