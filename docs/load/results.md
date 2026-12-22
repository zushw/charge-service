---
status: active
updated_at: 2026-12-20
---

# Load test results

Numbers from one machine that also runs the rest of the owner's work, so the difference between two
runs is the evidence, not the absolute figure. The script, the commands and the check are in
[`../../load/README.md`](../../load/README.md).

## Setup (both runs)

| | |
|---|---|
| Machine | Windows 11, 12 logical cores, 32 GB; Docker engine inside Ubuntu on WSL 2 limited to 4 cores and 4 GB (`~/.wslconfig`) |
| Service | the jar of `develop` at the commit before this Stage's change, JDK 21, `-Xmx512m`, `local` profile, running on Windows |
| Around it | PostgreSQL 17 and Kafka from `compose.yaml`, Prometheus from the `observability` profile, k6 1.1.0 from `grafana/k6:1.1.0`, all in the Ubuntu engine |
| Fake provider | `PROVIDER_ERROR_SHARE=0.05`, `PROVIDER_SLOW_SHARE=0.05`, `PROVIDER_DECLINE_SHARE=0.05`, `PROVIDER_LOST_ANSWER_SHARE=0`; started once, not restarted between runs |
| Database | empty before each run (`docker compose down -v`) |
| Load | `RATE=50`, `DURATION=5m`, constant arrival rate; 50% new keys, 20% repeated keys, 30% reads |
| Goal | 99% of the answers under 500 ms and under 1% failed requests |

```bash
docker run --rm -v /mnt/c/<repository>/load:/load -e RATE=50 -e DURATION=5m -e RUN=<name> \
  -e BASE_URL=http://<host address>:8080 grafana/k6:1.1.0 run --quiet /load/charges.js
```

## Baseline (2026-12-19, before any change)

What the clients saw, from k6:

| | |
|---|---|
| Requests | 15001 (48.2 a second; the 5 minutes include the start and the end) |
| Created / repeated / read | 7529 / 3030 / 4442 |
| Failed requests | 0.00% |
| Checks passed | 100.00% (including: a repeat answers the same charge) |
| Duration median / p95 / p99 / max | 6.2 / 20.8 / 28.4 / 1169.6 ms |
| Dropped iterations | 0 |

**The goal on the API is met with a wide margin.** What the clients cannot see is the processing:

| | |
|---|---|
| Charges still `PENDING` or `PROCESSING` when the run ended | 4124 (`load/check.sql`, one minute after) |
| Charges finished per minute while it drained (Prometheus, `charge.finished`) | about 500 |
| Charges accepted per minute during the run | about 1500 |
| Time from the end of the run until nothing was left unfinished | 7 minutes 31 seconds (unfinished 3959 at 11:16:26, 0 at 11:23:57) |
| After the drain | 7529 charges: 7122 `SUCCEEDED`, 407 `FAILED` (declined by the provider), 0 parked; every count of problems in `load/check.sql` is 0 |

Nothing was duplicated or lost; the service falls behind. **Where it slows first:** the consumer of
`charge.created` has one thread for three partitions (`MessagingConfiguration` creates the topic with
3 partitions and no `concurrency` is set), and 5% of the provider's answers take 5 seconds, so one
thread finishes about 500 charges a minute against 1500 arriving. The provider call time (median 1.3
ms, p99 2.0 s) and the database were not the limit.

## After the change (2026-12-19, three consumer threads)

The same script, settings and machine; the database emptied; the fake provider started again with the
same shares (it holds nothing between runs that matters here: `PROVIDER_LOST_ANSWER_SHARE=0`). The
only change in the service is `PROCESSING_THREADS=3` (task 4, commit `1c98139`).

## Side by side

