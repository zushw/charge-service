package io.github.zushw.charge.adapter.web;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.IntegerSchema;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.ObjectSchema;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.media.StringSchema;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** What the route contract says once for every route: the two keys and the refusals they bring. */
@Configuration(proxyBeanMethods = false)
class OpenApiConfiguration {

    static final String CLIENT_KEY = "clientKey";
    static final String OPERATOR_KEY = "operatorKey";

    static final String PROBLEM = "application/problem+json";
    static final String PROBLEM_SCHEMA = "#/components/schemas/Problem";

    @Bean
    OpenAPI contract() {
        return new OpenAPI()
                .info(new Info().title("charge-service").version("v1").description(
                        "Charges processed once under retries, crashes and messages delivered twice. "
                                + "Any route can also answer 406 (nothing it can send is accepted) or 500."))
                .components(new Components()
                        .addSecuritySchemes(CLIENT_KEY, bearer("The key of one client of the service"))
                        .addSecuritySchemes(OPERATOR_KEY, bearer("The key of whoever operates the service")));
    }

    /** Added after the routes are read, when the schemas found in them are already in place. */
    @Bean
    OpenApiCustomizer refusalsOfEveryRoute() {
        return document -> {
            document.getComponents().addSchemas("Problem", problem());
            document.getPaths().values().forEach(path -> path.readOperations().forEach(operation -> operation
                    .getResponses()
                    .addApiResponse("401", refusal("No key, or one the service does not know"))
                    .addApiResponse("403", refusal("The key is of the other kind"))
                    .addApiResponse("503", refusal("The database cannot be reached; try again (Retry-After)"))));
        };
    }

    private static SecurityScheme bearer(String description) {
        return new SecurityScheme().type(SecurityScheme.Type.HTTP).scheme("bearer").description(description);
    }

    /** RFC 9457, as the service writes it. */
    private static Schema<?> problem() {
        return new ObjectSchema()
                .addProperty("title", new StringSchema())
                .addProperty("status", new IntegerSchema())
                .addProperty("detail", new StringSchema())
                .addProperty("instance", new StringSchema());
    }

    private static ApiResponse refusal(String description) {
        return new ApiResponse().description(description).content(new Content()
                .addMediaType(PROBLEM, new MediaType().schema(new Schema<>().$ref(PROBLEM_SCHEMA))));
    }
}
