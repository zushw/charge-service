package io.github.zushw.charge.adapter.provider;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.observation.ObservationRegistry;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
class ProviderConfiguration {

    @Bean
    GuardedPaymentProvider paymentProvider(
            @Value("${charge.provider.url}") String url,
            @Value("${charge.provider.timeout}") Duration timeout,
            @Value("${charge.provider.pause}") Duration pause,
            MeterRegistry meters, ObservationRegistry observations) {
        // Spring leaves an unset variable as the literal placeholder.
        if (url.startsWith("${")) {
            throw new IllegalStateException("environment variable PROVIDER_URL is not set");
        }
        return new GuardedPaymentProvider(new HttpPaymentProvider(observations, url, timeout), pause, meters);
    }
}
