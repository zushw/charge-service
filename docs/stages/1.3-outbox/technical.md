# Stage 1.3 — outbox to Kafka     ·  Tier: M

## Why

A created charge stays in the database and nothing else hears of it. When this Stage merges, every
charge that was committed reaches Kafka as an event, also if Kafka or the service was down at the
time.

## State

| # | Task | Status | Commit |
|---|---|---|---|
| 1 | the event is written with the charge | pending | — |
| 2 | Kafka in compose, in the tests and in the settings | pending | — |
| 3 | publishing use case | pending | — |
| 4 | Kafka sender, topic and schedule | pending | — |
| 5 | failure scenarios | pending | — |
| 6 | the event's shape is pinned | pending | — |
| 7 | README and local ports | pending | — |
| 8 | audit and documentation closing | pending | — |

**Decisions closed after approval:** —
**`[deviation]` / `[finding]` accumulated:** —
**Waiting on the human:** —

## Problem

Sending to Kafka after the commit can lose the event; sending before it can announce a charge that
was never saved.

## Locked decisions

- Events are published through an outbox written in the charge's transaction, by a routine inside
  the service. Retries and dead letters live in Kafka. Owner, 2026-12-17.

Proposed here, locked by the approval of this plan:

- Topic `charge.created`, 3 partitions, message key = charge id.
- The message is JSON: `eventId`, `version` (1), `chargeId`, `clientId`, `amount` (string),
  `currency`, `occurredAt`. The description is left out: no consumer needs it.
- Delivery is at least once: a crash between the send and the mark sends the same `eventId` again.
  Charging only once is the consumer's job (1.4).
- The producer waits for every in-sync replica and is idempotent; a row is marked published only
  after that acknowledgement.
- The routine runs every 500 ms, takes up to 100 pending rows with `FOR UPDATE SKIP LOCKED`, and so
  is safe with two instances.
- A failed send keeps the row, counts the attempt, stores the error and logs it; it is retried on
  the next round with no limit. Growing waits and dead letters are 1.5.
- Kafka being down does not stop charges from being created.
- `KAFKA_BOOTSTRAP_SERVERS` has no default; missing, the start stops and names it.
- New dependencies: Spring's Kafka starter and the Kafka test container.
- Local Kafka is one broker in `compose.yaml`, without ZooKeeper, limited to 768 MB.
- The local database moves from port 5433 to 5435, because 5433 is often taken on this machine.
- Published rows are kept.

## Out of scope (explicit)

- Consuming the event and calling the provider (1.4).
- Metrics of the pending rows (1.6), cleaning published rows.

## Acceptance criteria

- [ ] A charge and its event are saved together or not at all; a repetition adds no event — task 1
- [ ] A committed charge reaches the topic with its key and fields — tasks 3, 4
- [ ] With Kafka down, creation answers 201 and the event is sent when it returns — task 5
- [ ] A crash after the send and before the mark sends the event again, never loses it — task 5
- [ ] Two routines at once do not send the same pending row twice — task 5
- [ ] A change of the message's shape fails a test — task 6

## Audit pre-flight

| Item | Answer |
|---|---|
| Isolation boundary | the event carries the client id; the routine reads all clients' rows and exposes none |
| Authorization | no new route; the local broker listens only on this machine |
| Contract | the first event; its consumer is 1.4, in this repository |
| Persistence | V3 creates `outbox`; charges created before it have no event, and nothing is deployed |
| Throttle | N/A |

## Tasks

Paths are under `service/src/`; the package is `io.github.zushw.charge`.

| # | What it does | Files | How to verify |
|---|---|---|---|
| 1 | V3 and the event saved in the creation transaction | `db/migration/`, `application/`, `adapter/persistence/` | unit and integration tests, rollback included |
| 2 | broker, test container, settings check | `compose.yaml`, `service/pom.xml`, configuration | the start without the variable fails by name |
| 3 | takes pending rows, sends, marks | `application/`, `adapter/persistence/` | unit tests with a sender that fails |
| 4 | producer, topic, schedule | `adapter/messaging/` | integration test reading the topic |
| 5 | broker down, crash before the mark, two routines | integration tests | each seen failing first |
| 6 | message example checked against what is sent | `resources/contracts/`, test | unit test |
| 7 | how to run it | `README.md`, `compose.yaml`, `application-local.yaml` | real run |
| 8 | closes the documents | `docs/`, `vault/` | `node tools/docs-check.mjs` |

Each task also ends with `./mvnw -B verify`.

## Docs to touch

Business rules for events, the vault note, README, `.env.example`, ADR for the outbox, state board,
roadmap.

## Risks and points of attention

- Memory: a broker and a database for tests, with Docker capped at 4 GB and already unstable on
  2026-12-17 → one container of each, shared by the test run.
- Holding row locks while waiting for Kafka → short send timeout, so the transaction ends.

## Post-execution
