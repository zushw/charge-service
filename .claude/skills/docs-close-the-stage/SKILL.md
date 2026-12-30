---
name: docs-close-the-stage
effort: low
description: Closes the documentation of a Stage before declaring it done, interrogating the plan section by section and answering each question with a command, never from memory. Use ALWAYS when finishing any work that changed behaviour — after the Phase 4 audit and before the final report —, and also when the human asks "is the documentation up to date?", "what went stale?", asks to review business rules, scoreboards, the vault or the state of the fronts, or when resuming a front to check whether what is written still describes the code.
---

# Documentation closes the Stage; it does not open it

A project running this harness documents a lot, and so it fails in a specific way: **the
documentation does not go empty, it goes old.** A file describing what the Stage just removed causes
no merge conflict, leaves no red test and shows up in no diff. It simply misleads the next session,
which builds on what it read.

> The check names below are those of `tools/docs-check.mjs`.

---

## 0. Before starting

**Read `docs/dev/lessons-learned.md`, the rows whose *Phase* column is "documentation".** They are
few, they are specific, and each exists because something escaped here before. When done, §6 sends
you back there.

---

## 1. The principle: the plan is the index of interrogation

The error to avoid is not ignorance — it is **selective inattention**. Whoever did the work knows
what they meant, so they reread the docs and see what they intended, not what is written. The way
out is not to read more carefully: it is **not to let yourself choose what to look at**.

The plan (`docs/stages/<N.M>-<slug>/technical.md`) already has the structure: each section is a
commitment, and each commitment becomes a **question whose answer is a command**. "Which files were
changed?" forces enumerating all of them; "I reviewed the files" forces nothing.

**Hard rule: no question in this skill is answered from memory.** If the answer did not come from a
command, an opened file or a read of another repository, it was not answered. And if the plan does
not exist — an old Stage, or a Tier S without a file —, the interrogation is the same, assembled
from `git log <integration>...HEAD` and the versioned state. **The absence of the plan waives no
question.**

---

## 2. Step zero: **three** sweeps, and the first alone is not enough

Mechanical, and it comes before everything — because the Stage's plan **is not the only document
that speaks of it**.

### 2.1 · By the Stage's name

```bash
git grep -n "<the Stage>" -- docs/ vault/ .claude/ '*.md'
```

For **each** hit: *is what this file says about my Stage still true?*

| Kind of file | What to do |
|---|---|
| the Stage's own plan | that is §3 below |
| **roadmap / index** | **live state — update.** It is the file every other one cites |
| design of a **future** Stage | **live state — update**, and apply §3.9 to it |
| plan of a Stage **already closed** | **historical record — not rewritten.** It told the truth when written |

### 2.2 · By touched IDENTIFIER — the sweep 2.1 does not do

⚠️ **2.1 alone lets through the most common class of stale doc**, seen in practice: the README
and the example env file described a configuration key whose meaning the Stage doubled, and
**neither cited the Stage** — nor should they. A configuration document speaks of a **variable**,
not of a slice.

For **each** identifier the diff creates or starts consuming — an environment variable, a feature
flag, a route, a table, a command, a counter, an exported symbol:

```bash
git grep -l "<IDENTIFIER>" -- docs/ vault/ README.md .env.example CLAUDE.md .claude/
```

And the question is **not** "does this file cite the Stage?", it is: *is what this file states about
this identifier still true after my diff?* ⚠️ **A new consumer of an existing key changes what the
key does without changing the key's file** — the grep by changed file never catches it, because the
file defining the key was not touched.

The list of identifiers comes from the diff, not from memory:

```bash
git diff <base>..HEAD -- '<source root>/**' | grep -oE "process\.env\.[A-Z_]+|[A-Z][A-Z0-9_]{4,}" | sort -u
git diff <base>..HEAD --stat -- '<migrations root>/**' '<manifest>'
```

### 2.3 · Who points at the documents I edited

An index or map that **summarises** a note goes stale when the note grows, and cites neither the
Stage nor the identifier — it cites the note.

```bash
# for each doc/note that entered the diff:
git grep -l "<basename without extension>" -- docs/ vault/ README.md CLAUDE.md
```

---

## 3. The interrogation, section by section of the plan

Each row is a question answered with evidence. The *How to answer* column is mandatory.

### 3.1 `## State` — tasks and commits

