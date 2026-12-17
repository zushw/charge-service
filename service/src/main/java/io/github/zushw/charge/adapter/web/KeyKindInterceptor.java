package io.github.zushw.charge.adapter.web;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Each controller takes one kind of key. Decided by the handler chosen, not by the path, which can
 * be written in several ways.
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
        String needed = null;
        if (method.getBeanType() == OperatorController.class) {
            needed = ApiKeyFilter.OPERATOR;
        } else if (method.getBeanType() == ChargeController.class) {
            needed = ApiKeyFilter.CLIENT_ID;
        }
        if (needed == null || request.getAttribute(needed) != null) {
            return true;
        }
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.getWriter().write("""
                {"title":"Forbidden","status":403,"detail":"this key is not for this route"}""");
        return false;
    }
}
