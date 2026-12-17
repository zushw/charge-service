# State — updated on 2026-12-17

<!-- Checked against origin/<release> and GitHub. Injected into every session by the session-start
     hook, so keep it to one screen: the constraint that matters is the rule below — state is
     replaced. If it grows while the work advances, it has stopped being read. -->

> **Rule of this file: state is REPLACED, never appended** — there is no "before, on…" here. What
> happened lives in the `git log`. A date older than the last merge on the release branch fails
> `node tools/docs-check.mjs` (check `board-fresh`).

## In flight

Stage 1.4 (unreliable provider and consumer), Tier M, on branch `feat/provider`: implemented, pushed with its pull request into `develop` open and not merged. Plan: [`../stages/1.4-provider/technical.md`](../stages/1.4-provider/technical.md).

Merged into develop on 2026-12-17 (d4a974d): Stage 1.3, the outbox (zushw/charge-service#3). Nothing is deployed.

## Deploy obligations

<!-- Pointer only: the list is docs/dev/deploy-required.md. Say here how many are pending and which
     ones are decisions of the human rather than steps of the deploy. -->

None pending — see `deploy-required.md`.

## Waiting for a human decision

<!-- One line per decision, each with the question and the consequence of each answer. A decision
     that the code already answers does not belong here: measure it. -->

None.

## Uncorrected findings

The findings of Stages 1.2 to 1.4 are in the Post-execution section of their plans.

## Pointers

- the roadmap: `../roadmap.md`
- the lessons: `lessons-learned.md`
- what must not be forgotten at deploy: `deploy-required.md`