| Question | How to answer |
|---|---|
| Which commits actually came out? | `git log --oneline <integration>...HEAD` |
| **Is this gate running LAST?** | `git log --oneline <hash of the docs commit>..HEAD` **has to come out empty**. A docs commit that counts the Stage's commits is invalidated by any later commit of hers. If it does not come out empty, the gate **reopens**. And when writing the cell, **tell the reader to recount by command** instead of recording the number |
| Does the table cite the right hashes, or still say "pending"? | open the plan and compare row by row |
| Is each `[decision]`, `[deviation]` and `[finding]` in a **versioned** file? | a finding that only exists in the chat does not exist |

### 3.2 `## Locked decisions`

| Question | How to answer |
|---|---|
| Is each decision in a versioned file, and **which**? | cite the file per decision; "it is in the plan" does not count |
| Was any taken during execution and never left the chat? | it is the most expensive error on the list |
| Did an irreversible decision become an **ADR**, with its line in the index, in the same commit? | `ls docs/adr/` and `grep` in `INDEX.md` |
| Did a product decision **with no answer** become an entry in the pending-decisions file? | `grep` by subject |

### 3.3 `## Out of scope`

| Question | How to answer |
|---|---|
| Is each item recorded where someone will find it again? | a rule with status `ABSENT`, a pending decision, or the state board |
| Did any of them stop being true during execution? | e.g. the plan closed a method as untouchable and it was touched by the human's decision |

### 3.4 `## Acceptance criteria`

| Question | How to answer |
|---|---|
| Did each criterion become behaviour some business rule states? | if **none** states it, **a new rule is born** |
| **Did each criterion have a task that delivered it?** | read the criteria and the task table side by side. A plan once had a central criterion covered by none of its six tasks — the Stage closed green with the rule that motivated it still a `DEFECT`. **A criterion without a task is a promise without an owner** |
| Does the rule's *Test* column point at a test file and cases that exist? | `node tools/docs-check.mjs` (§4) |
| Does a LOW source contradict a HIGH one? | **Check the code before assuming the high one wins.** The hierarchy says who decides, not who is right |
| Does any claim cite a SOURCE? | **The reference is checkable — link, DOI, arXiv, RFC, or file and line — or the claim goes out.** And if two sources disagree, both stay written |
| Does the rule's evidence assert a **MECHANISM**? | "in one query", "in one place", "the only writer", "always", "never": **open the code and paste the line that decides.** A commit-counting freshness check measures commits, not truth |

### 3.5 `## Audit pre-flight`

The five pre-flight rows map straight to five obligations:

| If the pre-flight said | Then there has to exist |
|---|---|
| a **contract** changed (route, DTO, status, shape) | **a card in the consuming repository** — skill `cross-service-impact` |
| **persistence** changed | the migrations doc if the flow changed; a line in `deploy-required.md` if it demands an order |
| a **throttle** new or changed | the rule, with the numbers, and the API docs promising the 429 |
| **authorization** changed | the authorization note and the corresponding rule |
| the **isolation boundary** entered a new query | the tenancy note |

And the closing: **did the pre-flight diverge from what the audit found?** A divergence is a
`[deviation]`.

### 3.6 `## Tasks` — the *Files* column

It is the question that catches the most, because it forces enumeration.

| Question | How to answer |
|---|---|
| **Which files actually changed?** | `git diff --stat <integration>...HEAD` |
| Does it match the *Files* column? What is left over that was not planned? | compare the two lists item by item |
| For **each** non-test file: which doc describes what it does, and is that doc still right? | one line per file; "no doc describes it" is a valid answer **if true** |
| Is any file a module, a DTO, a controller or a migration? | each has its own obligation in §3 of the contract |
| Is there a changed file that is **not** the Stage's? | **a command, not a glance:** `git status --porcelain` after the formatter and **before** `git add`, compared with the task's file list. Whatever is outside goes in its own commit, and "it is only formatting" is **proven**: normalise whitespace, commas and parentheses in both versions and compare hashes |

### 3.7 `## Docs to touch` and `## Risks`

| Question | How to answer |
|---|---|
| Was each listed doc touched? | `git diff --stat <integration>...HEAD -- docs/ vault/ README.md CLAUDE.md .env.example .claude/` |
| Should some doc **not listed** have been? | the contract's table of obligations, read **whole** |
| Did each risk happen? | happened and resolved → it is documentation; happened and unresolved → it is a finding |
| Which numbers in the files a page quotes go **against** what the page says? | reopen each file it takes a number from. Each one is in the page: a result that was left out is the one the reader needed |
| Is the mitigation **written**, or only executed? | a mitigation nobody records is a mitigation the next Stage undoes |

