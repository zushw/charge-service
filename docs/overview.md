---
status: draft
updated_at: 2026-12-22
---

# Overview — what this system is today

`draft` until the owner has read it. It describes; what **has to be true** is in
[`business-rules/`](business-rules/00-INDEX.md).

## What it does

A charge service that never processes the same charge twice, under request retries, crashes halfway
and messages delivered twice.

## Who uses it

Programs holding an API key of their own, and an operator with a separate key.

## The domains

**Charges.** A client creates a charge and reads it back. Repeating a creation creates nothing.

**Processing.** Each charge is taken to the payment provider, which takes the money once per charge.
A failure waits and is tried again; what is given up on is parked.

**Operation.** An operator lists the parked charges and replays them. Metrics, traces, one dashboard
and seven alerts show what the service is doing (profile `observability` of `compose.yaml`).

## What it is not

The provider is a fake. Client keys are rows put in a table by hand or, locally, by the `local`
profile. There is no rate limit, alerts are not sent anywhere, and nothing is deployed: the system
runs on one machine, with compose or on a local k3d cluster with 2 to 3 copies of the service. An
AWS deploy of one machine is written in Terraform (`deploy/aws`) and was never applied.

## How far it was measured

50 requests a second (about half of them creations, the rest repeated keys and reads) for 5 minutes, and on the cluster with a
copy killed in the middle: [`load/results.md`](load/results.md).
