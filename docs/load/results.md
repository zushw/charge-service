---
status: active
updated_at: 2026-12-19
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
