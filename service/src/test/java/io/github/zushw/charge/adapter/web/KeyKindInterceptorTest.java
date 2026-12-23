package io.github.zushw.charge.adapter.web;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.method.HandlerMethod;

/** What happens to a controller nobody gave a kind of key; the two that have one are in the IT classes. */
class KeyKindInterceptorTest {

    private final MockHttpServletRequest request = new MockHttpServletRequest();
    private final MockHttpServletResponse response = new MockHttpServletResponse();

    @ParameterizedTest
    @ValueSource(strings = {ApiKeyFilter.CLIENT_ID, ApiKeyFilter.OPERATOR})
    void refusesEitherKeyOnAControllerThatDeclaresNone(String kind) throws Exception {
        request.setAttribute(kind, UUID.randomUUID());

        assertThat(new KeyKindInterceptor().preHandle(request, response, route())).isFalse();
        assertThat(response.getStatus()).isEqualTo(403);
        assertThat(response.getContentType()).startsWith("application/problem+json");
    }

    @Test
    void letsThroughARouteTheFilterLeftOpen() throws Exception {
        assertThat(new KeyKindInterceptor().preHandle(request, response, route())).isTrue();
    }

    private static HandlerMethod route() throws NoSuchMethodException {
        return new HandlerMethod(new Forgotten(), Forgotten.class.getDeclaredMethod("answer"));
    }

    static class Forgotten {

        void answer() {
        }
    }
}
