# State — updated on 2026-12-23

<!-- Checked against origin/<release> and GitHub. Injected into every session by the session-start
     hook, so keep it to one screen: the constraint that matters is the rule below — state is
     replaced. If it grows while the work advances, it has stopped being read. -->

> **Rule of this file: state is REPLACED, never appended** — there is no "before, on…" here. What
> happened lives in the `git log`. A date older than the last merge on the release branch fails
> `node tools/docs-check.mjs` (check `board-fresh`).

## In flight

Merged into develop on 2026-12-22 (254f6fe): Stage 1.10, the deploy to AWS written in Terraform and never applied (zushw/charge-service#11); audited. Its plan: [`../stages/1.10-aws/technical.md`](../stages/1.10-aws/technical.md).

Merged into develop on 2026-12-22 (144dd73): Stage 1.11, failures are visible and the central claim is
measured on the provider (zushw/charge-service#10). Its audit: [`audit.md`](../stages/1.11-hardening/audit.md).

Merged into develop on 2026-12-21 (zushw/charge-service#9): Stage 1.9, the system can be understood and tried from the repository; audited the same day. Its plan: [`../stages/1.9-portfolio/technical.md`](../stages/1.9-portfolio/technical.md).

Merged into develop on 2026-12-21 (c09389b): Stage 1.8, the system on a local Kubernetes cluster (zushw/charge-service#8). Its audit: [`audit.md`](../stages/1.8-kubernetes/audit.md).

Merged into develop on 2026-12-22 (315031e): a shorter README that says how the project was built, sent
events moved to an archive after 7 days, and a controller with no declared key refused by default (zushw/charge-service#14).

Merged into develop on 2026-12-20 (0efdb2f): Stage 1.7, the load test (zushw/charge-service#7).

Merged into develop on 2026-12-19 (b02dd31): Stage 1.6, metrics, traces and a dashboard (zushw/charge-service#6).

Merged into develop on 2026-12-17 (97739af): Stage 1.4, the unreliable provider and its consumer (zushw/charge-service#4). Nothing is deployed.

Merged into develop on 2026-12-22 (ab92cb0): the current harness, with delegation by Stage and
the audit by criteria and risk (zushw/charge-service#13). No Java changed.

On `main` since 2026-12-22 (1dd6496): the first complete version, with everything listed above
(zushw/charge-service#16). The repository is public, and `main` and `develop` are protected.

## Deploy obligations

<!-- Pointer only: the list is docs/dev/deploy-required.md. Say here how many are pending and which
     ones are decisions of the human rather than steps of the deploy. -->

Four pending, three steps and one decision (a usage limit before any public address), all waiting for a
first `terraform apply` that is not planned — see `deploy-required.md`.

## Waiting for a human decision

<!-- One line per decision, each with the question and the consequence of each answer. A decision
     that the code already answers does not belong here: measure it. -->

None.

## Uncorrected findings

The findings of Stages 1.2 to 1.5 and 1.11 are in the Post-execution section of their plans.

## Pointers

- the roadmap: `../roadmap.md`
- the lessons: `lessons-learned.md`
- what must not be forgotten at deploy: `deploy-required.md`