| | Baseline (1 thread) | After (3 threads) |
|---|---|---|
| Requests | 15001 (48.2 a second) | 15001 (47.6 a second) |
| Created / repeated / read | 7529 / 3030 / 4442 | 7464 / 2941 / 4596 |
| Failed requests | 0.00% | 0.00% |
| Checks passed | 100.00% | 100.00% |
| Duration median / p95 / p99 / max (ms) | 6.2 / 20.8 / 28.4 / 1169.6 | 6.7 / 24.9 / 57.1 / 1725.8 |
| Dropped iterations | 0 | 0 |
| Charges not final right after the run | 4124 | 282 |
| Charges finished a minute while the backlog drained | about 500 | not measured; the backlog was gone, bar one charge, when the next check ran |
| Last charge final | 7 min 31 s after the run, nothing left | one charge was still in its 10-minute retry wait 9 minutes after, and finished at 11:55, 13 minutes after |
| After everything finished | 7529 charges: 7122 `SUCCEEDED`, 407 `FAILED`, 0 parked | 7464 charges: 7108 `SUCCEEDED`, 356 `FAILED`, 0 parked |
| Problems in `load/check.sql` | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |

**What the numbers say.**
- The processing backlog at the end of the run fell from 4124 charges to 282, about 15 times smaller,
  with the same arrival rate: three threads keep up with what arrives, where one fell behind by about
  1000 charges a minute.
- The goal (99% under 500 ms, under 1% failures) was met in both runs; it was never the limit. The
  clients' p99 rose from 28.4 ms to 57.1 ms in these two runs. That gap was not explained when it was
  written, and the next section re-measured it: the thread count does not cost latency.
- The last charge to finish in the second run was not stuck: it had failed three times (the provider
  fails 5% and answers slowly 5% of the time) and waited the 10 minutes the configuration gives its
  fourth attempt. In the first run the same kind of charge finished earlier by chance.
- What is not shown: a rate above 50 a second, a second instance of the service, a cache. The
  consumer is still bound by the provider's 5-second slow answers and by three partitions; more
  throughput would need more partitions, which is a change of topic for a later decision.

## Does the thread count cost latency? (re-measured, 2026-12-19)

The p99 of 28.4 ms became 57.1 ms between the two runs above, one run each. To tell a real cost from
the machine's own variation, the same jar was run four times, alternating the only setting that
differs (`PROCESSING_THREADS` 1, 3, 1, 3), each 3 minutes at 50 a second, the service started fresh
and the database emptied each time, the fake provider with the same shares, k6 with `--out csv` so
the answers can be cut by kind and by 30-second window.

| Run | Consumer threads | Requests | p50 / p95 / p99 / max (ms) | Create p99 (ms) | Read p99 (ms) |
|---|---|---|---|---|---|
| 1 | 1 | 9001 | 5.0 / 17.8 / 24.8 / 1695.5 | 27.9 | 6.7 |
| 2 | 3 | 9001 | 4.6 / 16.0 / 21.0 / 1224.7 | 23.0 | 4.7 |
| 3 | 1 | 9000 | 4.8 / 15.2 / 22.1 / 1332.6 | 25.0 | 4.9 |
| 4 | 3 | 9001 | 4.5 / 19.7 / 22.9 / 1737.2 | 24.8 | 4.9 |

- **The p99 is the same with 1 and with 3 threads:** 24.8 and 22.1 ms with one, 21.0 and 22.9 ms with
  three. The spread between two runs of the same setting (2.7 ms) is as large as the spread between
  settings. The 57.1 ms did not come back in either three-thread run.
- **What was checked and ruled out, with the samples taken every 5 seconds from the service:** waiting
  for a database connection (`hikaricp_connections_pending` was 0 in every sample of every run; at
  most 3 of the connections in use), garbage-collection pauses (the longest was 6 ms), the service's
  own CPU (3.4% to 3.8% of the machine) and the CPU of the whole machine (15% to 22%).
- **What is not explained:** the single reading of 57.1 ms. It was a 5-minute run, with Prometheus
  running beside it (the re-measurement ran without it), on a machine that also runs the owner's other
  work; the load on the machine was not recorded then, so the cause cannot be named. This measurement
  shows that three threads are not it (inference: two runs per setting, not a proof).
