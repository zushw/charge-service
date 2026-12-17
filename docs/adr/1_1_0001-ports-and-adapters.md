---
id: 1_1_0001
status: accepted
date: 2026-12-17
bounded_context: shared
context_stage: 1.1
supersedes:
superseded_by:
---

# 1.1.0001 — Charge rules do not depend on the database, the queue or the provider

## Context

The guarantee this system makes has to be testable with no infrastructure running, and the service
talks to a database, a broker and an external provider.

## Decision

The code is layered as ports and adapters: `domain` and `application` import no framework and no
adapter; adapters depend inwards.

## Consequences

**What this forces:**
- persistence and messaging sit behind interfaces declared in the application layer

**What this costs:**
- more files, and mapping between persisted and domain objects

**Where this is verified:**
- `ArchitectureTest`

## Alternatives refused

- controller, service and repository folders — the rules would be testable only with Spring and the database
