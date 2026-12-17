---
tags: [area]
last_verified_commit: a7769bd
---

# Charges

`POST /v1/charges` and `GET /v1/charges/{id}`, both behind the client's API key (`ApiKeyFilter`).

Creation (`ChargeService.create`):

1. Looks for a charge with the client and `Idempotency-Key`. Found: the same answer, or 422 when the
   request differs (compared by a fingerprint of the values).
2. Otherwise, in one transaction: takes an advisory lock on client and key (taken already: 409),
   looks again and inserts. The unique constraint on `charge` is the last defence.

A crash before the commit stores nothing and frees the lock; a crash after it is answered by step 1.

Every charge is `PENDING`: nothing processes it yet.
