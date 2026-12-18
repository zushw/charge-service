---
status: active
updated_at: 2026-12-17
---

# Processing

| Id | Rule | Status | Source / evidence | Test that proves it |
|---|---|---|---|---|
| BR-PRC-1 | The provider takes the money of a charge at most once, under redelivery, lost answers and crashes. | LIVE | `ProcessCharge.java` | worker `ChargeProcessingIT`, `ProcessingCrashIT` |
| BR-PRC-2 | A final status never changes. | LIVE | `JdbcCharges.java` | int `JdbcChargesIT` |
| BR-PRC-3 | Only an approval or a decline is an answer; anything else is tried again. | LIVE | `HttpPaymentProvider.java` | contract `HttpPaymentProviderTest` |
| BR-PRC-4 | A charge that cannot be processed is logged and never skipped. | LIVE | `ChargeCreatedListener.java`, `RetryConfiguration.java` | worker `ChargeProcessingIT`, `RetryConfigurationTest` |
| BR-PRC-5 | A charge failing on its own is retried with growing waits for about an hour, delaying no other. | LIVE | `RetryConfiguration.java` | worker `RetriesIT` |
| BR-PRC-6 | A charge given up on stays `PROCESSING`, is listed, and is replayed only on an operator's request. | LIVE | `ChargeCreatedListener.java`, `Replays.java` | worker `RetriesIT` |
| BR-PRC-7 | While the provider is down no attempt is spent and no new charge is parked. | LIVE | `GuardedPaymentProvider.java`, `RetryConfiguration.java` | worker `OutageIT` |
| BR-PRC-8 | An unfinished charge untouched for 30 minutes and not parked is announced again. | LIVE | `RequeueStuck.java` | worker `RetriesIT`, int `ParkedAndStuckIT` |
| BR-PRC-10 | A message held up only by the provider being unavailable is given up on after an hour, and its charge is parked. | LIVE | `ProcessCharge.java`, `RetryConfiguration.java` | unit `ProcessChargeTest`, worker `GiveUpIT` |
| BR-PRC-11 | A refusal of the request (4xx, but 408 and 429) is an answer: the provider stays up and the charge spends an attempt. | LIVE | `GuardedPaymentProvider.java` | unit `GuardedPaymentProviderTest` |
| BR-PRC-9 | Only the operator key lists and replays; it reads no client route. | LIVE | `ApiKeyFilter.java`, `KeyKindInterceptor.java` | authz `OperatorApiIT` |

Scoreboard of this file: 11 rules.
