# Stage 1.1 — foundation     ·  Tier: M

## Why

The repository has no code. This Stage gives every later one a service that starts against a real
database, a test suite that runs in CI and logs a machine can read.

## State

| # | Task | Status | Commit |
|---|---|---|---|
| 1 | harness installed | done | 6445194 |
| 2 | skeleton, migration, JSON logs, architecture test | done | 2ff8798 |
| 3 | CI | done | f5d5495 |
| 4 | documentation closing | done | — |

**Decisions closed after approval:** ports and adapters (owner, 2026-12-17).
**`[deviation]` / `[finding]` accumulated:** —
**Waiting on the human:** —

## Problem

Nothing runs yet.

## Locked decisions

- Java 21, Maven, one repository with one module per program. Owner, 2026-12-17.
- Spring Boot 4.1.3: current line with patch releases, preferred over 4.2.0, its first release.
- Ports and adapters (ADR 1.1.0001). Owner, 2026-12-17.
- The harness comes from its branch `fix/java-gates`, not yet merged there.

## Out of scope (explicit)

- Charge endpoints, Kafka, the fake provider, metrics and tracing: Stages 1.2 to 1.6.

## Acceptance criteria

- [x] The service starts on an empty database and applies the migrations — task 2
- [x] A missing database variable stops the start — task 2
- [x] Each log line is one JSON object with the service name — task 2
- [x] An adapter import inside the domain fails the build — task 2
- [ ] CI runs the whole suite on every pull request — task 3

## Audit pre-flight

| Item | Answer |
|---|---|
| Isolation boundary | the API client; nothing reads client data yet |
| Authorization | N/A: the only route is the health check, public |
| Contract | N/A: no consumer exists |
| Persistence | V1 creates `api_client`; no deploy, so no `down` |
| Throttle | N/A |

## Tasks

| # | What it does | Files | How to verify |
|---|---|---|---|
| 1 | installs the harness | `.claude/`, `tools/`, `docs/` | `node tools/docs-check.mjs`, `node tools/hooks-test.mjs` |
| 2 | service skeleton | `service/`, `pom.xml`, `compose.yaml` | `./mvnw verify` |
| 3 | CI | `.github/workflows/ci.yml` | the same command; runs on GitHub after the push |
| 4 | closes the documents | `README.md`, `vault/` | `node tools/docs-check.mjs` |

## Docs to touch

README, the vault map, the state board.

## Risks and points of attention

- Spring Boot 4 renamed starters and moved test classes: the build is the check.

## Post-execution

- `[decision]` the module tests were written with the wiring they test; the proof that they can fail
  is by breaking the source afterwards.
- `[finding]` a missing `DB_URL` stops the start with `'url' must start with "jdbc"`, which does not name the variable → Stage 1.2.
- `[finding]` the CI criterion is open until the first push.
- `[deviation]` the audit ran in this session only; no clean-context review.
