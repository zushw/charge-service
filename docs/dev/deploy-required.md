# Required at deploy

What **must not be forgotten** when this repository goes to production, and what breaks in each case
if it is.

---

> **What has already been fulfilled does not stay here.** The day an obligation is executed it
> leaves this file and goes to [`history/deploy-fulfilled.md`](history/deploy-fulfilled.md), with
> the date and the command that re-verifies it. This file is a list of pending items: if it grows
> while the work advances, it has stopped being read before the deploy, which is the only thing it
> exists to achieve.

## Why this file exists

A deploy obligation is born inside a Stage, and so it used to be noted where the Stage was being
written: the in-flight document. But that document is, by definition, **what is in flight** — when
the front closes, the section leaves, and the obligation leaves with it. Nobody deletes it on
purpose; it simply stops being "in progress" before having been fulfilled.

And the cost of forgetting is not symmetric with the cost of remembering. A forgotten backfill
brings nothing down, leaves no red test and shows up in no error log: a group of users simply stops
seeing what they saw, **permanently**, until someone fixes the data by hand. A silent failure is the
one that most needs a loud place.

> **The rule: no Stage closes with a deploy obligation without a line here.** If it exists only in
> the commit body, the script header or the state board, it does not exist.

⚠️ Where the release branch deploys on push, there is no window between "merged" and "in
production" to remember later.

---

## How to use

**Before merging into the release branch:** read the whole table. For each *pending* row, execute
and tick. **After executing:** move the row to `history/deploy-fulfilled.md` with the date — do not
delete it, and do not leave it here, because "why is this column filled?" is a question someone
asks later.

The template of an item is `templates/deploy-obligation.md`: what to run, which, what breaks if
forgotten, how to verify it ran, and the order relative to the deploy of the code.

---

## Pending

<!-- One `### n · <title> — <when, relative to the deploy>` block per obligation, numbered
     continuously across Stages so a number never means two things. Items that are DECISIONS of
     the human, not steps of the deploy, are marked as such in the title. -->

None.

---

## Permanent — applies to every deploy, not only to one branch

<!-- The facts about this project's deploy that every operator must know: which variables are
     mandatory in production, the order between migrations and code, which columns are not yet
     removed and why, which dependencies are hard. Each fact with the command that verifies it. -->

---

## See also

- [`state.md`](state.md) — where the work is
- `README.md` — routes, variables and commands
