package io.github.zushw.charge.adapter.messaging;

import io.github.zushw.charge.application.ArchiveSentEvents;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** One batch each time, so a long backlog never holds the thread that also publishes events. */
@Component
@ConditionalOnProperty(name = "charge.archive.schedule", havingValue = "true", matchIfMissing = true)
class ArchiveSchedule {

    private final ArchiveSentEvents archive;

    ArchiveSchedule(ArchiveSentEvents archive) {
        this.archive = archive;
    }

    @Scheduled(fixedDelayString = "${charge.archive.period}")
    void run() {
        archive.archive();
    }
}