- **The slowest answers are isolated creates of 1.0 to 1.7 seconds**, 1 to 4 in each run of 9000
  requests, with 1 or with 3 threads, and also in the first two runs (max 1169.6 and 1725.8 ms). They
  are one request in about 3000, so they set the max and not the p99. Their cause is not known and
  was not searched for.

**On the cache.** The plan says a cache enters only if the measurement justifies it. Reads were
answered with a median of 6 ms and the database was not the limit, so none was added.

## On the local cluster, with a copy lost in the middle (2026-12-20, Stage 1.8)

The same load (`load/charges.js`, 50 a second for 5 minutes, same mix) run by a k6 Job inside the
cluster against the `charge-service` Service (`deploy/run-load.sh`), so requests are spread over the
copies. Changed from the runs above: the service and the fake provider are pods (1 processing thread
per copy, KEDA keeps 1 to 3 copies, from the lag of `charge.created`), PostgreSQL and Kafka are pods
with no disk kept, and every pod was recreated before each run. The fake provider's shares are the same.

| | Copy deleted by force (run A) | Process killed with SIGKILL (run B) |
|---|---|---|
| Requests | 15001 (47.9 a second) | 15000 (48.3 a second) |
| Created / repeated / read | 7529 / 2981 / 4491 | 7566 / 2986 / 4448 |
| Failed requests | 0.00% | 0.01% (1 request, `connection refused`, at the second of the kill) |
| Checks passed | 100.00% | 99.99% |
| Duration median / p95 / p99 / max | 5.5 / 24.6 / 52.8 / 1285.1 ms | 5.5 / 20.9 / 38.7 / 1238.9 ms |
| Dropped iterations | 0 | 0 |
| Copies at the kill | 3 of 3 | 3 of 3 |
| Most charges unfinished at once | 2279 | 2929 |
| From the end of the run until none unfinished | at most 4 minutes 25 seconds (3 left at 18:57:10, 0 seen at 18:58:45) | 3 minutes 36 seconds (0 at 19:09:27) |
| After the drain | 7529 charges: 7132 `SUCCEEDED`, 397 `FAILED`, 0 parked | 7565 charges: 7128 `SUCCEEDED`, 437 `FAILED`, 0 parked |
| `load/check.sql`, every count of problems | 0 | 0 |
| Memory of a service pod at the end | 325 to 391 MiB (limit 768) | 331 to 379 MiB (limit 768) |

Reading it:

- **Nothing was lost or done twice.** In both runs the checks are 0: no charge unfinished, none without
  an event, no key with two charges, no event without a charge. The 7565 accepted charges in run B are
  the 7566 created minus the one request refused at the kill (that one got an error, not a charge).
- **Run A did not test a crash.** `kubectl delete --force` still sends SIGTERM first: Kafka's log shows
  the 8 consumers of the copy sending leave-group at the same second, and the other two copies had the
  partitions 3 seconds later. Run B kills the process (`deploy/run-load.sh`, `KILL=crash`): the dead
  copy's consumers never said goodbye, the container restarted (16 seconds after the kill it joined the
  group, which then had 24 members again at 46 seconds), and in that time the backlog grew faster
  (1,446 unfinished at 19:03:28, 1,879 at 19:03:52).
- **The one failed request is the price of a crash behind a Service.** For about a second the Service
  still sent requests to the dead copy. A caller that repeats the request with the same idempotency
  key is safe (a repeated key returns the same charge, rule in `docs/business-rules/10-charges.md`).
- **The backlog is the same finding as Stage 1.7, smaller.** 25 charges a second arrive and 3 copies
  with 1 thread each finish about 20 a second, so the queue grows during the run (up to 2,279 and 2,929)
  and drains after it in 3.5 to 4.5 minutes; the single process with 3 threads took 7 minutes 31 seconds
  for 4,124. The API answers did not depend on it: p99 under 53 ms in both runs, goal 500 ms.
- **The p99 is not compared with the 28.4 ms above.** The earlier runs have the service on Windows and
  the generator in another container; here everything shares the 4 cores of the Ubuntu engine. The
  unexplained single answers over 1 second (max 1285 and 1239 ms) are the same as in the earlier runs.
