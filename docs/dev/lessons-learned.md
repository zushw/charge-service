# Lessons learned

The errors that **escaped a gate**, and the check that came to exist because of each one.

A lesson is not a procedure: it is read by a **person** before the phase starts, and whoever reads it
does not know beforehand which skill will run. That is why it lives here, and not inside the skill
that executes it.

**The complete narrative of each lesson** — the concrete case, how it was found, the reasoning that
was wrong, the dated tightenings — goes in `history/lessons-narrative.md`. The two files are counted
with the same measure, which is the identifier and not the row:
`grep -oE '^\| L[0-9]+' <file> | sort -u | wc -l`, and the difference between them with `comm -23`
over the two lists of numbers. Rows here without a narrative there are declared debt, not a false
promise.

---

## The rule

**An error that escaped a gate becomes a row in this table, in the same turn it is discovered.**

> **A lesson is only learned when it has become a mechanical check or a question on a named list.**
> "Be more careful", "pay attention", "remember to check" **are not lessons** — they are the same
> intention that already failed. If the command or the question cannot be written, the row keeps the
> column empty, and that is visible on purpose.

Second demand: **the check lives where the phase happens.** A lesson about documentation goes to the
skill `docs-close-the-stage` or to `tools/docs-check.mjs`; one about an external contract, to
`cross-service-impact`; one about the audit, to the checklist of `phase-4-audit`. **Recording here
and not propagating is the same error with another subject: the record is not the request.**

**How to use:** at the start of a phase, read the rows whose *Phase* column is yours. At the end, if
something escaped, add the row **before** the report. When the human points out an error, it is by
definition one that escaped a gate, and the question to answer is not "how did I err" — it is
**"which check would have caught this on its own?"**

**What does NOT go here:** a product bug (it is a `DEFECT` rule), an open product decision (it is
`90-pending-decisions.md`), a finding the Stage did not fix (it is the state board). Only **process
errors** go here.

The classes of failure the harness already knows, and the mechanism each one produced, are in the
repository of the harness itself (`zushw/harness`), not in this one; they are why the checks exist.

---

## The lessons

| # | Date | Phase | What escaped | The check that was born | Where it lives |
|---|---|---|---|---|---|
| L1 | 2026-12-21 | plan | a change to `ApiKeyFilter` contradicted a `LIVE` rule that cites the file; the plan did not list it | `grep -rn <file name> docs/business-rules` for every production file in the plan, and each row found is named in it | skill `stage-plan`, the pre-flight |

<!-- Phases: understanding · questions · plan · execution · audit · documentation · external
     contract · report. One row per lesson; L1, L2, … in order of discovery. -->

---

## The roots that repeated — and what the repetition forced

The rule of this file: **when the same root appears for the third time, the lesson is not a new row
— it is fixing the old check**, which either is not being read at the right moment, or is not
mechanical enough.

| Root | Occurrences | What the repetition forced |
|---|---|---|
