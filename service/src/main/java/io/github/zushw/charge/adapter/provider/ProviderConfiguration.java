package io.github.zushw.charge.adapter.provider;

import io.github.zushw.charge.application.PaymentProvider;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
class ProviderConfiguration {

    @Bean
    PaymentProvider paymentProvider(
            @Value("${charge.provider.url}") String url, @Value("${charge.provider.timeout}") Duration timeout) {
        // Spring leaves an unset variable as the literal placeholder.
        if (url.startsWith("${")) {
            throw new IllegalStateException("environment variable PROVIDER_URL is not set");
        }
        return new HttpPaymentProvider(url, timeout);
    }
}
