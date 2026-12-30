# Development rules — the map of the process

The working contract between the human and the agent in this repository, for any task that touches
code. **This file is the map:** the order of the phases, who wins when two sources disagree, what
must be delivered, and where each procedure lives.

Technical conventions take precedence over anything said here and live in `CLAUDE.md`,
`.claude/rules/`, the vault (`vault/00-MAP.md`) and the normative layer in
`docs/business-rules/`.

> Branch names come from `tools/harness.config.json`; the defaults are `develop` for
> integration and `main` for release.

---

## 1. The order, condensed

1. **Check the tree before reading anything** — `git status --porcelain` empty, `git fetch --prune`,
   `git status -sb` without `behind`. Dirty or behind → stop and ask.
   Rule: `.claude/rules/git-and-delivery.md`.
2. **Understand** — read the repository and the layers of §2, restate the problem, map the files,
   list the uncertainties. Skill `phase-0-understanding`.
2.5 **If the work is a defect** — "it is broken", "it is failing", "it is slow" —, build the loop
   that goes red **on this** defect before forming any theory, and find the cause before planning
   the fix. Skill `bug-diagnosis`. Not a step of every piece of work.
3. **Ask the material forks**, grouped and with a recommendation. Respect saturation.
   Rule: `.claude/rules/material-forks.md`. Which questions and in what order: skill
   `interview-in-rounds`. The wording of each one: skill `explain-to-the-human`.
4. **Plan** — tier, locked decisions, out of scope, acceptance criteria, audit pre-flight, atomic
   tasks, docs to touch, risks. **Wait for approval.** Skill `stage-plan`.
5. **Execute task by task** — clean tree → strict scope → the case goes red, then the code → gates
   → diff → **commit of this task**. Stop and ask on an expensively reversible gap. A Stage
   heavy in reading and output goes to one subagent, and its commits are shown before the push: skill
   `task-routing`.
6. **Audit** — criteria and risks in writing → **clean-context pass over the diff, where it applies** → round 2 closes both
   lists. Skill `phase-4-audit`. **The audit runs once per Stage:** a finding discovered after it
   becomes an issue, not a new round.
7. **Close the documentation** by interrogating the plan section by section, each question answered
   with a command. Skill `docs-close-the-stage`. And open the cards §5 requires, with
   `cross-service-impact`.
8. **Close the gates** with pasted evidence (§4), declaring what this environment cannot prove.
9. **Record what escaped** in `lessons-learned.md` (§6), propagate the new check to the phase where it
   applies, and name the lessons in the plan, in `**What escaped:**`.
10. **Deliver the report**, ending on **one question**: push, PR and merge into the integration
    branch. Skill `final-report`.
11. **With the yes, the three steps**, the merge once the checks of the PR pass. Without it, nothing
    leaves this machine.

**Stop at the merge.** Integration → release is publishing, and it is the human's.

---

## 2. Map of authority — one fact, one home

Reading the wrong layer produces wrong code with a clear conscience. From highest to lowest:

**The human's explicit request > `CLAUDE.md` and `.claude/rules/` > the normative layer
(`docs/business-rules/`) > diagnosis (audits, `docs/test-strategy.md`, the environment document) >
vault and domain docs > the approved plan > the existing code.**

| Class of fact | **Single** home | Authority |
|---|---|---|
| what has to be **true** | `docs/business-rules/` — `BR-<DOMAIN>-<n>` with status | **normative** |
| a product decision **still open** | `docs/business-rules/90-pending-decisions.md` — only the pending ones | normative |
| a decision **taken**, expensive to reverse | `docs/adr/` + `INDEX.md` | normative |
| how an area **works today** | `vault/<area>.md` (hand-written notes) | high, for the present |
| the **state** of the work | `docs/dev/state.md` | high |
| the plan of a Stage | `docs/stages/<N.M>-<slug>/technical.md` — **versioned** | what was agreed |
| a deploy obligation | `docs/dev/deploy-required.md` | high |
| the suite's measurement | `test-baseline.json` (generated) | the only one |
| a process error | `docs/dev/lessons-learned.md` | high |
| a route, a variable, a command | `README.md`, `.env.example` | high |
| a domain doc written once | wherever the project keeps them | ⚠️ **partially expired** — confirm against the code |
| the intended product (PRDs) | wherever the project keeps them | ⚠️ desire, not reality — never becomes a test directly |

**And there is a map linking code areas to documents**, in `tools/docs-check.map.json`: each area
with the code paths it covers, the documents describing it, the commit count tolerated, and the
**owner** — which is not a person's name, it is *the next person who touches the area*, because
whoever touches the code is who can say whether the doc went stale. Each reference document carries
`last_verified_commit`, and `node tools/docs-check.mjs` counts the commits that entered the area
after it. **Bumping the field without rereading is fraud, and the only remedy is that whoever
rereads is whoever writes.**

**And every document declares HOW it ages.** Either it belongs to an area of the map — the code
moves under it — or it is declared in `outsideFreshness` with a type and a written reason. An
architecture decision and a closed Stage plan are history; a business rule is normative; a process
document ages with the process. The third option — having no answer — is what the check
`document-declared` refuses.

