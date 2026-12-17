package io.github.zushw.charge.adapter.messaging;

import io.github.zushw.charge.application.Charges;
import io.github.zushw.charge.application.EventSender;
import io.github.zushw.charge.application.Outbox;
import io.github.zushw.charge.application.OutboxPublisher;
import io.github.zushw.charge.application.PaymentProvider;
import io.github.zushw.charge.application.ProcessCharge;
import io.github.zushw.charge.application.Transactions;
import java.time.Clock;
import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.scheduling.annotation.EnableScheduling;

@Configuration(proxyBeanMethods = false)
@EnableScheduling
class MessagingConfiguration {

    @Bean
    NewTopic chargeCreatedTopic() {
        // One copy: the local broker is alone.
        return TopicBuilder.name(KafkaEventSender.TOPIC).partitions(3).replicas(1).build();
    }

    @Bean
    ProcessCharge processCharge(Charges charges, PaymentProvider provider) {
        return new ProcessCharge(charges, provider);
    }

    @Bean
    OutboxPublisher outboxPublisher(Outbox outbox, EventSender sender, Transactions transactions) {
        return new OutboxPublisher(outbox, sender, transactions, Clock.systemUTC());
    }
}
