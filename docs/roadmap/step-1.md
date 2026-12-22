---
status: open
updated_at: 2026-12-21
bounded_context: shared
---

# Step 1 — the charge is never processed twice

**What this Step establishes, in one sentence:** a charge is processed once and never lost silently,
with tests that reproduce each failure.

---

## Stages

| Stage | Name | Tier | State | What becomes true |
|---|---|---|---|---|
| **1.1** | foundation | M | ✅ merged | the service starts, migrates its database, logs JSON and is verified by CI |
| **1.2** | charges-api | M | ✅ merged | a client creates and reads charges, and a repeated request creates nothing |
| **1.3** | outbox | M | ✅ merged | the creation event is written with the charge and reaches Kafka |
| **1.4** | provider | M | ✅ merged | an unreliable fake provider is charged at most once per charge |
| **1.5** | retries | M | ✅ done | failures wait, retry, dead-letter and can be replayed; stuck charges are found |
| **1.6** | observability | M | ✅ merged | metrics, traces and a dashboard show where each charge is |
| **1.7** | load | M | ✅ merged | a k6 result before and after one optimisation |
| **1.8** | kubernetes | M | ✅ merged | the system runs on a local cluster |
| **1.9** | portfolio | M | ✅ merged | a stranger understands the system from diagrams and contracts, and runs the failure scenarios from the README |
| **1.11** | hardening | M | ✅ merged | failures are visible, the central claim is measured on the provider, the repository is presentable |
| **1.10** | aws | M | in progress | the AWS deploy is written in Terraform with its cost, and is not applied |

## Order, and why

Each Stage needs the one before it; 1.11 runs before 1.10, which waits for the owner. The load test runs on compose, before Kubernetes, because Docker
on the development machine is capped at 4 GB.

## Decisions this Step is waiting on

None.

## Warnings for whoever picks up the next Stage

None yet.
