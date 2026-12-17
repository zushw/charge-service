---
name: phase-4-audit
effort: high
description: Runs the audit gate after the last task and before declaring anything done — the 20 items answered in writing with evidence, the clean-context pass over the diff, and the disposition of findings with a two-round ceiling. Use ALWAYS when finishing the tasks of a Stage, before the documentation closing and the final report, and also when the human asks "is it ready?", "did you audit?", "what could have escaped?", asks for a review of a diff before a PR, or when a fix touches authorization, the isolation boundary, money or secrets.
---

# Phase 4 — Audit

After the last task and **before** declaring done. Answer **in writing**, in order. A vague answer
does not close an item: each "yes" needs evidence — the name of the test, the output of a command,
or what was checked by hand. **"Not applicable" is written out in full**; silence does not close an
item.

**Before starting:** read the rows of `docs/dev/lessons-learned.md` whose *Phase* column is
"audit". Several of them have already changed items on this list.

⚠️ **The audit runs ONCE per Stage.** A disposed item does not reopen; a finding discovered after it
becomes an issue, not a new round. Decided by the origin's owner against the cost of reviews that
made correct things worse.

> The twenty items are worded for any stack; how to check one in a given framework is the
> stack pack's addendum (`references/audit-addendum.md`, when a pack is installed).

---

## The 20 items

Items marked **📎** have a detailed mechanical sweep in
[`references/detailed-items.md`](references/detailed-items.md) — open it **only** when the item
flags something, or when the change falls into the trigger the row names.

1. **Happy path** — was every acceptance criterion **exercised** (by running, not imagining) and is
   it covered by a test? Answer as a **table**, one row per criterion:
   `criterion | how it was exercised | test that pins it`. In prose an unexercised criterion is
   absorbed by a paragraph; in the table it sits with an empty cell, which is the point.
2. **📎 Edge cases** — invalid, missing, boundary input; concurrency; failure of the external
   dependency. Without a concurrency harness: say what the test would be and what is missing to
   write it. A threshold is exercised by **repetition**, not by one occurrence.
3. **States and failures** — does every failure path do something defined (message, log, status,
   retry, transition) instead of blowing up raw?
4. **📎 Isolation boundary** — does every new query filter by the tenant or owner? Was every `id`
   coming from the client validated against the caller's scope? No new global `unique` on a
   tenant-scoped table? A query is proven by the **filter it hands the ORM**, never by what the
   caller passed.
5. **Authorization** — does every new route declare its access **explicitly**? Where a guard fails
   closed, the item is not "find the open route" — it is checking that the declaration chosen is
   the **right** one, and that the fitness test pinning undeclared routes at zero still holds. Is
   the admin bypass the desired behaviour on this route?
6. **Throttle on the public surface** — does a route that answers **before a session exists**
   (sign-up, verification, password recovery, magic link, invitation acceptance) declare its limit?
   An open route with no ceiling is a variable-cost form (SMS, e-mail, hashing) exposed. If it is
   open on purpose and unlimited, that is **declared**.
7. **📎 Contracts** — did no public contract change without intention (route, response shape,
   socket or SSE payload, shared JSON blob shape)? Is every field the client sends declared in the
   DTO (a whitelist validation pipe deletes the rest **silently**)? Does every documented response
   status have a line that **produces** it? Is every header promised to a browser exposed by CORS?
   Validator removed → what can the input now contain?
8. **Money and time zones** — decimal end to end with no float in the middle? Aggregation cut in
   the owner's time zone? Explicit rounding?
9. **📎 Persistence — atomicity, order and cost** — does a write that touches two tables run in
   **one** transaction? Does an effect that leaves the system fire **after** the commit — and an
   effect that can **refuse**, before the write? No query in a loop, no unbounded read over a table
   that grows?
10. **Rolling-deploy compatibility** — for some minutes old code talks to the new schema and, if the
    migration did not run, new code to the old schema. Does the change survive **both** halves? The
    migration↔deploy order is part of the answer.
11. **📎 Personal data in logs and errors** — a phone, e-mail, token, password or document in clear
    in the diff? Does the message distinguish "does not exist" from "exists and you got the secret
    wrong"? **And does the response time answer the same question as the message?**
12. **Module boot** — if wiring, a forward reference or a constructor changed: was the dependency
    graph **executed**, not only type-checked?
