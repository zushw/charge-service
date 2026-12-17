---
status: active
updated_at: 2026-12-17
---

# Charges

| Id | Rule | Status | Source / evidence | Test that proves it |
|---|---|---|---|---|
| BR-CHG-1 | An amount is above zero and has no more decimal places than its currency. | LIVE | `Money.java` | unit `MoneyTest` |
| BR-CHG-2 | A client's idempotency key creates at most one charge, also under concurrent requests. | LIVE | `ChargeService.java`, `V2__create_charge.sql` | conc `ConcurrentRequestsIT` |
| BR-CHG-3 | A repeated request gets the answer of the first one; the same key with other values is refused. | LIVE | `ChargeService.java` | unit `ChargeServiceTest`, contract `ChargeApiIT` |
| BR-CHG-4 | A client never reads another client's charge, nor learns that it exists. | LIVE | `JdbcCharges.java` | tenant `ChargeApiIT`, `JdbcChargesIT` |
| BR-CHG-5 | Nothing but the health check answers without a valid API key. | LIVE | `ApiKeyFilter.java` | authz `ApiKeyFilterIT` |

Scoreboard of this file: 5 rules.
