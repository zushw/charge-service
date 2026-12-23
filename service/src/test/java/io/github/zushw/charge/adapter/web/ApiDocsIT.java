package io.github.zushw.charge.adapter.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.github.zushw.charge.Containers;
import java.net.URI;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(properties = {"springdoc.api-docs.enabled=true", "springdoc.swagger-ui.enabled=true"})
@AutoConfigureMockMvc
@Import(Containers.class)
class ApiDocsIT {

    @Autowired
    MockMvc mvc;

    @ParameterizedTest
    @ValueSource(strings = {"/v3/api-docs", "/v3/api-docs/swagger-config", "/swagger-ui/index.html",
            "/swagger-ui/swagger-ui.css", "/swagger-ui/index.css", "/swagger-ui/swagger-ui-bundle.js",
            "/swagger-ui/swagger-ui-standalone-preset.js", "/swagger-ui/swagger-initializer.js", "/v3/api-docs.yaml",
            "/swagger-ui/favicon-16x16.png", "/swagger-ui/favicon-32x32.png"})
    void servesTheDocumentAndTheScreenWithoutAKey(String path) throws Exception {
        mvc.perform(get(path)).andExpect(status().isOk());
    }

    @Test
    void sendsTheShortAddressToTheScreenWithoutAKey() throws Exception {
        mvc.perform(get("/swagger-ui.html")).andExpect(status().is3xxRedirection());
    }

    @Test
    void listsTheRoutesOfTheServiceAndNoOther() throws Exception {
        var document = mvc.perform(get("/v3/api-docs")).andReturn().getResponse().getContentAsString();

        Map<String, Object> paths = JsonPath.read(document, "$.paths");

        assertThat(paths).containsOnlyKeys("/v1/charges", "/v1/charges/{id}", "/v1/operator/parked",
                "/v1/operator/parked/{chargeId}/replay", "/v1/operator/parked/replay");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "post | /v1/charges                             | clientKey   | 201,400,401,403,409,415,422,503",
            "get  | /v1/charges/{id}                        | clientKey   | 200,400,401,403,404,503",
            "get  | /v1/operator/parked                     | operatorKey | 200,401,403,503",
            "post | /v1/operator/parked/{chargeId}/replay   | operatorKey | 202,400,401,403,404,503",
            "post | /v1/operator/parked/replay              | operatorKey | 202,401,403,503"})
    void saysWhichKeyARouteTakesAndWhatItAnswers(String method, String path, String key, String statuses)
            throws Exception {
        var operation = "$.paths['" + path + "']." + method;

        Map<String, Object> responses = JsonPath.read(document(), operation + ".responses");
        List<Map<String, Object>> security = JsonPath.read(document(), operation + ".security");

        assertThat(responses).containsOnlyKeys(statuses.split(","));
        assertThat(security).singleElement().satisfies(scheme -> assertThat(scheme).containsOnlyKeys(key));
    }

    @Test
    void saysWhatACreationTakes() throws Exception {
        var document = document();
        var create = "$.paths['/v1/charges'].post";

        List<String> parameters = JsonPath.read(document, create + ".parameters[*].name");
        List<String> headers = JsonPath.read(document, create + ".parameters[?(@.in=='header' && @.required)].name");
        Map<String, Map<String, Object>> fields = JsonPath.read(document, "$.components.schemas.ChargeRequest.properties");
        List<String> required = JsonPath.read(document, "$.components.schemas.ChargeRequest.required");

        assertThat(parameters).containsExactly("Idempotency-Key");
        assertThat(headers).containsExactly("Idempotency-Key");
        assertThat(fields).containsOnlyKeys("amount", "currency", "description");
        assertThat(fields.values()).allSatisfy(field -> assertThat(field).containsEntry("type", "string"));
        assertThat(required).containsExactlyInAnyOrder("amount", "currency");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "get  | /v1/charges/{id}                      | id",
            "post | /v1/operator/parked/{chargeId}/replay | chargeId"})
    void namesTheParameterInThePath(String method, String path, String name) throws Exception {
        List<String> parameters = JsonPath.read(document(),
                "$.paths['" + path + "']." + method + ".parameters[?(@.in=='path')].name");

        assertThat(parameters).containsExactly(name);
    }

    private String document() throws Exception {
        return mvc.perform(get("/v3/api-docs")).andReturn().getResponse().getContentAsString();
    }

    @ParameterizedTest
    @ValueSource(strings = {"/v1/operator/parked", "/swagger-ui/../v1/operator/parked",
            "/v3/api-docs/../../v1/operator/parked", "/swagger-ui/..;/v1/operator/parked"})
    void keepsEveryOtherPathClosed(String path) throws Exception {
        mvc.perform(get(URI.create(path))).andExpect(status().isUnauthorized());
    }
}
