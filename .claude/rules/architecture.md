---
paths:
  - "src/**"
  - "lib/**"
  - "app/**"
  - "packages/**"
---

# Where a piece of code goes, and what it may import

Loads when the session touches source. **It applies only if this project declared layers** in
`architecture.layers` of `tools/harness.config.json`; with that empty, the project chose to have no
layering and this rule is silent — which is a legitimate choice for a script, a command-line tool or
a service small enough that four folders would cost more than they return.

## The rule, in one sentence

**Dependencies point inward.** The centre knows nothing about the outside; the outside knows the
centre. Everything else in this file follows from that one sentence.

## The layers, from the inside out

| Layer | What lives there | What it may import |
|---|---|---|
| **domain** | the rules of the business as plain types and functions: what a thing is, what makes it valid, what it may do | **nothing** — no framework, no database, no HTTP, not even a date library if the rule does not need one |
| **application** | the use cases: one operation of the system, start to finish, expressed as a sequence of domain calls and **port** calls | domain, and its own ports |
| **ports** | the *interfaces* the application needs the world to satisfy — "something that stores an order", "something that sends a message" — named for what the application wants, never for the technology | domain |
| **adapters** | the implementations: the database repository, the HTTP controller, the queue consumer, the mail client. Each one satisfies a port, or drives the application | domain, application, ports |
| **infrastructure** | wiring and configuration: the composition root that builds the adapters and hands them to the application, environment reading, the framework's bootstrap | anything |

A project may collapse this: three layers is common, and `ports` often lives inside `application`.
What must not collapse is the direction.

## The test that decides where something goes

**Ask what would have to change if you swapped the technology.** If the answer is "this file", it is
an adapter. If the answer is "nothing", it is domain or application.

- A rule that an order cannot ship before it is paid → **domain**. True whatever the database is.
- "Place an order: check it is payable, reserve the stock, tell the customer" → **application**. The telling
  is a port call, not an email.
- The class that builds the SQL, or the one that calls the mail provider → **adapters**.
- The interface `OrderRepository` with `save` and `findById` → **ports**, named after the need.

⚠️ **A port named after its adapter is a port that leaked.** `PostgresOrderRepository` as the
*interface* means the application now knows there is a Postgres; the interface is `OrderRepository`
and the adapter is the one carrying the technology's name.

## What is checked, and what is not

`node tools/docs-check.mjs` reads every import in every source file inside a declared layer and
names one that points the wrong way, with the file, the line and the two layers
(`architecture-direction`).

⚠️ **It reads imports as text, not as a compiler does.** It catches the ordinary shapes and will
miss an import assembled at runtime. It is a ratchet, not a proof: where the language has a real
import linter, run that too and say so in `CLAUDE.md`. What the check earns is that the common
violation cannot land unnoticed.

⚠️ **And it cannot see a leak that is not an import.** A domain type with a database-generated
identifier, a domain function taking the framework's request object, a port whose signature returns
a driver's row — none of those cross a folder, and all of them are the same failure. Those are
yours to catch, and the audit asks about them.

## When the rule is in the way

It usually is not: the wish to import outward is nearly always the sign that a piece is in the wrong
layer, and moving it is the fix. When it genuinely is in the way, that is a **material decision** —
it changes a boundary — so it goes to the human with the case, not into an exception file. The
exception file exists for a stable false positive of the checker, which is a different thing.