### 3.8 What I **discovered** during execution that is already written wrong somewhere

A Stage does not only produce code: it produces **facts**. Why a test fails, which function writes
which column, how many consumers a key has. Those facts tend to contradict something already written
— and the document that contradicts them **was not touched by the diff**, cites neither the Stage
nor any identifier, so none of the three sweeps of step zero reaches it.

| Question | How to answer |
|---|---|
| List each fact I discovered and did not know at the start | from the `[finding]` and `[decision]` section of the plan, and from what the audit raised |
| For **each**: which document already states something about it? | `grep` by subject, not by identifier — *"fails"*, *"cause"*, *"does not exist"*, the name of the file involved |
| Is that statement still true? | open and read. **If it was a conjecture and I now have the measurement, the measurement goes in and the conjecture goes out, with the date** |
| ⚠️ Did I write that fact in more than one place? | `grep` for **my own sentence**. A number stated from memory and repeated in three places is three errors, not one |

### 3.9 The design of **future** Stages

The section describing work not yet done is the **least verified of all**: it was approved in
conversation, sounds plausible, and nobody opens the files it cites — because "it is not time yet".
It is the worst moment to let it through, because the whole Stage will be built on it.

| Question | How to answer |
|---|---|
| Does each file, symbol or mechanism cited **do what the sentence says it does**? | **open the file.** A design may rest on a helper that only works with a session, on a route that never has one |
| Does some rule say "Stage N resolves this" without Stage N's scope mentioning it? | **reverse search:** `git grep -n "Stage N" -- docs/ vault/` and check each hit |
| Does the design presuppose a piece that **does not exist** and not say it must be built? | list the cited pieces and mark each as existing or to build |
| Does the design say the Stage **closes a rule**? | verify **from the rule's side**: which code executes it today, and does the Stage reach that code? |
| Am I **correcting** a design? | the correction passes through the **same gate** as the claim it knocks down. A correction has reintroduced the flaw it was fixing |
| Does the rule cite a **test file** as evidence? | open it and check its **reach**, not its name: a test that imports one module proves nothing about the others the rule lists |

---

## 4. The mechanical checks

**Most of it became a script.** `node tools/docs-check.mjs` runs the rule scoreboards, the existence
of every cited test file and case name, the dated markers, the counts in prose (and runs the cited
command), the anchors and links, the ADR index and status, the pointers to outside the repository,
the code→doc freshness map, the state board's date, the accountability of every document, the
consumers of each environment key, dead identifiers, cited commits, roadmap versus plan, and the
completeness of every skill. **Run it and paste the output.** If it flags, fix before continuing.
The stop gate (`tools/hook-stop-gate.mjs`) runs the same script by itself before any turn that
changed the repository can end, together with "code changed ⇒ a document changed" and "no unchecked
item left in the plan this session touched" — so this section is the pass that reads, not the one
that remembers to run.

⚠️ **What the script does NOT catch, and why §2.2 stays yours:** an identifier that exists and whose
**description** went wrong. The script compares sets and existence; reading the sentence is people's
work.

What the script does **not** do, and stays with this skill:

```bash
git diff --stat <integration>...HEAD
git diff <integration>...HEAD -- '**/*.controller.*' '**/dto/**'   # contract
git diff <integration>...HEAD -- '<migrations root>/**'             # schema
git diff <integration>...HEAD -- '.env.example' 'README.md'         # config
```

- **The vault note of the area: open, do not cite.** Tables first.
- **The versioned state**, item by item: a done Stage leaves "approved" and enters "done" with what
  became true; the order of what remains is reassessed; "waiting for a human decision" reviewed; an
  uncorrected finding recorded there. ⚠️ **And the sections that speak of more than one Stage have
  no owner**: when N Stages run together, each session closes what is hers and nobody owns "in
  flight", the last-updated header and the state table. After the last one closes, this skill runs
  **once over the whole file**, starting with a sweep for the present tense (`in flight`, `running
  now`, `being executed`, `continues with`) checked against `git log`.
- **Every "intended behaviour" block of the delivered Stage becomes "delivered behaviour", with the
  contract reread against the CODE** — not against the approved design.
- **Does any decision of this session exist only in this conversation?**
- **Does any doc state what another repository does without anyone having opened the other
  repository?** `gh api repos/<org>/<repo>/contents/<path>` answers in seconds.

---

## 5. How to report

