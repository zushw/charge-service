# Stage 1.5 — growing waits, dead letters and replay     ·  Tier: M

## Why

A failing charge is retried every second without end, holds the ones behind it, and floods the log
when the provider is down. A charge whose message is gone is found by nothing. When this Stage
merges, one bad charge waits apart from the others, a provider outage pauses the work, what was
given up on can be listed and replayed, and stuck charges move again.

## State

| # | Task | Status | Commit |
|---|---|---|---|
| 1 | recognise that the provider is down | done | 49b4ba1 |
| 2 | record parked charges and the last attempt | done | 271666c |
| 3 | growing waits and the dead letter topic | done | 474dcad |
| 4 | stop consuming while the provider is down | done | f98de85 |
| 5 | operator routes and key | done | 810bacf |
| 6 | stuck charges are announced again | done | 785420f |
| 7 | failure scenarios end to end | done | d5a7464 |
| 8 | compose, settings and README | done | 0067fb3 |
| 9 | audit and documentation closing | done | — |

**Decisions closed after approval:** —
**`[deviation]` / `[finding]` accumulated:** see Post-execution.
**Waiting on the human:** permission to push and open the pull request.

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

- [x] A charge that keeps failing does not delay another — tasks 3, 7
- [x] After the last attempt it is listed as parked and stays `PROCESSING` — tasks 3, 5, 7
- [x] With the provider down for longer than the waits add up to, no new charge is parked and all
      end when it returns — tasks 1, 4, 7
- [x] A replayed charge ends `SUCCEEDED` or `FAILED` and is charged once — tasks 5, 7
- [x] A charge without message or movement is announced again and ends — tasks 6, 7
- [x] An unreadable message does not block its partition — tasks 3, 7
- [x] The operator routes refuse a client key and no key — task 5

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

- `[deviation]` consumption is not paused by stopping the listeners: the message is redelivered in
  place every second (Spring's blocking retry), which needs no listener control and no half-open
  race.
- `[deviation]` the failure that trips the outage count, and a failed trial call, are reported as
  the provider's. Without it each trial would spend an attempt and a long outage would park charges.
- `[deviation]` equal waits need their own topic setting, or Spring refuses to start.
- `[decision]` which key a route takes is decided by the chosen controller, not by the path.
- `[decision]` run for real on 2026-12-17 with 1 s waits: a charge failing alone was parked and,
  replayed, succeeded; fifteen created with the provider down parked none and all succeeded.
- `[deviation]` the audit ran in this session only; no clean-context review.
- `[finding]` not verified: retry topics when Kafka is away at start, and a database failure while
  parking. In the second case the stuck search still finds the charge.
- `[finding]` a charge that always fails, tried while the provider is on trial and with no other
  traffic, was taken for an outage and never parked (probe: 36 trial calls, none blamed on the
  charge). Fixed after the first push of the plan in two commits, as decided: a refusal of the
  request (4xx but 408 and 429) now counts as an answer, so such a charge spends its attempts; and
  a message held up only by the provider is given up on after an hour (`charge.processing.give-up-after`).
- `[decision]` a first proposal, blaming a charge after three trial rounds on the same charge, was
  dropped: it blamed a healthy lone charge during a real outage after about 90 s, the count lived in
  one instance's memory (a restart or a second instance reset it), and any other failing charge reset
  it.
- `[decision]` a replayed charge is a new message and has an hour again; with the provider still
  down for more than an hour, replay-all parks the old charges again after that hour.
- `[decision]` the hour counts from the arrival of the message at the topic it is in; a charge that
  first failed on its own waits up to the retry waits plus an hour.
- `[finding]` the exception that gives up carries no cause: the listener's error handling looks
  through causes and, finding the unavailable provider, retried in place for ever. Shown by the
  end-to-end case (the same charge called 56 times past the limit).
- `[finding]` while the database refused to record a parked charge, the final step was redelivered
  with no pause, 283 times in 3 s. Fixed: the failure is retried in place every second.
- `[finding]` with Kafka away when the service started, the main topic and four retry topics were
  made with 1 partition instead of 3; the charges were not lost (28 of 30 succeeded, 2 declined,
  none parked). Fixed: a schedule asks the administration again every 10 s until it succeeds. Not
  run end to end with a Kafka that starts late; who made the topics is inferred from the counts.
- `[finding]` a failure of the provider that belongs to one charge alone (a 5xx for it only) is not
  separated from an outage; the hour bounds it.
- `[finding]` the parked list and "replay all" stop at 1000; the operator routes have no throttle.
