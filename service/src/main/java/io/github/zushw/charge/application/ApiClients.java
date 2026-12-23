package io.github.zushw.charge.application;

import java.util.Optional;
import java.util.UUID;

/** The programs allowed to call the service. Only the hash of a key is ever stored. */
public interface ApiClients {

    Optional<UUID> findIdByKeyHash(String keyHash);
}
