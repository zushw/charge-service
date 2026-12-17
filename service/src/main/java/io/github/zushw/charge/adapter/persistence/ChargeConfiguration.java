package io.github.zushw.charge.adapter.persistence;

import io.github.zushw.charge.application.ChargeService;
import io.github.zushw.charge.application.Charges;
import io.github.zushw.charge.application.Transactions;
import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Wires the use cases, which know nothing about Spring, to the adapters. */
@Configuration(proxyBeanMethods = false)
class ChargeConfiguration {

    @Bean
    ChargeService chargeService(Charges charges, Transactions transactions) {
        return new ChargeService(charges, transactions, Clock.systemUTC());
    }
}
