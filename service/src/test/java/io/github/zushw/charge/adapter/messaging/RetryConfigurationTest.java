package io.github.zushw.charge.adapter.messaging;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class RetryConfigurationTest {

    /** Spring's own list would send a ClassCastException, among others, straight to the dead letters. */
    @Test
    void retriesEveryKindOfFailureButAnUnreadableMessage() {
        List<Class<? extends Throwable>> fatal = new ArrayList<>(List.of(ClassCastException.class));

        new RetryConfiguration().manageNonBlockingFatalExceptions(fatal);

        assertThat(fatal).containsExactly(UnreadableMessageException.class);
    }
}
