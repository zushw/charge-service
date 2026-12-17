---
name: bug-diagnosis
effort: high
description: Drives the hunt for a defect in the order that prevents the most expensive mistake — build a verification loop that goes red on THIS defect before forming any theory about the cause, then minimise, hypothesise with a prediction, instrument, fix behind a regression test and clean up. Use ALWAYS when the problem arrives described as broken, failing, throwing, slow, intermittent, "sometimes it goes wrong", "the number is wrong" or "it used to work", and also when the human says "investigate", "debug", "find out why", or pastes an error without asking for anything explicitly. Runs BEFORE Phase 2, because the plan of a fix depends on knowing the cause.
---

# Bug diagnosis

**This skill runs before the plan.** A fix plan written without the cause known is a plan for the
first plausible theory, and the first plausible theory is what this discipline exists to keep from
becoming work.

Phase 0 still applies and comes first: clean tree, problem restated, map of the files. What this
skill adds is what to do **after understanding the report and before proposing a fix**.

---

## Before anything: what may appear in the chat

Diagnosis is exactly when phone numbers, e-mails, tokens and documents appear in logs and payloads,
and the audit has an item of its own for that. **Replace with `<REDACTED>` before pasting any
output**, and have the loop read credentials from environment variables, so the secret stays in the
environment and not in what is shown. If the redacted output is not enough to diagnose, **say so and
ask**.

---

## Phase 1 — The red loop. This is the skill.

The rest is mechanical. With a tight signal that goes red **on this** defect, the cause appears;
without one, reading code replaces nothing.

**Spend disproportionate effort here.** Be aggressive, be creative, do not give up early.

### The ways, roughly in this order

1. **A test case** at the seam that reaches the defect — one test file is the cheapest loop there is.
2. **An HTTP call** against the local server, with the local support services up.
3. **Replay of a captured payload**: save the real body to disk and pass it through the code path in
   isolation.
4. **A dedicated probe** — a file that boots the minimum of the system and exercises the path with
   one call. ⚠️ **The probe lives in the development-tooling folder (`tools/` by default), never in
   a folder the production image copies** — check `CLAUDE.md` for which folders ship. A debugging
   probe put there changes what exists in production.
5. **A property loop**: when the report is "sometimes the number comes out wrong", run hundreds of
   generated inputs and look for the failure's pattern instead of looking for the failure.
6. **A differential loop**: the same input through two paths (old × new version, two
   configurations) and compare the outputs.
7. **Bisection**: if the defect was born between two known states, automate "check out X, check,
   repeat" and hand it to `git bisect run`.

### Tighten the loop

Treat the loop as a product. Once **one** exists, tighten it:

- **Faster.** The whole suite takes minutes; one file takes seconds. The development loop is the
  file.
- **Sharper signal.** Assert the exact symptom reported, not "did not crash".
- **More deterministic.** Pin the clock, seed the random generator, isolate the disk, freeze the
  network.

An unstable 30-second loop is almost as bad as none; a deterministic 2-second one is another
category of tool.

### ⚠️ "Red" here is not a red suite

A project running this harness **keeps known failures recorded** in `test-baseline.json`, and the
gate compares **names** of cases, not counts. Two consequences for diagnosis:

- The loop has to go red **because of this defect**, with a case name that is **not** in the
  baseline. A case that already failed before proves nothing about today's defect.
- When done, the new name cannot stay in the baseline as an accepted failure. If it lands there, the
  fix did not happen — it was recorded as tolerated.

### An intermittent defect

The target is not the clean case, it is **the highest reproduction rate**. Repeat the trigger
hundreds of times, parallelise, narrow the time window, inject waits. A defect that appears in half
the runs is debuggable; one that appears once in a hundred is not — so raising the rate is the work.

### When the loop genuinely does not come

**Stop and say so in full**, listing what was tried, and ask for one of three: access to the
environment that reproduces, a captured and redacted artefact, or permission to instrument
production. **Do not move on to a hypothesis without a loop.**

### Completion criterion

The phase closes when there is **one command, already run at least once**, with the invocation and
the redacted output pasted, and it is:

- [ ] **Able to go red on this defect** — it walks the real code path and asserts the exact symptom
      the human reported. Not "runs without error".
- [ ] **Deterministic** — the same verdict every run (or a high, pinned rate if intermittent).
- [ ] **Fast** — seconds.
- [ ] **Runnable without a human in the loop.**
- [ ] **Absent from the baseline** — the case name is not in `test-baseline.json`.

If you catch yourself reading code to build a theory before that command exists, **stop**: jumping
straight to the hypothesis is exactly the failure this skill prevents.

