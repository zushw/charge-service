---
id: 1_10_0001
status: accepted
date: 2026-12-22
bounded_context: shared
context_stage: 1.10
supersedes:
superseded_by:
---

# 1.10.0001 — The AWS deploy is one machine with no inbound rule, written in Terraform and never applied

## Context

The roadmap asked for a Terraform deploy, applied only after the owner approved its cost. The system
needs programs that stay on: Kafka consumers and routines every half second. On 2026-12-22 the owner
saw the comparison of free hosts and the costs, chose not to host it, and chose one machine on AWS in
N. Virginia for the description. The service has no usage limit, so it is not fit to be public.

## Decision

Describe in `deploy/aws` one `t4g` machine that runs PostgreSQL, Kafka, the fake provider and the
service as containers. No inbound rule: the API is reached through the Systems Manager session tunnel.
The secrets are created by hand in Parameter Store and never enter the Terraform state. Nothing is
applied without the owner's decision.

## Consequences

**What this forces:**
- publishing the API needs a usage limit and TLS first, and a new decision
- a change to what the machine runs reaches only a new machine, and its data is lost

**What this costs:**
- about 18 dollars a month if applied (`deploy/aws/README.md`)
- one machine, no backup: its loss is the loss of the system and the data

**Where this is verified:**
- `terraform test` in CI, with a simulated provider: no inbound rule, two secrets and two images only,
  credentials closed to containers, encrypted disk
- `deploy/aws/check.sh` in CI: no rule or policy written apart, the one port on `127.0.0.1`
- nothing verifies that `apply` works or that the machine starts: a known gap

## Alternatives refused

- ECS, RDS and MSK — the load balancer and one task alone cost about 45 dollars a month
  (`docs/stages/1.10-aws/technical.md`), before the database and Kafka
- the k3d cluster's manifests on EKS — a second bill for the control plane (not priced here)
- Oracle's free machine — the only free option that fits everything; the owner chose AWS, which the
  roadmap names
