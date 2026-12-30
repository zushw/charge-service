---
name: stage-plan
effort: high
description: Writes the plan of a Stage — picks the tier (a plain issue, one plan file, or plan plus concept), builds the audit pre-flight, cuts the work into atomic tasks of one commit each, and drives execution with strict scope. Use ALWAYS after Phase 0 and before writing the first line of code, and also when the human says "make a plan", "how would you do it", "how many tasks", "slice this", asks for an effort estimate, or when work in progress bursts the approved scope.
---

# Phase 2 — the Stage plan

Deliver the plan and **wait for explicit approval**. No implementation before the "ok".

> The tier thresholds below are defaults; a project changes them in `docs/roadmap.md`.

---

## 1. The tier first — most changes carry no plan

The weight of the process is proportional to the risk. The proportion was decided by the origin's
owner after the previous process produced large documents for small tasks.

| Tier | When | What gets written |
|---|---|---|
| **S** | up to ~150 lines of source, no new concept, no contract touched | **nothing beyond the issue body.** No Stage folder, no plan file. One sentence of problem, the tasks as bullets, the acceptance criteria |
| **M** | the common case: changes behaviour, touches a contract or creates a rule | **one file only** — `docs/stages/<N.M>-<slug>/technical.md`, with a *Why* section of **at most 15 lines** at the top |
| **L** | creates a new product concept, or a design that needs discussion before existing | `concept.md` (≤ 400 lines) **and** `technical.md` |

**The cut, in one sentence:** the full process pays for itself when the change **creates a new rule
or touches a contract** — route, schema, consent, money. For the rest there is Tier S.

⚠️ **If after three or four Stages the `technical.md` is being written out of obligation and is
preventing no error, that is the signal to shrink again** — and the place to record the signal is
`docs/dev/lessons-learned.md`, not the next conversation.

**The plan is versioned** (`docs/stages/`), never in a scratch folder. A plan that does not survive
the machine makes the documentation gate interrogate a file that does not exist.

---

## 2. The structure of `technical.md`

The `## State` section is the **only** one that changes after approval. The others describe what was
agreed; it describes where execution is — and it is updated at the end of **each task**, not only at
the end. The skeleton is `templates/stage-technical.md`; in short:

```markdown
# Stage N.M — <short title>     ·  Tier: S | M | L  ·  Refs #<issue>

## Why            <!-- Tier M: at most 15 lines. Tier L: this lives in concept.md -->
## State          <!-- updated at the end of each task, never only at the end -->
| Task | Status | Commit |
**Decisions closed after approval:** …  **`[deviation]` / `[finding]` accumulated:** …  **Waiting on the human:** …
## Problem
## Locked decisions        <!-- each with its source: human's answer / repo convention / code / business rule (with the sentence) -->
## The proposal, attacked  <!-- §2.2: one row per surviving option, no empty cell -->
## Out of scope (explicit)
## Acceptance criteria     <!-- verifiable and objective — each mappable to a task AND to a test -->
## Audit pre-flight        <!-- five rows: isolation boundary · authorization · contract · persistence · throttle -->
## Tasks                   <!-- # · what it does · files · how to verify -->
## Docs to touch
## Risks and points of attention
## Post-execution          <!-- filled DURING, not after: [decision] · [deviation] · [finding] -->
```

**Why the five-line pre-flight.** Five audit items — isolation boundary, authorization, contract,
persistence, throttle — decide the **shape** of the change, not its quality. Discovering in Phase 4
that tenant scoping had to go one layer down costs the whole task; answering the same five questions
here costs five lines, and it is where the human can still disagree cheaply. They do not replace the
audit: they become the answer **to be checked** later, and a divergence is a `[deviation]`.

**Rules that cite what changes.** Run `grep -rn <file name> docs/business-rules` for every production
file in the *Files* column, and name in the plan each rule found and whether its sentence still holds.

---

## 2.1 Every count in the plan is produced with the command that will produce it again

The plan cites numbers — how many call sites the change touches, how many cases the suite has, how
many routes stay out. **Each one comes glued to the command**, and the command is what someone will
repeat.

Two traps the origin measured, in the same Stage:

- **`grep` without the call parenthesis counts the import line.** Searching `myFunction` gives
  **one more** per file than searching `myFunction(`. Three counts in one plan were off by exactly
  one, in all three files, because of this.
- **The number of test cases comes from the runner, never from a text sweep.** Searching `it(`
  counts a parameterised case as **one**; the runner counts as many rows as its table has.

And the rule that closes both: **two measurements that disagree are a finding, not noise.** Finding
the cause of the disagreement is the work — it is what revealed the two errors above.

---

## 2.2 The proposal is attacked before the human reads it

The diff is read by a reviewer who did not write it; a plan is read by the human. So its author tries
to bring it down first, and the answers go in the table `## The proposal, attacked` of the plan:

1. **What does each option cost at the real volume** — to write, to read, to keep? A reckoning of one
   line: how many records it touches, against how many it uses. An option the reckoning rules out **by
   a wide margin** leaves here: it is neither measured nor put in the table, and gets one line saying
   why. Measuring is for what the reckoning does not settle.
