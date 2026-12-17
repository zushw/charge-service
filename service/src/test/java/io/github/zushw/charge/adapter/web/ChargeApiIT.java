package io.github.zushw.charge.adapter.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.github.zushw.charge.PostgresContainer;
import io.github.zushw.charge.TestClients;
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
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

@SpringBootTest
@AutoConfigureMockMvc
@Import(PostgresContainer.class)
class ChargeApiIT {

    private static final String BODY = """
            {"amount": "10.5", "currency": "BRL", "description": "monthly fee"}""";

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    String key;
    UUID client;

    @BeforeEach
    void newClient() {
        key = UUID.randomUUID().toString();
        client = TestClients.create(jdbc, key);
    }

    @Test
    void createsAChargeAndReadsItBack() throws Exception {
        var created = create("order-1", BODY)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.amount").value("10.50"))
                .andExpect(jsonPath("$.currency").value("BRL"))
                .andExpect(jsonPath("$.description").value("monthly fee"))
                .andExpect(jsonPath("$.createdAt").isString())
                .andReturn();
        String location = created.getResponse().getHeader(HttpHeaders.LOCATION);

        assertThat(location).isEqualTo("/v1/charges/" + field(created, "$.id"));
        var read = read(location, key).andExpect(status().isOk()).andReturn();
        assertThat(read.getResponse().getContentAsString())
                .isEqualTo(created.getResponse().getContentAsString());
    }

    @Test
    void answersARepeatedRequestWithTheFirstAnswer() throws Exception {
        var first = create("order-1", BODY).andReturn().getResponse();
        var second = create("order-1", BODY.replace("10.5", "10.50")).andReturn().getResponse();

        assertThat(second.getStatus()).isEqualTo(201);
        assertThat(second.getContentAsString()).isEqualTo(first.getContentAsString());
        assertThat(second.getHeader(HttpHeaders.LOCATION)).isEqualTo(first.getHeader(HttpHeaders.LOCATION));
        assertThat(rows()).isOne();
    }

    @Test
    void refusesTheSameKeyWithAnotherBody() throws Exception {
        create("order-1", BODY);

        problem(create("order-1", BODY.replace("10.5", "99")), 422);
        assertThat(rows()).isOne();
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "", "not json", "[]",
        "{\"currency\": \"BRL\"}",
        "{\"amount\": 10.5, \"currency\": \"BRL\"}",
        "{\"amount\": \"0\", \"currency\": \"BRL\"}",
        "{\"amount\": \"1.001\", \"currency\": \"BRL\"}",
        "{\"amount\": \"1\"}",
        "{\"amount\": \"1\", \"currency\": 986}",
        "{\"amount\": \"1\", \"currency\": \"BRL\", \"description\": 7}",
    })
    void refusesAnInvalidBodyWithoutSpendingTheKey(String body) throws Exception {
        problem(create("order-1", body), 400);

        create("order-1", BODY).andExpect(status().isCreated());
    }

    @Test
    void requiresTheIdempotencyKey() throws Exception {
        problem(mvc.perform(post("/v1/charges")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + key)
                .contentType(MediaType.APPLICATION_JSON)
                .content(BODY)), 400);
        assertThat(rows()).isZero();
    }

    @Test
    void showsAnotherClientsChargeAsMissing() throws Exception {
        String location = create("order-1", BODY).andReturn().getResponse().getHeader(HttpHeaders.LOCATION);
        String otherKey = UUID.randomUUID().toString();
        TestClients.create(jdbc, otherKey);

        problem(read(location, otherKey), 404);
        problem(read("/v1/charges/" + UUID.randomUUID(), key), 404);
    }

    private ResultActions create(String idempotencyKey, String body) throws Exception {
        return mvc.perform(post("/v1/charges")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + key)
                .header("Idempotency-Key", idempotencyKey)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private ResultActions read(String location, String apiKey) throws Exception {
        return mvc.perform(get(location).header(HttpHeaders.AUTHORIZATION, "Bearer " + apiKey));
    }

    private static void problem(ResultActions result, int expected) throws Exception {
        result.andExpect(status().is(expected))
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON));
    }

    private static String field(MvcResult result, String path) throws Exception {
        return JsonPath.read(result.getResponse().getContentAsString(), path);
    }

    private long rows() {
        return jdbc.sql("select count(*) from charge where client_id = ?")
                .param(client)
                .query(Long.class)
                .single();
    }
}
