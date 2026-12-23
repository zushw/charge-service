package io.github.zushw.charge.adapter.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.zushw.charge.Containers;
import io.github.zushw.charge.TestClients;
import io.github.zushw.charge.application.Charges;
import io.github.zushw.charge.application.ParkedCharges;
import io.github.zushw.charge.domain.Charge;
import io.github.zushw.charge.domain.ChargeStatus;
import io.github.zushw.charge.domain.Money;
import java.net.URI;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@SpringBootTest
@AutoConfigureMockMvc
@Import(Containers.class)
class OperatorApiIT {

    private static final String OPERATOR = "Bearer test-operator-key-of-32-characters";
    private static final String PARKED = "/v1/operator/parked";

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    Charges charges;

    @Autowired
    ParkedCharges parked;

    private String clientKey;
    private UUID client;

    @BeforeEach
    void start() {
        jdbc.sql("delete from parked_charge").update();
        clientKey = UUID.randomUUID().toString();
        client = TestClients.create(jdbc, clientKey);
    }

    @Test
    void listsWhatIsParked() throws Exception {
        var id = park("the provider kept failing");

        mvc.perform(asOperator(get(PARKED)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].chargeId").value(id.toString()))
                .andExpect(jsonPath("$[0].reason").value("the provider kept failing"))
                .andExpect(jsonPath("$[0].parkedAt").isNotEmpty());
    }

    @Test
    void announcesAReplayedChargeAgainOnce() throws Exception {
        var id = park("x");

        mvc.perform(asOperator(post(PARKED + "/" + id + "/replay"))).andExpect(status().isAccepted());
        mvc.perform(asOperator(post(PARKED + "/" + id + "/replay"))).andExpect(status().isNotFound());

        assertThat(announcements(id)).isOne();
        assertThat(parked.list(10)).isEmpty();
    }

    @Test
    void replaysEverythingParked() throws Exception {
        var first = park("x");
        var second = park("y");

        mvc.perform(asOperator(post(PARKED + "/replay")))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.replayed").value(2));

        assertThat(announcements(first)).isOne();
        assertThat(announcements(second)).isOne();
    }

    @Test
    void takesTheOldestThousandAndLeavesTheRestForTheNextCall() throws Exception {
        for (int i = 0; i < 1000; i++) {
            park("x");
        }
        var youngest = park("y");

        mvc.perform(asOperator(get(PARKED)))
                .andExpect(jsonPath("$.length()").value(1000))
                .andExpect(jsonPath("$[?(@.chargeId == '" + youngest + "')]").isEmpty());
        mvc.perform(asOperator(post(PARKED + "/replay"))).andExpect(jsonPath("$.replayed").value(1000));
        mvc.perform(asOperator(post(PARKED + "/replay"))).andExpect(jsonPath("$.replayed").value(1));

        assertThat(announcements(youngest)).isOne();
        assertThat(parked.list(10)).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {PARKED, "/v1/%6Fperator/parked", "/v1/operator;a=b/parked", "//v1/operator/parked"})
    void refusesAClientKeyHoweverThePathIsWritten(String path) throws Exception {
        park("secret of another client");

        var answer = mvc.perform(get(URI.create(path)).header(HttpHeaders.AUTHORIZATION, "Bearer " + clientKey))
                .andReturn().getResponse();

        assertThat(answer.getStatus()).isIn(400, 403, 404);
        assertThat(answer.getContentAsString()).doesNotContain("secret of another client");
    }

    @Test
    void refusesToReplayWithAClientKeyOrNone() throws Exception {
        var id = park("x");

        mvc.perform(post(PARKED + "/replay").header(HttpHeaders.AUTHORIZATION, "Bearer " + clientKey))
                .andExpect(status().isForbidden());
        mvc.perform(post(PARKED + "/" + id + "/replay")).andExpect(status().isUnauthorized());

        assertThat(announcements(id)).isZero();
    }

    @Test
    void refusesTheOperatorKeyOnClientRoutes() throws Exception {
        mvc.perform(asOperator(get("/v1/charges/" + UUID.randomUUID()))).andExpect(status().isForbidden());
    }

    private MockHttpServletRequestBuilder asOperator(MockHttpServletRequestBuilder request) {
        return request.header(HttpHeaders.AUTHORIZATION, OPERATOR);
    }

    private UUID park(String reason) {
        var id = UUID.randomUUID();
        charges.insert(new Charge(id, client, Money.of("1", "BRL"), null, ChargeStatus.PENDING, Instant.now()),
                id.toString(), "a".repeat(64));
        parked.park(id, reason, Instant.now());
        return id;
    }

    private long announcements(UUID id) {
        return jdbc.sql("select count(*) from outbox where charge_id = ?").param(id).query(Long.class).single();
    }
}
