package io.github.zushw.charge.adapter.messaging;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.kafka.listener.DefaultErrorHandler;

class MessagingConfigurationTest {

    /** Spring skips some failures after one attempt unless told otherwise. */
    @ParameterizedTest
    @ValueSource(classes = {ClassCastException.class, NoSuchMethodException.class,
            org.springframework.messaging.converter.MessageConversionException.class,
            org.springframework.kafka.support.serializer.DeserializationException.class})
    void retriesEveryKindOfFailure(Class<? extends Exception> failure) {
        var handler = (DefaultErrorHandler) new MessagingConfiguration().retryUntilItWorks();

        assertThat(handler.removeClassification(failure)).isNotEqualTo(Boolean.FALSE);
    }
}
