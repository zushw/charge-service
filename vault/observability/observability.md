---
tags: [area]
last_verified_commit: 7411340
---

# Observability

What the service says about itself, and how to look at it. Decision: ADR 1.6.0001.

**Numbers** (`/actuator/prometheus`, no key; none carries a charge or a client):

| Name | What it is | Where it is taken |
|---|---|---|
| `charge.accepted` | charges inserted; a repeated request inserts nothing | `JdbcCharges.insert` |
| `charge.finished{status}` | charges that got a final status | `JdbcCharges.finish`, only when it changed a row |
| `charge.provider.calls{outcome}` | `answered`, `declined`, `refused`, `failed`, `skipped` | `GuardedPaymentProvider` |
| `charge.provider.duration` | time of the calls that were tried, with a histogram | `GuardedPaymentProvider` |
| `charge.provider.down` | 1 while the provider is taken as down | `GuardedPaymentProvider` |
| `charge.parked` | parked and not final now | `DatabaseNumbers` |
| `charge.parked.total` | parked since the start | `JdbcParkedCharges.park`, only when it wrote a row |
| `charge.outbox.pending` | events written and not yet sent | `DatabaseNumbers` |
| `charge.queue.read{partition}`, `charge.queue.waiting{partition}` | how far the group has read each partition of `charge.created`, and how many messages are past that | `QueuePosition`, every 15 s |
| `charge.queue.unreadable` | 1 while the last try to ask Kafka failed | `QueuePosition` |

The two numbers of the database are read in the background every 10 s (`charge.metrics.refresh`) and
served from memory, so the page answers with the database away. A failed read, or none for a minute,
shows `NaN`. They come from the tables, so they are right after a restart.

**Alerts** (`observability/alerts.yml`, tested by `alerts.test.yml`, run by CI): service unreadable,
provider down, charges parked, events piling up, database unreadable, Kafka unreadable, partition not
read. They show on the Prometheus page; nothing is sent anywhere.

**Traces.** `JdbcOutbox.add` saves the W3C `traceparent` of the running span in `outbox.traceparent`.
`KafkaEventSender.send` extracts it, starts an `outbox publish` span in that trace and sends inside
it; Kafka's send and receive are observed, and so is the provider's client (`HttpPaymentProvider`).
Retry hops continue the trace, because the context travels in the record headers.

**Looking.** `docker compose --profile observability up` starts Prometheus (9090), Tempo (3200, and
4318 for OTLP) and Grafana (3000, no sign-in) with the dashboard in
`observability/grafana/dashboards/charge-service.json`. The service sends traces only with
`--management.tracing.export.otlp.enabled=true`.
