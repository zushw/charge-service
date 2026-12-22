---
last_verified_commit: 53cb89d
---

# Architecture

The service charges money for a client exactly as often as the client meant to: once. Requests are
retried, processes die halfway and messages arrive twice, and none of that may charge again or lose a
charge.

Drawings: [the index](diagrams.md). Decisions and what they refused: [`docs/adr`](../adr/INDEX.md).
Rules the system has to keep: [`docs/business-rules`](../business-rules/00-INDEX.md).

## Shape

One program does three jobs: it answers the API, publishes events and consumes them. A second program
is a payment provider that fails on purpose. PostgreSQL holds the truth; Kafka carries the work.

The code is split in ports and adapters ([diagram](../diagrams/02-components.svg)):

| Package | Holds | May depend on |
|---|---|---|
| `domain` | what a charge and an amount of money are | nothing outside Java |
| `application` | the use cases, and the interfaces (ports) they need | `domain` |
| `adapter.web` | the routes, the keys, the errors | `application`, `domain` |
| `adapter.messaging` | the Kafka producer and consumer, the routines | `application`, `domain` |
| `adapter.persistence` | the SQL | `application`, `domain` |
| `adapter.provider` | the call to the provider and its guard | `application`, `domain` |

`ArchitectureTest` fails the build when the centre depends on Spring, JPA or Kafka.

## A charge, in three moves

[Diagram](../diagrams/03-charge-sequence.svg).

**1. Accept** (`ChargeService.create`). Look for a charge of this client with the same
`Idempotency-Key`. If there is one, answer as the first time, or refuse with 422 if the body differs.
Otherwise, in one transaction: lock the key, look again, insert the charge and insert its event in the
`outbox` table. A second request holding the same key at that moment gets 409.

**2. Announce** (`OutboxPublisher`). Every 500 ms, take up to 100 pending rows that no other copy has
locked, send each to `charge.created` and mark it published only after Kafka accepted it. A crash in
between sends it again, so a consumer must expect the same `eventId` twice. A replay, or the sweep of
stuck charges, announces the same charge under a new one.

**3. Process** (`ProcessCharge`). Stop if the charge is already final. Save `PROCESSING`, ask the
provider whether it knows the charge, charge only if it does not, and save `SUCCEEDED` or `FAILED`.

## Why it is not charged twice

| What happens | What stops a second charge |
|---|---|
| the client sends the request again | the unique pair client and `Idempotency-Key` |
| two equal requests at the same time | a PostgreSQL advisory lock on that pair, held to the end of the transaction |
| the process dies before announcing | the event is a row written with the charge; it is still pending |
| the event is delivered twice | a final status never changes, and the provider is asked first |
| the answer of the provider is lost | the provider is asked first, and it takes money once per charge id |

The last line rests on the provider: without that promise on its side, this service cannot give it.

## Why it is not lost

[Diagram](../diagrams/04-failures.svg).

- A failing charge moves along six retry topics, waiting 5 s, 30 s, 2 min, 10 min, 20 min and 25 min,
  about an hour in all, holding nothing behind it.
- After the last one it reaches the dead letter topic and is recorded in `parked_charge`. If the
  database cannot record it, that is tried again every second.
- When at least 5 of the last 10 calls fail, the provider is taken as down for 30 s; then 3 calls are
  tried and 2 have to answer. The failures until then spend attempts; from then on none is spent, and
  the message stays where it is. After one hour (`charge.processing.give-up-after`) it is parked.
- Only silence, errors of its own and "too many requests" count against the provider. A refusal of one
  request (the rest of the 4xx family) is an answer: the charge is what failed.
- An operator lists the parked charges and replays them.
- While the database is away, a caller is told to try again (503 with `Retry-After`).
- The topics are checked every 30 s, and made with 3 partitions if they are not there.
- Every 5 minutes, a charge with no final status, not parked, not waiting to be sent and untouched
  for 30 minutes is announced again.

## What several copies share

Only the database and the topics. Rows are taken with `for update skip locked`, so two copies do not
take the same one, and Kafka gives each partition to one consumer. The circuit breaker is per copy.
The topics have 3 partitions, so a fourth consumer would sit idle.

## Data

[Diagram](../diagrams/06-data-model.svg). `api_client` holds the callers and the hash of each key.
`charge` holds the charge and its status. `outbox` holds the events to publish and those
published in the last 7 days; every 10 s the older ones move to `outbox_archive`, which nothing reads to
send, so the table the service works on stays small.
`parked_charge` holds what was given up on. Money is `numeric(19,4)` here and `BigDecimal` in Java.

## Limits, stated

- The provider is a fake that keeps its payments in memory.
- Keys are fixed rows in a table; there is no way to create or revoke one through the API.
- There is no rate limit. Alerts show on the Prometheus page of compose and are not sent anywhere.
- The archive of events is never emptied.
- Parked charges keep the status `PROCESSING`: whether money was taken is unknown until replayed.
- Nothing is deployed; the cluster is local, and the AWS description in `deploy/aws` was never
  applied.
