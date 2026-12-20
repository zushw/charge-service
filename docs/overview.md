---
status: draft
updated_at: 2026-12-17
---

# Overview — what this system is today

> ## ⚠️ `status: draft` — and the reason matters
>
> This file is **descriptive**: it says what the system **is**, extracted from the code, the
> business rules, the vault notes and the README. It does **not** say where the product is going,
> because that is not written anywhere in the repository and is not deduced from code.
>
> It leaves `draft` when the owner validates it — the open questions appear in the text as
> **[question to the owner #n]**.
>
> Nothing in this file is normative. What **has to be true** lives in
> [`business-rules/`](business-rules/00-INDEX.md), with a status per rule.

---

## 1. What the system does

A charge service that never processes the same charge twice, under request retries, crashes halfway and messages delivered twice.

## 2. Who uses it

Programs holding an API key of their own.

## 3. The domains, one paragraph each

**Charges.** A client creates a charge and reads it back. Repeating a creation creates nothing.

**Operation.** An operator, with a key of their own, lists the charges given up on and replays them.

## 4. What it is not, yet

The provider is fake. Metrics, traces and one dashboard show where each charge is (profile `observability`). The system also runs on a local k3d cluster, with 1 to 3 copies of the service set by the work waiting in Kafka (`deploy/README.md`).

## 5. Questions to the owner

A k6 load test (`load/`) shows the service taking 50 creations a second with nothing lost or duplicated; its results, before and after one change, and on the cluster with a service copy killed in the middle, are in `docs/load/results.md`.
