package io.github.zushw.charge.application;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

class InMemoryOutbox implements Outbox {

    final List<ChargeCreated> added = new ArrayList<>();
    final Map<UUID, Instant> published = new LinkedHashMap<>();
    final Map<UUID, String> failed = new LinkedHashMap<>();
    final List<UUID> archived = new ArrayList<>();

    @Override
    public void add(ChargeCreated event) {
        added.add(event);
    }

    @Override
    public List<Pending> lockPending(int limit) {
        return added.stream()
                .filter(e -> !published.containsKey(e.eventId()))
                .limit(limit)
                .map(e -> new Pending(e.eventId(), e.charge().id(), e.charge().id().toString()))
                .toList();
    }

    @Override
    public void markPublished(UUID eventId, Instant at) {
        published.put(eventId, at);
    }

    @Override
    public void markFailed(UUID eventId, String error) {
        failed.put(eventId, error);
    }

    @Override
    public int archivePublished(Instant sentBefore, int limit) {
        var old = published.entrySet().stream()
                .filter(e -> e.getValue().isBefore(sentBefore))
                .map(Map.Entry::getKey)
                .limit(limit)
                .toList();
        archived.addAll(old);
        old.forEach(published::remove);
        return old.size();
    }
}
