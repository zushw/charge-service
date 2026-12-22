# Stage 1.10 — the AWS deploy, written and never applied     ·  Tier: M

## Why

The system runs on one computer and on a local cluster; nothing says how it would run in a cloud, or
what that would cost. When this Stage merges, the repository describes one AWS machine in Terraform,
checked without an account, with the monthly cost and the source of every price. The owner decided
not to host it: nothing is applied.

## State

| # | Task | Status | Commit |
|---|---|---|---|
| 1 | plan, roadmap row, state board | done | see the log |
| 2 | Terraform: base, network and closed firewall | done | see the log |
| 3 | Terraform: image registry and the machine's permissions | done | see the log |
| 4 | the containers the machine runs, tried on this computer | done | see the log |
| 5 | Terraform: the machine and what it does when it starts | done | see the log |
| 6 | CI checks the Terraform | done | see the log |
| 7 | instructions and the cost table | done | see the log |
| 8 | decision record and documents | done | see the log |
| 9 | audit | done | see the log |
| 10 | documentation closing | done | see the log |

**Decisions closed after approval:** —
**`[deviation]` / `[finding]` accumulated:** —
**Waiting on the human:** the merge of the pull request into develop.

## Problem

There is no description of a cloud deploy and no cost estimate. A public API would also need a usage
limit, which the service does not have.

## Locked decisions

From the owner, 2026-12-22:

- The system is not hosted. No `apply`, no account, no credential.
- AWS, one machine running everything in containers, region `us-east-1` (N. Virginia).
- Terraform 1.17.3 and the AWS provider 6.75.0 are downloaded to a folder outside the project.

Proposed, and locked by the approval of this plan:

- One `t4g` machine (ARM), `t4g.small` (2 GB) by default, the size a variable; Amazon Linux 2023.
- Its own network: one public subnet. **No inbound rule at all.** The API is reached through the
  AWS session tunnel (Systems Manager port forwarding), so nothing is published to the internet.
- The two images go to a private registry (ECR) that Terraform creates.
- The database password and the operator key are created by hand in Parameter Store before the
  first `apply`; Terraform only lets the machine read them, so no secret enters its state.
- The `local` profile stays off: its client key is public. A client is added by hand, documented.
- PostgreSQL and Kafka keep their data on the machine's encrypted disk. No backup.
- No Prometheus, Tempo or Grafana on the machine.
- Terraform state is a local file, ignored by git; `.terraform.lock.hcl` is versioned.
- The checks are `fmt`, `validate` and `terraform test` with a simulated AWS provider
  (`mock_provider`), which needs no account. A real `terraform plan` is not run.

## Out of scope (explicit)

- `terraform apply`, a real `plan`, an account, pushing images to a registry.
- A public address for the API, TLS, a domain, rate limiting, a route to create client keys.
- Managed database or Kafka, more than one machine, autoscaling, backups, monitoring, a budget alarm.
- Oracle or any other provider; changes to Java code.

## Acceptance criteria

- [x] A · `terraform fmt -check` and `terraform validate` pass — tasks 2, 3, 5
- [x] B · simulated tests show: no inbound rule, metadata service v2 only, encrypted disk, the role
  reads only the two parameters and pulls only the two repositories; each case seen red first —
  tasks 2, 3, 5
- [x] C · the machine's `compose.yaml` starts on this computer, a charge sent to it ends
  `SUCCEEDED`, and it listens on `127.0.0.1` only — task 4
- [x] D · the start script renders with `terraform console` and passes `sh -n` — task 5
- E (open until the pull request: the CI job has never run) · CI runs the format check, `validate` and the tests — task 6
- [x] F · every price in the cost table has a URL and the date it was read; a price not confirmed on
  an AWS source says so — task 7
- [x] G · `node tools/docs-check.mjs` green, and no document says the system was deployed — task 8

What this Stage cannot prove: that `apply` works, that the start script works on Amazon Linux, that
the images build and run on ARM.

## Audit pre-flight

