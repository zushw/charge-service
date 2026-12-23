package io.github.zushw.charge.adapter.persistence;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;

class DatabaseSettingsCheckTest {

    private final DatabaseSettingsCheck check = new DatabaseSettingsCheck();

    @ParameterizedTest
    @CsvSource({
        "${DB_URL}, user, secret, DB_URL",
        "jdbc:postgresql://db/charges, ${DB_USERNAME}, secret, DB_USERNAME",
        "jdbc:postgresql://db/charges, user, ${DB_PASSWORD}, DB_PASSWORD",
    })
    void namesTheVariableThatIsMissing(String url, String username, String password, String variable) {
        assertThatThrownBy(() -> check.postProcessAfterInitialization(details(url, username, password), "db"))
                .hasMessageContaining("environment variable " + variable + " is not set");
    }

    @Test
    void acceptsCompleteSettings() {
        assertThatCode(() -> check.postProcessAfterInitialization(
                details("jdbc:postgresql://db/charges", "user", "secret"), "db"))
                .doesNotThrowAnyException();
    }

    private static JdbcConnectionDetails details(String url, String username, String password) {
        return new JdbcConnectionDetails() {
            @Override
            public String getJdbcUrl() {
                return url;
            }

            @Override
            public String getUsername() {
                return username;
            }

            @Override
            public String getPassword() {
                return password;
            }
        };
    }
}
