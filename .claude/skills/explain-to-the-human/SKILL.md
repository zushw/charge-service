---
name: explain-to-the-human
effort: medium
description: Writes anything addressed to the human of this project — a multiple-choice question, a finding, a risk, a recommendation, a plan, a report — in plain language, with no jargon, no bare identifier and no acronym. Use ALWAYS before writing an AskUserQuestion, before presenting a finding, a risk or a recommendation, when writing the part of the final report addressed to whoever decides the merge, and whenever the human says "I don't understand", "explain better", "be direct", "no jargon", or asks for something more didactic.
---

# Explaining to the human

This exists because of a question the human could not answer: it was written in the project's
internal vocabulary. **A question the human does not understand is not a question — it is work
handed back to them.**

It applies to every explanation, and **doubly** to a multiple-choice question: there they decide by
reading only what is on the screen.

---

## The rules

### 1 · Zero bare identifiers
No `BR-COM-42`, `L27`, `D13`, class name, file name or acronym on its own. If the concept is needed,
**describe the concept**; if the identifier is needed so they can find it later, put it in
parentheses **at the end**, after the sentence already makes sense alone.

- ❌ "BR-BIL-42 is a `DEFECT`, so a seat removed mid-cycle still enters the invoice."
- ✅ "The seat record does not say WHEN it was removed. So, if it stands, a customer who removed
  someone halfway through the month is still billed for the whole month."

### 2 · Name the effect in the world, not the mechanism
The person decides about consequences, not about implementation.

- ❌ "the resolver falls back to the network address when there is no session"
- ✅ "the limit starts counting per internet address instead of per account — so someone with
  several machines walks past it"

### 3 · The question carries the whole context
Who does what → what happens today → why that is a problem → what similar thing already exists in
the system → the question. **They should not need to open any file to answer.**

### 4 · One subject at a time
One question decides **one** thing. Two decisions in one question produce an answer nobody knows
which of the two it applies to. If there are two, they are two questions — grouped by theme, in the
same turn.

### 5 · The referent enters at first mention
The first time something appears, it comes with what it is: *"the retry ledger (the place where a
failed charge waits between attempts)"*. From the second mention on, the short name is enough. A
referent that arrives later forces a reread.

### 6 · Each option states the concrete consequence, including the cost
Not "simpler" / "safer". Say what changes for a real person: *"whoever wants a monthly invoice will
have to go through a second screen"*, *"the web team needs to know — it becomes a line in their
card"*, *"locks out for good anyone with an open session and no password"*.

### 7 · The recommended option first, with the reason in one sentence
The recommended option is the **first** in the list and carries `(Recommended)` in its label.
**Recommending is mandatory:** an option set without a recommendation hands the analysis back.

### 8 · Anchor in what the system already does, not in authority
- ❌ "it is market practice"
- ✅ "it is exactly what the e-mail-change screen already does — same code, same behaviour"

(When the anchor **is** market practice, it comes with the source: which provider, which standard.
That is another rule, in `.claude/rules/material-forks.md`.)

### 9 · Concrete numbers, never qualifiers
- ❌ "a limit", "a short time", "some accounts"
- ✅ "5 per minute per account", "valid for 24 h, renewable up to 30 days", "3 retries per invoice,
  one hour apart"

### 10 · Detail proportional to the decision
A one-line decision does not carry three paragraphs of context. A decision that changes a contract
carries the whole context. Excess detail costs the same as missing detail: it hides what decides.

### 11 · No metaphor
A metaphor explains what the person already understands and misleads on what they do not.
Describing what **happens** is always shorter than the metaphor that tries to avoid describing it.

### 12 · Short sentences, active voice, no hedging
No "could eventually", "in a way", "it is worth noting". If something is uncertain, say **what you
measured and what you did not**.

### 13 · Say what does NOT change
One line closing the scope avoids half of the follow-up questions: *"The invoice layout does not
change: the template is approved by finance and changing it is another process."*

---

## The test before sending

Reread as if you did not know this repository.

1. Is there any word left that only exists in here? → replace it with the description.
2. To answer, would they need to open a file? → the missing context goes into the question.
3. Does each option say what **happens** if they pick it, or only that it is good? → rewrite.
4. Can it be answered without knowing what a class, a guard, a scope, a token is? → if not, rewrite.

---

## Where this does NOT apply

In code, code comments, commit messages, versioned technical documentation and business rules —
there the precise vocabulary is the value, and this harness has its own rule requiring **the
identifier to be cited with a sentence saying what it is**.

The split: **speaking to the human, describe; writing in the repository, name and describe.**

---

## The mechanical reinforcement

The four rules that fail most in a multiple-choice question — bare identifier, recommended first,
concrete consequence per option, and saying what does not change — are injected by a `PreToolUse`
hook every time a question is written (`tools/hook-question.mjs`). The hook does not replace this
skill: it exists because the moment it matters most is **the agent's initiative**, and initiative
is precisely what fails.

---

## When NOT to use

- **Writing into the repository** — code, a commit message, a business rule, a plan file. There the
  identifier is the value, and the rule is *name and describe*, not *describe instead of naming*.
- **The human asked for the technical form** — "show me the diff", "paste the output". Then the
  raw artefact is the answer, and wrapping it in plain prose is padding.

## What to load

The decision to be made, the real alternatives, and what each one **costs** — in numbers, not
qualifiers. Plus what the system already does that is similar, because the anchor that works is
*"it is what screen X already does"*, and not *"it is market practice"*.

**Do NOT load:** the diff, class names, identifiers. If the explanation needs them it is not ready
yet, and the test is mechanical: **to answer, would they need to open a file?**
