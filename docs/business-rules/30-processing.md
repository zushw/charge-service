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
| BR-PRC-4 | A charge that cannot be processed is logged and never skipped. | LIVE | `ChargeCreatedListener.java`, `MessagingConfiguration.java` | worker `ChargeProcessingIT`, `MessagingConfigurationTest` |

Scoreboard of this file: 4 rules.
