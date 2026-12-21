package io.github.zushw.charge.adapter.messaging;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

/** The check has to outlive the first time everything was in place: Kafka can lose its topics later. */
class TopicsScheduleTest {

    @Test
    void asksAgainAfterItWasToldEverythingWasInPlace() {
        var asked = new AtomicInteger();
        var schedule = new TopicsSchedule(() -> {
            asked.incrementAndGet();
            return true;
        });

        schedule.check();
        schedule.check();
        schedule.check();

        assertThat(asked).hasValue(3);
    }

    @Test
    void doesNotFailWhenKafkaCannotBeAsked() {
        var schedule = new TopicsSchedule(() -> false);

        schedule.check();
        schedule.check();
    }
}
