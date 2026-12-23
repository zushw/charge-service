# Stage plans

One folder per Stage of Tier M or L: `docs/stages/<N.M>-<slug>/technical.md`, from
`templates/stage-technical.md`; Tier L adds `concept.md`. Tier S has no folder — the issue body is
the plan.

The `## State` section is the **only** one that changes after approval, and it changes at the end
of **each task**. The gate `roadmap-vs-plan` compares this table with the Stage's status row in the
roadmap, in both directions, and the gate `cited-commit` refuses a "this commit" that never became a
hash.

A closed Stage's plan is a **record**: it told the truth when it was written and is not rewritten.
What gets updated afterwards is the roadmap and `docs/dev/state.md`.
