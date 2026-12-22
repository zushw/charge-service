---
status: active
updated_at: 2026-12-22
---

# Events

| Id | Rule | Status | Source / evidence | Test that proves it |
|---|---|---|---|---|
| BR-EVT-1 | A committed charge and its event are saved together or not at all. | LIVE | `ChargeService.java` | int `OutboxAtomicityIT` |
| BR-EVT-2 | An event stays pending until Kafka accepted it, so it is delivered at least once. | LIVE | `OutboxPublisher.java` | worker `OutboxDeliveryIT`, `KafkaPublishingIT` |
| BR-EVT-3 | Two routines never send the same pending row at the same time. | LIVE | `JdbcOutbox.java` | conc `OutboxDeliveryIT` |
| BR-EVT-4 | The `charge.created` message keeps the shape of its version 1 example. | LIVE | `ChargeCreatedJson.java` | contract `ChargeCreatedContractTest` |
| BR-EVT-5 | An event sent more than 7 days ago leaves the outbox for the archive, whole; one still waiting to be sent never does, however old. | LIVE | `JdbcOutbox.java`, `ArchiveSentEvents.java` | int `OutboxArchiveIT`, unit `ArchiveSentEventsTest` |

Scoreboard of this file: 5 rules.
