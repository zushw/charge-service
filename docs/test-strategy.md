---
last_verified_commit: <hash>
---

# Test strategy — ideal coverage and possible coverage

**Measured on:** YYYY-MM-DD · **Reference commit:** `<hash>` · **Branch:** `<integration>`

This document answers a specific question: **which test coverage keeps a change in one thing from
breaking another in this repository?** It is not a request to "raise the percentage" — it is a
request for a regression net. The two are not the same, and much of this document exists to keep
them apart.

All numbers in §1 come from a real run of the suite, with the command beside each.

---

## Verdict

> <One paragraph. Where the code is a pure function there tends to be a real test; where the code
> is a **link** between modules — money crossing services, the tenant reaching the `where`, a JSON
> blob several consumers read — there tends to be none. That is exactly where "changed one thing,
> broke another" happens.>

---

## 1. Measured state

| Metric | Value |
|---|---|
| Suites | <n> (`node tools/test-baseline.mjs` — cite the file, not the number) |
| Cases | <n> (idem) |
| Time | ~<s> |
| Statements / branches / functions / lines | <the coverage run's output> |
| Files at 0% | <n of m> |

### Surface to cover

| Element | Count | Command |
|---|---|---|
| Entry points (controllers, handlers) | | |
| Services | | |
| Guards / middleware | | |
| Schedulers / workers | | |
| DTOs / schemas | | |

---

## 2. Risk zones — where a test pays for itself

| Zone | What lives there | The test that proves it |
|---|---|---|
| **A · Money** | formula, rounding, materialisation, reversal | `unit` on the formula + `int` on the chain |
| **B · Isolation boundary** | every query that must be scoped | `tenant` matrix + `fitness` |
| **C · Authorization** | who may call what | `authz` matrix + the fitness test pinning undeclared routes at zero |
| **D · Contracts** | routes, shapes, payloads the consuming apps read | `contract` |
| **E · Asynchronous work** | jobs, retries, idempotency | `worker` |
| **F · Periphery** | CRUD with no rule of its own | does not pay — smoke at most |

---

## 3. The vocabulary of test kinds

`unit` · `int` · `authz` · `tenant` · `contract` · `fitness` · `worker` · `conc` · `jsonb` — the
same words the business rules use in their *Test* column. Say which kinds are **possible today**
and which depend on a database or a service the suite does not have.

---

## 4. Waves

<!-- The order in which coverage is built, by zone, with what each wave unblocks. -->