---

## Phase 2 — Reproduce and minimise

Run the loop and watch it go red. Check three things:

- [ ] The failure is the one the **human** described, not a neighbouring one. The wrong defect
      produces the wrong fix.
- [ ] It reproduces across repeated runs.
- [ ] The exact symptom is captured — message, wrong number, timing — so the later phases can prove
      the fix hit it.

**Minimise:** shrink to the smallest scenario that still goes red. Cut input, caller, configuration
and step **one at a time**, rerunning the loop after each cut. It closes when **every remaining
element is load-bearing**: removing any one turns the loop green. The minimal scenario shrinks the
hypothesis space of the next phase and becomes the regression test of Phase 5.

---

## Phase 3 — Hypotheses, with a prediction

Generate **3 to 5 ranked hypotheses before testing any of them**. Generating one anchors the
reasoning on the first plausible idea.

Each hypothesis carries the **prediction that makes it falsifiable**:

> "If the cause is *X*, then changing *Y* makes the defect disappear" — or "changing *Z* makes it
> worse".

A hypothesis without a prediction is a hunch: discard or sharpen it.

**Show the ranked list to the human before testing.** They often re-rank in a second ("we touched
that yesterday") or have already ruled one out. It is cheap and saves hours. Do not block: if they
are not around, follow your ranking and say you did.

---

## Phase 4 — Instrument

Each probe answers a named prediction from Phase 3. **Change one variable at a time.**

- Interactive inspection when the environment allows; one breakpoint is worth ten log lines.
- **Each log line answers a named prediction**, at the boundary that separates two hypotheses —
  that criterion is what sizes the instrumentation.

**Every temporary instrumentation carries a unique tag** — `[PROBE-a4f2]` — so the cleanup at the
end is a single search. What has no tag survives the cleanup.

⚠️ **Before undoing a probe with `git checkout --`, run `git status --porcelain <file>`.** Empty:
it is safe. With `M`: copy out first and back afterwards. In the origin, `git checkout --` twice
erased the uncommitted fix the probe existed to prove, and the next red lied about the cause.

**When the report is slowness**, logging is usually the wrong tool: measure first — a timing mark,
a profile, the query's execution plan —, establish the baseline and then bisect.

---

## Phase 5 — Fix, with a regression test

The regression test is written **before** the fix, and that is the general rule of this harness for
any work, not only for a defect: the order is in [`testing.md`](../../rules/testing.md).

The condition is a **correct seam**: one where the test exercises the defect as it happens at the
real call site. A seam that is too shallow — a unit test that cannot reproduce the chain that
triggered the defect — gives false confidence.

**If no correct seam exists, that is the finding.** Record it: the architecture is preventing the
defect from being locked down. Do not substitute a test that passes without proving anything.

With the seam:

1. Turn the minimal scenario into a case that fails at it.
2. Watch it fail.
3. Apply the fix.
4. Watch it pass.
5. Rerun the Phase 1 loop against the **original** scenario, not the minimised one.

⚠️ **The question the origin's cases escaped through:** ask what the assertion is pinning — a
**value**, an **order**, or the **shape** in which something is declared. Order is only proven by
recording the sequence of calls; shape is only proven by asserting the shape. And if destroying the
production function does not turn the case red, what is being tested is the double.

---

## Phase 6 — Cleanup

Before declaring done:

- [ ] The original scenario no longer reproduces — the Phase 1 loop rerun, output pasted.
- [ ] The regression test passes, **or** the absence of a seam is recorded in full.
- [ ] No probe left — `grep -rn '\[PROBE-' <source roots> <test roots> tools` comes out empty.
- [ ] No temporary file left outside the tooling folder, and nothing new in a folder that ships.
- [ ] The suite gate is green, and the new case's name did **not** land in the baseline.
- [ ] The hypothesis that held is written in the commit body, so the next person to debug learns
      the path instead of redoing it.

With the cause in hand, the work returns to the normal process, from Phase 2. And **a cause that
contradicts a live business rule is a finding to report**, never a fix in passing.

## When NOT to use

- **An error whose cause is evident on first read** — a wrong type, a missing import, a swapped
  name. Building a loop for that is ceremony; fix and move on.
- **Behaviour someone decided on purpose** and the reporter did not know about. That is a
  conversation, not a diagnosis.
- **A feature request** disguised as "it is wrong".

## What to load

The human's report in their words, the file the report points at, and
[`testing.md`](../../rules/testing.md) for the shape of the seam. **Do NOT load** the whole module
before the loop exists: the order is loop → hypothesis → directed reading, and not reading → theory
→ a loop that confirms the theory.
