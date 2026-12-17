# Stage 1.4 — unreliable provider and consumer     ·  Tier: M

## Why

A charge is announced and nothing charges it. When this Stage merges, each announced charge is sent
to a provider that fails on purpose, and the provider takes its money at most once.

## State

| # | Task | Status | Commit |
|---|---|---|---|
| 1 | the fake provider as its own program | done | e81d4a3 |
| 2 | the provider fails on purpose | done | 6b49839 |
| 3 | charge statuses and their transitions | done | 64bdeb0 |
| 4 | provider client, checked against the fake | done | 8231427, 06929bf |
| 5 | processing use case | done | 7f0f09f |
| 6 | Kafka consumer | done | 7ba4fc5 |
| 7 | failure scenarios end to end | done | 1b0e6ad |
| 8 | compose, settings and README | done | 53bea76 |
| 9 | audit and documentation closing | done | — |

**Decisions closed after approval:** —
**`[deviation]` / `[finding]` accumulated:** see Post-execution.
**Waiting on the human:** permission to push and open the pull request.

## Problem

The provider can fail before charging, or charge and lose the answer. The message can also arrive
twice. Neither may charge twice, and no charge may be forgotten.

## Locked decisions

- The fake provider is a separate program; it accepts a unique code and can be queried by it.
  Owner, 2026-12-17.

Proposed here, locked by the approval of this plan:

- Statuses: `PENDING` → `PROCESSING` → `SUCCEEDED` or `FAILED` (declined). A final status never
  changes.
- The code sent to the provider is the charge id.
- The consumer saves `PROCESSING` before calling; it asks the provider whether it already knows the
  code and only then asks to charge.
- A decline is an answer: the charge becomes `FAILED` with its reason. An error or a silence longer
  than 2 s is not: the message is delivered again.
- Until 1.5, a message that keeps failing is retried every second without giving up, and holds the
  ones behind it in its partition. Nothing is skipped.
- `GET /v1/charges/{id}` shows the current status. A repeated creation still answers as the first
  one did, with `PENDING`.
- The fake provider keeps its charges in memory: restarting it forgets them.
- Its failures are set by configuration (share of errors, lost answers, slow answers, declines);
  tests force the next one.
- `PROVIDER_URL` has no default; missing, the start stops and names it.

## Out of scope (explicit)

- Growing waits, dead letters, replay and finding stuck charges (1.5).
- Metrics and tracing (1.6). Refunds.

## Acceptance criteria

- [x] An announced charge ends `SUCCEEDED` or `FAILED` — tasks 5, 6
- [x] The same message twice charges once — tasks 5, 7
- [x] An answer lost after charging charges once and ends `SUCCEEDED` — task 7
- [x] With the provider down the charge stays `PROCESSING` and ends when it returns — task 7
- [x] A service that dies between the call and the save charges once — task 7
- [x] A change in what the provider answers fails a test — task 4

## Audit pre-flight

| Item | Answer |
|---|---|
| Isolation boundary | the consumer acts on the charge id of our own topic; reads by clients are unchanged |
| Authorization | the fake provider has no key; it listens only on this machine |
| Contract | the public `status` gains three values; the provider's contract is new |
| Persistence | V4 adds the provider reference and the decline reason to `charge`; nothing is deployed |
| Throttle | N/A |

## Tasks

| # | What it does | Files | How to verify |
|---|---|---|---|
| 1 | `provider/` module: charge and query, once per code | `provider/`, `pom.xml` | tests over HTTP |
| 2 | errors, lost and slow answers, declines | `provider/` | each forced by a test |
| 3 | V4 and guarded status changes | `service/`: domain, persistence | unit and integration tests |
| 4 | HTTP client with timeout | `service/`: `adapter/provider/` | tests against the running fake |
| 5 | decides what to do with an announced charge | `service/`: `application/` | unit tests |
| 6 | listener and retry policy | `service/`: `adapter/messaging/` | integration test from topic to status |
| 7 | duplicate, lost answer, provider down, death halfway | integration tests | each seen failing first |
| 8 | how to run both programs | `compose.yaml`, `README.md` | real run |
| 9 | closes the documents | `docs/`, `vault/` | `node tools/docs-check.mjs` |

Each task also ends with `./mvnw -B verify`.

## Docs to touch

Business rules for processing, the vault note, README, `.env.example`, overview, state board,
roadmap.

## Risks and points of attention

- Two consumers on one charge after a rebalance → the provider dedups by code and only a charge not
  yet final changes status.
- The provider inside the service's tests adds a program to the test run → started in the same
  process, on a random port.

## Post-execution

- `[decision]` the fake provider uses the JDK's HTTP server, not Spring, so the service's tests can
  run it in their own process without a second application on the classpath.
- `[decision]` an announced charge that does not exist is logged as an error and not tried again.
- `[deviation]` the audit found that endless retries left nothing in the log and that Spring would
  give some exception types one attempt only; both fixed with their cases.
- `[deviation]` the end-to-end duplicate, lost-answer and provider-down cases passed once the
  consumer existed; removing the question before the charge turned the lost-answer and crash ones red.
- `[decision]` run for real on 2026-12-17 with failures on: thirty charges ended 25 approved and 5
  declined, each with its own provider reference.
- `[deviation]` the audit ran in this session only; no clean-context review.
- `[finding]` a message that can never be processed (unreadable) holds its partition → Stage 1.5.
- `[finding]` a charge left `PROCESSING` whose message is gone is found by nothing → Stage 1.5.
- `[finding]` with the provider down the log gets one warning with a stack trace a second → Stage 1.5.
