package io.github.zushw.charge;

import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Creates API clients the way only the database can: there is no route for it. */
public final class TestClients {

    public static UUID create(JdbcClient jdbc, String apiKey) {
        var id = UUID.randomUUID();
        jdbc.sql("""
                insert into api_client (id, name, api_key_hash, created_at)
                values (?, 'test', encode(sha256(convert_to(?, 'UTF8')), 'hex'), now())""")
                .params(id, apiKey)
                .update();
        return id;
    }
}
