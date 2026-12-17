---
id: N_M_NNNN
status: proposed
date: YYYY-MM-DD
bounded_context: <one of boundedContexts in tools/harness.config.json>
context_stage: N.M
supersedes:
superseded_by:
---

# N.M.NNNN — <the decision, as a sentence that says what becomes true>

<!-- The entry bar (docs/adr/INDEX.md): a decision that is irreversible or expensive to reverse AND
     restricts future work; a choice between real alternatives, with one refused for a reason.
     Calibration goes as a [decision] in the Stage's technical plan; a measured fact goes to the
     domain doc; a business rule that already has a status is not copied here a third time.

     Ceiling: 80 lines (adr.maxLines). An `accepted` body is IMMUTABLE: a correction enters as an
     erratum at the top, append-only, with the date. Superseding requires the successor to exist
     and `superseded_by` to point at it. Every ADR has a line in INDEX.md in the same commit. -->

## Context

<!-- What forces the decision. Measured claims carry the command beside them. -->

## Decision

<!-- One paragraph, imperative. What is allowed, what is not. -->

## Consequences

**What this forces:**
-

**What this costs:**
-

**Where this is verified:**
- <the test, the type, the check — or "nothing verifies this, and that is a known gap", said out loud>

## Alternatives refused

- <alternative> — <why it lost>