2. **What breaks if this part is taken out?** Asked of each part of the solution — each field, step,
   component. A part with no answer leaves. Asked first of the **work that is too much**: who gives it
   to the part that suffers, and what share of it is needed? That comes before any option that makes
   the part do it less often or faster. Then **write one real record out, with its values, and look
   for the same data twice**: in `country BR, order BR-1042`, taking either out breaks something, and
   `BR` is still there twice. Each part keeps only what the others do not say.
3. **What argues against it?** A number that falls along the run, a cause that is only likely, test
   data easier than the real case. While one stands, there is no recommendation: settle it, or say
   that there is none yet. "None found" says where you looked.
4. **Is the difference bigger than the variation of the test?** If not, it is a tie: say "tie", and
   what decided instead. One run of each does not break it.

**When the human questions the proposal, start again from question 1 before answering**, as if somebody
else had written it. The answer opens with what changed, or with the attack it survived. A reckoning
that was right stays right: being questioned is no reason to measure what it already ruled out.

The stop gate holds a plan whose tasks are all pending until the table has no empty cell. It cannot
tell a good answer from a bad one.

---

## 3. An atomic task — the five criteria

1. **Cleanly committable** — at the end of the task the project builds and the suite has no new
   failure. Never leave the repository broken between tasks.
2. **Small** — typically ≤ 5 files touched.
3. **Objective verification defined** — the type check, the linter, the suite gate by name, plus
   the task's own test. If it touches module wiring or a service constructor, it includes a boot
   proof.

   ⚠️ **"The suite" is the whole suite; running one file does not count.** The question before the
   commit: *"does this task change a **default** — a constant, a current version, an omitted
   argument — that another test reads as a fixture?"* If yes, the touched file passes, another one
   breaks, and `git status --porcelain` comes out empty with a red suite. A grep for callers of the
   function with no arguments answers who reads the default.
4. **Respects the existing architecture.** Needing to break it is a material fork → ask.
5. **Order respects dependency** — nothing depends on what comes later: model → migration →
   service → controller/DTO → module wiring → docs.

**Size alarm:** 2–12 tasks is healthy. **≥ 14 tasks means the scope is too big** — say so, propose a
cut into deliverable Stages, and **stop** for the human to choose. Do not execute a giant plan
"because it fits". And **one Stage in flight at a time**: parallelism only if declared in the
roadmap, with disjoint files and a named owner.

---

## 4. Driving the execution

The skill `task-routing` decides whether this conversation or one `stage-runner` subagent carries out
the Stage. The subagent follows this section too; what it has to ask, it returns. For each task, in plan order:

1. **Strict scope.** Only the files listed. Outside them, a small change that is easy to undo is made
   and recorded as a `[deviation]`; a contract, stored data or anything irreversible → **stop** and ask.
2. **An implementation gap** (a code decision the plan does not cover):
   **cheaply reversible** → decide, proceed, record the reason in one or two sentences;
   **irreversible or expensive** (contract, persisted format, new dependency, new folder) → **ask
   before coding**.
3. **Write the case, watch it fail, and then write the code** — in that order, by the conventions
   the testing rule carries, which is also where the cases in which the order is impossible live.
   Falling into one of them, **say which**, in one sentence, in the task itself: an absence of red
   without that sentence is a task not closed.
4. **Run the task's gates**, and before saying that a run passed, read its output for the number that
   could be terrible with the check still green: the slowest answer, not only what was lost. A minor
   failure (import, type, formatting) → fix and continue.
   **A design failure** (the test reveals the plan is wrong) → **STOP** and report with evidence.
5. **Show the diff before committing**, and commit the task; the `stage-runner` commits without
   showing, and the Stage is shown before the push. Rule in
   [`.claude/rules/git-and-delivery.md`](../../rules/git-and-delivery.md).
6. **Update `## State`** — at the end of the task, not at the end of the Stage.
7. **Record deviations with a label**, in the post-execution section:
   - `[decision]` — a decision taken during execution, and based on what.
   - `[deviation]` — a small adjustment clearly within scope.
   - `[finding]` — a real problem that does **not** belong to this round, with a suggestion of where
     to treat it (a business rule with status, a pending decision, or a new issue).

**Persisting without updating is worse than not persisting:** it produces a document describing a
state that no longer exists, and the next session implements the opposite of what was decided.

---

## When NOT to use

- **Tier S**, which is the majority: only the issue body — one sentence of problem, the tasks as
  bullets, the acceptance criteria. No Stage folder and no plan file.
- ⚠️ **In the middle of an execution that burst its scope.** There one does not replan: **stop** and
  ask. Replanning quietly is how a 6-task plan becomes a 14-task one.
- **After approval, to change what was agreed.** The only section that changes is `## State`.

## What to load

The restated problem from Phase 0, the human's answers to the material forks, the roadmap (for the
number and the tier), and the files the *Files* column will list — opened enough for the estimate
not to be a guess.

**Do NOT load:** the implementation. A plan that already knows the code is a plan written after
the fact.
