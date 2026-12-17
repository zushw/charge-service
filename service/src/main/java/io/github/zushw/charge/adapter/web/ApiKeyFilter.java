package io.github.zushw.charge.adapter.web;

import io.github.zushw.charge.application.ApiClients;
import io.github.zushw.charge.application.Sha256;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Every path needs a client key, except the health ones, matched exactly. */
@Component
class ApiKeyFilter extends OncePerRequestFilter {

    static final String CLIENT_ID = "charge.clientId";

    private static final String SCHEME = "Bearer ";
    private static final Set<String> OPEN =
            Set.of("/actuator/health", "/actuator/health/liveness", "/actuator/health/readiness");

    private final ApiClients clients;

    ApiKeyFilter(ApiClients clients) {
        this.clients = clients;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return OPEN.contains(request.getRequestURI());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        var client = clientOf(request.getHeader(HttpHeaders.AUTHORIZATION));
        if (client.isEmpty()) {
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setHeader(HttpHeaders.WWW_AUTHENTICATE, "Bearer");
            response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
            response.getWriter().write("""
                    {"title":"Unauthorized","status":401,"detail":"a valid API key is required"}""");
            return;
        }
        request.setAttribute(CLIENT_ID, client.get());
        chain.doFilter(request, response);
    }

    private Optional<UUID> clientOf(String authorization) {
        if (authorization == null || !authorization.startsWith(SCHEME)) {
            return Optional.empty();
        }
        return clients.findIdByKeyHash(Sha256.hex(authorization.substring(SCHEME.length())));
    }
}
