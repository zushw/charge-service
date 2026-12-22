# Business rules — the normative layer

> **What this directory is.** The answer to the question *"what has to be true in this system?"* —
> stated as a numbered rule, with a source, a status and the kind of test that proves it. It is the
> layer that is usually missing: a repository documents **what exists** (the code) and **what is
> desired** (product documents), and nothing says **which rule is in force**. Without it, writing a
> test is guessing.

**Date of this consolidation:** 2026-12-17 · **Reference commit:** `a7769bd`

---

## 1. Why this directory exists

The documentation of a repository has layers with **different authorities and no declared
hierarchy**. Writing a test reading the wrong layer produces the wrong test:

| Layer | Where | What it is | Authority over a test |
|---|---|---|---|
| **Desire** | product documents | the intended product; part of it has no code | ❌ never becomes a test directly |
| **Reality** | the code, and an inventory derived from it | what is testable today | ✅ the base |
| **Domain** | the domain docs, written once | rules written at a date | ⚠️ confirm against the code before using |
| **Diagnosis** | audits, `docs/test-strategy.md` | measured defects and the coverage plan | ✅ defines which rules are **broken** today |

**The practical consequence, and the reason for this directory:** a test written from the code
freezes known defects; a test written from the product document fails on day 1 for a feature nobody
implemented. **Every rule needs a status before becoming a test.**

---

## 2. How to read a rule

Every rule has the form:

`BR-<DOMAIN>-<n>` | imperative statement (one sentence) | **status** | source/evidence | test that proves it

### Status

| Status | Meaning | What to do in the test |
|---|---|---|
| **LIVE** | implemented **and** desired | write the test now; it protects against regression |
| **DEFECT** | the code contradicts the desired rule | write the test **and** leave it red (or marked as failing), with the issue linked. Never "adjust the test to the code" |
| **ABSENT** | desired, without code | **not a test yet.** Becomes an acceptance criterion when the feature enters |
| **PENDING** | product decision pending — product and code diverge and the choice is the product's | blocked in [90-pending-decisions.md](90-pending-decisions.md). Without a decision there is no correct test |
| **AMBIGUOUS** | a rule with no concrete value (threshold, weight, TTL missing) | needs a number before being testable |

### Kind of test (vocabulary of [docs/test-strategy.md](../test-strategy.md))

`unit` (pure function) · `int` (service + real database) · `authz` (route × role matrix) ·
`tenant` (isolation matrix A↔B) · `contract` (e2e HTTP / API snapshot) · `fitness` (architectural
rule over metadata) · `worker` (idempotency, lock, redelivery) · `conc` (concurrency) · `jsonb`
(blob shape)

### Domain prefixes

| Prefix | File | Covers |
|---|---|---|
| `CHG` | [`10-charges.md`](10-charges.md) | creating and reading charges |
| `EVT` | [`20-events.md`](20-events.md) | announcing charges |
| `PRC` | [`30-processing.md`](30-processing.md) | taking the money |
| `OBS` | [`40-observability.md`](40-observability.md) | what the service shows about itself |

<!-- Files are numbered 10, 20, … 80 by domain; 90 is the pending decisions. Each file ends with its
     own scoreboard line; this index carries the consolidated one below, and `node
     tools/docs-check.mjs` (check `business-rules-scoreboard`) recounts both. -->

---

## 3. Scoreboard

**27 rules** in total — recount with `grep -c '^| BR-' docs/business-rules/[1-8]*.md`.

| File | Rules |
|---|---|
| [`10-charges.md`](10-charges.md) | 8 |
| [`20-events.md`](20-events.md) | 4 |
| [`30-processing.md`](30-processing.md) | 11 |
| [`40-observability.md`](40-observability.md) | 4 |
