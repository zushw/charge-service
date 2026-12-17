# <Domain> rules

> <One paragraph: what this domain covers, and how its rules are closed — by which kind of test.>
>
> Status and test-type legend: `00-INDEX.md` §2.

---

## 1. <Sub-area>

| ID | Rule | Status | Source / evidence | Test |
|---|---|---|---|---|
| BR-XXX-01 | <imperative sentence: what must be true> | **LIVE** | <file, note, audit — where the fact was read; a claim about a mechanism pastes the line that decides> | `unit` |
| BR-XXX-02 | … | **DEFECT** | <the audit or measurement that shows the code contradicts it> | `int` |

<!-- Statuses: LIVE (implemented AND desired) · DEFECT (the code contradicts the desired rule — the
     test is written and left red, with the issue linked; never "adjust the test to the code") ·
     ABSENT (desired, no code — not a test yet; becomes an acceptance criterion) · PENDING (product
     decision pending — blocked in 90-pending-decisions.md) · AMBIGUOUS (no concrete value yet).

     Test types: unit · int · authz · tenant · contract · fitness · worker · conc · jsonb — the
     vocabulary of docs/test-strategy.md.

     Cited case names go in parentheses and quotes: ("counts the stops between"), and the gate
     `test-case-exists` requires each to exist in some test file. -->

---

Scoreboard of this file: **0 rules** — recount with `grep -c '^| BR-' <this file>`.
