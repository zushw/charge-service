package io.github.zushw.charge.adapter.messaging;

import io.github.zushw.charge.application.ArchiveSentEvents;
import io.github.zushw.charge.application.Charges;
import io.github.zushw.charge.application.EventSender;
import io.github.zushw.charge.application.Outbox;
import io.github.zushw.charge.application.OutboxPublisher;
import io.github.zushw.charge.application.PaymentProvider;
import io.github.zushw.charge.application.ProcessCharge;
import io.github.zushw.charge.application.ProviderHealth;
import io.github.zushw.charge.application.RequeueStuck;
import io.github.zushw.charge.application.Transactions;
import java.time.Clock;
import java.time.Duration;
import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.beans.factory.annotation.Value;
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
    ProcessCharge processCharge(Charges charges, PaymentProvider provider,
            @Value("${charge.processing.give-up-after}") Duration giveUpAfter) {
        return new ProcessCharge(charges, provider, Clock.systemUTC(), giveUpAfter);
    }

    @Bean
    RequeueStuck requeueStuck(Charges charges, Outbox outbox, Transactions transactions, ProviderHealth health,
            @Value("${charge.stuck.after}") Duration idle) {
        return new RequeueStuck(charges, outbox, transactions, health, Clock.systemUTC(), idle);
    }

    @Bean
    ArchiveSentEvents archiveSentEvents(Outbox outbox, @Value("${charge.archive.after}") Duration keep) {
        return new ArchiveSentEvents(outbox, Clock.systemUTC(), keep);
    }

    @Bean
    OutboxPublisher outboxPublisher(Outbox outbox, EventSender sender, Transactions transactions) {
        return new OutboxPublisher(outbox, sender, transactions, Clock.systemUTC());
    }
}
