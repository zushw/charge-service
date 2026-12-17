# State — updated on 2026-12-17

<!-- Checked against origin/<release> and GitHub. Injected into every session by the session-start
     hook, so keep it to one screen: the constraint that matters is the rule below — state is
     replaced. If it grows while the work advances, it has stopped being read. -->

> **Rule of this file: state is REPLACED, never appended** — there is no "before, on…" here. What
> happened lives in the `git log`. A date older than the last merge on the release branch fails
> `node tools/docs-check.mjs` (check `board-fresh`).

## In flight

Stage 1.2 (charges API), Tier M, on branch `feat/charges-api`: the plan is approved and the tasks are in progress. Plan: [`../stages/1.2-charges-api/technical.md`](../stages/1.2-charges-api/technical.md).

Merged into develop on 2026-12-17 (afa8fa8): Stage 1.1, the foundation (zushw/charge-service#1). Nothing is deployed.

<!-- When something is in flight: the branch, the Stage, the tier, and what becomes true when it
     merges. When something merged since the last update: "Merged into <integration> on <date>
     (<hash>): <Stage> (<PR>)", one paragraph, and what it did NOT change in production. -->

## Deploy obligations

<!-- Pointer only: the list is docs/dev/deploy-required.md. Say here how many are pending and which
     ones are decisions of the human rather than steps of the deploy. -->

None pending — see `deploy-required.md`.

## Waiting for a human decision

<!-- One line per decision, each with the question and the consequence of each answer. A decision
     that the code already answers does not belong here: measure it. -->

None.

## Uncorrected findings

<!-- Each finding a Stage left behind, with where it will be treated (a `DEFECT` rule, a pending
     decision, an issue). "None" is an answer; the absence of this section is not. -->

None.

## Pointers

- the roadmap: `../roadmap.md`
- the lessons: `lessons-learned.md`
- what must not be forgotten at deploy: `deploy-required.md`
