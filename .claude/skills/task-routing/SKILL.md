---
name: task-routing
effort: high
description: Decides who carries out the work of a plan, so that the main conversation does not grow with it. Use before carrying out a Stage or a task, and when the human says "delegate it" or asks what a task cost.
---

# Task routing

The main conversation talks to the human and holds the plan. The work of a Stage grows in a subagent
that is thrown away when the Stage ends. One subagent per Stage, not per task: a new one for each
task rereads the area and loses what the task before it learned.

## Who does the work

- **One `stage-runner` for the whole Stage** — from here on, a *delegated Stage* — when all three hold:
  1. it has an approved plan file;
  2. it has more than one task, so that one serves the next;
  3. doing it reads or prints much more than this conversation will use again. Judge it by the files
     the plan lists for its tasks and by the output of their checks, not by the number of tasks: two
     tasks that add a field to files already read here do not reach it.
- **Anything else** → the main conversation, with nothing said about routing. In doubt about the
  third, it stays here.
- **The human asked for a subagent** → call it, and say in one sentence if it is likely to cost more.

## A delegated Stage

1. `node tools/task.mjs start <slug>`, a slug with no dots: Stage 1.2 is `stage-1-2`.
2. Call `stage-runner`. The prompt carries the plan's path, the Stage, the base commit and the
   decisions taken in this conversation that the plan does not have.
3. When it returns, run the Stage's checks and read `git log --oneline` and `git diff --stat` from
   the base commit. The `reviewer` reads the whole diff; here only the lines a finding or a
   command of the closing points at are opened.
4. **A question came back** → take it to the human and return the answer to the **same**
   `stage-runner`. **A check failed** → return its output to the same one, once; failed again, fix it
   here.
5. Run the audit. What it decides to fix now goes back to the same `stage-runner`, which fixes it in
   a commit of its own; read that commit here, for its round 2.
6. `node tools/task.mjs end <slug> passed`, or `failed`.
7. Before asking for the push, show the human the Stage: each commit with its hash, its subject and
   the files it changed, the command that opens it (`git show <hash>`) and who read its code: the
   `reviewer`, this conversation, or nobody but its author.

The next Stage gets a new `stage-runner`.

## When NOT to use

Work with a design question still open: it goes back to the questions or to the plan first.

## What to load

The plan and the decisions of this conversation. The source files are the `stage-runner`'s.
