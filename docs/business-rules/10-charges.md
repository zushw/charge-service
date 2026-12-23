---
status: active
updated_at: 2026-12-21
---

# Charges

| Id | Rule | Status | Source / evidence | Test that proves it |
|---|---|---|---|---|
| BR-CHG-1 | An amount is above zero and has no more decimal places than its currency. | LIVE | `Money.java` | unit `MoneyTest` |
| BR-CHG-2 | A client's idempotency key creates at most one charge, also under concurrent requests. | LIVE | `ChargeService.java`, `V2__create_charge.sql` | conc `ConcurrentRequestsIT` |
| BR-CHG-3 | A repeated request gets the answer of the first one; the same key with other values is refused. | LIVE | `ChargeService.java` | unit `ChargeServiceTest`, contract `ChargeApiIT` |
| BR-CHG-4 | A client never reads another client's charge, nor learns that it exists. | LIVE | `JdbcCharges.java` | tenant `ChargeApiIT`, `JdbcChargesIT` |
| BR-CHG-5 | Without a valid API key only the health checks and the metrics answer and, when switched on (off by default), the route contract and its screen. | LIVE | `ApiKeyFilter.java`, ADR 1.9.0001 | authz `ApiKeyFilterIT`, `ApiDocsIT`, `ApiDocsOffIT` |
| BR-CHG-6 | Under 50 requests a second, about half of them creations, with repeated keys and reads mixed in, no charge is lost, left without an event or created twice; a repeated key returns the first charge. | LIVE | `ChargeService.java`, `V2__create_charge.sql`, `V3__create_outbox.sql` | load `load/charges.js` and `load/check.sql`, run by hand (`docs/load/results.md`) |
| BR-CHG-7 | With several copies of the service running, and one lost at any moment, no charge is lost, left without an event, created twice or paid twice. | LIVE | `JdbcOutbox.java`, `JdbcCharges.java` (the outbox and the stuck-charge sweep take rows with `for update skip locked`), one reader per partition, `ProcessCharge.java` (asks the provider before it charges) | load on the cluster, `deploy/run-load.sh` and `deploy/check-run.sh` (the database against what the provider recorded), run by hand (`docs/load/results.md`) |
| BR-CHG-8 | While the database cannot be used, a caller is told to try again (503 with `Retry-After`), and no error answer shows internal detail. | LIVE | `DatabaseAway.java`, `ProblemHandler.java`, `ApiKeyFilter.java` | int `DatabaseAwayIT` |

Scoreboard of this file: 8 rules.