- **Memory.** Used by the cluster at the end of run B: 2 service pods at 340 and 379 MiB, Kafka 278,
  PostgreSQL 103, provider 75 (`kubectl top`). The limit of 768 MiB for a service pod has never been
  reached (highest 409 MiB, in the burst of 3,000).

The numbers of this section were measured before the fixes of 2026-12-21 (Kafka on a disk, consumers
refreshing every 10 s, a new producer on refusal; `deploy/README.md`). The runs below are on the code
with them.

## On the local cluster after the fixes (2026-12-21)

The same load and the same crash (SIGKILL to one service copy at the 150th second), three times in a
row on one cluster:

| | Run C: just restarted | Run D: warmed up | Run E: warmed up, sampled every 10 s |
|---|---|---|---|
| Copies when one was killed | 3 | 1 | 1 |
| Requests | 14,945 | 13,900 | 13,900 |
| Requests failed | 0.01% | 3.01% | 3.11% |
| Duration p95 / p99 (ms) | 253 / 1,210 | 24 / 48 | 7 / 14 |
| Dropped by the generator | 55 | 1,101 | 1,101 |
| Every count of problems in `load/check.sql` | 0 | 0 | 0 |

- **Run C missed the p99 goal of 500 ms.** `cluster-up.sh` had restarted the service and the provider
  22 seconds before. The later runs, on the same processes, came back to 48 and 14 ms. That the cause
  is the two Java programs warming up is an **inference** from those three runs.
- **Runs D and E failed 3% of the requests**, above the 1% goal. A warmed-up copy kept up with the load
  alone (in run E no charge waited, and the lag KEDA read stayed at 0, until the crash), so there was
  only one copy when it was killed, and nothing answered until it came back. No charge was lost or
  doubled. With a minimum of 1 copy (`deploy/k8s/scaling.yaml`) this is what losing it costs.
- No producer was refused and no consumer gave up on a partition in runs D and E.

### With a minimum of 2 copies (2026-12-21)

The same load and crash, on processes restarted 90 s before: 2 copies with the queue empty, 3 when one
was killed, 2 again afterwards. 15,000 requests (48.4/s), 0.03% failed, none dropped by the generator,
p95 37 ms and p99 101 ms: every goal of the script met. Every count of problems in `load/check.sql` is
0; no charge parked, no producer refused. The two copies used 371 and 394 MiB when idle afterwards.

## Checked against the provider, with lost answers (2026-12-21, Stage 1.11)

The same load and crash (SIGKILL to one service copy at the 150th second), on the cluster, with the
database and the provider started empty. New: the provider takes the money and loses the answer in 5%
of the charges (`PROVIDER_LOST_ANSWER_SHARE`, 0 in every run above), and `deploy/check-run.sh`
compares what it recorded with the database. A request now waits at most 3 s for a database
connection.

| | |
|---|---|
| Requests | 15,001 (46.8 a second); 7,482 creations, 3,020 repeated keys, 4,499 reads |
| Failed requests | 0.01% (2 creations, `connection refused`, at the second of the kill) |
| Duration median / p95 / p99 / max (ms) | 3.5 / 14.9 / 19.8 / 2,425.6 |
| Dropped by the generator | 0 |
| Unfinished when the load ended | 1,890; 1 after 2.5 minutes; 0 after 13 minutes |
| Charges | 7,072 `SUCCEEDED`, 408 `FAILED`, 0 parked |
| Every count of problems in `load/check.sql` | 0 |
| Provider | 7,072 approved, 408 declined, asked to charge a recorded payment again: 0 |

- **No charge was lost or paid twice:** the totals of the two sides agree (charges are not compared
  one by one), and the provider was never asked for the same money twice.
- The 7,480 charges are the 7,482 creations minus the 2 refused at the kill, which got an error.
- The one charge left for 13 minutes finished on its own. That it was waiting on a retry topic, after
  failing several times, is an **inference** from the waits of `charge.retry.waits`, not looked up.
