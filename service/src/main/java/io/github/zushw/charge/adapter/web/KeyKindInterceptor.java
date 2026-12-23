package io.github.zushw.charge.adapter.web;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.boot.webmvc.error.ErrorController;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Each controller takes one kind of key, and one that is not named here takes neither. Decided by the
 * handler chosen, not by the path, which can be written in several ways.
 */
@Configuration(proxyBeanMethods = false)
class KeyKindInterceptor implements HandlerInterceptor, WebMvcConfigurer {

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this);
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
            throws IOException {
        if (!(handler instanceof HandlerMethod method)) {
            return true;
        }
        if (accepts(method.getBeanType(), request)) {
            return true;
        }
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.getWriter().write("""
                {"title":"Forbidden","status":403,"detail":"this key is not for this route"}""");
        return false;
    }

    private static boolean accepts(Class<?> controller, HttpServletRequest request) {
        boolean client = request.getAttribute(ApiKeyFilter.CLIENT_ID) != null;
        boolean operator = request.getAttribute(ApiKeyFilter.OPERATOR) != null;
        if (controller == ChargeController.class) {
            return client;
        }
        if (controller == OperatorController.class) {
            return operator;
        }
        // No key at all is a path ApiKeyFilter leaves open; the error page answers for any request.
        return !client && !operator || ErrorController.class.isAssignableFrom(controller);
    }
}
