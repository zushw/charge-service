# Stage 1.8 — audit (2026-12-21)

Run once, on `git diff origin/develop...HEAD`: the twenty items, then a review in clean context (no
plan, no reasoning), then the fixes.

## The twenty items

1. **Acceptance criteria**

| Criterion | How it was exercised | What pins it |
|---|---|---|
| Tools in Ubuntu only, sources, removal | installed; commands in `deploy/README.md` | manual; the install commands as written were not run again |
| Empty cluster within 1200 MB | measured, +620 MB | manual |
| Images build; a charge through a container succeeds | run | manual |
| One command applies the system | `cluster-up.sh`, run again on 2026-12-21 | manual |
| 1 copy idle, 3 under load, back to 1 | burst run | manual (`deploy/README.md`) |
| Crash in a 5-minute run, every count 0 | runs C, D, E on the fixed code | manual (`docs/load/results.md`) |
| The owner can run it from the README | gaps found by the review were closed | not tried on a new machine |

2. **Edge cases** — Kafka recreated with and without its data, a crashed copy: run on the cluster.
   Not tested: two threads refused at the same instant in `ProducerIdentityGuard`.
3. **Failures** — a refused producer is logged, counted and replaced; a missed k6 goal exits 1.
4. **Isolation boundary** — not applicable: no query changed.
5. **Authorization** — not applicable: no route changed.
6. **Throttle** — not applicable: no route changed.
7. **Contracts** — no route, topic or payload changed. New: `PROVIDER_BIND_ADDRESS` (default as before)
   and the metric `charge.producer.refused`.
8. **Money and time zones** — not applicable.
9. **Persistence** — not applicable: no query or write changed.
10. **Rolling deploy** — no schema change; old and new copies read the same topics.
11. **Personal data** — the new log line carries the Kafka error only. For other send errors the
    listener keeps Spring's default, which logs the message key and value (charge id, client id, amount,
    description): unchanged behaviour, listed below.
12. **Boot** — `ProducerIdentityGuardTest` starts the Kafka auto-configuration with the listener; the
    cluster runs booted the service.
13. **Consistency** — the guard takes a `Supplier<Instant>` where the rest of the code takes a
    `java.time.Clock`: listed below.
14. **Regression** — `./mvnw -B clean verify` after the last Java change: 13 provider, 94 unit and 86
    integration tests, no failure.
15. **Hygiene** — no probe or TODO added.
16. **Mutation** — the new cases were seen red against the old bodies.
17. **Migration** — not applicable.
18. **Asynchronous** — `reset()` runs on Kafka's callback thread and may abort sends in flight; their
    outbox rows stay unsent and are tried again (read from the code and the Kafka documentation, not run).
19. **Secrets** — the cluster's Secret holds the public local values of `compose.yaml`.
20. **Business rules** — BR-CHG-7 added, `LIVE`, proven by runs done by hand.

## The review in clean context

| Finding | What was done |
|---|---|
| High: the crash run predated the fixes | run again, three times |
| The producer listener could close a healthy producer | fixed, with cases |
| Scripts used whatever kubectl context was selected | fixed |
| README not enough on a new machine; documents contradicted the manifests; removal was not one command | fixed |
| BR-CHG-7 promised more than was checked | reworded |
| Nothing detects a partition that is owned and not read | open |
| Low: hidden start failure, 15-minute wait on a failed load, empty test, stale comments | fixed |
| Low: sender refresh of 5 minutes, `runAsNonRoot`, moving image tag, KEDA manifest without checksum, admin client every 30 s | open |

## Open

- ~~The only copy, when killed, takes the API down until it is back.~~ Closed the same day: the owner
  set the minimum to 2 copies; the run with the crash failed 0.03% of the requests.
- Detection of an unread partition.
- Spring's default producer log carries the message value.
- `Supplier<Instant>` in the guard.
- The low items above.