Three mechanical rules: **state is replaced, history is appended** (a state file has no "before,
on…"); **a number in prose points at the command or the generated file**, it is never copied; and
**`business-rules/` says what should be true, the code says what is** — the divergence between the
two already has a name, it is a `DEFECT` rule, and it is a finding to report, not a licence to pick
the convenient one.

On finding a contradiction: **STOP**, point at it with a reference to the conflicting source, and
ask for direction. Reverting a `LIVE` rule is the human's decision, and becomes a status update with
evidence — never a silent edit.

---

## 3. Documentation obligations — the docs are part of the task

| Change | Doc to touch |
|---|---|
| behaviour a business rule states | the `BR-` rule: status, evidence and the test that proves it. A new rule enters with status and source |
| a product decision left unanswered | an entry in `90-pending-decisions.md`, in the existing format |
| a decision taken, irreversible or expensive to reverse | an ADR in `docs/adr/` + the line in `INDEX.md`, **in the same commit** |
| a new route, environment variable or command | `README.md` and `.env.example`, with the name the code **really** reads |
| a migration | the migrations doc when the script flow changes |
| a domain area with a document | the domain doc, marking what was reconfirmed against the code |
| an area covered by a vault note | the note — reopened, not merely cited |
| a new architecture rule, stack or convention | `CLAUDE.md` or the corresponding rule |
| **something that has to happen at deploy** | `deploy-required.md`, with **what breaks if forgotten** and **how to verify it ran**. A script header and a commit body are not enough |
| **a closed Stage** | `state.md` and the roadmap |
| a new external service, or a dependency on another repo | a vault note + the line in `00-MAP.md` — a service missing from the map does not exist for the next session. **And the card in the other repo** (§5) |

The gate of this section is the skill `docs-close-the-stage`, and it exists because **here the
documentation does not fail by going empty — it fails by going old**, and old documentation causes
no merge conflict, leaves no red test and shows up in no diff. The test is concrete: **if a new
session started now, reading only what is versioned, could it carry on?**

---

## 4. Exit gates — without pasted evidence, there is no gate

- [ ] type check clean — output **and** exit code. **Each gate is its own command whose exit code
      is read**: chaining a gate after something that always returns 0 (an `echo`, a `cd`) disarms
      the gate with no warning. And a green suite does **not** imply clean types.
- [ ] linter clean — run **before** reviewing the diff if it writes to files.
- [ ] `node tools/test-baseline.mjs` green — the **names** that fail, compared with
      `test-baseline.json`. No new name. If the suite improved, say which failure died and why.
- [ ] module boot executed, if wiring changed.
- [ ] end-to-end verification — the behaviour was **observed**, not inferred from a green unit test.
      The recipes by kind of change are in the skill `phase-4-audit`.
- [ ] audit done, clean-context pass done, Highs fixed, Mediums/Lows disposed.
- [ ] no file outside the approved scope (`git diff --stat`).
- [ ] **every task has its own commit** — `git log --oneline <base>..HEAD` pasted, and
      `git status --porcelain` empty. Work done and not committed is not delivered.
- [ ] docs touched as per §3, and the line in `deploy-required.md` if the Stage demands something at
      deploy.
- [ ] **the documentation-closing commit is the last one** — `git log --oneline <it>..HEAD` comes
      out empty, otherwise the docs gate reopens.

A gate that **does not apply** is declared as such, with the reason. Marking out of optimism
destroys the checklist's value, and where the release branch deploys, the step after the merge is
production. **The evidence is of the commit being delivered**: if the diff changed after the last
run, the gates run again.

---

## 5. A dependency on another repository becomes a card, not a note

When a task's conclusion is **"the other service needs to do X"**, that is not recorded while it
exists only here. **Our doc is not a request:** `state.md`, a `BR-` rule and an entry in the pending
decisions are all invisible to whoever maintains the other repository. Procedure: skill
`cross-service-impact`. Three things the contract demands:

1. **The dependency discovered in the middle of another task is the one that does not become a
   card.** If the task in progress cannot fit opening the card, it can fit **asking the human
   whether to**.
2. **Do not assert what another repository does without opening the other repository.** Without a
   local clone, `gh api repos/<org>/<repo>/contents/<path>` answers in seconds — less time than
   writing the assumption costs.
3. **An open card is versioned documentation of another repository, and it ages the same.** When
   closing a Stage that touched a contract, sweep the **open** cards: does every route cited exist?
   every error string exist in the source? and for each `429`/`503` promised, **which layer refuses
   first?**

---

## 6. Learning from one's own mistakes

The phases with a gate fail the same way: someone wrote the rule, it worked, and the next error was
of a kind the rule did not foresee. The place where that new kind accumulates is
`lessons-learned.md`, and the cycle is mandatory:

1. **At the start of the phase:** read the rows whose *Phase* column is yours.
2. **At the end:** if something escaped, add the row **before** the final report.
3. **Propagate:** the new check enters **where the phase happens** — the audit skill's checklist,
   the trigger list of `cross-service-impact`, the interrogation of `docs-close-the-stage`, or a
   line of script in `tools/`. **Recording without propagating is making the same mistake again with
   another subject: the record is not the request.**

> **The hard demand, and what separates this from a diary:** a lesson is only learned when it has
> become a **mechanical check** or **a question on a named list**. "Be more careful", "pay
> attention", "remember to check" **are not lessons** — they are the same intention that already
> failed. If the command or the question cannot be written, the row keeps the column empty, and that
> is visible on purpose.

**When the human points out an error, it is by definition an error that escaped a gate.** The
questions are why it happened, why nothing caught it, and **which check would have caught it on its
own**. And **when the same root appears for the third time, the lesson is not a new row: it is fixing the old
check**, which either is not being read at the right moment, or is not mechanical enough.

**An improvement of the harness itself does not stay in the project.** A rule, a skill or a gate is a
copy here, and an update overwrites it: the improvement becomes an issue in `zushw/harness`, named in
the question of the final report.

What does **not** go there: a product bug (it is a `DEFECT` rule), an open product decision (it is
the pending-decisions file) and an uncorrected finding (it is state). Only **process errors** go
there.
