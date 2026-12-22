# Audit checklist

Numbered so that a stack addendum can point at an item. It is consulted for the risks a change
touches, not answered one by one.

Items marked **📎** have a detailed mechanical sweep in
[`detailed-items.md`](detailed-items.md) — open it **only** when the item
flags something, or when the change falls into the trigger the row names.

1. **Happy path** — was every acceptance criterion **exercised** (by running, not imagining) and is
   it covered by a test? Answer as a **table**, one row per criterion:
   `criterion | how it was exercised | test that pins it`. In prose an unexercised criterion is
   absorbed by a paragraph; in the table it sits with an empty cell, which is the point.
2. **📎 Edge cases** — invalid, missing, boundary input; concurrency; failure of the external
   dependency. Without a concurrency harness: say what the test would be and what is missing to
   write it. A threshold is exercised by **repetition**, not by one occurrence.
3. **States and failures** — does every failure path do something defined (message, log, status,
   retry, transition) instead of blowing up raw?
4. **📎 Isolation boundary** — does every new query filter by the tenant or owner? Was every `id`
   coming from the client validated against the caller's scope? No new global `unique` on a
   tenant-scoped table? A query is proven by the **filter it hands the ORM**, never by what the
   caller passed.
5. **Authorization** — does every new route declare its access **explicitly**? Where a guard fails
   closed, the item is not "find the open route" — it is checking that the declaration chosen is
   the **right** one, and that the fitness test pinning undeclared routes at zero still holds. Is
   the admin bypass the desired behaviour on this route?
6. **Throttle on the public surface** — does a route that answers **before a session exists**
   (sign-up, verification, password recovery, magic link, invitation acceptance) declare its limit?
   An open route with no ceiling is a variable-cost form (SMS, e-mail, hashing) exposed. If it is
   open on purpose and unlimited, that is **declared**.
7. **📎 Contracts** — did no public contract change without intention (route, response shape,
   socket or SSE payload, shared JSON blob shape)? Is every field the client sends declared in the
   DTO (a whitelist validation pipe deletes the rest **silently**)? Does every documented response
   status have a line that **produces** it? Is every header promised to a browser exposed by CORS?
   Validator removed → what can the input now contain?
8. **Money and time zones** — decimal end to end with no float in the middle? Aggregation cut in
   the owner's time zone? Explicit rounding?
9. **📎 Persistence — atomicity, order and cost** — does a write that touches two tables run in
   **one** transaction? Does an effect that leaves the system fire **after** the commit — and an
   effect that can **refuse**, before the write? No query in a loop, no unbounded read over a table
   that grows?
10. **Rolling-deploy compatibility** — for some minutes old code talks to the new schema and, if the
    migration did not run, new code to the old schema. Does the change survive **both** halves? The
    migration↔deploy order is part of the answer.
11. **📎 Personal data in logs and errors** — a phone, e-mail, token, password or document in clear
    in the diff? Does the message distinguish "does not exist" from "exists and you got the secret
    wrong"? **And does the response time answer the same question as the message?**
12. **Module boot** — if wiring, a forward reference or a constructor changed: was the dependency
    graph **executed**, not only type-checked?
13. **📎 Consistency with the repository** — does it use the utilities and patterns that already
    exist, instead of reinventing beside them? **If the diff created or moved structure** —
    function, class, module, type, new parameter —, run the named list of the twelve smells before
    answering. A diff that only changes behaviour inside existing structure does not open the list.
14. **Regression** — the suite gate green: comparison **by name**, never by count. A failure that
    **left** the baseline is good news and is declared with the reason (and the file is updated); a
    failure that **entered** is a blocker.
15. **Hygiene** — debug output left behind, orphan TODO, dead code, temporary file, unnecessary
    dependency, hard-coded secret?
16. **📎 Coverage robustness (mutation)** — for each new rule: if I inverted a condition, swapped
    `==` for `!=`, or returned the default instead of computing, **would some test go red?** If
    "no", the coverage is decorative.
17. **Migration** — was the `down` written, does it make sense, and was the `up`/`down` pair
    **executed** against a local database? What could not be run here is declared, with what has to
    happen at deploy.
18. **Asynchronous** — no dangling promise. A best-effort effect swallows its own failure **and
    logs it**. A new job went to the live stack, not the dead one.
19. **Secrets** — env files, service-account keys and real credentials out of the diff, the tests,
    the docs and the fixtures.
20. **Business rule touched** — is the status still correct? Did a fixed `DEFECT` become `LIVE`
    with the test that proves it? Was a `PENDING` decision respected instead of guessed? Does the
    *Test* column point at the created test — and, if the change pinned behaviour that **no** rule
    states, was a new rule born with status and source?
