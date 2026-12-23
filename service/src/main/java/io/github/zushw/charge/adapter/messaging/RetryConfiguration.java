package io.github.zushw.charge.adapter.messaging;

import io.github.zushw.charge.application.GaveUpException;
import io.github.zushw.charge.application.ProviderUnavailableException;
import java.time.Duration;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.retrytopic.RetryTopicConfiguration;
import org.springframework.kafka.retrytopic.RetryTopicConfigurationBuilder;
import org.springframework.kafka.retrytopic.RetryTopicConfigurationSupport;
import org.springframework.kafka.retrytopic.SameIntervalTopicReuseStrategy;
import org.springframework.util.backoff.BackOff;
import org.springframework.util.backoff.BackOffExecution;
import org.springframework.util.backoff.FixedBackOff;

/**
 * A message that fails moves to a retry topic of its own wait, so it holds nothing behind it. After
 * the last wait it goes to the dead letter topic and its charge is parked.
 */
@Configuration
class RetryConfiguration extends RetryTopicConfigurationSupport {

    @Bean
    RetryTopicConfiguration chargeRetries(KafkaTemplate<Object, Object> kafka,
            @Value("${charge.retry.waits}") List<Duration> waits,
            @Value("${charge.processing.threads}") int threads) {
        return RetryTopicConfigurationBuilder.newInstance()
                .includeTopic(KafkaEventSender.TOPIC)
                .maxAttempts(waits.size() + 1)
                .customBackoff(inSequence(waits))
                .suffixTopicsWithIndexValues()
                // Equal waits still get a topic each.
                .sameIntervalTopicReuseStrategy(SameIntervalTopicReuseStrategy.MULTIPLE_TOPICS)
                // One thread for each partition of every topic of the chain; more would stay idle.
                .concurrency(threads)
                .autoCreateTopics(true, 3, (short) 1)
                .dltHandlerMethod("chargeCreatedListener", "giveUp")
                .create(kafka);
    }

    /**
     * Spring gives some kinds of failure no second attempt; here only what no retry can mend is one:
     * an unreadable message, and a charge the provider's absence has held for too long.
     */
    @Override
    protected void manageNonBlockingFatalExceptions(List<Class<? extends Throwable>> fatal) {
        fatal.clear();
        fatal.add(UnreadableMessageException.class);
        fatal.add(GaveUpException.class);
    }

    /**
     * While the provider is down, or the database cannot record a parked charge, a message is
     * redelivered where it is, every second and without end: it moves to no retry topic, so no
     * attempt is spent, and nothing behind it is read.
     */
    @Override
    protected void configureBlockingRetries(BlockingRetriesConfigurer blocking) {
        blocking.retryOn(ProviderUnavailableException.class, ParkingFailedException.class)
                .backOff(new FixedBackOff(1000, FixedBackOff.UNLIMITED_ATTEMPTS));
    }

    private static BackOff inSequence(List<Duration> waits) {
        return () -> {
            var rest = waits.iterator();
            return () -> rest.hasNext() ? rest.next().toMillis() : BackOffExecution.STOP;
        };
    }
}
