# Stage 1.10 — audit (2026-12-22)

The 20 items of the audit, then the clean-context review. No Java file and no `pom.xml` changed
(`git diff develop...HEAD -- '*.java' '*pom.xml'` is empty), so the Maven suite was not run here; CI
runs it on the pull request.

| Criterion | How it was exercised | What pins it |
|---|---|---|
| A · format and validate | run with Terraform 1.17.3 | CI job `terraform checks` |
| B · closed machine, narrow role | `terraform test`, each case seen failing on a change made on purpose | `tests/*.tftest.hcl`, `check.sh` |
| C · the containers work, loopback only | compose in the Docker of WSL from empty volumes: 41 charges, 40 `SUCCEEDED`, 1 `FAILED` | the port: `check.sh`; that it starts: nothing automated |
| D · the start scripts | rendered and `sh -n`, both | `check.sh` |
| E · CI runs the checks | **not run yet**: the job runs for the first time on the pull request | — |
| F · prices sourced | read from AWS pages and price files on 2026-12-22 | nothing automated |
| G · nothing says deployed | read; `node tools/docs-check.mjs` | nothing automated |

| # | Item | Answer |
|---|---|---|
| 1 | acceptance criteria | the table above |
| 2 | edge cases | empty registry, missing secret and failed download are retried by the unit; not exercised: none of it ran on a machine |
| 3 | failure paths | the start script stops on the first error and runs again in a minute; the reason is in the journal |
| 4 | isolation boundary | N/A: no query changes |
| 5 | authorization | service unchanged; no inbound rule; the role's actions and resources are asserted whole |
| 6 | throttle | N/A while nothing is public; item 4 of `deploy-required.md` |
| 7 | contracts | no route, payload or event changes |
| 8 | money | not touched |
| 9 | persistence | no write changed |
| 10 | rolling deploy | no migration; a machine made new loses its data, said in the instructions |
| 11 | personal data in logs | no code of the service changed |
| 12 | boot | the service started from the machine's compose file, x86 only |
| 13 | consistency | the Kafka variables are those of `deploy/k8s/kafka.yaml`; images from the existing Dockerfiles |
| 14 | regression | no Java change; Terraform 4 tests, 0 failures; hooks test 235 cases, 0 failures |
| 15 | hygiene | no debug output, state file or `.env` in the tree |
| 16 | mutation | open port, attached policy, wider actions, second group, metadata open, disk unencrypted: each made something fail |
| 17 | migration | none |
| 18 | asynchronous | N/A |
| 19 | secrets | none in the repository or in the Terraform state; `.tfvars` and state ignored by git |
| 20 | business rules | none changed; BR-CHG-7 is not proven on the one machine, said in the instructions |

## Clean-context review

No blocker. Five important, fixed: both tests stayed green with a wider role or a second security
group; the subnet could land in a zone without `t4g`; a failed download on the first start was never
retried; a plain apply would restart the machine without running a changed script. Nine minor, fixed:
São Paulo sources, the port and the scripts unchecked in CI, four wrong or incomplete instructions,
anonymous pulls while the registry is empty, a measured figure misquoted in the plan (noted there).
