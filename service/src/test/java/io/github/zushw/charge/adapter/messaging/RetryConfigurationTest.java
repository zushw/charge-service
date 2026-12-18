package io.github.zushw.charge.adapter.messaging;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.zushw.charge.application.GaveUpException;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class RetryConfigurationTest {

    /**
     * Spring's own list would send a ClassCastException, among others, straight to the dead letters;
     * here only what no retry can mend goes there.
     */
    @Test
    void retriesEveryKindOfFailureButWhatNoRetryCanMend() {
        List<Class<? extends Throwable>> fatal = new ArrayList<>(List.of(ClassCastException.class));

        new RetryConfiguration().manageNonBlockingFatalExceptions(fatal);

        assertThat(fatal).containsExactlyInAnyOrder(UnreadableMessageException.class, GaveUpException.class);
    }
}
