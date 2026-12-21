package io.github.zushw.charge.adapter.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.github.zushw.charge.Containers;
import java.net.URI;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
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
            "/swagger-ui/swagger-ui-standalone-preset.js", "/swagger-ui/swagger-initializer.js"})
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
    @ValueSource(strings = {"/v1/operator/parked", "/swagger-ui/../v1/operator/parked",
            "/v3/api-docs/../../v1/operator/parked", "/swagger-ui/..;/v1/operator/parked"})
    void keepsEveryOtherPathClosed(String path) throws Exception {
        mvc.perform(get(URI.create(path))).andExpect(status().isUnauthorized());
    }
}
