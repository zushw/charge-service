---
status: active
updated_at: 2026-12-17
---

# Roadmap

The index of the work: the Steps, the Stages of each one, and what is out of the queue. **This file
is an index** — the detail of each Step lives in [`roadmap/`](roadmap/), and the **state of now**
(what is in flight, what is behind) lives in [`dev/state.md`](dev/state.md), not here.

---

## Glossary — three words, one line each

| Word | What it is |
|---|---|
| **Step** | a front of work: a theme that takes several deliveries |
| **Stage** | a closed delivery, with its own plan and its own commits |
| **Task** | a task inside a Stage — **one commit** |

Numbers: `N.M` = Stage `M` of Step `N`. **One Stage in flight at a time** — parallelism only if
declared here, with disjoint files and a named owner.

**Tiers** (the weight of the process is proportional to the risk):

| Tier | When | What gets written |
|---|---|---|
| **S** | ≤ ~150 lines of source, no new concept, no contract touched | only the issue body |
| **M** | the common case | `docs/stages/<N.M>-<slug>/technical.md`, from `templates/stage-technical.md` |
| **L** | creates a new product concept | `concept.md` **and** `technical.md` |

The criterion: the full process pays for itself when the change **creates a new rule or touches a
contract** — route, schema, consent, money.

---

## Steps

| # | Step | State | Detail |
|---|---|---|---|
| **1** | A charge is never processed twice and never lost silently, and the repository shows it | 🟡 open | [`roadmap/step-1.md`](roadmap/step-1.md) |

<!-- State vocabulary the gate `roadmap-vs-plan` reads on a Stage's status row.

     A cell says DONE by BEGINNING with ✅, or with one of: merged / delivered / published /
     done / completed. Decoration before the word is fine (`**merged**`, `✅ merged`) and
     anything after it is fine ("delivered on 2026-09-11", "merged, and no longer blocked").

     Anything else is OPEN — "pending", "blocked", "in progress", and every sentence that
     merely mentions the word: "not done", "nothing done", "none of it is done", "cannot be
     done until Stage 4". Write the state, do not narrate it; a narrated state reads as open.

     `closed` is deliberately NOT a done word: it is what tickets and blockers do, so
     "blocked, ticket closed" would have marked an unfinished Stage as finished. -->

---

## Out of the queue

<!-- Work that is not a Stage of any Step: a fix the human runs in parallel, a tooling change, a
     process change. One row each: what, tier, when relative to the Steps, and why it is outside. -->

| What | Tier | When | Why outside |
|---|---|---|---|

---

## Dependencies on other repositories

<!-- What another service must do before or after a Stage here, with the card's URL. Our doc is
     not a request: if the row has no card, the dependency was not communicated. -->
