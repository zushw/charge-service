---
status: active
updated_at: 2026-12-23
---

# Load test results

Numbers from one machine that also runs the rest of the owner's work, so the difference between two
runs is the evidence, not the absolute figure. The script, the commands and the check are in
[`../../load/README.md`](../../load/README.md).

## The isolated answers above one second are the clock, not the service (found 2026-12-23)

Each run below has a `max` between 1.0 and 3.4 seconds, on one to four isolated requests, beside a p99
of tens of milliseconds. (Run C is another case: many of its requests were slow, and it has
[its own section](#the-run-with-a-p99-of-1210-ms-run-c-2026-12-23).) **Those requests were not slow.** k6 takes a duration as the difference between
two readings of the wall clock (`now()` returns `time.Now().UnixNano()`,
[`tracer.go`, k6 v1.1.0](https://github.com/grafana/k6/blob/v1.1.0/lib/netext/httpext/tracer.go)), and
the wall clock of the Linux where k6 runs is pushed forward about twice a minute. The request in flight
at that moment gains the size of the push.

Two programs set that clock, each from another source:

1. WSL starts `chronyd`, which follows the clock of Windows
   ([`StartTimeSyncAgent`, WSL 2.6.1](https://github.com/microsoft/WSL/blob/2.6.1/src/linux/init/main.cpp)).
2. Ubuntu runs `systemd-timesyncd`, which follows the internet. Ubuntu's own page on WSL says to disable
   it because the two
   [can conflict and skew the clock](https://ubuntu.com/wsl/docs/stable/explanation/time-sync/).

The Windows clock of this machine was 3.3 seconds behind the internet (`w32tm /stripchart`). So `chronyd`
slows the Linux clock by one twelfth, [its default limit](https://chrony-project.org/doc/4.5/chrony.conf.html)
(`maxslewrate`), to fall back to Windows, and `timesyncd` steps it forward to the internet, over and over.
The kernel shows the brake: its tick was 9,167 instead of 10,000. (That it is `chronyd` that sets the tick
is an inference from the exact value: the process runs outside the distributions and was not seen.)

What was measured:

| | |
|---|---|
| Linux clock against Windows for 48 s | Linux counted 44.01 s (0.9167, eleven twelfths); the raw processor counter counted 48.01 s |
| Steps of the wall clock during a 70 s run at 50 a second | +1,859, +1,844 and +1,847 ms |
| The answers over 1 s that k6 reported in that run | 1,900, 1,885, 1,882 and 1,855 ms, each ending within 5 ms of a step |
| The slowest answer of that run by the service's own timer | 492 ms |
| A run at 100 a second with the clocks still in conflict | largest step +3,360 ms, k6's max 3,358.5 ms, the service's slowest 466 ms |
| **The conflict removed** (Windows synchronised, `timesyncd` off) | no step in 48 s, and Linux counts the seconds Windows counts |
| Seven runs after that (six at 50 a second, one at 100) | k6 reports exactly 50.0 and 100.0 a second; the largest max is 421.5 ms |

How to read the tables, then:

- **A `max` from k6 in a run before the fix says nothing about the service.** The median, p95 and p99 stand: one to
  four requests in 15,000 do not move them.
- **The machine ran a little slower than asked.** With the brake on, a run of "100 a second for 5 minutes"
  is 91.7 a second for 5 minutes 27 seconds of real time, and k6 did report 91.6. That is also why the
  runs at 50 show 46 to 48 a second.
- **Durations read a little short,** by up to one twelfth, on the service's own timer too.
- For the runs before 2026-12-23 this is an inference, since their raw data is gone. It fits: the rate k6
  reported gives the time the steps added, and one step in every 32 seconds or so then predicts 1,208, 1,631,
  1,418, 1,137 and 2,211 ms, where the maxima were 1,170, 1,726, 1,285, 1,239 and 2,426.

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
  written, and the next section re-measured it: the thread count does not cost latency. What moves the p99
  from run to run was measured on 2026-12-23: the database waiting for the disk
  ([below](#what-moves-the-p99-from-run-to-run-2026-12-23)).
- The last charge to finish in the second run was not stuck: it had failed three times (the provider
  fails 5% and answers slowly 5% of the time) and waited the 10 minutes the configuration gives its
  fourth attempt. In the first run the same kind of charge finished earlier by chance.
- What these two runs do not show: a rate above 50 a second and a second instance of the service (both came
  later, [below](#100-requests-a-second-with-the-same-crash-2026-12-23)), and a cache. The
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
- **What was not explained when this was written:** the single reading of 57.1 ms. It was a 5-minute run, with Prometheus
  running beside it (the re-measurement ran without it), on a machine that also runs the owner's other
  work; the load on the machine was not recorded then, so the cause cannot be named. This measurement
  shows that three threads are not it (inference: two runs per setting, not a proof). The wait that moves
  the p99 on this machine has since been measured, and it is the disk
  ([below](#what-moves-the-p99-from-run-to-run-2026-12-23)); that it was also what happened in that one run
  is an inference, since its data is gone.
- **The slowest answers are isolated creates of 1.0 to 1.7 seconds**, 1 to 4 in each run of 9000
  requests, with 1 or with 3 threads, and also in the first two runs (max 1169.6 and 1725.8 ms). They
  are one request in about 3000, so they set the max and not the p99. Their cause was not known when this
  was written; it was found on 2026-12-23 and is the clock of the machine, not the service (see
  [the section above](#the-isolated-answers-above-one-second-are-the-clock-not-the-service-found-2026-12-23)).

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
  single answers over 1 second (max 1285 and 1239 ms), unexplained when this was written, are the same as
  in the earlier runs: steps of the machine's clock.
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
  just before (the copy was 22 seconds old, and the load did not wait). The later runs, on the same processes,
  came back to 48 and 14 ms. That the cause was the two Java programs warming up was an **inference** from
  those three runs, and it was wrong: see
  [what was tried on 2026-12-23](#the-run-with-a-p99-of-1210-ms-run-c-2026-12-23).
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
- The one charge left for 13 minutes finished on its own. It was waiting on a retry topic after failing
  several times: an **inference** when it was written, from the waits of `charge.retry.waits`. The same
  wait was looked up in the log of the run below.

## 100 requests a second, with the same crash (2026-12-23)

The same load, crash (SIGKILL to one service copy at the 150th second) and 5% of lost answers, at twice the
rate, with the clock of the machine put right first. The database and the provider started empty, and the
service 90 seconds before the load. `RATE=100 sh deploy/run-load.sh`, then `sh deploy/check-run.sh`.

| | |
|---|---|
| Requests | 30,000 (100.0 a second for 5 minutes); 14,994 creations, 6,062 repeated keys, 8,944 reads |
| Failed requests | 0.01% (4 creations, `connection refused`, within a second of the kill) |
| Duration median / p95 / p99 / max (ms), k6 | 3.8 / 15.2 / 34.4 / 421.5 |
| The same on the service's own timer (29,996 answers) | 3.5 / 14.1 / 30.1 / 421 |
| Dropped by the generator | 0 |
| Copies when one was killed | 3 of 3 |
| Unfinished when the load ended | 9,816; 0 after 12 minutes 9 seconds |
| Charges | 14,990: 14,194 `SUCCEEDED`, 796 `FAILED`, 0 parked |
| Every count of problems in `load/check.sql` | 0 |
| Provider | 14,194 approved, 796 declined, asked to charge a recorded payment again: 0 |
| Each charge compared with the provider's record of it | 14,990 of 14,990 agree |

- **No charge was lost or paid twice,** and this time each charge was compared with the payment the provider
  recorded for it (`GET /payments/{charge id}`), not only the totals.
- The 14,990 charges are the 14,994 creations minus the 4 refused at the kill, which got an error and no charge.
- **The API had room, the processing did not.** About 50 charges a second arrive and three copies with one
  thread each finish about 17, so two thirds of the work was still waiting when the load ended. That is
  the limit already found at 50 a second; it delays the result of a charge and loses none.
- **What the last charge was waiting for** was looked up in the log this time, on a first run the same day at the
  same rate (30,001 requests, 23 refused at the kill, 14,977 charges, all agreeing with the provider): the last
  one failed four times with a 503 from the provider, 5 s, 32 s and 2 min 3 s apart, and finished on the fifth
  attempt after the 10-minute wait. Those are the waits of `charge.retry.waits`.
- One minute of the run is slower than the rest: p99 of 82 and 88 ms in the first and second 30 seconds, then
  14 to 20 ms. The third copy starts in that minute, on the same 4 cores.

## What moves the p99 from run to run (2026-12-23)

**The database waiting for the disk at each COMMIT.** The same processes, warm, 60 seconds at 50 a second, four
times, changing only whether PostgreSQL waits for the disk (`synchronous_commit`), with every statement over
20 ms logged:

| Run | Waits for the disk | p50 / p95 / p99 (ms), service's timer | Statements over 20 ms |
|---|---|---|---|
| 1 | yes | 3.8 / 17.2 / 22.4 | 21, all `COMMIT` |
| 2 | no | 2.1 / 5.1 / 8.7 | 0 |
| 3 | yes | 3.4 / 8.4 / 13.2 | 3, all `COMMIT` |
| 4 | no | 2.2 / 5.4 / 7.3 | 0 |

With the wait on, two runs of the same thing differ by 9 ms at the p99, because the disk is shared with the rest of
the machine. **The setting stays on:** without the wait, a crash of the database can lose a charge the client was
already told about, which is the one thing this service promises not to do
([PostgreSQL, asynchronous commit](https://www.postgresql.org/docs/17/wal-async-commit.html)).

## The run with a p99 of 1,210 ms (run C, 2026-12-23)

**What makes the service answer like that is the machine being short of processor.** Run C had a median of 11 ms, a
p95 of 253, a p99 of 1,210 and 55 requests the generator could not send in time. Each condition of that run
was repeated, at 50 a second for 60 to 90 seconds, and only one brings that picture back:

| Condition | median / p99 (ms), k6 | Dropped |
|---|---|---|
| Two copies, 22 s after a restart | 5.2 / 37.5 | 0 |
| The same processes, warm | 4.6 / 26.2 | 0 |
| One copy only, 22 s after a restart, two more starting during the load | 4.2 / 32.2 | 0 |
| All that came before run C, in order: build, tests, images, `cluster-up.sh`, load with no wait | 4.3 / 29.5 | 0 |
| The same from the images on, with the code of that night (`0e3cc01`) | 4.2 / 28.1 | 0 |
| Another program writing to the disk all the time | 13.1 / 87.3 | 0 |
| **Other programs using the processor** | **108.8 / 2,742.7** | **132** |
| Other programs using the processor and the disk | 79.3 / 1,201.6 | 0 |

- "Other programs" were 8 busy loops on the 4 cores the cluster has, with the load test of another project running
  beside them for most of the time, so the two last rows show the effect and not its exact size.
- Warming up is real and small: 80 ms at the p99 in the first 10 seconds after a restart, 25 ms afterwards (the
  service's own timer).
- **What was using the processor during run C is not in any record.** The events of Windows and the commands of
  the other work on this machine were searched for those minutes and show nothing heavy. So the mechanism is measured, and
  that it is what happened to run C is an **inference**: it is the only condition tried that gives it. Its
  median, lower than in the two last rows, fits a machine that was busy for part of the 5 minutes.
- The crash is not it either: the run at 100 a second above had the same SIGKILL and a p99 of 34 ms.
- A load run on this machine says nothing about latency unless the machine is idle.
