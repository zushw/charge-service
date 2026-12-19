# State — updated on 2026-12-17

<!-- Checked against origin/<release> and GitHub. Injected into every session by the session-start
     hook, so keep it to one screen: the constraint that matters is the rule below — state is
     replaced. If it grows while the work advances, it has stopped being read. -->

> **Rule of this file: state is REPLACED, never appended** — there is no "before, on…" here. What
> happened lives in the `git log`. A date older than the last merge on the release branch fails
> `node tools/docs-check.mjs` (check `board-fresh`).

## In flight

Stage 1.6 (metrics, traces and a dashboard), Tier M, on branch `feat/observability`: implemented and checked, not pushed; waiting for the owner to approve the push. Plan: [`../stages/1.6-observability/technical.md`](../stages/1.6-observability/technical.md).

Merged into develop on 2026-12-18: Stage 1.5, retries, dead letters and replay (zushw/charge-service#5).

Merged into develop on 2026-12-17 (97739af): Stage 1.4, the unreliable provider and its consumer (zushw/charge-service#4). Nothing is deployed.

## Deploy obligations

<!-- Pointer only: the list is docs/dev/deploy-required.md. Say here how many are pending and which
     ones are decisions of the human rather than steps of the deploy. -->

None pending — see `deploy-required.md`.

## Waiting for a human decision

<!-- One line per decision, each with the question and the consequence of each answer. A decision
     that the code already answers does not belong here: measure it. -->

None.

## Uncorrected findings

The findings of Stages 1.2 to 1.5 are in the Post-execution section of their plans.

## Pointers

- the roadmap: `../roadmap.md`
- the lessons: `lessons-learned.md`
- what must not be forgotten at deploy: `deploy-required.md`
