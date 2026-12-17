# Detailed items — the sweeps that stopped being judgement

Each block here exists because the same root appeared **three or more times** in the origin and the
check was hardened: it stopped being *"check carefully"* and became a sweep with an enumerable
answer. Open a block **only** when the corresponding checklist item flags something, or when the
change falls into the named trigger.

The class of failure behind each one is in `docs/design/failure-classes.md` of the harness; the
project's own cases go into `docs/dev/lessons-learned.md` as they happen. Framework-specific
mechanics live in the stack pack's addendum, when one is installed.

> The twelve smells are Martin Fowler's, *Refactoring*, 2nd edition, chapter 3.

---

## Item 2 — Edge cases

### 2a · A threshold is exercised with REPETITION, not with one occurrence

A rare event in isolation tends to fall on the right side of a threshold by chance, and the case
passes without proving anything. What breaks is the **sequence**.

> The origin's case: a guard against an implausible jump kept the anchor in place and let the
> instant advance, so the implied speed of the next reading came out inflated by however many
> readings had been skipped. With **one** refusal the number stayed under the threshold and the case
> was green. With **three**, it went over, the honest reading was refused too, and the record
> stopped counting for ever without closing.

And the question that generalises, when writing state that advances on a condition:

> *"Which fields of this record describe the SAME event? Does any of them advance when the event
> did not happen?"*

Fields that depend on the same condition move **together or not at all**.

---

## Item 4 — Isolation boundary

### 4a · A query is proven by the filter it hands the ORM, never by what the caller passed

A case that asserts *"the controller called the repository with the session's tenant"* proves the
**controller**. If the repository between them is a double, the real query is not under test, and
deleting its scope turns nothing red.

> The origin's case: three read queries of a new ledger had every case passing through the
> controller, where the repository is a hand-written double. **Deleting the tenant from the filter
> builder left the whole suite green** — and it is the central rule of the system. A clean-context
> finding, not one of the 20 items.

The check, for every new query:

1. Is there a case that spies the model's data-access method and asserts the **whole filter
   object**, with strict equality and not a partial match? (A partial match passes with clauses
   missing and with clauses added.)
2. Is there a case with an **empty filter**, proving that "no filter" means *this tenant* and not
   *everyone*?
3. The confirming mutation is deleting the scope **at the source** — in the filter builder —, not in
   the caller.

---

## Item 7 — Contracts

### 7a · A comment that asserts the behaviour of ANOTHER file pastes that file's line

Not "check": **open**, find the line that decides, and either quote it or name the function. **If
the line cannot be found, the claim does not enter.** It applies to docblocks, API documentation,
business rules and architecture notes.

> The origin's case: four files asserted that a null scope was read as the **narrowest** view, and
> the only consumer of that null resolved it to the **widest**. The sentence became a design
> justification, went into the API docs and the notes, and the test that seemed to cover it only
> looked at the end that was right.

### 7b · For every documented response status, which line produces it?

> **For every new or changed route, and for EACH status it documents, say which line produces that
> status** — a guard, an interceptor, the validation pipe, or the first thing in the handler's path
> that throws. A documented status with no producer is a false promise.

And **a decorator whose name suggests a refusal does not count as a guard** until someone opens its
file: a decorator that opts a route into *accepting* a second kind of token refuses nobody — five
routes in the origin promised a 401 that never existed. The question that generates the list: *"in
how many ways does a request reach this handler?"*

⚠️ **When TWO layers can produce the same status with different bodies, the docs describe the one
that runs FIRST.** The order is read in the code, never in the intention of whoever wrote the docs.

### 7c · A header promised to a browser client is a header the browser delivers

> **For every header this change (or a card of it) promises to a browser consumer, is it in the
> CORS exposed-headers list?** The safelist of the Fetch standard (`Cache-Control`,
> `Content-Language`, `Content-Length`, `Content-Type`, `Expires`, `Last-Modified`, `Pragma`) needs
> nothing; **everything else needs the line**, and without it the browser hides it from JavaScript
> with no error and no warning.

⚠️ **The corollary about the test, which fooled the origin for five days:** an assertion on the
response headers of an HTTP test client proves the **SENDING**, never the **READING** — a test
client is not a browser and does not apply CORS. When the contract is with a browser, the case sends
`Origin` and asserts `access-control-expose-headers`. And a **native app does not pass through
CORS**: a defect of this kind is invisible to half the consumers.

### 7d · A validator removed or loosened — what can the input now contain?

Walk the input's path **down to the database** and ask what each layer below assumed. A strict
validator sanitises **by accident**, and the query beneath it is free to be careless without anyone
noticing — until the day it leaves.

> The origin's case: removing an e-mail-format validator turned the identifier into a `LIKE`
> pattern, and a partial prefix started finding someone else's account and sending the reset code to
> it. **The 20 items did not catch it; the clean-context pass did.**

---

## Item 9 — Persistence

**The direction the list did not say:** an effect that merely **notifies** goes after the write,
but an effect that can **REFUSE** goes **before** it. The question is mechanical:

> *"If this external call threw right now, what would already have been written, and is that state
> worse than having done nothing?"*

> The origin's case: a request to change an e-mail wrote the pending address and only then asked a
> vault for a code — a vault that refuses when its store is down — leaving the row pointing at an
> address with no code **and** destroying the change already in flight, whose challenge was keyed by
> the pending address.

Where the kind of test that would catch a query in a loop does not exist, the eye on the diff is
the only barrier — say so.

### 9a · Adding in SQL to a column born null adds nothing

An ORM's increment emits `column = column + value`, and in SQL **`NULL + 1000` is `NULL`**. On a
nullable column, therefore, the first write is **creation**, not increment: it needs
`COALESCE(column, 0) + value`, or the value never leaves null.

> The origin's case: four distance counters used increment. The sample counter went up — it was
> `NOT NULL DEFAULT 0` — and the distances stayed empty for ever. **Types, lint and the whole suite
> were green**, and the repository double added from zero, which is what the column does only
> **after** someone writes to it. What caught it was observed proof against the real database.

The mechanical question, for every new arithmetic write:

> *"Is this column born null? Then what I am writing is its first creation, and the operator has to
> say what to do with the null."*

And the assertion that fails pins the **SQL emitted**, not the effect on a double — the double is
written by someone who has already assumed the sum starts from zero.

---

## Item 11 — Personal data, and the timing oracle

Use the project's masking helpers for logs and error messages, and say where they live in
`CLAUDE.md`.

**Unifying two messages without looking at the cost of the two paths MOVES the oracle instead of
closing it:** password hashing costs on the order of 100 ms on purpose, so an early exit on "account
does not exist" says in milliseconds what the string stopped saying in words. **Compare the fix
against the cost of the happy path, never against zero** — the first patch written in such a case
spent double the real path and created the inverted variant of the same defect.

The sweep, because the oracle enters **with no fix at all**, through an `await` only one branch does:

> **On a route that answers identically on purpose, list the branches and mark, for each one, TWO
> things: whether it awaits something external — database, HTTP, gateway, storage, e-mail, hashing
> — and the exact string it returns.** Different `await` marks mean **time** distinguishes them;
> different strings mean the **message** does.

And the question stopped naming "account": it is not *"does this reveal that the account exists?"*,
it is **"what does this pair of responses allow someone to distinguish?"**.

---

## Item 13 — Consistency with the repository

### 13a · The twelve signs that the structure came out crooked

Open **only when the diff created or moved structure** — a function, class, module, type or new
parameter. A diff that changes behaviour inside structure that already existed does not pass
through here.

Two rules bind the list, and without them it becomes noise:

- **The repository wins.** A convention visible in the code or written in a rule beats the sign.
  Where the project endorses what the list would flag, the sign is suppressed — three places for one
  environment variable is a convention, not shotgun surgery.
- **Each one is a judgement, never a violation.** Write "possible *X*", with the hunk quoted, and the
  author answers. And **skip what tooling already catches**: what the linter rejects does not enter
  here.

Each sign reads *what it is* → *what to do*:

| Sign | What it is | What to do |
|---|---|---|
| **Mysterious name** | a function, variable or type whose name does not say what it does or holds | rename; if no honest name appears, the design is murky. ⚠️ Where symbols with the same name already exist in different modules, the question includes *"is there another one with this name?"* |
| **Duplicated logic** | the same shape appears in more than one hunk of the diff | extract the shape and call it from both sides |
| **Feature envy** | a method reaching into another object's data more than its own | move the method next to the data it envies |
| **Data clump** | the same few fields always travelling together: a type wanting to be born | bundle them into a type and pass the type |
| **Primitive in place of a concept** | a string or number playing the role of a business concept | give the concept its own small type. ⚠️ Money already has one and it is decimal end to end: that is right and is not touched |
| **Repeated `switch`** | the same cascade over the same type reappearing in different places | polymorphism, or one map both sides read |
| **Shotgun surgery** | one logical change forces edits in many files | gather what changes together. ⚠️ Check first that it is not a convention |
| **Divergent change** | one file is edited for reasons that have nothing to do with each other | split, so each module changes for one reason |
| **Speculative generality** | an abstraction, parameter or hook created for a need the plan does not have | delete; go back to the concrete until the real need appears |
| **Message chain** | a long `a.b().c().d()` navigation the caller should not know | hide the walk behind one method on the first object |
| **Middle man** | a class or function that almost only forwards | cut it and call the target directly |
| **Refused bequest** | a subclass that ignores or overrides almost everything it inherits | replace inheritance with composition |

---

## Item 16 — Mutation

### 16a · A sentence that says a test WOULD GO RED is proven by making it go red

> *"Does any text claim that a ratchet fails under a change? Inject the change and look."*

It applies to docs, code comments and the evidence column of a business rule.

> The origin's case: three documents said that the case which **names** the code vault's scopes
> would go red when a scope was added — and it stayed **green**, because the list was built from the
> named constants and nothing required it to be the **complete** set.

