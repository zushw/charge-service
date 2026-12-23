---
name: interview-in-rounds
effort: high
description: Runs Phase 1 as a decision tree worked in rounds — in each round, only the questions whose dependencies are already settled, each with a recommendation, and then STOP and wait. Use ALWAYS in Phase 1, after the understanding block and before the plan, and also when the human asks to be questioned, grilled, says "ask me what you need", "what do you need to know", or when work in progress reveals a gap that is not deducible from the code. It answers WHICH questions and in WHAT ORDER; the wording of each one is the skill explain-to-the-human, and what counts as material is the material-forks rule.
---

# Interview in rounds

Three different things, which this harness keeps separate on purpose:

| Question | Where it is answered |
|---|---|
| **What** deserves to become a question? | [`material-forks.md`](../../rules/material-forks.md) |
| **How** is each question worded? | skill `explain-to-the-human` |
| **Which** ones, and in what **order**? | this file |

---

## The tree, and the frontier

The decisions of a piece of work form a **tree**: each one opens the ones that depend on it. The
**frontier** is the set of decisions whose dependencies **are already settled** — the ones that can
be asked **now**, without guessing an answer that has not been given yet.

Work the whole frontier at once, and only it. **A question whose answer depends on another question
still open in this round belongs to the next round**, and sending it along produces an answer the
human gives in the dark — or, worse, one they give assuming an answer to the other that is not the
one they will choose.

Each answer reshapes the tree: what got settled pushes the frontier outward and frees what depended
on it. Recompute the frontier and open the next round.

**The interview ends when the frontier is empty** — every branch visited, nothing assumed in
silence. Execute nothing before the human confirms you have reached the same understanding.

---

## The shape of a round

A round is **one** `AskUserQuestion` call, and the tool accepts **at most 4 questions**. That is a
ceiling, not a target: a frontier with 7 decisions does not become a round of 7 nor two arbitrary
rounds of 4. It becomes the 4 **most expensive to get wrong**, and the other 3 wait — almost always
because one of the 4 reshapes them.

A wide frontier is a sign that the cut of the work is too coarse. If after two rounds the frontier
has not shrunk, that is the finding: tell the human the scope is bigger than the request suggested,
instead of continuing to ask.

Each question carries **the recommended option first**, with the reason in one sentence. A question
without a recommendation hands the analysis back to the human, and it is the defect the explanation
skill exists to prevent. An automatic hook injects those rules at every question written
(`tools/hook-question.mjs`), and it does not replace the reading: it exists because the moment the
rule matters most is when the initiative is the agent's.

---

## Finding facts is the agent's job, never the human's

When a frontier question needs a **fact** — how many routes, which column, what the other service
exposes, what it costs today —, **go and get it**. A command, a file read, a look at the other
repository. Never ask the human what can be measured.

**And do not block on it:** a search in progress is an unsettled dependency, so only the questions
**below** it wait. The rest of the frontier goes now.

The distinction that decides: **a fact is measured, a decision is asked.** Escalating as a product
decision something the code already answers costs more than the wrong question — and asserting
what another repository does without opening it has turned correct code into an invented blocker.

⚠️ **A fact from outside enters with checkable provenance** — a link, a standard's number, or a
file and line here. And what was deduced from the source, rather than read in it, is marked as an
inference in the same sentence. Two changes to the origin's contract came from a study that could
not be found the next day; requiring the reference would have stopped both.

---

## When to stop asking

- **Saturation:** two consecutive answers of the "either way" kind end the interview. From then on,
  decide and **record each decision as one line of the plan**, where the human can still disagree
  cheaply.
- **Empty frontier.**
- **A cheaply reversible detail** — a variable name, import order, formatting: never enters the
  tree.
- **The request already closed the decision.** Re-asking what was answered spends the patience the
  next question will need.

⚠️ This does **not** become "ask the minimum at any cost". A gap that affects a contract, a boundary
of responsibility or an acceptance criterion becomes a question even in the fifth round. What is
avoided is cosmetic refinement.

## When NOT to use

- **A task with no material fork**, which is the common case. Phase 1 then closes by saying out
  loud that there is none, and the plan follows.
- **During execution.** A gap that appears there has its own rule: cheaply reversible is decided
  and recorded; expensive or irreversible **stops** and asks — one question, not an interview.

## What to load

The Phase 0 understanding block with the uncertainties it listed, the material-forks rule to filter
what is material, and the facts you have already measured. **Do NOT load** the design of the
solution: an interview that already knows the answer produces rhetorical questions, and the human
notices.
