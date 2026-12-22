package io.github.zushw.charge.adapter.web;

import io.github.zushw.charge.application.ApiClients;
import io.github.zushw.charge.application.Sha256;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Every path needs a client or the operator key, except the health ones, the metrics and, when they are
 * switched on, the route contract and its screen. Each open path is matched exactly: the path compared is
 * the one as sent, so a prefix could be walked out of with "..".
 */
@Component
class ApiKeyFilter extends OncePerRequestFilter {

    static final String CLIENT_ID = "charge.clientId";
    static final String OPERATOR = "charge.operator";

    private static final Logger LOG = LoggerFactory.getLogger(ApiKeyFilter.class);
    private static final int SHORTEST_OPERATOR_KEY = 32;

    private static final String SCHEME = "Bearer ";
    private static final Set<String> OPEN =
            Set.of("/actuator/health", "/actuator/health/liveness", "/actuator/health/readiness",
                    "/actuator/prometheus");
    private static final Set<String> CONTRACT = Set.of("/v3/api-docs", "/v3/api-docs.yaml");
    /** The screen and the files it loads; it reads the contract, so it is open only along with it. */
    private static final Set<String> SCREEN = Set.of("/v3/api-docs/swagger-config", "/swagger-ui.html",
            "/swagger-ui/index.html", "/swagger-ui/swagger-ui.css", "/swagger-ui/index.css",
            "/swagger-ui/swagger-ui-bundle.js", "/swagger-ui/swagger-ui-standalone-preset.js",
            "/swagger-ui/swagger-initializer.js", "/swagger-ui/favicon-16x16.png", "/swagger-ui/favicon-32x32.png");

    private final ApiClients clients;

    private final byte[] operatorKeyHash;

    private final Set<String> open;

    ApiKeyFilter(ApiClients clients, @Value("${charge.operator.api-key}") String operatorKey,
            @Value("${springdoc.api-docs.enabled:false}") boolean contract,
            @Value("${springdoc.swagger-ui.enabled:false}") boolean screen) {
        this.clients = clients;
        var paths = new HashSet<>(OPEN);
        if (contract) {
            paths.addAll(CONTRACT);
        }
        if (contract && screen) {
            paths.addAll(SCREEN);
        }
        this.open = Set.copyOf(paths);
        // Spring leaves an unset variable as the literal placeholder.
        if (operatorKey.startsWith("${") || operatorKey.length() < SHORTEST_OPERATOR_KEY) {
            throw new IllegalStateException("environment variable OPERATOR_API_KEY is not set or is shorter than "
                    + SHORTEST_OPERATOR_KEY + " characters");
        }
        this.operatorKeyHash = Sha256.hex(operatorKey).getBytes(StandardCharsets.US_ASCII);
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return open.contains(request.getRequestURI());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        var authorization = request.getHeader(HttpHeaders.AUTHORIZATION);
        boolean operator = isOperator(authorization);
        Optional<UUID> client;
        try {
            client = operator ? Optional.empty() : clientOf(authorization);
        } catch (DataAccessException e) {
            refuseUnchecked(response, e);
            return;
        }
        if (!operator && client.isEmpty()) {
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setHeader(HttpHeaders.WWW_AUTHENTICATE, "Bearer");
            response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
            response.getWriter().write("""
                    {"title":"Unauthorized","status":401,"detail":"a valid API key is required"}""");
            return;
        }
        if (operator) {
            request.setAttribute(OPERATOR, Boolean.TRUE);
        } else {
            request.setAttribute(CLIENT_ID, client.get());
        }
        chain.doFilter(request, response);
    }

    /** The key could not be checked, so nothing goes through. This runs before the error handler exists. */
    private static void refuseUnchecked(HttpServletResponse response, DataAccessException failure)
            throws IOException {
        boolean away = DatabaseAway.is(failure);
        if (away) {
            // One line: during an outage every request passes here.
            LOG.warn("a key could not be checked, the database is away: {}", failure.getMessage());
        } else {
            LOG.error("a key could not be checked", failure);
        }
        response.setStatus(away ? HttpServletResponse.SC_SERVICE_UNAVAILABLE
                : HttpServletResponse.SC_INTERNAL_SERVER_ERROR);
        if (away) {
            response.setHeader(HttpHeaders.RETRY_AFTER, DatabaseAway.RETRY_AFTER_SECONDS);
        }
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.getWriter().write(away ? """
                {"title":"Service Unavailable","status":503,"detail":"%s"}""".formatted(DatabaseAway.DETAIL) : """
                {"title":"Internal Server Error","status":500}""");
    }

    /** Hashes are compared, in constant time: neither the length nor a prefix of the key leaks. */
    private boolean isOperator(String authorization) {
        return authorization != null && authorization.startsWith(SCHEME) && MessageDigest.isEqual(operatorKeyHash,
                Sha256.hex(authorization.substring(SCHEME.length())).getBytes(StandardCharsets.US_ASCII));
    }

    private Optional<UUID> clientOf(String authorization) {
        if (authorization == null || !authorization.startsWith(SCHEME)) {
            return Optional.empty();
        }
        return clients.findIdByKeyHash(Sha256.hex(authorization.substring(SCHEME.length())));
    }
}
