---
name: final-report
effort: low
description: Writes the final report of a Stage in the fixed format of the house — what was done with a hash per task, the labelled deviations, the audit, the gates with pasted evidence, the docs touched, and the one question that asks approval to deliver. Use ALWAYS as the last output of work that changed behaviour, after the audit and the documentation closing, and also when the human asks "summarise what changed", "report", "what is ready", or asks what is missing before merging.
---

# Phase 5 — Final report

The last output of the session. **It ends by asking for approval to deliver** — never with the work
already pushed, never with a PR already open.

For the part addressed to the human — the summary, the risks, what they need to decide — use the
skill `explain-to-the-human`: the report is read by whoever decides the merge, and where the release
branch deploys, merging is deploying.

> The gate commands are the project's own, from its `CLAUDE.md`.

---

## The format

```markdown
## <Stage title> — report

### 1. What was done
- Tasks executed, **with the hash of each commit**. In a delegated Stage (skill `task-routing`), also
  the files of each commit, the command that opens it, and who read its code.
- Files touched, by layer.
- Design decisions taken, and why.

### 2. Deviations from the plan
(empty if none)
- `[decision]` …
- `[deviation]` …
- `[finding]` … → where I suggest treating it

### 3. Audit

One row per acceptance criterion:

| Criterion | How it was exercised | Test that pins it |
|---|---|---|

**Risks the change touches:** <each one, with what was checked and how; "none beyond the criteria" when so>

**Clean-context pass:** <what ran, what it raised, what became a fix and what became a `[finding]` —
or why the change did not call for it>

### 4. Gates (with evidence)
- [ ] type check — <output + exit code>
- [ ] linter — <…>
- [ ] suite by name — <suites/cases + the **names** that fail, vs. the baseline>
- [ ] module boot — <… or N/A>
- [ ] end to end — <which recipe, and what was **observed**>
- [ ] documentation gate — <`node tools/docs-check.mjs` output>
- [ ] commit range — `git log --oneline <base>..HEAD` pasted, checked against the task list

### 5. Docs
- business rule — <touched / created / N/A because …>
- ADR — <new / N/A> · vault — <note reopened> · state board — <updated>
- `deploy-required.md` — <new line / N/A because nothing has to happen at deploy>

### 6. State and next step
- The branch, and the commit range ready for review.
- What was **deliberately** left out.
- What escaped, and the check that stops it now. An issue for the harness: its title and whole text.
- What the human needs to decide next.

### 7. Approval
<one question: push, open the PR and merge it into the integration branch once its checks pass? It
says exactly what goes to the server: the branch, the commit range, the issue for the harness if §6
has one, and what stayed out>
```

---

## The three things this report gets wrong

1. **Marking a gate out of optimism.** A gate that does not apply is **declared** with the reason —
   "there is no development database in this environment, so the persistence half was not verified"
   is an answer; a ticked box without output is not. And **the evidence is of the commit being
   delivered**: if the diff changed after the last run, the gates run again.
2. **Recording a number the commit itself invalidates.** A commit count and a suite measurement age
   at the next commit — including the documentation commit that writes them. **Tell the reader to
   recount by command** instead of recording the number, and cite `test-baseline.json` instead of
   copying it.
3. **Calling done what is only committed.** Until the documentation has closed and the `git log`
   after the docs commit comes out empty, the Stage has not closed.

---

## And then stop

The report ends on the question. **"Done" is not permission**, the approved plan is not permission,
and approval given on a previous Stage does not carry over. What the "yes" covers, and what stops it
halfway, is in [`.claude/rules/git-and-delivery.md`](../../rules/git-and-delivery.md), *Push and PR*.

---

## When NOT to use

- **Before the audit and the documentation closing.** It is the last output, and anticipating it
  produces a report claiming gates that have not run yet.
- **Work that did not change behaviour.** A documentation commit does not call for the seven-section
  format.

## What to load

The slice's `git log` with one hash per task, the **pasted** output of each gate, the plan's
post-execution section, and the audit's disposition.

**Do NOT load:** the conversation, to rebuild from memory what was done. What was done comes out of
`git log` — memory produces a report that does not match `HEAD`.