13. **📎 Consistency with the repository** — does it use the utilities and patterns that already
    exist, instead of reinventing beside them? **If the diff created or moved structure** —
    function, class, module, type, new parameter —, run the named list of the twelve smells before
    answering. A diff that only changes behaviour inside existing structure does not open the list.
14. **Regression** — the suite gate green: comparison **by name**, never by count. A failure that
    **left** the baseline is good news and is declared with the reason (and the file is updated); a
    failure that **entered** is a blocker.
15. **Hygiene** — debug output left behind, orphan TODO, dead code, temporary file, unnecessary
    dependency, hard-coded secret?
16. **📎 Coverage robustness (mutation)** — for each new rule: if I inverted a condition, swapped
    `==` for `!=`, or returned the default instead of computing, **would some test go red?** If
    "no", the coverage is decorative.
17. **Migration** — was the `down` written, does it make sense, and was the `up`/`down` pair
    **executed** against a local database? What could not be run here is declared, with what has to
    happen at deploy.
18. **Asynchronous** — no dangling promise. A best-effort effect swallows its own failure **and
    logs it**. A new job went to the live stack, not the dead one.
19. **Secrets** — env files, service-account keys and real credentials out of the diff, the tests,
    the docs and the fixtures.
20. **Business rule touched** — is the status still correct? Did a fixed `DEFECT` become `LIVE`
    with the test that proves it? Was a `PENDING` decision respected instead of guessed? Does the
    *Test* column point at the created test — and, if the change pinned behaviour that **no** rule
    states, was a new rule born with status and source?

---

## The clean-context pass — mandatory before closing

The 20 items are answered by whoever wrote the code: same context, same blind spot. That is
self-declaration, not a second opinion, and an error of **understanding** goes through both rounds
intact precisely because both are the same head.

Then enters **a clean-context review of the diff**: the reviewer reads `git diff` against the
branch's base, plus the normative layer of the area, and does **not** receive the reasoning that
produced the code — neither the plan nor the justification of the choices. **What they cannot
understand by reading the diff alone is a finding, not a lack of context on their part.**

What counts as a clean-context pass: the **`reviewer` subagent** (`.claude/agents/reviewer.md` —
read-only tools, its own model and effort), given the base branch, the acceptance criteria and the
paths of the area's documents, and **nothing** of the plan or the reasoning; a code-review command
in a fresh context; a security review when the change touches authorization, the isolation
boundary or secrets. In the origin, **three of the gravest findings in the project's history were
caught by this pass and not by the 20 items.**

⚠️ **The pass runs in clean context, without the reasoning that produced the code.** Rereading one's
own diff "with a critical eye" is round 1 again, with the same blind spot.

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
- **Two-round ceiling.** Round 1 is complete (the 20 items). Then the clean-context pass. Round 2
  closes both lists — one's own and the reviewer's — and checks **only** whether the fixes closed
  the gaps raised: **it does not repeat the questionnaire.** A High still open after round 2 →
  **ask**, do not iterate.

What is forbidden is not fixing a small finding — it is opening a new review round behind them,
"until it is clean". **The audit ends.**

---

## Afterwards

If something escaped a gate, the row goes into `docs/dev/lessons-learned.md` **before** the final
report, and the new check is **propagated** to where the phase happens — an item on this list, a
row in `references/detailed-items.md`, or a check in `tools/docs-check.mjs`. Recording without
propagating does not close the loop.

---

## When NOT to use

- **It already ran for this Stage.** Once per Stage: a disposed item does not reopen, and a finding
  discovered later becomes an issue, not a new round.
- **A Tier S that did not change behaviour.** An adjustment to a doc, a skill or a rule has no error
  case to exercise; there, what counts is the documentation closing.
- ⚠️ **The clean-context pass runs without the reasoning that produced the code.** Rereading one's
  own diff critically is round 1 again — and it is the clean-context pass that caught the gravest
  findings in the origin.

## What to load

The diff against the branch's base, the normative layer of the area touched, and the plan — so the
pre-flight can be checked against what the audit finds.

**Do NOT load:** the history of the conversation that produced the code, in the clean-context pass.
That is precisely what makes it independent — what the reviewer does not understand from the diff
alone is a **finding**, not a lack of context. Nor the documentation of areas the change did not
touch.
