---
tags: [MOC, root]
type: MOC
---

# charge-service — Map

> **Java 21, Spring Boot 4, PostgreSQL, Kafka** · two modules, `service/` and `provider/` · seven migrations
> (`ls service/src/main/resources/db/migration`).

How each area works today, hand-written from the code.

- [charges](charges/charges.md) — creating and reading a charge, once per idempotency key, and announcing and charging it
- [observability](observability/observability.md) — the numbers and traces of the service, and the dashboard
- [deploy](deploy/deploy.md) — the system on the local cluster, how its copies are counted, and the AWS description

## Conventions

- Ports and adapters (`ArchitectureTest` enforces the direction).
- Logs are one JSON object per line, ECS format (`StructuredLoggingIT`).
- No default for the database settings (`application.yaml`); the `local` profile holds the throwaway ones.

## Where docs already live

- `docs/guide/` — the system as a whole: architecture, technologies, diagrams, getting started
- `docs/dev/state.md` — what is in flight now
- `docs/business-rules/` — what has to be true, with status
- `docs/adr/INDEX.md` — the decisions that restrict future work
