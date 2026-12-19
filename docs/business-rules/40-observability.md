---
status: active
updated_at: 2026-12-18
---

# Observability

| Id | Rule | Status | Source / evidence | Test that proves it |
|---|---|---|---|---|
| BR-OBS-1 | The numbers the service shows carry no charge id and no client id, only counts and times. | LIVE | `JdbcCharges.java`, `GuardedPaymentProvider.java` | int `MetricsIT` |
| BR-OBS-2 | One charge is one trace, from the request that created it, through the outbox and Kafka and every retry, to the calls to the provider. | LIVE | `JdbcOutbox.java`, `KafkaEventSender.java`, `V6__add_trace_to_outbox.sql` | int `TracingIT` |

Scoreboard of this file: 2 rules.
