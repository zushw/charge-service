package io.github.zushw.charge.adapter.persistence;

import io.github.zushw.charge.application.ApiClients;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class JdbcApiClients implements ApiClients {

    private final JdbcClient jdbc;

    JdbcApiClients(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Optional<UUID> findIdByKeyHash(String keyHash) {
        return jdbc.sql("select id from api_client where api_key_hash = cast(? as char(64))")
                .param(keyHash)
                .query(UUID.class)
                .optional();
    }
}
