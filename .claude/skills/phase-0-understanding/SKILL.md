---
name: phase-0-understanding
effort: medium
description: Runs Phase 0 before any code — checks the working tree, restates the problem in the agent's own words, maps the real files the change touches, reads the documentation layers in order of authority and lists the uncertainties. Use ALWAYS when receiving a new task that touches code (feature, fix, refactor, chore), when resuming a front after a pause, and when the human says "you can start", "let's do X", "understand it first", or asks to investigate an area before proposing a change.
---

# Phase 0 — Understanding

**Hard rule: if the repository was not read, Phase 0 did not happen.** Mentioning a file is not
reading the file. This phase is mandatory and produces visible output in the chat — without it,
Phase 1 does not begin.

---

## 1. The tree, before the first read

Four commands. They cost seconds and answer the one question no amount of code reading answers:
**what is the work going to be born on?**

```bash
git status --porcelain      # has to come out empty
git fetch --prune           # BEFORE the diagnosis
git status -sb              # the branch, and behind/ahead
git log --oneline -5
```

The complete rule is in [`.claude/rules/git-and-delivery.md`](../../rules/git-and-delivery.md),
which loads on its own. What this phase adds: **the result of the four commands goes into the
understanding block, in one line** — which branch, whether it is in sync with the remote, and what
was dirty.

A dirty or behind tree is a **STOP**, not context. Never `git stash`, never `git checkout --`,
never sweep it into the first commit. The only silent way out is **declared dirt**.

---

## 2. Read, in order of authority

The order matters because the layers have **different** authorities, and reading the wrong layer
produces wrong code with a clear conscience. The full map is in
[`DEVELOPMENT-RULES §2`](../../../docs/dev/DEVELOPMENT-RULES.md). The minimum for any task:

| # | Source | What it gives |
|---|---|---|
| 1 | `CLAUDE.md` and `.claude/rules/` | the repository's contract |
| 2 | `vault/00-MAP.md` → the area's note | how it works **today** |
| 3 | `docs/business-rules/` | the rule of the area, **with status** — what has to be true |
| 4 | `docs/dev/state.md` | what is already in flight, and what waits for a decision |

These enter **by trigger**, not always:

- `docs/test-strategy.md` — whenever the task produces a test: it gives the risk zone of the file
  touched and which kind of test proves the rule.
- audit reports, if the project keeps them — whenever the area has a **known blocker**.
- the environment document — when the question is *"what can I prove on this machine?"*.
- domain documents — often written once and **partially expired**: confirm against the code before
  using; the source hierarchy says who decides, not who is right.

---

## 3. The understanding block

Produce in the chat, in this order:

- **Tree** — one line: branch, sync with the remote, declared dirt.
- **Problem restated** in 2–5 lines, **in the agent's own words**. Not a paraphrase of the request:
  what the agent understood the real problem to be. If the two coincide word for word, the problem
  was not understood, it was copied.
- **Map of the territory** — the files the change probably touches, with **real paths read from the
  repository**, never guessed. When finding them means sweeping more than a handful of files,
  delegate the sweep to the **`mapper` subagent** (`.claude/agents/mapper.md`, a cheaper model): the
  map comes back, and the hundred lines of `grep` output that produced it stay out of this
  conversation, where every later turn would pay for them again.
- **What already exists** — is there code that solves this partially? Which business rule covers
  the area? **Reuse > create.** ⚠️ Check for **name collisions**: two symbols with the same name in
  different modules is a real thing in grown codebases, and knowing which one is the right one is
  part of the map, not a detail.
- **List of uncertainties** — everything not deducible from the code, the request or a convention.
  Phase 1 comes from here, and an uncertainty omitted here comes back as rework later.

---

## 4. Two mistakes this phase makes

1. **Asserting what another file does without opening the other file.** It applies to our code
   and, more strongly, to another repository: `gh api repos/<org>/<repo>/contents/<path>` answers in
   seconds. ⚠️ And **GitHub code search indexes only the default branch** — searching for a string
   and finding zero does not prove a route is unused; it proves it is not on that repository's
   default branch. This has turned correct code into an invented blocker.
2. **Confusing "the product intends" with "the code does".** Product documents are **desire**; part
   of them has no code. They never become a test directly, and never become a plan premise without
   being checked. And a premise that justifies a decision ("this population is closed", "only X
   writes this column") is a claim about code: **enumerate the writers by command**, never by
   reading.

---

## 5. Output

The phase ends with the block in the chat and **one question**: the uncertainties become the
material forks of Phase 1 (rule in
[`.claude/rules/material-forks.md`](../../rules/material-forks.md), method in the skill
`interview-in-rounds`, wording in the skill `explain-to-the-human`), or, if there are none, that is
said out loud before proposing the plan.

---

## When NOT to use

- **A question that does not touch code** — *"how does this work?"*, *"what is missing?"*,
  *"explain X to me"*.
- **Continuing the same task in the same session.** The phase already ran; repeating it rereads what
  is already in context, which is the waste it itself says to avoid.
- **The human already delivered the restated problem** and asked for the plan. Then the tree is
  checked and Phase 2 begins.

## What to load

The result of git's step zero — which the session-start hook **already printed**, and is copied
rather than measured again —, the vault note of the area, and the layers in order of authority until
the question is answered.

**Do NOT load:** the code of the whole area before knowing which files the change touches. The order
is search → filter → read, never read everything → decide.