### 16b · Set mutation has TWO directions, and a derived value is mutated at the ORIGIN

> **(a) The assertion names a subset** — a list of versions, scopes, routes? Then **remove one AND
> add one.** Removing alone proves half, and the missing half is exactly the one that lets something
> new in without review: injecting a new consent text into a map left **17 of 17** cases green and
> the type check clean. Close it by requiring, in a case, that the hand-written list be the
> **complete** set.
>
> **(b) The assertion compares two things that share an origin** — interpolation, a template, a
> common base? Then **mutate the origin, not the ends.** A case requiring `v2 === v1 + phrase`
> stayed green when the interpolated brand in **both** was renamed, which was exactly the change the
> file declared impossible. Close it by pinning the **literal bytes** of each.

### 16c · A ratchet is proven by SYNONYM, not by the ratchet

A mutation only proves the pattern it used. So **one mutation per declared pattern**, and before them
the question that generates the list: *"in how many ways can this thing be done in this
repository?"* — direct call, repository wrapper, bulk or upsert helpers, raw SQL, `new Model()`.

> The origin's case: proving that the account-creation ratchet bit by injecting a direct model call
> proved nothing about the repository wrapper one layer down, which is exported from the module and
> left the ratchet green. Answering the question surfaced **three** doors that no list had.

### 16d · The probe is reverted from the COPY, never from `HEAD`

Injecting a mutation while the fix it proves is still **uncommitted**, then reverting with
`git checkout -- <file>`, **erases the fix along with it**, and the next red lies about the cause.

Two lines: `git status --porcelain <file>` before injecting — empty, `git checkout --` is safe; with
`M`, copy out first and copy back afterwards. The git rule already forbade `git checkout --` over
someone else's work; what was missing was noticing that **one's own uncommitted work is equally
erasable**, and that this phase injects mutations precisely while fixing.

### 16e · A union that replaces a sentinel: the `switch` that consumes it takes `never`

Replacing a sentinel value with a tagged type is the right fix, and it does **not** make the
compiler demand the cases on its own. If the function consuming the union returns an untyped value,
a new `kind` **falls out of the `switch`** and the function returns `undefined` — which is usually
exactly the dangerous value: "no filter", "no ceiling", "no scope".

Two lines: `default: { const unhandled: never = value; throw ... }` in the function that
**consumes**, and the proof is **injecting a new `kind` and requiring the type checker to point at
it**.

⚠️ And the question that generalises, for every branch added to a `switch` over a union: *"and the
others?"* Handling one case and writing the comment as if all were handled is **worse** than
handling none, because the comment now attests what the code does not do — that is how a leak
survived a fix that existed to close it.

### 16f · A double that proves an ABSENCE records the contact; and "what other rule gives the same result?"

Two twin traps, and both left the mutation green.

**The first:** a double that **throws on any call** looks like the strongest possible proof that the
code did not call it — and it is not, when the code under test has a `try/catch`. The exception is
swallowed on the error path the code already had, and the case passes. Deleting the whole guard a
case existed to pin left **7 of 7** green. The shape that fails is the double storing
`touched = true` and the case asserting `expect(wasTouched()).toBe(false)`: the assertion becomes
about the **record of contact**, not about the absence of an exception.

**The second:** before writing the case, ask *"what OTHER rule of this code would reach this same
result?"*. A case asserting that a repeated sample is processed once passed with the duplicate lock
**deleted**, because the time-ordering discard rule produced the same final result. The case was not
wrong — it simply isolated nothing. It only became proof when the scenario was built so that
**only** the rule under test could produce that outcome.

It applies to every redundant guarantee — a lock plus a unique index, validation in two layers, a
guard plus a safe default: the redundancy is good in production and is exactly what blinds the test.

---

## End-to-end verification, by kind of change

The behaviour has to be **observed**, not inferred from a green unit test. Fill the *how* column
with your project's commands in `CLAUDE.md`; the shape is fixed:

| Change | Verification |
|---|---|
| HTTP route | the server up + a real call on the route (with a real token of one tenant) and the API docs reflecting the DTO |
| Authorization | **Two** calls: an authorised role and an unauthorised one. A 200 where a 403 was due is the cheapest bug to find and the most expensive to let through |
| Isolation boundary | the same route with tenant A's token against tenant B's resource → 403/404 |
| Pure computation | the test file with a hand-built case, plus the mutation of item 16 |
| Wiring / module | boot: the server up with no injection error, or the module's boot test |
| Persistence / migration | a local database from empty; apply, revert, reapply, and finish with the schema validation clean. **Paste the output of the four steps.** A `down` that does not run is a finding, not a detail |
| Worker / queue / scheduler | the queue's backing service up and the job's log firing for real |
| Socket / SSE | a client connected on the namespace and the payload observed, **field by field** |
| E-mail / push / PDF | render to a file or a test recipient. **Never** fire at a real customer's contact |
| External integration | sandbox or fake when one exists. **Declare what was only mocked** |

A gate that **does not apply** is declared as such, with the reason. What is not allowed is marking
out of optimism.
