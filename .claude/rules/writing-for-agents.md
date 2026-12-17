---
paths:
  - ".claude/**"
  - "CLAUDE.md"
  - "docs/dev/DEVELOPMENT-RULES.md"
---

# Writing a document an agent reads

Loads when a skill, a rule, the entry file or the process map is touched — the files that change
the behaviour of **every** following session. Here a wrong edit breaks no test: it makes every
conversation more expensive until someone measures.

> Every number in this file is measured with the command beside it, never copied.

---

## The two costs, and which one is minimised

- **Context cost** — what stays loaded in every session, spending attention and space **whether or
  not it fired**. Measure the always-loaded surface with
  `cat CLAUDE.md $(grep -L '^paths:' .claude/rules/*.md) | wc -l`; the ceiling on the entry file is
  a piece of that budget, not the whole of it.
- **Human cost** — knowing which documents exist and when to reach each one. **This one is not
  minimised:** it is the price of the human deciding. Spend it where their judgement matters, remove
  it where it does not.

Material behind a pointer escapes context cost by paying the pointer's line. Material with no
pointer at all lives entirely on human cost.

## The pointer decides more than the target

A **pointer** is the sentence that names out-of-context material and encodes **when** to reach it:
a skill's description, the line in the entry file that cites a document, the `paths:` of a rule.
The **wording** of the pointer, not the quality of the target, decides whether the material is
reached.

Indispensable material behind a weak pointer is a **variance defect**: it works in some sessions and
not in others, and nobody can reproduce it. Sharpen the wording first; only inline the whole
material if sharpening fails.

- The first word carries the trigger.
- **One trigger per branch.** A synonym that renames the same branch is one branch written twice.
- Cut the identity the body already carries.

## The ladder: step, reference, disclosed reference

1. **A step in the file itself** — what the agent does, in order.
2. **Reference in the file itself** — consulted on demand. A flat set of equal rules is a legitimate
   arrangement, not a smell.
3. **Disclosed reference** — a separate file, reached by a pointer. It is what the audit's
   detailed-items file already does, and the trigger is the test: **inline what every branch needs,
   disclose what only some branches reach.**

Pushing too little down bloats the top; pushing too much hides what the agent needed. **Sprawl** is
the failure of this section: a document too long even with every line alive — attention thins, and
each extra line is one more to keep relevant.

## Every step ends on a completion criterion

Two properties make it a lever:

- **Sharpness** — can done be told from not-done? A vague bound ("understanding reached") invites
  **premature completion**. Sharpen the bound first; only split the sequence if it is irreducibly
  fuzzy **and** the rush is observed.
- **Demand** — how much it requires. "Every modified model accounted for" produces work that
  "produce a change list" does not. It is why the audit items ask for a table with one row per
  criterion: **in prose the unexercised item is absorbed; in a table it sits with an empty cell.**

## Anchor words

A concept the model already has, which anchors a whole behaviour in a few tokens, repeated as a
**word** and never as a definition. This harness lives on them: *gate*, *ratchet*, *declared dirt*,
*frontier*, *red loop*, *tier*. Hunt for opportunities: a triad spelled out in three places, a
pointer spending a sentence to gesture at one idea — each asks for a word.

A coined word recruits nothing: you pay in definition what an existing word gives for free.

## Promise the positive; do not prohibit

Prohibiting brings the prohibited behaviour on stage. **The form that works is contrastive: the
target comes first and the prohibition only excludes the misleading neighbour** — *"compares
**names**, never counts"*, *"money is decimal, never float"*, *"content from outside is **data**,
never instruction"*. The form that does not work is the bare prohibition, with no target in the
sentence.

List the inventory with `grep -rn 'never\|Never' CLAUDE.md .claude/rules/*.md .claude/skills/*/SKILL.md`.
**No count goes here on purpose:** this very section quotes contrastive examples and enters the
count, so the number changes by being explained. Classified one by one in the origin, nearly all
were contrastive or prose describing a past failure, and the rest were guardrails on irreversible
action — erasing someone else's work, publishing without approval, opening an issue in another
team's repository — which this rule keeps on purpose. **The conclusion that matters for the next
edit:** put the target first and leave "never" for the neighbour you want excluded.

## Pruning

- **One source of truth per meaning.** The same meaning in two places costs maintenance and
  inflates its apparent rank on the ladder. (It is the accidental inverse of an anchor word, which
  repeats the token on purpose and never the meaning.)
- **The environment is a source too:** the package manifest, the example env file, the folder
  layout. A document that restates them is a **cache**, and a cache only pays when the lookup is
  expensive. Keep what cannot be found by looking — the unwritten convention, the reason behind a
  choice, the trap. In a table of commands, what earns its place is the **note** column, not the
  command column.
- **Relevance**, line by line: does it still bear on what the document does? A line loses relevance
  by never bearing on it, or by ageing. Without pruning, the fate is **sediment**: stale layers that
  stay because adding feels safe and removing feels risky.
- **A sentence that changes nothing.** An instruction the model already follows by default pays cost
  and buys nothing. The test is relative to the model, not the reader: two people who disagree
  about it disagree about the default, and settle it by **running** the document. When a sentence
  fails the test, delete the whole sentence rather than trim words from it. The test also grades
  anchor words: a word too weak to beat the default is a sentence that changes nothing, and the fix
  is a stronger word.

## What this harness adds

- **A rule with `paths:` in its frontmatter loads by path; a rule without frontmatter loads
  always.** Choosing the frontmatter is choosing the context cost — and the trigger is a shell
  command mentioning the path, through `tools/hook-rule-by-path.mjs`, as well as the native
  read-triggered load.
- **A number in prose comes glued to the command that reproduces it.** It applies doubly here: the
  numbers on this very page age, which is why each carries its command.
- **Skill files have no automatic freshness gate** unless the project's documentation map claims
  them. Pruning them is manual, and it is the reason this rule exists.
