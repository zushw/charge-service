# Stage 1.6 — metrics, traces and a dashboard     ·  Tier: M

## Why

Today the only way to know where a charge is, is to read its row and the log. Nothing says how many
charges end each way, how long the provider takes, whether it is taken as down, or how many charges
wait parked. When this Stage merges, one dashboard answers those, and one charge can be followed from
the request that created it, through Kafka, to the call to the provider.

## State

| # | Task | Status | Commit |
|---|---|---|---|
| 1 | metrics endpoint and the numbers about charges | pending | — |
| 2 | numbers about the provider, the outage and the parked list | pending | — |
| 3 | traces across the request, Kafka and the provider call | pending | — |
| 4 | Prometheus, Tempo and Grafana under a compose profile | pending | — |
| 5 | the dashboard as a file | pending | — |
| 6 | a real run and the README | pending | — |
| 7 | audit and documentation closing | pending | — |

**Decisions closed after approval:** —
**`[deviation]` / `[finding]` accumulated:** see Post-execution.
**Waiting on the human:** approval of this plan.

## Problem

The service decides a lot without saying so: it takes the provider as down, parks a charge, announces
a stuck one again. Each of those is a log line at best. A person looking at a dashboard cannot tell a
healthy hour from an hour in which half the charges ended parked.

## Locked decisions

From the owner, 2026-12-18:

- The support programs are Prometheus (metrics), Tempo (traces) and Grafana (dashboard), about
  700 MB in all, because Docker on this machine is capped at 4 GB and the load Stage comes next.
- They start only when asked, under the compose profile `observability`. Without it the environment
  weighs what it does today and the service works the same, sending its traces nowhere.

Proposed here, locked by the approval of this plan:

- Metrics are Micrometer's, read by Prometheus from `/actuator/prometheus`. This is a new
  dependency (`micrometer-registry-prometheus`). The endpoint is exposed with the health one and
  carries no charge data, only counts and times.
- Traces are OpenTelemetry's, sent over OTLP (HTTP) to Tempo, through Spring Boot's own
  OpenTelemetry starter (`spring-boot-starter-opentelemetry`, same version as the rest, a new
  dependency). The request, the Kafka send, the Kafka receive and the provider call are spans of one
  trace; the trace id is already in each log line, which is what ties a log to a trace.
- Sampling is 100% in the local profile and 10% by default, as a setting.
- The numbers, each named `charge.*`:
  - `charge.created` and `charge.finished{status}` — counters; their difference is what is in flight.
  - `charge.provider.calls{outcome}` and `charge.provider.duration` — outcome is `answered`,
    `declined`, `failed` or `refused`.
  - `charge.provider.down` — 1 while taken as down, 0 otherwise.
  - `charge.parked` — a gauge read from the parked table; `charge.parked.total` counts those parked
    since the start.
  - `charge.outbox.pending` — a gauge of events written and not yet sent.
- No label carries a charge id, a client id or an amount: they would make one series per charge.
- The dashboard is one JSON file provisioned into Grafana, with panels for: charges per minute by end
  status, provider call time (median and 99th percentile), the provider's state, parked charges,
  pending events, and the rate of failed calls.
- Nothing is added to the domain: the numbers are taken in the adapters and in `ProcessCharge`'s
  callers, so the architecture test still holds.
- The new ports are `127.0.0.1` only: Prometheus 9090, Tempo 3200 (query) and 4318 (OTLP), Grafana
  3000. Grafana starts with anonymous viewing and no sign-in, because it is local.

## Out of scope (explicit)

Alerts and notifications. Logs in Grafana (they stay in the console). Metrics of Kafka and
PostgreSQL themselves. Any cloud monitoring (1.10). The load test (1.7).

## Acceptance criteria

- [ ] `/actuator/prometheus` answers with the `charge.*` numbers and refuses nothing it should not
      show — tasks 1, 2
- [ ] After a charge ends, `charge.finished` for its status went up by one — task 1
- [ ] With the provider failing, `charge.provider.down` becomes 1 and back to 0 when it returns —
      task 2
- [ ] One charge created through the API has one trace with the request, the Kafka send, the Kafka
      receive and the provider call — task 3
- [ ] `docker compose --profile observability up` shows the dashboard with data from a real run —
      tasks 4, 5, 6
- [ ] Without the profile and without a Tempo, the service starts and works, and does not fill the
      log with export errors — task 3

## Audit pre-flight

| Item | Answer |
|---|---|
| Isolation boundary | numbers are totals; no label holds a client or a charge |
| Authorization | the metrics endpoint is not on the API keys' routes; it is open like the health one, and the server listens as before |
| Contract | one new endpoint (`/actuator/prometheus`); the API routes and topics are unchanged |
| Persistence | none; the parked gauge reads the existing table |
| Throttle | none added; the gauges read the database at most once per scrape (every 15 s) |

## Tasks

| # | What it does | Files | How to verify |
|---|---|---|---|
| 1 | Prometheus endpoint; `charge.created` and `charge.finished` | `service/`: `pom.xml`, adapters, `application.yaml` | integration test reading the endpoint |
| 2 | provider calls and duration, the down gauge, parked and pending gauges | `service/`: `adapter/provider/`, `adapter/messaging/`, `adapter/persistence/` | unit tests with a registry; integration test of the outage |
| 3 | OpenTelemetry traces over OTLP, Kafka observation on | `service/`: `pom.xml`, `application*.yaml` | integration test with an in-memory exporter; start without Tempo |
| 4 | compose profile with Prometheus, Tempo, Grafana and their settings | `compose.yaml`, `observability/` | real start, three health checks |
| 5 | the dashboard JSON and its provisioning | `observability/grafana/` | the file loads; panels show data |
| 6 | settings and how to look at it | `application*.yaml`, `.env.example`, `README.md` | real run with charges, an outage and a replay |
| 7 | closes the documents | `docs/`, `vault/` | `node tools/docs-check.mjs` |

Each task also ends with `./mvnw -B verify`.

## Docs to touch

An ADR on what is measured and why nothing carries an id; business rule BR-OBS-1 and 2 (the numbers
exist and carry no personal data); the vault note; README; `.env.example`; overview; state board;
roadmap.

## Risks and points of attention

- Spring Boot 4.1's property names for Kafka observation and the OTLP endpoint are checked in task 3
  against the documentation of the version in use; a difference is recorded as a deviation.
- Exporting to a Tempo that is not running must not flood the log → tested in task 3.
- Docker's 4 GB: the three programs get `mem_limit` (Prometheus 192 MB, Tempo 384 MB, Grafana
  256 MB) and the real run in task 6 shows whether they hold.
- A gauge that queries the database on every scrape can be slow with many parked charges → it uses
  a count, and the list stops at 1000 anyway.
- Spans of the Kafka retry hops are separate messages: the trace may show one trace per hop. If so
  it is recorded, and linking them is left for later.

## Post-execution

