---
tags: [area]
last_verified_commit: 0c49956
---

# Deploy: the local cluster, and AWS on paper

How the system runs on a one-machine Kubernetes cluster. Decision: ADR 1.8.0001. Commands, sizes and
traps: `deploy/README.md`.

| Piece | What it is | Where |
|---|---|---|
| Cluster | k3d `charge`, one node, k3s 1.36, Traefik and servicelb off, inside the Ubuntu of WSL | `deploy/cluster-up.sh` |
| Images | `charge-service:dev`, `fake-provider:dev`, jar copied onto `eclipse-temurin:21-jre` (pinned by digest), user 10001; service and provider run non-root with no capabilities | `deploy/docker/`, `deploy/build-images.sh` |
| System | PostgreSQL (one pod, no disk kept), Kafka (one pod, its data on a volume of the cluster, no automatic topics), provider, service; `enableServiceLinks: false` everywhere | `deploy/k8s/` |
| Copies | KEDA keeps 2 to 3 copies from the lag of group `charge-service` on `charge.created`, 100 per copy; 1 processing thread per copy | `deploy/k8s/scaling.yaml` |
| Load | the Stage 1.7 k6 script as a Job in the cluster; one copy killed at second 150 (`KILL=crash` or `delete`) | `deploy/run-load.sh`, `deploy/load/k6-job.yaml` |
| Check | database against what the provider recorded, after a run started with both empty; the provider loses 5% of the answers | `deploy/check-run.sh` |

The service settings that differ from a local run come from the environment (`SPRING_DATASOURCE_URL`,
`SPRING_KAFKA_BOOTSTRAP_SERVERS`, `CHARGE_PROVIDER_URL`, `PROCESSING_THREADS`), which beats the `local`
profile files. The fake provider listens on `PROVIDER_BIND_ADDRESS` (default `127.0.0.1`; `0.0.0.0` in the
cluster so other pods reach it).

## AWS, never applied

`deploy/aws` describes in Terraform one `t4g.small` that runs PostgreSQL, Kafka, the fake provider and
the service from its own `compose.yaml`, with no inbound rule; the API would be reached through the
session tunnel. Its tests simulate the provider and `check.sh` covers what they cannot see, so no account is needed; `compose.yaml` was run on a
developer computer, x86 only. Commands, cost and what was not checked: `deploy/aws/README.md`.
Decision: ADR 1.10.0001.

Rule: BR-CHG-7. Measured: `docs/load/results.md`, last section. Known trap, fixed on 2026-12-21: a Kafka recreated without its data (`deploy/README.md`, "A Kafka
recreated without its data").