package io.github.zushw.charge.adapter.persistence;

import io.github.zushw.charge.application.ChargeService;
import io.github.zushw.charge.application.Charges;
import io.github.zushw.charge.application.Outbox;
import io.github.zushw.charge.application.ParkedCharges;
import io.github.zushw.charge.application.Replays;
import io.github.zushw.charge.application.Transactions;
import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Wires the use cases, which know nothing about Spring, to the adapters. */
@Configuration(proxyBeanMethods = false)
class ChargeConfiguration {

    @Bean
    ChargeService chargeService(Charges charges, Outbox outbox, Transactions transactions) {
        return new ChargeService(charges, outbox, transactions, Clock.systemUTC());
    }

    @Bean
    Replays replays(ParkedCharges parked, Charges charges, Outbox outbox, Transactions transactions) {
        return new Replays(parked, charges, outbox, transactions);
    }
}
