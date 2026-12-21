---
id: 1_8_0001
status: accepted
date: 2026-12-20
bounded_context: shared
context_stage: 1.8
supersedes:
superseded_by:
---

# 1.8.0001 — The system runs on a k3d cluster, and the queue sets the number of copies

## Context

The service was written for several copies (rows are taken with `for update skip locked`), but it had
only ever run as one process. Docker on the development machine is capped at 4 GB, and the owner decided
on 2026-12-20 that the number of copies follows the work waiting in Kafka and that PostgreSQL and Kafka
run inside the cluster. The deploy to AWS comes later and needs the owner's approval of its cost.

## Decision

A one-node k3d cluster (k3s 1.36) inside the Ubuntu of WSL, with Traefik and servicelb switched off.
KEDA 2.21 keeps 2 to 3 copies (1 to 3 until 2026-12-21: losing the only copy stopped the API) from the lag of the group `charge-service` on `charge.created` only,
100 per copy; 3 is the topic's partitions, and each copy reads with 1 thread. PostgreSQL and Kafka are
single pods; PostgreSQL keeps no disk and Kafka keeps its data on a volume (changed 2026-12-21, see `deploy/README.md`). The images take the jar of the build and run as a non-root user on
`eclipse-temurin:21-jre`. The fake provider listens on `PROVIDER_BIND_ADDRESS` (loopback by default).
The manifests are kustomize files in `deploy/k8s`, applied by `deploy/cluster-up.sh`.

## Consequences

**What this forces:**
- the copies share nothing but the database and the topics: no state in a process may matter to another
- a topic's partitions are the ceiling of the copies; more copies means more partitions first
- every pod's settings come from the environment, which beats the `local` profile files

**What this costs:**
- an empty cluster adds about 620 MB to an idle machine, and with the system up the Ubuntu used 1.8 GB in all, of 3.9 GB
- PostgreSQL's data is gone when its pod is recreated; Kafka recreated without its data broke the work
  until the fixes of 2026-12-21 (`deploy/README.md`)
- the images are loaded by `docker save` and `ctr import`, because `k3d image import` fails here

## Alternatives refused

- kind — memory was the limit; the plan's reason is in `docs/stages/1.8-kubernetes/technical.md`, and
  that k3d is lighter is an inference from k3s being the small distribution, which the empty-cluster
  measurement in `deploy/README.md` (+620 MB) did not contradict; no head-to-head was run
- a fixed number of copies, and the autoscaler on CPU — the owner chose the queue as the signal; CPU
  is read after the copies are busy (inference, not measured here)
- PostgreSQL and Kafka outside the cluster — the owner chose them inside
- Alpine as the base image — the owner chose `eclipse-temurin:21-jre`
