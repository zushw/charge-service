# Stage 1.2 — charges API     ·  Tier: M

## Why

The service starts and migrates, but nothing can ask it for a charge. When this Stage merges, a
client creates and reads its own charges, and repeating a creation request creates nothing new.

## State

| # | Task | Status | Commit |
|---|---|---|---|
| 1 | money and charge in the domain | done | f31571f |
| 2 | charge table and repository | done | c294269 |
| 3 | create and read use cases, with idempotency | done | f52e56d |
| 4 | API key per client | done | e3cd53e |
| 5 | HTTP routes and error bodies | done | b8a24e0 |
| 6 | concurrent requests with one idempotency key | done | 92673c6 |
| 7 | named start failure, local client, README | done | 070ee7c |
| 8 | audit and documentation closing | done | — |

**Decisions closed after approval:** —
**`[deviation]` / `[finding]` accumulated:** see Post-execution.
**Waiting on the human:** permission to push and open the pull request.

## Problem

There is no way to create or read a charge, and no rule for a request that arrives twice.

## Locked decisions

- Create and read, one API key per client, idempotency key on creation. Owner, 2026-12-17.
- Same key with a different body is refused with 422; same key while the first request is still
  running answers 409. Owner, 2026-12-17, after the IETF draft
  <https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/>.
- Money is decimal, 4 places, with the currency stored. Owner, 2026-12-17.

Proposed here, locked by the approval of this plan:

- `POST /v1/charges` and `GET /v1/charges/{id}`.
- `Authorization: Bearer <key>`; only the SHA-256 of a key is stored (`V1__create_api_client.sql`).
- Request: `amount` (decimal as a JSON string), `currency` (ISO 4217), `description` (optional, up to
  200 characters). Amount above zero, with no more places than the currency has.
- Answer: `id`, `status`, `amount`, `currency`, `description`, `createdAt`; creation returns 201
  and `Location`. The only status in this Stage is `PENDING`.
- `Idempotency-Key` is required on creation, 1 to 255 characters, scoped to the client.
- A repeated request returns the original 201 answer, as Stripe replays the first response
  (<https://docs.stripe.com/api/idempotent_requests>). Unlike Stripe, which may drop a key after 24
  hours, a key here never expires: it lives on the charge row.
- A request refused by validation does not consume its key.
- A missing key header, a malformed body, an amount sent as a JSON number or an invalid value
  answers 400; 422 is kept for a key reused with a different body.
- Bodies are compared by value, not by text: `10.5` and `10.50` are the same request. The answer
  writes the amount with the places of its currency.
- `charge` holds: id, client id, amount `numeric(19,4)`, currency, description, status, idempotency
  key, request fingerprint, creation time.
- Errors are `application/problem+json` (RFC 9457).
- Another client's charge answers 404, the same as one that does not exist.
- The key check is a servlet filter and persistence uses `JdbcClient`: no new dependency.
- "Still running" is detected with a PostgreSQL advisory lock held by the creating transaction.

## Out of scope (explicit)

- Events and Kafka (1.3), the provider and status changes (1.4).
- Creating or revoking clients through the API: the local profile seeds one.
- Listing charges, rate limiting.
- Consumer contract tests: they start at the provider boundary (1.4).

## Acceptance criteria

- [x] An amount of zero, negative, or with too many places for its currency is refused — task 1
- [x] A created charge is read back with the same amount and currency — tasks 2, 5
- [x] Repeating a creation returns the same charge and leaves one row — tasks 3, 5
- [x] The same key with a different body answers 422 — tasks 3, 5
- [x] No valid API key answers 401; another client's charge answers 404 — tasks 4, 5
- [x] Concurrent requests with one key leave one row; the others get 201 or 409 — task 6
- [x] A missing database variable stops the start with a message naming it — task 7

## Audit pre-flight

| Item | Answer |
|---|---|
| Isolation boundary | every charge query is scoped by the API client |
| Authorization | every `/v1` route needs a client key; only health is public |
| Contract | first public routes; no consumer yet |
| Persistence | V2 creates `charge`, unique on (client, idempotency key); no deploy, so no `down` |
| Throttle | no rate limit; a request without a key costs one indexed lookup at most |

## Tasks

Paths are under `service/src/`; the package is `io.github.zushw.charge`.

| # | What it does | Files | How to verify |
|---|---|---|---|
| 1 | `Money` and `Charge` with their rules | `domain/`, `MoneyTest` | unit tests |
| 2 | V2 migration, repository port and JDBC adapter | `db/migration/`, `application/`, `adapter/persistence/` | integration test on PostgreSQL |
| 3 | create and read, replay and body mismatch | `application/`, its unit test | unit tests |
| 4 | key lookup and filter | `application/`, `adapter/persistence/`, `adapter/web/` | integration test |
| 5 | controller and problem bodies | `adapter/web/`, its integration test | integration test over HTTP |
| 6 | advisory lock and the 409 | `application/`, `adapter/persistence/`, a concurrency test | integration test |
| 7 | start check, local seed, how to call it | configuration, `db/local/`, `README.md` | start without the variable; `curl` against `compose` |
| 8 | closes the documents | `docs/`, `vault/` | `node tools/docs-check.mjs` |

Each task also ends with `./mvnw -B verify`.

## Docs to touch

Business rules for idempotency and money, the vault map, README, the state board, the roadmap.

## Risks and points of attention

- A lock that does not cover the insert lets two charges through → the unique constraint is the
  last defence, and task 6 proves both.
- `ApplicationStartIT` lists the applied migrations → task 2 updates it.

## Post-execution

- `[decision]` a finished request is replayed without the lock, so two retries of it never get 409.
- `[deviation]` the audit found that half a surrogate pair was accepted in a description; fixed in
  a7769bd. The unit tests ran after that fix; the integration tests last ran at 070ee7c.
- `[deviation]` the audit ran in this session only; no clean-context review.
- `[finding]` the service was not exercised over a real port with the `local` profile: port 5433 was
  taken by another container and then Docker stopped answering. The local seed is unproven.
- `[finding]` an unexpected error (the database down) answers 500 in Spring's format, not problem+json
  → Stage 1.6.
- `[finding]` the request body has no size limit → Stage 1.6.
- `[finding]` `test-baseline.json` still lists the cases of Stage 1.1 → next run with Docker.
- `[finding]` a replay rebuilds the answer from the row: once 1.4 changes status, it must still answer
  `PENDING`, as the first answer did → Stage 1.4.
