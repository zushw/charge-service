---
status: active
updated_at: 2026-12-17
---

# Events

| Id | Rule | Status | Source / evidence | Test that proves it |
|---|---|---|---|---|
| BR-EVT-1 | A committed charge and its event are saved together or not at all. | LIVE | `ChargeService.java` | int `OutboxAtomicityIT` |
| BR-EVT-2 | An event stays pending until Kafka accepted it, so it is delivered at least once. | LIVE | `OutboxPublisher.java` | worker `OutboxDeliveryIT`, `KafkaPublishingIT` |
| BR-EVT-3 | Two routines never send the same pending row at the same time. | LIVE | `JdbcOutbox.java` | conc `OutboxDeliveryIT` |
| BR-EVT-4 | The `charge.created` message keeps the shape of its version 1 example. | LIVE | `ChargeCreatedJson.java` | contract `ChargeCreatedContractTest` |

Scoreboard of this file: 4 rules.
