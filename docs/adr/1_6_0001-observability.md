---
id: 1_6_0001
status: accepted
date: 2026-12-18
bounded_context: shared
context_stage: 1.6
supersedes:
superseded_by:
---

# 1.6.0001 — Metrics are read, traces follow the request through the outbox, nothing leaves unless asked

## Context

Where a charge is can be read only from its row and the log. The send to Kafka happens later than the
request, on another thread, so a trace that starts at the request would end at the database. Docker
on the development machine is capped at 4 GB, and the load Stage comes next.

## Decision

Numbers are Micrometer's and Prometheus reads `/actuator/prometheus` (open, like the health route,
and holding only counts and times: no label takes a charge or a client). Traces are OpenTelemetry's,
through Spring Boot's starter, and are exported only when
`management.tracing.export.otlp.enabled` is on. The outbox row keeps the W3C `traceparent` of the
request that wrote it (migration V6, nullable), and the sender continues that trace before sending, so
the request, the send, the receive, every retry hop and the calls to the provider are one trace.
Prometheus, Tempo and Grafana start only under the compose profile `observability`.

## Consequences

**What this forces:**
- the `Outbox` and `EventSender` ports carry an opaque trace string; the application layer still
  knows no framework
- a new metric never takes a charge id, client id or amount as a label (BR-OBS-1)

**What this costs:**
- one more column in the outbox; rows written before V6 start their own trace
- about 250 MB of memory when the profile is on, and none when it is off

## Alternatives refused

- two traces linked by the charge number — to see one charge you would search twice
- one image with everything (Grafana's all-in-one) — about 1.5 GB of the 4 GB
- pushing the metrics over OTLP — the starter switches it on and it complains without a collector
- the counter named `charge.created` — Prometheus reserves the suffix `_created`; it is `charge.accepted`
