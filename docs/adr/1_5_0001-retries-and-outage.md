---
id: 1_5_0001
status: accepted
date: 2026-12-17
bounded_context: shared
context_stage: 1.5
supersedes:
superseded_by:
---

# 1.5.0001 — A failing charge waits on retry topics; a failing provider spends no attempt

## Context

A charge can fail alone, or because the provider is down and every charge fails. Retrying both the
same way either blocks the good ones or gives up on all of them.

## Decision

A charge that fails alone moves through one Kafka retry topic per wait and ends on the dead letter
topic, recorded in `parked_charge`. When at least 5 of the last 10 calls fail, the provider is taken
as down (Resilience4j `circuitbreaker`): the message is redelivered where it is, without end, and
spends no attempt. A search announces again any unfinished charge that nothing has moved.

## Consequences

**What this forces:**
- every step of processing stays safe to repeat: one charge can be in more than one retry chain

**What this costs:**
- seven more topics; the outage count belongs to one instance

**Where this is verified:**
- `RetriesIT`, `OutageIT`, `GuardedPaymentProviderTest`

## Alternatives refused

- retrying in place — one bad charge holds its partition for an hour
- counting outage time as attempts — a long outage parks everything
- replaying straight from the dead letter topic — Kafka cannot list or remove one message
