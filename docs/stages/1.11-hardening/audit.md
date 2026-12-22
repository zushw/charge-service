# Stage 1.11 — audit (2026-12-21)

The 20 items of the audit, then the clean-context review. Suite after the fixes:
`./mvnw -B clean verify`, 0 failures; `promtool test rules alerts.test.yml`, success.

| # | Item | Answer |
|---|---|---|
| 1 | acceptance criteria | A, B, C, D, E, F, G: the tests named in BR-CHG-8, BR-OBS-3, BR-OBS-4, `ApiDocsIT`, `FakeProviderTest`. H, I: the cluster run of `docs/load/results.md`; `id` in the pod showed user 10001. J: the command packaged and ran on an empty Maven cache for this project. K: read; `test-baseline.json` regenerated |
| 2 | edge cases | database lost before and during a write, never-reached Kafka, hung read, repeated charge drawing an error: tested. A database that hangs: not tried |
| 3 | failure paths | every unexpected error answers problem+json and is logged |
| 4 | isolation boundary | no new query by client; BR-CHG-4 untouched |
| 5 | authorization | no new route in the service; the provider's `GET /payments` is local by default, as its other route |
| 6 | throttle | none added, none before; declared out of scope |
| 7 | contracts | 503 added to every operation; 500 and 503 are problem+json |
| 8 | money | not touched |
| 9 | persistence | two read-only counts in the background; no write changed |
| 10 | rolling deploy | no migration |
| 11 | personal data in logs | no new field logged |
| 12 | boot | the application started in the integration tests and on the cluster |
| 13 | consistency | schedules and gauges as the existing ones |
| 14 | regression | no failure against the baseline; one intermittent failure recorded as a finding |
| 15 | hygiene | no debug output or temporary file in the tree |
| 16 | mutation | the schedule annotation removed: `ScheduledReadingsIT` failed; new cases were seen failing first. `check-run.sh` has no automatic test |
| 17 | migration | none |
| 18 | asynchronous | a failed background read shows NaN and is logged at debug |
| 19 | secrets | none added |
| 20 | business rules | BR-CHG-6 wording corrected, BR-CHG-7 evidence extended, three rules born |

## Clean-context review

No blocker. Fixed: 503 for a connection lost mid-write; provider-down alert while the circuit
retries; Kafka away unnoticed; stale database numbers; unpinned schedules; a run check that passed
without its database check; uncounted repeats; the 50 requests a second written as creations;
outdated notes; a checksum that did not stop the apply; a log line per request with a stack trace.
Left as findings: totals only in the run check, unrestricted PostgreSQL, Kafka and load generator.
