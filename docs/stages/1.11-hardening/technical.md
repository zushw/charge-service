# Stage 1.11 — failures are visible, the central claim is measured, the repository is presentable  ·  Tier: M

## Why

A second reading of the whole project, on 2026-12-21, found that the service goes blind exactly when
the database fails, that "no charge is paid twice" is never asked of the provider under load, that
nothing alerts anyone, and that a stranger meets blank templates and a run command that fails. When
this Stage merges, each of those is closed and has a proof.

## State

| # | Task | Status | Commit |
|---|---|---|---|
| 1 | this plan, the roadmap and the state board | done | see the log |
| 2 | the numbers page answers without waiting for the database | done | see the log |
| 3 | database down answers 503 in seconds; every error is problem+json | done | see the log |
| 4 | the service says, per partition, where its group has read to | done | see the log |
| 5 | alert rules, their test, and the CI step that runs it | done | see the log |
| 6 | the fake provider says what it was asked and what it took | done | see the log |
| 7 | the cluster run loses answers and compares the provider with the database | done | see the log |
| 8 | containers and the KEDA manifest are pinned and restricted | done | see the log |
| 9 | the load run on the cluster, and its results | done | see the log |
| 10 | the project instructions give a command and a port that work | done | see the log |
| 11 | README, test strategy, pending decisions, overview, test baseline | done | see the log |
| — | audit | done | [`audit.md`](audit.md) |
| — | documentation closing | done | see the log |

**Decisions closed after approval:** —
**`[deviation]` / `[finding]` accumulated:** in Post-execution, below.
**Waiting on the human:** approval to push; reading `docs/overview.md` before it leaves `draft`.

## Problem

With PostgreSQL stopped (run 2026-12-21): `/actuator/prometheus` took 60.9 s and both database
numbers were `NaN`; `POST /v1/charges` answered after about 30 s with `500 application/json`.
`load/check.sql` reads only the database. `observability/` has no alert rule. `./mvnw -pl service
spring-boot:run` fails on a machine with an empty Maven cache.

## Locked decisions

From the owner, 2026-12-21:

- With the database unreachable, a request is answered in about 3 s with 503, safe to repeat.
- Alarms show on the Prometheus page only; no sender.
- The load is repeated on the cluster, with lost answers on and a copy killed; downloading the KEDA
  manifest again (782 KB, from GitHub) is approved.
- The three incomplete documents are filled, not deleted.

Proposed, and locked by the approval of this plan:

- The two numbers read from the database are refreshed every 10 s in the background and are `NaN`
  when the last read failed.
- `spring.datasource.hikari.connection-timeout` is 3 s, for requests and consumers alike.
- 503 carries `Retry-After: 1`. Any other unexpected error stays 500, now as problem+json and logged.
- The queue position comes from the Kafka admin client the project already has: no new dependency.
  Only `charge.created` is measured; the retry topics hold messages that wait on purpose.
- The provider gets `GET /payments`: payments approved, declined, and times it was asked to charge a
  code it had already recorded. The last one is expected to be 0.
- The alert rules are tested with `promtool`, from the Prometheus image `compose.yaml` already uses.

## Out of scope (explicit)

