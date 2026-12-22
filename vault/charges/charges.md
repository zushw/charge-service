---
tags: [area]
last_verified_commit: 7411340
---

# Charges

`POST /v1/charges` and `GET /v1/charges/{id}`, both behind the client's API key (`ApiKeyFilter`).

The route contract (OpenAPI, by springdoc) and its Swagger screen are served, without a key, only when
`springdoc.api-docs.enabled` and `springdoc.swagger-ui.enabled` are true: the `local` profile sets them,
`application.yaml` does not. `ApiKeyFilter` opens each path exactly (ADR 1.9.0001, `ApiDocsIT`).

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
topic (3 partitions) before its first send, also when Kafka was away at start. `TopicsSchedule` checks every topic
again every 30 seconds, and `ProducerIdentityGuard` takes a new producer when Kafka refuses the epoch
of the one in use.

Every 10 s `ArchiveSentEvents` moves up to 1000 events sent more than 7 days ago (`charge.archive`) to
`outbox_archive`, in one statement. The routine shares the one scheduler thread, so it does one batch a
round. Whatever asks for every event of a charge has to look in both tables, as `load/check.sql` does.

## Processing

`PROCESSING_THREADS` threads (3, one for each partition) read each topic of the chain, set in `application.yaml` and `RetryConfiguration`; with one the service fell behind at 50 requests a second (`docs/load/results.md`). `ChargeCreatedListener` hands each message to `ProcessCharge`, which leaves a final charge alone,
saves `PROCESSING`, asks the provider for the code (the charge id), asks it to charge only if it
knows nothing, and saves `SUCCEEDED` or `FAILED` with the provider's reference. No transaction is
open during the call. A failure is logged.

## When it fails

- Database away: the request is answered 503 with `Retry-After`, after 3 s at most waiting for a
  connection (`DatabaseAway`, `ProblemHandler`, `ApiKeyFilter`); any other surprise is a 500 with no
  detail, both as `application/problem+json`.
- Alone: `RetryConfiguration` moves the message to `charge.created-retry-0` to `-5`, one per wait
  (`charge.retry.waits`); then `charge.created-dlt`, where `giveUp` writes `parked_charge`. An
  unreadable message goes there at once.
- Provider down: `GuardedPaymentProvider` throws `ProviderUnavailableException`, which is redelivered
  in place every second and moves to no topic.
- Nothing moving it: `RequeueStuck`, every 5 minutes, claims charges by `last_attempt_at` and writes
  a new outbox event.
- Operator: `OperatorController` lists and replays through `Replays`. `ApiKeyFilter` tells the two
  kinds of key apart and `KeyKindInterceptor` matches them to the controller; one it does not name takes neither key.

The provider is the `provider` module: it takes money once per code and fails on purpose.
