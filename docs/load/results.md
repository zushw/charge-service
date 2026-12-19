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
