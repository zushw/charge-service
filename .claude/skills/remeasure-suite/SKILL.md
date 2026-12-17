---
name: remeasure-suite
effort: low
description: Runs the test suite and compares the names of the failing cases against test-baseline.json, returning the diff by name. Use when the human asks to remeasure the suite, check for a regression, update the test baseline, or asks how many tests fail today.
disable-model-invocation: true
---

# Remeasure the suite

This is the regression gate, and it is **by case name, never by count**.

```bash
node tools/test-baseline.mjs            # runs and compares with test-baseline.json
node tools/test-baseline.mjs --update   # rewrites the baseline (only after a real fix)
```

The runner command and the report format come from `tests.runner` in `tools/harness.config.json`;
the default is Jest's JSON report.

`disable-model-invocation` is on on purpose: the suite takes minutes and this skill must not fire on
its own in the middle of a reasoning. It is called when someone asks.

## How to read the output

- **"the same failures, by the same names. Gate green."** → nothing to do.
- **`REGRESSION — <n> case(s) that did not fail started failing`** → **a blocker.** The names are
  listed; each one is a case the change broke. Do not update the baseline to silence this.
- **`BASELINE STALE — <n> case(s) of the baseline no longer fail`** → good news, and **it is
  declared with the reason** in the report: which failure died and why. Only then `--update`, and
  the file goes into the commit.

## Why not by count

The number lies on its own. A new failure enters while an old one is fixed and the total does not
move: the gate by number approves, the gate by name does not. The origin carried **the same eight
failures by name** for three weeks while the total more than tripled — the best demonstration it had
of why the gate is by name.

**No number from a past measurement is copied into a living document** — a living document cites
the command or the generated file.

## Two measured traps

- **A suite that does not even load** has no cases to report, so it would escape a comparison by
  name. The script records it by file name, with `<the suite did not load>`.
- **Measuring the base with `git checkout <base> -- <source>` does not delete a file that does not
  exist at that commit**, so the new suite runs against the old code and the base comes out wrong.
  **Arithmetic is what exposed it.**

---

## When NOT to use

- **Nothing changed since the last measurement in this task.** The suite takes minutes and the
  answer is the same; reusing the previous number is right.
- **To check one file.** Running a single test file is the development loop and **does not count as
  the suite**: a default value another test reads as a fixture passes in the touched file and breaks
  outside it.
- **The model does not invoke this skill** (`disable-model-invocation`) — the human calls it.

## What to load

The command and `test-baseline.json`. Nothing else.

**Do NOT load:** the runner's full output. What decides is the **diff by name** — which names
entered and which left —, and the whole output is the class of noise this skill exists to keep out
of context.