A table, not a reassuring paragraph. In prose the unverified item is absorbed; in the table it sits
with an empty cell, which is the point.

```markdown
| Plan section | Question | Answered with | Result |
|---|---|---|---|
| Step zero 2.1 | who cites the Stage? | `git grep -l "<Stage>"` | 6 files; 4 updated, 2 are records |
| Step zero 2.2 | who cites each touched identifier? | `git grep -l "<ID>"` per identifier | 9 files; 2 were stale — README and .env.example |
| Step zero 2.3 | who points at the notes I edited? | `git grep -l "<basename>"` | 1; the vault index, updated |
| 3.8 | which fact I discovered is already written wrong? | `grep` by subject | 1; the cause of the suite's failures, fixed in 3 places |
| Tasks / Files | which files changed? | `git diff --stat` | 12 + 1 new; 2 without a corresponding doc, listed |
| Docs to touch | was each one touched? | `git diff --stat -- docs/ vault/` | 5 of 6; the 6th was not needed because … |
```

**The first four rows are mandatory.** Without them the interrogation only answered the question it
already knew how to ask — and a Stage once closed green like that, with four stale
documents, until the human asked. **Closing without the three sweeps is this skill's known failure
mode, not an oversight.**

**"Not applicable" is an answer; silence is not.**

Close with the new-session test, answered for real: **what would a person arriving tomorrow, reading
only what is versioned, still be unable to find out?**

---

## 6. Afterwards: record what escaped

If something passed through a phase and was caught later — by the review, by a gate, by the human, by
the next session —, it becomes a row in `docs/dev/lessons-learned.md` **before** the final report. Start
from the corrections: `git log --oneline <integration>..HEAD`, the `fix` commits and the documents that
were put right. Two corrections with the same cause are one row, and the third time the same cause
appears it is the old check that is wrong.

| The question | What answers it |
|---|---|
| Why did it happen? | the cause in the process, and what shows it. "It was forgotten" is not a cause: what let it be forgotten? |
| Why did nothing catch it? | the check that looked at this and passed, and what it really looks at |
| Which check stops it now? | a command if one can see it, a question on the list of that phase if not. **Tried on this very case**: it has to go red, or be answered "no" |

Then the plan names the rows in `**What escaped:**`, or says `nothing — <why>`. The stop gate asks for
it once every task is done, and again after a later `fix`.

**Where the check goes.** What only this project needs — a business rule, a test, a command in
`verification.stop.commands` — goes in now. What belongs in `.claude/` or `tools/` is the harness's:
this repository holds a copy, which the next update overwrites. It becomes an issue in `zushw/harness`:
search first (`gh issue list -R zushw/harness --state all --search "<term>"`), title
`Lesson: <what escaped>`, body with the three answers and the text of the check. **That repository is
public:** no name of the project, of its client or of a person, and no path or datum that gives them
away. The final report shows the whole text and its question covers it. *Where it lives* gets the title of
the issue, not its number, so nothing is committed after the yes. **Recording without propagating is the same error with a different subject.**

---

## 7. Errors not to repeat inside this very skill

- **Marking out of optimism.** A doc "reviewed" without having been opened is worse than not
  reviewed — now it is declared clean.
- **Answering from memory.** It is the defect §1 exists to close.
- **Deleting instead of striking through.** What stopped being true is struck through with the date
  and the reason.
- **Correcting a rule's status in passing.** Downgrading `LIVE` to `DEFECT` is the human's decision.
- **Confusing arithmetic with semantics.** A scoreboard that adds up wrong gets fixed; an ambiguous
  rule **gets asked**.
- **Leaving the docs for the end of the end.** They are part of the task, and the gate does not close
  without them.

---

## When NOT to use

- **Before the audit.** The order is audit → docs close the Stage → gates → report, and it is not
  anticipated: the audit produces findings the docs need to record.
- **A Tier S that touched neither behaviour nor a document.** There is nothing to interrogate.
- ⚠️ **On the plan of a Stage already closed.** That file is a record and told the truth when it was
  written; rewriting it erases what was known then. What gets updated is the **index** and the state
  board.

## What to load

The Stage's plan, **every file that names the Stage** — the search is step zero and comes before any
other question —, the diff against the base (in a delegated Stage, its `--stat` and the parts the commands
above print), and the vault note of the area, opened and not cited.

**Do NOT load:** the files under `history/`. They are record, they do not enter the interrogation,
and the checker lets them sleep on purpose.
