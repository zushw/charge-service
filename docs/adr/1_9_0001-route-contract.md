---
id: 1_9_0001
status: accepted
date: 2026-12-21
bounded_context: shared
context_stage: 1.9
supersedes:
superseded_by:
---

# 1.9.0001 — The route contract is generated from the code, and served only when switched on

## Context

The routes were described only in prose. The owner asked for a contract of the Swagger kind and, on
2026-12-21, chose one generated from the code over one written by hand.

## Decision

springdoc 3.2.0 generates the OpenAPI document and serves Swagger UI. Both are off by default and on
under the `local` profile. `ApiKeyFilter` opens their paths only while they are on, each matched
exactly. The Kafka message has no generator here; its contract is written by hand.

## Consequences

**What this forces:**
- the springdoc line follows the Spring Boot line: 3.2.x for 4.1, 3.3.x for 4.2
  (<https://github.com/springdoc/springdoc-openapi/releases>)
- a new file loaded by the screen needs its path added to the filter

**What this costs:**
- one more dependency in the image
- the cluster runs the `local` profile, so the screen is on there

## Alternatives refused

- an OpenAPI file written by hand — no dependency and no open path, but nothing fails when a route or a
  field changes and the file does not
- opening everything under `/swagger-ui/` — the filter compares the path as sent, so a prefix can be
  walked out of with `..`
