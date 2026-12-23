package io.github.zushw.charge.adapter.provider;

import io.github.zushw.charge.application.PaymentProvider;
import io.github.zushw.charge.domain.Money;
import io.micrometer.observation.ObservationRegistry;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

class HttpPaymentProvider implements PaymentProvider {

    private final RestClient http;

    /** {@code timeout} bounds both connecting and waiting for the answer. */
    HttpPaymentProvider(String url, Duration timeout) {
        this(ObservationRegistry.NOOP, url, timeout);
    }

    /** With a real registry the calls are observed, so they become spans of the trace running. */
    HttpPaymentProvider(ObservationRegistry observations, String url, Duration timeout) {
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(timeout)
                .build());
        factory.setReadTimeout(timeout);
        this.http = RestClient.builder().observationRegistry(observations).baseUrl(url).requestFactory(factory).build();
    }

    @Override
    public Optional<Answer> find(UUID code) {
        try {
            return Optional.of(answer(http.get().uri("/payments/{code}", code).retrieve().body(Payment.class)));
        } catch (HttpClientErrorException.NotFound e) {
            return Optional.empty();
        }
    }

    @Override
    public Answer charge(UUID code, Money money) {
        var request = new Request(code.toString(), money.amount().toPlainString(),
                money.currency().getCurrencyCode());
        return answer(http.post().uri("/payments").body(request).retrieve().body(Payment.class));
    }

    /** Anything not clearly approved or declined is no answer at all. */
    private static Answer answer(Payment payment) {
        if (payment == null || payment.paymentId() == null
                || !("APPROVED".equals(payment.status()) || "DECLINED".equals(payment.status()))) {
            throw new IllegalStateException("the provider answered something unreadable: " + payment);
        }
        return new Answer("APPROVED".equals(payment.status()), payment.paymentId(), payment.reason());
    }

    record Request(String code, String amount, String currency) {
    }

    record Payment(String paymentId, String status, String reason) {
    }
}
