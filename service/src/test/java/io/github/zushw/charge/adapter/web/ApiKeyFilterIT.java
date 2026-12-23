package io.github.zushw.charge.adapter.web;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.zushw.charge.Containers;
import io.github.zushw.charge.TestClients;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@Import(Containers.class)
class ApiKeyFilterIT {

    private static final String PATH = "/v1/charges/" + UUID.randomUUID();

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"Bearer not-a-key", "Bearer ", "Basic dXNlcjpwYXNz", "not-a-key"})
    void refusesARequestWithoutAClientKey(String authorization) throws Exception {
        var request = get(PATH);
        if (authorization != null) {
            request.header(HttpHeaders.AUTHORIZATION, authorization);
        }

        mvc.perform(request)
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "Bearer"))
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON));
    }

    @ParameterizedTest
    @ValueSource(strings = {"/", "/v1", "//v1/charges", "/actuator", "/actuator/health/../../v1/charges",
            "/actuator/prometheus/extra", "/actuator/metrics"})
    void closesEveryPathButTheOpenOnes(String path) throws Exception {
        mvc.perform(get(java.net.URI.create(path))).andExpect(status().isUnauthorized());
    }

    @ParameterizedTest
    @ValueSource(strings = {"/actuator/health", "/actuator/health/liveness", "/actuator/health/readiness",
            "/actuator/prometheus"})
    void leavesTheHealthAndMetricsPathsOpen(String path) throws Exception {
        mvc.perform(get(path)).andExpect(status().isOk());
    }

    @Test
    void letsAKnownKeyThrough() throws Exception {
        TestClients.create(jdbc, "the-key-of-the-filter-test");

        mvc.perform(get(PATH).header(HttpHeaders.AUTHORIZATION, "Bearer the-key-of-the-filter-test"))
                .andExpect(status().isNotFound());
    }
}
