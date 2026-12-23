---
last_verified_commit: 1dec39a
---

# How the service is tested

**Written on:** 2026-12-21 · The measurement of the suite is [`test-baseline.json`](../test-baseline.json),
written by `node tools/test-baseline.mjs --update`; no count is copied here.

The question the tests answer: **can a change charge someone twice, lose a charge or show it to the
wrong client, without a test failing?**

## Two levels

| Command | Runs | Needs |
|---|---|---|
| `./mvnw test` | the `*Test` classes: rules of money and charges, use cases over in-memory doubles, the provider client and the fake provider, the direction of the dependencies | JDK only |
| `./mvnw verify` | the above and the `*IT` classes, against a real PostgreSQL and a real Kafka | Docker |

The promises rest on a unique constraint, an advisory lock, `for update skip locked` and Kafka's
delivery, so their tests use the real ones. `DatabaseAwayIT` is the exception: it makes calls throw what
an absent database throws, and kills one real connection in the middle of a creation; a server
stopped for good was tried by hand only.

## What proves what

| Promise | Kind | Where |
|---|---|---|
| a repeated or concurrent request creates one charge | concurrency | `ConcurrentRequestsIT`, `ChargeServiceTest` |
| a charge and its event are saved together | integration | `OutboxAtomicityIT`, `OutboxDeliveryIT` |
| the money is taken at most once, through lost answers and crashes | worker | `ChargeProcessingIT`, `ProcessingCrashIT` |
| failures wait, are parked and are replayed; a provider that is down spends no attempt | worker | `RetriesIT`, `OutageIT`, `GiveUpIT` |
| a client sees only its own charges; each key opens only its routes | authorization | `ApiKeyFilterIT`, `OperatorApiIT`, `ChargeApiIT` |
| the message and the routes keep their shape | contract | `ChargeCreatedContractTest`, `ApiDocsIT` |
| with the database away, callers are told to try again | integration | `DatabaseAwayIT` |
| waiting messages nobody reads are visible | integration | `QueuePositionIT` |
| each alert fires on its condition and only then | rules | `observability/alerts.test.yml` (`promtool`, run by CI) |

## What no automatic test covers

- **Load, and losing a copy under load.** Run by hand on the cluster (`deploy/run-load.sh`, then
  `deploy/check-run.sh`); results in [`load/results.md`](load/results.md).
- **The manifests, the images and the shell scripts.** Their proof is that run.
- **The dashboard**, checked by looking.
- **A database that hangs** instead of refusing: not tried.

## The rule for a new test

It is seen failing before the code that satisfies it exists. Money, the keys, and whatever happens
twice or halfway get a test; wiring does not get one of its own.
