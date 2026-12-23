package io.github.zushw.charge.adapter.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zaxxer.hikari.HikariDataSource;
import io.github.zushw.charge.Containers;
import io.github.zushw.charge.TestClients;
import io.github.zushw.charge.application.ApiClients;
import io.github.zushw.charge.application.Charges;
import io.github.zushw.charge.application.Outbox;
import io.github.zushw.charge.application.ParkedCharges;
import io.github.zushw.charge.application.Transactions;
import java.sql.SQLException;
import java.util.UUID;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.transaction.TransactionSystemException;

/** What a caller is told when the database cannot be reached, and when something else breaks. */
@SpringBootTest(properties = "charge.outbox.schedule=false")
@AutoConfigureMockMvc
@Import(Containers.class)
class DatabaseAwayIT {

    private static final String OPERATOR = "Bearer test-operator-key-of-32-characters";

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    DataSource dataSource;

    @MockitoSpyBean
    ApiClients clients;

    @MockitoSpyBean
    Charges charges;

    @MockitoSpyBean
    ParkedCharges parked;

    @MockitoSpyBean
    Transactions transactions;

    @MockitoSpyBean
    Outbox outbox;

    private String key;

    @BeforeEach
    void client() {
        key = UUID.randomUUID().toString();
        TestClients.create(jdbc, key);
    }

    @Test
    void saysToTryAgainWhenTheKeyCannotBeLookedUp() throws Exception {
        doThrow(away()).when(clients).findIdByKeyHash(any());

        tryAgain(mvc.perform(get("/v1/charges/" + UUID.randomUUID()).header("Authorization", "Bearer " + key)));
    }

    @Test
    void saysToTryAgainWhenNoTransactionCanBeOpened() throws Exception {
        doThrow(new CannotCreateTransactionException("no connection")).when(transactions).run(any());

        tryAgain(mvc.perform(post("/v1/charges").header("Authorization", "Bearer " + key)
                .header("Idempotency-Key", "away-1").contentType(MediaType.APPLICATION_JSON)
                .content("{\"amount\": \"10.00\", \"currency\": \"BRL\"}")));
    }

    @Test
    void saysToTryAgainToTheOperatorToo() throws Exception {
        doThrow(away()).when(parked).list(anyInt());

        tryAgain(mvc.perform(get("/v1/operator/parked").header("Authorization", OPERATOR)));
    }

    /** A real loss, not a chosen exception: the server ends the session in the middle of the writing. */
    @Test
    void saysToTryAgainWhenTheConnectionDiesInTheMiddleOfACreation() throws Exception {
        doAnswer(call -> jdbc.sql("select pg_terminate_backend(pg_backend_pid())").query(Boolean.class).single())
                .when(outbox).add(any());

        tryAgain(mvc.perform(post("/v1/charges").header("Authorization", "Bearer " + key)
                .header("Idempotency-Key", "lost-midway").contentType(MediaType.APPLICATION_JSON)
                .content("{\"amount\": \"10.00\", \"currency\": \"BRL\"}")));
    }

    @Test
    void saysToTryAgainWhenACommitFailsOrAQueryTimesOut() throws Exception {
        doThrow(new TransactionSystemException("JDBC commit failed")).when(parked).list(anyInt());
        tryAgain(mvc.perform(get("/v1/operator/parked").header("Authorization", OPERATOR)));

        doThrow(new QueryTimeoutException("too slow")).when(parked).list(anyInt());
        tryAgain(mvc.perform(get("/v1/operator/parked").header("Authorization", OPERATOR)));
    }

    @Test
    void answersAnUnexpectedErrorInTheSameFormatWithoutSayingWhat() throws Exception {
        doThrow(new IllegalStateException("secret internal detail")).when(charges).findById(any(), any());

        var body = mvc.perform(get("/v1/charges/" + UUID.randomUUID()).header("Authorization", "Bearer " + key))
                .andExpect(status().isInternalServerError())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andReturn().getResponse().getContentAsString();

        assertThat(body).doesNotContain("secret");
    }

    @Test
    void waitsAFewSecondsAtMostForAConnection() {
        assertThat(((HikariDataSource) dataSource).getConnectionTimeout()).isEqualTo(3000);
        assertThat(((HikariDataSource) dataSource).getValidationTimeout()).isLessThan(3000);
    }

    private static CannotGetJdbcConnectionException away() {
        return new CannotGetJdbcConnectionException("no connection", new SQLException("refused"));
    }

    private static void tryAgain(ResultActions answer) throws Exception {
        answer.andExpect(status().isServiceUnavailable())
                .andExpect(header().string("Retry-After", "1"))
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(503));
    }
}