| Item | Answer |
|---|---|
| Isolation boundary | N/A: no query changes |
| Authorization | the service is unchanged; on the machine no port accepts the internet, and reaching it needs AWS credentials of the owner's account |
| Contract | N/A: no route, payload or event changes |
| Persistence | no migration; Flyway runs at start as today; data lives and dies with the machine's disk |
| Throttle | N/A: nothing is public. Publishing it later requires a usage limit first; recorded in `deploy-required.md` |

No Java file changes. BR-CHG-7 (several copies, one lost, nothing lost or paid twice) cites
`deploy/run-load.sh` and `deploy/check-run.sh`, which are not touched; it is proven on the cluster,
not on this one machine, and the instructions say so.

## Tasks

| # | What it does | Files | How to verify |
|---|---|---|---|
| 1 | plan, roadmap row, state board | this file, `docs/roadmap/step-1.md`, `docs/dev/state.md` | `node tools/docs-check.mjs` |
| 2 | provider and versions, variables, network, closed firewall | `deploy/aws/` (`versions.tf`, `variables.tf`, `network.tf`, `tests/`, lock file), `.gitignore` | test red then green; `validate` |
| 3 | two repositories, the role and its policy | `deploy/aws/registry.tf`, `permissions.tf`, a test | test red then green; `validate` |
| 4 | PostgreSQL, Kafka, provider and service as containers | `deploy/aws/compose.yaml`, `.env.example` of that folder | run it in the Docker of WSL; send a charge |
| 5 | the machine, its disk, the start script, outputs | `deploy/aws/machine.tf`, `boot.sh.tftpl`, `outputs.tf`, a test | test red then green; `sh -n` |
| 6 | a CI job with no credential | `.github/workflows/ci.yml` | the run of the pull request |
| 7 | how to apply, reach and destroy it; the monthly cost | `deploy/aws/README.md` | every row opened at its source |
| 8 | decision record and documents | `docs/adr/`, `deploy-required.md`, `vault/deploy`, `docs/guide`, `README.md`, `state.md` | `node tools/docs-check.mjs` |

## Docs to touch

`deploy/aws/README.md`, ADR 1.10.0001 and `INDEX.md`, `docs/dev/deploy-required.md`,
`vault/deploy`, `docs/guide/technologies.md` and `architecture.md`, `README.md`, `docs/overview.md`,
`docs/roadmap/step-1.md`, `docs/dev/state.md`.

## Risks and points of attention

- A description never applied can be wrong in ways `validate` does not see → the simulated tests, the
  containers tried here, and a plain statement of what was not proven.
- 2 GB can be tight: about 800 MB was measured for the four programs (`deploy/README.md`) → memory
  limits per container; `t4g.medium` is one variable away and is in the cost table.
- The images were only ever built for x86 → the instructions build them for ARM, marked untried.
- Prices change → each row carries its date.

## Post-execution

- `[decision]` The role writes out the session actions instead of using
  `AmazonSSMManagedInstanceCore`, which lets the machine read every parameter of the account.
- `[decision]` Held to standard CPU credits, so that a busy `t4g` is not billed beyond its price; a
  newer system image does not replace the machine by itself, which would erase its data.
- `[finding]` Audit, clean-context pass: no blocker, 5 important and 9 minor. Fixed: tests green
  with a wider role or a second security group; a subnet possibly in a zone without `t4g`; a failed
  download on first start never retried; a plain apply restarting the machine without running a new
  script; missing São Paulo sources; the published port and the scripts unchecked in CI; wrong or
  incomplete commands in the instructions. Left: none.
- `[finding]` The risk above says about 800 MB was measured; `deploy/README.md` adds up to 699 MiB.
- `[deviation]` `deploy/aws/check.sh`, a file the plan did not list.
- `[deviation]` A one-shot container gives Kafka its volume: without it the broker restarted for ever.
- `[deviation]` The figure used against the managed services: Fargate ARM 1 processor and 2 GB,
  28.84 a month, plus the load balancer, 16.43 (N. Virginia, read 2026-12-22 on
  <https://aws.amazon.com/fargate/pricing/> and <https://aws.amazon.com/elasticloadbalancing/pricing/>).
