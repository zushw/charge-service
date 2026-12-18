package io.github.zushw.charge.adapter.messaging;

import io.github.zushw.charge.application.RequeueStuck;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "charge.stuck.schedule", havingValue = "true", matchIfMissing = true)
class StuckSchedule {

    private final RequeueStuck requeue;

    StuckSchedule(RequeueStuck requeue) {
        this.requeue = requeue;
    }

    @Scheduled(fixedDelayString = "${charge.stuck.period}")
    void run() {
        requeue.requeue();
    }
}