- Sending alarms; a route to create client keys; rate limiting; the AWS deploy.
- A database that hangs without refusing connections (no socket timeout is added).
- Alarms on the cluster: it runs no Prometheus.
- The minor findings of the analysis (CI action versions, image build in CI, dependency scanning, the
  parked counter, unknown body fields, outbox cleanup, the producer's 5-minute refresh).

## Acceptance criteria

| # | Criterion | Task | Proof |
|---|---|---|---|
| A | reading the numbers never queries the database; a failed read shows `NaN` | 2 | unit test; runtime with PostgreSQL stopped |
| B | database unreachable: 503 problem+json with `Retry-After`, for a client key and for the operator key, within about 3 s | 3 | integration test; runtime |
| C | an unexpected error answers 500 problem+json without internal detail | 3 | test |
| D | the route contract lists 503 on each route | 3 | `ApiDocsIT` |
| E | a partition with messages and no reader makes its waiting number stay above 0 | 4 | integration test against real Kafka |
| F | each alert fires on its condition and stays quiet otherwise | 5 | `promtool test rules` |
| G | the provider's totals count a repeated request to charge | 6 | unit test |
| H | a 5-minute cluster run with lost answers and a killed copy: database problems 0, approved = `SUCCEEDED`, declined = `FAILED`, repeats 0 | 7, 9 | the run's output |
| I | the service and the provider run as non-root without privileges; the base image and the KEDA manifest are checked by digest | 8 | the run of task 9 |
| J | the documented run command works with an empty Maven cache | 10 | run |
| K | no document shows a template placeholder; the baseline lists the suite of today | 11 | `grep`, `node tools/test-baseline.mjs` |

## Audit pre-flight

| Item | Answer |
|---|---|
| Isolation boundary | no query on charges changes |
| Authorization | unchanged: the same paths are open; the key lookup failing now answers 503, never lets a request through |
| Contract | **changes**: 503 is a new answer; the body of a 500 changes to problem+json. No consumer outside this repository |
| Persistence | no migration |
| Throttle | N/A: no new route on the service; the new route is on the fake provider, which has no authentication and listens on its own machine by default |

Rules that cite the files to change (`grep -rn <file> docs/business-rules`): BR-EVT-3 (two routines
never send the same pending row), BR-CHG-7 (several copies, one lost, nothing lost or paid twice) and
BR-OBS-2 (one charge is one trace) cite `JdbcOutbox.java`: only its waiting number changes, so all
hold. BR-CHG-5 (without a key only health, metrics and the contract answer) and BR-PRC-9 (only the
operator key lists and replays) cite `ApiKeyFilter.java`: both hold. BR-CHG-7 gains its proof on the
provider side in task 9. BR-OBS-1 (the numbers carry no charge or client) covers the new number.

## Tasks

| # | What it does | Files | How to verify |
|---|---|---|---|
| 1 | plan, roadmap row, state board | this file, `docs/roadmap/step-1.md`, `docs/dev/state.md` | `node tools/docs-check.mjs` |
| 2 | database numbers refreshed in the background | a small class in `adapter.persistence`, `JdbcOutbox`, `JdbcParkedCharges`, `MetricsIT` | new test red then green; suite |
| 3 | 503 and problem+json | `ProblemHandler`, `ApiKeyFilter`, `OpenApiConfiguration`, `application.yaml`, a test | new test red then green; suite |
| 4 | waiting messages and read position per partition | a class in `adapter.messaging`, a test | integration test; suite |
| 5 | alerts: provider down, parked charges, events piling up, database unreadable, service down, partition not read | `observability/alerts.yml`, its test, `prometheus.yml`, `compose.yaml`, `ci.yml` | `promtool test rules` |
| 6 | `GET /payments` on the provider | `FakeProvider`, `FakeProviderTest` | new test red then green |
| 7 | lost answers on; one script that runs `check.sql` and compares with the provider | `deploy/k8s/provider.yaml`, a script in `deploy/`, `load/README.md`, `deploy/README.md` | run in task 9 |
| 8 | `securityContext`, base image by digest, KEDA manifest checked by SHA-256 | `service.yaml`, `provider.yaml`, the two Dockerfiles, `cluster-up.sh`, `deploy/README.md` | images build, cluster starts (task 9) |
| 9 | the run | `docs/load/results.md`, `docs/business-rules/10-charges.md` | criterion H |
| 10 | run command and port | `CLAUDE.md` | run |
| 11 | the showcase | `README.md`, `docs/test-strategy.md`, `90-pending-decisions.md`, `docs/overview.md`, `test-baseline.json` | criterion K |

## Docs to touch

`vault/charges`, `vault/observability`, `vault/deploy`, `docs/guide` (architecture, its "no alerting"
limit, getting started), the diagrams only if a box changes.

## Risks and points of attention

- A 3 s connection timeout can turn a slow peak into failed requests; the load run of task 9 shows it.
- The new per-partition number must not alarm while the provider is down: the rule excludes it.
- A run that does not reach criterion H is a finding about the service, not about the script: stop
  and report.
- Task 9 needs the cluster: about 30 minutes of the machine, no other heavy work beside it.

## Post-execution

- `[deviation]` A seventh alert, Kafka unreadable, which the plan did not list: without it Kafka away
  with little traffic lit nothing (found by the clean-context review).
- `[deviation]` Three rules were born here: BR-CHG-8 (503 while the database is away), BR-OBS-3 (the
  numbers never show an old value) and BR-OBS-4 (the alerts).
- `[finding]` `OperatorApiIT.takesTheOldestThousandAndLeavesTheRestForTheNextCall` failed once in this
  Stage and passed on the two runs after. It stamps charges with the machine's clock, so a clock set
  back during the test would explain it (inference). Treat: give the youngest an explicit later time.
- `[finding]` `deploy/check-run.sh` compares totals, not charge by charge. Treat: the fake provider
  would have to list its payments.
- `[finding]` PostgreSQL, Kafka and the load generator run without the restrictions of the service.
- `[finding]` The title of commit f656e45 says "the containers"; it holds for the service and the
  fake provider only.

