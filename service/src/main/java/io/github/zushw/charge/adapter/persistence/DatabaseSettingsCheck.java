package io.github.zushw.charge.adapter.persistence;

import java.util.regex.Pattern;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;
import org.springframework.stereotype.Component;

/** Spring leaves an unset variable as the literal placeholder; this stops the start and names it. */
@Component
class DatabaseSettingsCheck implements BeanPostProcessor {

    private static final Pattern UNSET = Pattern.compile("\\$\\{(DB_[A-Z]+)}");

    @Override
    public Object postProcessAfterInitialization(Object bean, String beanName) {
        if (bean instanceof JdbcConnectionDetails details) {
            require(details.getJdbcUrl());
            require(details.getUsername());
            require(details.getPassword());
        }
        return bean;
    }

    private static void require(String value) {
        var unset = UNSET.matcher(value == null ? "" : value);
        if (unset.matches()) {
            throw new IllegalStateException("environment variable " + unset.group(1) + " is not set");
        }
    }
}
