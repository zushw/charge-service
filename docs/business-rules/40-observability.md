---
status: active
updated_at: 2026-12-21
---

# Observability

| Id | Rule | Status | Source / evidence | Test that proves it |
|---|---|---|---|---|
| BR-OBS-1 | The numbers the service shows carry no charge id and no client id, only counts and times. | LIVE | `JdbcCharges.java`, `GuardedPaymentProvider.java` | int `MetricsIT` |
| BR-OBS-2 | One charge is one trace, from the request that created it, through the outbox and Kafka and every retry, to the calls to the provider. | LIVE | `JdbcOutbox.java`, `KafkaEventSender.java`, `V6__add_trace_to_outbox.sql` | int `TracingIT` |
| BR-OBS-3 | The numbers page answers while the database is away, and a number that was not read shows no value, never an old one. | LIVE | `DatabaseNumbers.java` | unit `DatabaseNumbersTest`, int `ScheduledReadingsIT` |
| BR-OBS-4 | A service or provider that is down, parked charges, events piling up, an unreadable database or Kafka, and a partition nobody reads each light an alert, which stays off otherwise. | LIVE | `alerts.yml`, `QueuePosition.java` | rules `observability/alerts.test.yml` (CI), int `QueuePositionIT` |

Scoreboard of this file: 4 rules.
