---
tags: [area]
last_verified_commit: a9d863e
---

# Charges

`POST /v1/charges` and `GET /v1/charges/{id}`, both behind the client's API key (`ApiKeyFilter`).

Creation (`ChargeService.create`):

1. Looks for a charge with the client and `Idempotency-Key`. Found: the same answer, or 422 when the
   request differs (compared by a fingerprint of the values).
2. Otherwise, in one transaction: takes an advisory lock on client and key (taken already: 409),
   looks again, inserts the charge and writes its event to `outbox`. The unique constraint on `charge`
   is the last defence.

A crash before the commit stores nothing and frees the lock; a crash after it is answered by step 1.

## Events

Twice a second `OutboxPublisher` claims up to 100 pending rows (`FOR UPDATE SKIP LOCKED`), sends
each to `charge.created` keyed by charge id and marks it. A failure records the cause, counts the
attempt and ends the round; untried rows go first on the next one. `KafkaEventSender` declares the
topic (3 partitions) before its first send, also when Kafka was away at start.

Every charge is `PENDING`: nothing processes it yet.
