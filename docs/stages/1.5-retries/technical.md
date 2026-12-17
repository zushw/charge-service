# Stage 1.5 — growing waits, dead letters and replay     ·  Tier: M

## Why

A failing charge is retried every second without end, holds the ones behind it, and floods the log
when the provider is down. A charge whose message is gone is found by nothing. When this Stage
merges, one bad charge waits apart from the others, a provider outage pauses the work, what was
given up on can be listed and replayed, and stuck charges move again.

## State

| # | Task | Status | Commit |
|---|---|---|---|
| 1 | recognise that the provider is down | pending | — |
| 2 | record parked charges and the last attempt | pending | — |
| 3 | growing waits and the dead letter topic | pending | — |
| 4 | stop consuming while the provider is down | pending | — |
| 5 | operator routes and key | pending | — |
| 6 | stuck charges are announced again | pending | — |
| 7 | failure scenarios end to end | pending | — |
| 8 | compose, settings and README | pending | — |
| 9 | audit and documentation closing | pending | — |

**Decisions closed after approval:** —
**`[deviation]` / `[finding]` accumulated:** —
**Waiting on the human:** —

## Problem

Two different failures look the same today. One charge that fails on its own needs time and, in the
end, a person. A provider that is down makes every charge fail: retrying each one only spends their
attempts and would park them all.

## Locked decisions

From the owner, 2026-12-17:

- A provider outage is recognised from several failures, not from one charge.
- A charge failing on its own is retried for up to 1 hour.
- A charge given up on stays `PROCESSING` for the client: whether money was taken is unknown.
- Listing and replaying are protected API routes, with a key that is not a client's.
- A charge without a final status and without movement for 30 minutes is announced again.

Proposed here, locked by the approval of this plan:

- Waits between attempts of one charge: 5 s, 30 s, 2 min, 10 min, 20 min, 25 min (7 attempts,
  about 58 minutes), each on its own Kafka retry topic. No message holds another.
- The provider is taken as down when at least 5 of the last 10 calls failed. Consumption then pauses
  for 30 s, lets 3 calls through, and resumes if at least 2 answer. A decline is an answer.
- **Time paused does not count towards the hour and spends no attempt.** A long outage parks only
  the few charges that had already used attempts.
- The outage detector is Resilience4j's `circuitbreaker` module (2.4.0), a new dependency
  ([documentation](https://resilience4j.readme.io/docs/circuitbreaker)). Its state is per running
  instance.
- An unreadable message goes straight to the dead letter topic, with no retry; it is logged and is
  not in the list, having no charge.
- A parked charge is also written to a table: Kafka cannot list or remove one message. Replay
  removes the row and writes a new event through the outbox, in one transaction.
- Routes: `GET /v1/operator/parked`, `POST /v1/operator/parked/{chargeId}/replay` (202, or 404 when
  not parked) and `POST /v1/operator/parked/replay` for all. A client key is refused there, and the
  operator key is refused on client routes.
- `OPERATOR_API_KEY` has no default; missing or shorter than 32 characters, the start stops and
  names it.
- The stuck search runs every 5 minutes. It skips parked charges, charges with an event not yet
  sent, and everything while the provider is taken as down. Announcing again counts as movement.
- Waits, thresholds and periods are settings, so the tests use milliseconds.

## Out of scope (explicit)

Metrics, traces and dashboard (1.6). Cancelling or refunding a charge. Deciding the outcome of a
charge by hand. Operator accounts or roles.

## Acceptance criteria

- [ ] A charge that keeps failing does not delay another — tasks 3, 7
- [ ] After the last attempt it is listed as parked and stays `PROCESSING` — tasks 3, 5, 7
- [ ] With the provider down for longer than the waits add up to, no new charge is parked and all
      end when it returns — tasks 1, 4, 7
- [ ] A replayed charge ends `SUCCEEDED` or `FAILED` and is charged once — tasks 5, 7
- [ ] A charge without message or movement is announced again and ends — tasks 6, 7
- [ ] An unreadable message does not block its partition — tasks 3, 7
- [ ] The operator routes refuse a client key and no key — task 5

## Audit pre-flight

| Item | Answer |
|---|---|
| Isolation boundary | the operator routes read across all clients, on purpose; client routes are unchanged |
| Authorization | a new key for a new set of routes; compared in constant time; never logged |
| Contract | three new operator routes; the public charge is unchanged; new retry and dead letter topics |
| Persistence | V5 adds `parked_charge` and `last_attempt_at` on `charge`; nothing is deployed |
| Throttle | the operator routes have none; the key length is what protects them |

## Tasks

| # | What it does | Files | How to verify |
|---|---|---|---|
| 1 | counts failures and says whether the provider is down | `service/`: `adapter/provider/`, `pom.xml` | unit tests against the fake |
| 2 | V5, parked charges, last attempt, stuck query | `service/`: `application/`, persistence | integration tests |
| 3 | retry topics, dead letter topic, parking | `service/`: `adapter/messaging/` | integration tests with short waits |
| 4 | pauses and resumes the listeners | `service/`: `application/`, `adapter/messaging/` | integration test |
| 5 | list, replay, operator key | `service/`: `application/`, `adapter/web/` | tests over HTTP |
| 6 | periodic search and new announcement | `service/`: `application/`, `adapter/messaging/` | unit and integration tests |
| 7 | the scenarios in the criteria | integration tests | each seen failing first |
| 8 | settings and how to replay | `application*.yaml`, `.env.example`, `README.md` | real run |
| 9 | closes the documents | `docs/`, `vault/` | `node tools/docs-check.mjs` |

Each task also ends with `./mvnw -B verify`.

## Docs to touch

ADR on retries and outage detection, business rules for processing, the vault note, README,
`.env.example`, overview, state board, roadmap.

## Risks and points of attention

- The retry topics of Spring Kafka may not accept this exact list of waits → verified first in task
  3; a different sequence adding up to about an hour is recorded as a deviation.
- The case that pins the old endless retry is replaced, not dropped: every kind of failure has to go
  through the retries and end parked.
- A charge announced again may run two retry chains → the provider dedups by code, only a charge not
  yet final changes status, and a final one is never listed as parked.
- A charge waiting in a long backlog for 30 minutes is announced again → harmless for the same
  reason.
- More integration tests make the suite slower → short waits in tests.

## Post-execution
