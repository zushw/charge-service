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
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Every path needs a client or the operator key, except the health ones and the metrics, matched exactly. */
@Component
class ApiKeyFilter extends OncePerRequestFilter {

    static final String CLIENT_ID = "charge.clientId";
    static final String OPERATOR = "charge.operator";

    private static final int SHORTEST_OPERATOR_KEY = 32;

    private static final String SCHEME = "Bearer ";
    private static final Set<String> OPEN =
            Set.of("/actuator/health", "/actuator/health/liveness", "/actuator/health/readiness",
                    "/actuator/prometheus");

    private final ApiClients clients;

    private final byte[] operatorKeyHash;

    ApiKeyFilter(ApiClients clients, @Value("${charge.operator.api-key}") String operatorKey) {
        this.clients = clients;
        // Spring leaves an unset variable as the literal placeholder.
        if (operatorKey.startsWith("${") || operatorKey.length() < SHORTEST_OPERATOR_KEY) {
            throw new IllegalStateException("environment variable OPERATOR_API_KEY is not set or is shorter than "
                    + SHORTEST_OPERATOR_KEY + " characters");
        }
        this.operatorKeyHash = Sha256.hex(operatorKey).getBytes(StandardCharsets.US_ASCII);
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return OPEN.contains(request.getRequestURI());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        var authorization = request.getHeader(HttpHeaders.AUTHORIZATION);
        boolean operator = isOperator(authorization);
        var client = operator ? Optional.<UUID>empty() : clientOf(authorization);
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
