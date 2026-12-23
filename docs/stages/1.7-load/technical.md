# Stage 1.7 — load test, before and after one optimisation     ·  Tier: M

## Why

Nothing yet says how many charges per second the service takes, where it slows first, or whether a
charge is ever created twice or lost when requests arrive in bulk. When this Stage merges, a k6 run
against the real service gives numbers, the bottleneck is named from those numbers, one change
removes it, and the same run shows the difference. A cache enters only if the measurement points at it.

## State

| # | Task | Status | Commit |
|---|---|---|---|
| 1 | the k6 script and how to run it | done | see the log |
| 2 | the check after the run: nothing duplicated, nothing lost | done | see the log |
| 3 | the baseline run, recorded | done | see the log |
| 4 | the one optimisation, chosen from the baseline | done | see the log |
| 5 | the run after, recorded next to the first | done | see the log |
| 6 | closes the documents | done | see the log |

**Decisions closed after approval:** —
**`[deviation]` / `[finding]` accumulated:** see Post-execution.
**Waiting on the human:** nothing; the branch was pushed on 2026-12-19 with the owner's approval and the merge into develop was approved too.

## Problem

Every earlier test runs one charge at a time. The properties the product promises (the same charge
never processed twice, no event lost) are only proven under light use. Under 50 requests a second
some of them could break (a race on the idempotency key, a pool that runs dry, a consumer that falls
behind), and nobody would know until a client did.

## Locked decisions

From the owner, 2026-12-19:

- k6 runs from its Docker image (`grafana/k6`) in the Ubuntu engine; nothing is installed on Windows.
- The target is 50 creations a second for 5 minutes, with 20% of the calls repeating a key already
  used and 30% of all calls being reads. The goal is 99% of answers under 500 ms and no failed
  request outside the ones the test expects.

Proposed here, locked by the approval of this plan:

- The script lives in `load/` (not in `service/`, so it never ships): `load/charges.js` with one
  `constant-arrival-rate` scenario and thresholds; `load/README.md` with the exact commands.
- The run is against the real service (the jar, local profile), PostgreSQL and Kafka from compose, and
  the fake provider with 5% errors and 5% slow calls, so retries and the outage breaker are part of
  the load. Failure shares are written next to the result.
- After the run, one SQL file (`load/check.sql`) answers: charges without a final status or a parking
  after the service drained; keys that produced more than one charge; charges with no event in the
  outbox. The expected answer to each is zero.
- The optimisation is chosen after the baseline, from what it shows: the candidates are the
  database pool size, the outbox batch and interval, the number of consumer threads and partitions,
  and an index. **One** change, made behind a test that fails first where it can (a configuration
  change is proven by the run, and the task says so). A cache enters only if the baseline shows reads
  from the database as the limit; the owner's rule is that measurement decides.
- Results live in `docs/load/results.md`: machine, versions, settings, the exact commands, and the
  k6 numbers (requests per second, median, 95th and 99th percentile, failure rate) before and after.
  They describe this machine, shared with the rest of the work, and the document says so: the
  difference between the two runs is the evidence, not the absolute number.
- Prometheus, Tempo and Grafana from Stage 1.6 may be started during a run to see the effect; they
  are not required, and their memory counts in the 4 GB.

## Out of scope (explicit)

Kubernetes (1.8). A second instance of the service. Cloud load, k6 cloud, AWS (1.10). A cache without
measurement behind it. Tuning PostgreSQL or Kafka themselves beyond one setting of ours. Alerts.

## Acceptance criteria

- [ ] `docker run` of k6 with the documented command runs the script against the local service —
      task 1
- [ ] After the run, the three questions of `load/check.sql` answer zero, or the difference is a
      finding with its cause — task 2
- [ ] `docs/load/results.md` has the baseline with its settings and numbers — task 3
- [ ] One change, with the reason taken from the baseline numbers, and the full suite green — task 4
- [ ] The same script and settings run again and the results sit next to the first; the document says
      whether the goal (99% under 500 ms at 50 a second) is met before and after — task 5

## Audit pre-flight

| Item | Answer |
|---|---|
| Isolation boundary | the script uses the local profile's client key only; no real data |
| Authorization | none changes; the script sends the same key the README shows |
| Contract | none changes |
| Persistence | none, unless the optimisation is an index; then a migration with its down is proposed in task 4 before it is written |
| Throttle | none added; the load is the test |

## Tasks

| # | What it does | Files | How to verify |
|---|---|---|---|
| 1 | k6 script, thresholds, README with commands | `load/` | a short run (10 seconds, 5 a second) against the service |
| 2 | `load/check.sql` and the way to run it | `load/` | run after the short run; each answer is zero |
| 3 | the full baseline run | `docs/load/results.md` | the file holds the numbers and the commands |
| 4 | the optimisation | `service/` (to be named from the baseline) | full suite; the case that proves it where one is possible |
| 5 | the run after | `docs/load/results.md` | the same commands, the numbers next to the first |
| 6 | closes the documents | `docs/`, `vault/` | `node tools/docs-check.mjs` |

Each task that changes code also ends with `./mvnw -B verify`.

## Docs to touch

`docs/load/results.md`; an ADR only if the optimisation is irreversible or restricts later work; the
business rule that a charge is never created twice under load, as a LIVE rule with the test that
proves it (the run's check); the vault note; README; overview; state board; roadmap.

## Risks and points of attention

- This machine shares CPU and memory with the rest of the work: the k6 container, the service, the
  fake provider, PostgreSQL and Kafka compete. Docker's 4 GB is the ceiling; if the engine runs out,
  the run is repeated with a lower rate and the document says so.
- If 50 a second is met with room to spare, the plan does not invent a problem: the optimisation
  then targets the weakest number the run shows (for example the 99th percentile), and the document
  says the goal was not the limit.
- The fake provider keeps its payments in memory and forgets them on restart: it must not be
  restarted between the baseline and the second run.
- A run leaves data behind; each run starts from an empty database (`docker compose down -v`).

## Post-execution

- [decision] The optimisation is the number of consumer threads (3, one for each partition), chosen because the baseline showed one thread finishing about 500 charges a minute against 1500 arriving. It is a setting, `PROCESSING_THREADS`, so it is reversible; no record of decision.
- [deviation] The goal on the clients' side was met by the baseline with a wide margin, so the optimisation targeted the backlog of unfinished charges, as the plan's risk section said it would.
- [deviation] A new environment variable, `PROCESSING_THREADS`, with a default of 3; it is in the configuration, `.env.example` and the README.
- [finding] The p99 of the clients' answers rose from 28.4 to 57.1 ms with three threads on the same machine; one run each, so it was recorded and not explained further. Explained on 2026-12-23: the p99 of this machine moves with how long the database waits for the disk at each `COMMIT`, and the maxima above one second are its clock ([`results.md`](../../load/results.md)).
- [finding] More throughput than three partitions allow needs more partitions: a change of topic left for a later decision.
- [finding] The Docker client of this machine drops a container's output; the k6 summary is also written to a file.
- [finding] The build cannot overwrite a jar that a running service holds, on Windows: stop the service and the provider before `./mvnw verify`.
