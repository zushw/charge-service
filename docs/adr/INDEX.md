---
status: active
updated_at: 2026-12-17
---

# Architecture decisions — index

One line per decision. **A session loads this index and opens the body only of what the Stage
touches** — it is what keeps the ADR mountain from forming.

## The entry bar

| Enters | Does not enter |
|---|---|
| a decision **irreversible or expensive to reverse** that **restricts future work** | calibration — goes as a `[decision]` in the Stage's `technical.md` |
| a choice between real alternatives, with one refused for a reason | a measured fact — goes to the domain doc |
| — | **a business rule that already has its own status** — its home is `business-rules/`, and an ADR does not make a third copy |

Ceiling of **80 lines** per ADR (`adr.maxLines`). An `accepted` body is **immutable**: a correction
enters as an erratum at the top, append-only, with the date. Superseding requires the successor to
exist and the `superseded_by` field to point at it. **Every ADR has a line here, in the same
commit** — `node tools/docs-check.mjs` fails otherwise. Template: `templates/adr.md`.

`N.M` in the identifier is the **Stage** that produced the decision; `0.0` is a global decision,
without a Stage.

## Global

| id | Decision | Context |
|---|---|---|

## Step 1 — the charge is never processed twice

| id | Decision | Stage | Context |
|---|---|---|---|
| [1.1.0001](1_1_0001-ports-and-adapters.md) | charge rules depend on no database, queue or provider | 1.1 | shared |
| [1.3.0001](1_3_0001-outbox.md) | events leave through an outbox, at least once | 1.3 | shared |
| [1.5.0001](1_5_0001-retries-and-outage.md) | a failing charge waits on retry topics; a failing provider spends no attempt | 1.5 | shared |
| [1.6.0001](1_6_0001-observability.md) | metrics are read by Prometheus, traces carry the request through the outbox, and nothing leaves unless asked | 1.6 | shared |
| [1.8.0001](1_8_0001-kubernetes.md) | the system runs on a k3d cluster, and the queue sets the number of copies | 1.8 | shared |
| [1.9.0001](1_9_0001-route-contract.md) | the route contract is generated from the code, and served only when switched on | 1.9 | shared |
| [1.10.0001](1_10_0001-aws-one-machine.md) | the AWS deploy is one machine with no inbound rule, in Terraform, never applied | 1.10 | shared |

## The boundary with pending decisions

`D-n` in [`../business-rules/90-pending-decisions.md`](../business-rules/90-pending-decisions.md)
is the **question**; the ADR is the **answer**. When a question is decided, the ADR is born and the
entry leaves the pending file with a line *"Decided on … → ADR N.M.NNNN"*.
