# Stage N.M — <short title>     ·  Tier: S | M | L  ·  Refs #<issue>

## Why        <!-- Tier M: at most 15 lines. Tier L: this lives in concept.md -->

<!-- What is wrong today, in the words of someone who read the code; what becomes true when this
     Stage merges; and which acceptance criterion of the programme it owns. -->

## State         <!-- updated at the end of EACH task, never only at the end -->

| # | Task | Status | Commit |
|---|---|---|---|
| 1 | … | pending | — |

<!-- Status vocabulary the gate reads: pending · in progress · blocked by <what> · done. A row for
     the audit and one for the documentation closing, so the closing is visible. The closing row's
     hash is written by the commit AFTER it — never "this commit": the gate `cited-commit` flags an
     unresolved marker. -->

**Decisions closed after approval:** —
**`[deviation]` / `[finding]` accumulated:** —
**Waiting on the human:** —
**What escaped:** —

<!-- What escaped is written at the closing: the lessons of docs/dev/lessons-learned.md this Stage
     added ("L7, L8"), or "nothing — <why>". The stop gate asks for it when every task is done. -->

## Problem

<!-- 2–4 lines. -->

## Locked decisions

- <decision> — <source: the human's answer on <date> / repository convention / the code (file:line) / business rule BR-XXX-nn (with the sentence saying what it is)>

## The proposal, attacked

<!-- Filled BEFORE the human reads the plan (skill stage-plan §2.2). One row per option that survives
     the reckoning, the recommended one first and in bold. No cell stays empty: the stop gate reads
     this table while every task is pending. Nothing to choose? Replace it with "No choice: <why>". -->

| Option | Cost at the real volume | Each part: what breaks without it, and what it repeats | What argues against it |
|---|---|---|---|
| … | … | … | … |

<!-- Then one line per option the reckoning ruled out: "Ruled out: <option> — <the reckoning>". -->

## Out of scope (explicit)

- <what will NOT be done in this round, and why>

## Acceptance criteria

<!-- Verifiable and objective — each one mappable to a task AND to a test. Each row names the task
     number that delivers it: a criterion without a task is a promise without an owner. -->

- [ ] <criterion> — task <n>

## Audit pre-flight

| Item | Answer |
|---|---|
| Isolation boundary — what is scoped by the tenant or owner | <or N/A, with the why> |
| Authorization — who can call, and how it is declared | <…> |
| Contract — what the consuming apps see change | <…> |
| Persistence — migration, `down`, and order relative to the deploy | <…> |
| Throttle — does the route answer before a session exists? | <…> |

## Tasks

| # | What it does | Files | How to verify |
|---|---|---|---|
| 1 | … | … | … |

<!-- 2–12 tasks is healthy; ≥ 14 means the scope is too big. Each task ≤ ~5 files, cleanly
     committable, with an objective verification. Order respects dependency. -->

## Docs to touch

- <business rule / vault note / ADR / README / .env.example / deploy-required>

## Risks and points of attention

- <risk> → <mitigation, written, not only executed>

## Post-execution     <!-- filled DURING, not after -->

- `[decision]` …
- `[deviation]` …
- `[finding]` … → where it will be treated
