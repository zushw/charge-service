---
name: phase-4-audit
effort: medium
description: Runs the audit gate after the last task and before declaring anything done — each acceptance criterion with its evidence, the risks the change touches, a clean-context pass where authorization, isolation, money or secrets are involved, and the disposition of findings. Use ALWAYS when finishing the tasks of a Stage, before the documentation closing and the final report, and also when the human asks "is it ready?", "did you audit?", "what could have escaped?", asks for a review of a diff before a PR, or when a fix touches authorization, the isolation boundary, money or secrets.
---

# Phase 4 — Audit

After the last task and **before** declaring done. Read the diff against the base branch, the
acceptance criteria and the documents of the area. Read the rows of `docs/dev/lessons-learned.md`
whose *Phase* column is "audit".

**In a delegated Stage** (skill `task-routing`) the `reviewer` reads the diff instead: call it first,
with the criteria and the risks of step 2 the plan touches, fill the table of step 1 from its report,
and open only the lines a finding points at.

1. **For each acceptance criterion**, the line that satisfies it and the test that would fail without
   it, as a table. A criterion with an empty cell is a finding.
2. **Look at what this change touches, and only that:** who may see or change the data, money and
   rounding, dates and time zones, what happens when an external call fails, repeated or simultaneous
   calls, data already stored, contracts other code reads, secrets in logs, limits and boundary
   values, and whether each test checks what its name says. Where one applies and the way to check it
   is not obvious, open [`references/checklist.md`](references/checklist.md) at that item; a stack
   pack adds `references/audit-addendum.md`.
3. **Run the suite and compare failures by name**, never by count.
4. **Report each finding** with its file, its line and what goes wrong. Leave out what does not apply.

A claim that something was checked carries the command, the test name or what was done by hand.

---

## The clean-context pass

It is mandatory when the change touches **authorization, the isolation between owners, money or
secrets**, for a change large enough that its author cannot hold it whole, and in a delegated Stage.
The **`reviewer` subagent** (`.claude/agents/reviewer.md`) receives the base branch, the acceptance
criteria and the paths of the documents, and none of the plan or the reasoning: what it cannot
understand from the diff alone is a finding. Verify what it returns before acting on it.

---

## How to report a finding to the human

A finding that goes to the human — a High that needs a decision, a `[finding]` they will prioritise
— passes through the skill `explain-to-the-human` before being written. It is not a formality: a
finding written in internal vocabulary is work handed back to them, and the four rules that fail
most are exactly the ones that matter here — **zero bare identifiers**, **the concrete consequence**
(what happens to a real person, with a number instead of a qualifier), **the recommendation first**,
and **what does NOT change**.

---

## Disposition of findings, with an anti-loop

- **High** — an acceptance criterion not met, an error case discovered, a regression, broken
  behaviour: **fix now**, in this round, in a dedicated commit.
- **Medium/Low** — incremental robustness, a remote case, clarity: **fix now if the fix is
  contained** (does not widen scope nor need a new design decision); otherwise record as a
  `[finding]`, an explicit backlog item with where to treat it.
- **Two-round ceiling.** Round 1 is your own reading, then the clean-context pass where it applies.
  Round 2 closes both lists — one's own and the reviewer's — and checks **only** whether the fixes closed
  the gaps raised: **it does not start over.** A High still open after round 2 →
  **ask**, do not iterate.

What is forbidden is not fixing a small finding — it is opening a new review round behind them,
"until it is clean". **The audit ends.**

---

## Afterwards

If something escaped a gate, the row goes into `docs/dev/lessons-learned.md` **before** the final
report, and the new check is **propagated** to where the phase happens — a line of `references/checklist.md`, a
row in `references/detailed-items.md`, or a check in `tools/docs-check.mjs`. Recording without
propagating does not close the loop.

---

## When NOT to use

- **It already ran for this Stage.** Once per Stage: a disposed item does not reopen, and a finding
  discovered later becomes an issue, not a new round.
- **A change that did not change behaviour** — a document, a skill, a rule. The documentation
  closing is what counts there. In a delegated Stage the clean-context pass still runs: nobody else
  has read it.

## What to load

The diff against the branch's base (in a delegated Stage, its `--stat`), the acceptance criteria, the normative documents of the area and
the plan. A reference file only for a risk the change touches. The clean-context pass gets none of
the conversation that produced the code.
