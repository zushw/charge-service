---
name: final-report
effort: low
description: Writes the final report of a Stage in the fixed format of the house — what was done with a hash per task, the labelled deviations, the 20-item audit, the gates with pasted evidence, the docs touched, and the explicit request for approval to push. Use ALWAYS as the last output of work that changed behaviour, after the audit and the documentation closing, and also when the human asks "summarise what changed", "report", "what is ready", or asks what is missing before merging.
---

# Phase 5 — Final report

The last output of the session. **It ends by asking for approval to push** — never with the work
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
- Tasks executed, **with the hash of each commit**.
- Files touched, by layer.
- Design decisions taken, and why.

### 2. Deviations from the plan
(empty if none)
- `[decision]` …
- `[deviation]` …
- `[finding]` … → where I suggest treating it

### 3. Audit

**1. Happy path** — one row per acceptance criterion:

| Criterion | How it was exercised | Test that pins it |
|---|---|---|

2. Edge cases? <… / "impossible today because …">
3. States and failures? · 4. Isolation boundary? · 5. Authorization? · 6. Throttle on the public surface?
7. Contracts (DTO, API docs, exposed headers)? · 8. Money and time zones?
9. Persistence — atomicity, effect after commit, query in a loop? · 10. Rolling deploy?
11. Personal data in logs and errors (message **and** timing)? · 12. Module boot?
13. Consistent with the repository? · 14. Regression — **names** vs. baseline? · 15. Hygiene?
16. Mutation — inversion, tautology, a test that passes by finding nothing? · 17. Migration?
18. Asynchronous? · 19. Secrets? · 20. Business rule touched — status, Test column, new rule?

**Clean-context pass:** <which mechanism, what it raised, what became a fix and what became a
`[finding]`>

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
- What the human needs to decide next.

### 7. Approval
<the question, saying exactly what goes to the server: the branch, the commit range, and what
stayed out>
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
and approval given on a previous Stage does not carry over. With the "yes": `git push`. Then — and as
a **second**, literal question — *"do you want me to open the PR?"*.

---

## When NOT to use

- **Before the audit and the documentation closing.** It is the last output, and anticipating it
  produces a report claiming gates that have not run yet.
- **Work that did not change behaviour.** A documentation commit does not call for the seven-section
  format.
- ⚠️ **It is not a push request.** The report ends by asking for approval; *"done"* is not
  permission, the push is a separate question, and the PR is a third one.

## What to load

The slice's `git log` with one hash per task, the **pasted** output of each gate, the plan's
post-execution section, and the audit's disposition.

**Do NOT load:** the conversation, to rebuild from memory what was done. What was done comes out of
`git log` — memory produces a report that does not match `HEAD`.
