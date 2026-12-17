---
paths:
  - "**/*Test.java"
  - "**/*Tests.java"
  - "**/*IT.java"
  - "**/*.spec.*"
  - "**/*.test.*"
  - "**/test_*.py"
  - "**/*_test.go"
  - "**/tests/**"
  - "**/__tests__/**"
---

# Test conventions

Stack-agnostic. The conventions that depend on a framework — where a test file lives, how a module
is instantiated, what a fake of an ORM model must respect — come from the stack pack, if one is
installed. Adjust the `paths:` above to the patterns your project uses; `tests.filePatterns` in
`tools/harness.config.json` should say the same.

> The generic half is here; a stack pack adds the half that needs the framework, such as
> `stacks/nestjs-sequelize/rules/testing-nestjs.md`.

## The order: the case goes red before the code exists

**Write the case, watch it fail, and only then write the code that makes it pass.** Watching the red
is what proves the case can fail — and a case that never failed is not a ratchet, it is decoration
with test syntax.

Three defects in the origin were born exactly like this, and all three were **green**: a ratchet
that three documents claimed would fail when a scope was added, and did not; guarantees about
**order** and about **shape** that survived mutation with no case noticing; and a double that
reimplemented the service's rule with the wrong column name, leaving the file 29 of 29 green while
the production rule was destroyed. None of the three had been seen red.

**When it cannot be done, that is written out in the task** — and the situations are known:
a migration, module wiring, the program's entry point, and a path that needs a real database or
network the suite does not have. Write which one it is, in a sentence. **Silence does not count as
the escape**, and "I wrote them together" is not the escape: it is the absence of one.

The late proof, when the red was not observed at the time, is **mutation at the source**: destroy
the production function and require the case to notice. If it does not, something else was being
tested.

## Where tests live, and how they are named

- **Mirror the source tree** in a dedicated test root (`tests/` mirroring `src/`, or whatever the
  stack convention is), so that the test of a file is found by path, not by search.
- **A case name describes the behaviour it pins, in prose**, not the method:
  `it('counts the stops between, instead of promising this load comes next')`.
- **Imports resolve from the project root**, never relatively across the test root boundary: a
  relative import breaks the day a file moves folders.
- ⚠️ **A test that SWEEPS the disk does not compute paths from its own location.** Use a helper that
  finds the repository root by walking up to the manifest. And the failure mode of a sweep is the
  dangerous one: **one that finds nothing passes green** — every sweep asserts a discovery floor.
- **A ratchet's exception list does not name test files.** Ratchets watch **production code only**;
  a test file that mentions the forbidden pattern in prose or in an assertion is the reason to keep
  tests out of the source tree.

## Doubles

- **A fake of an external client REFUSES what the service does not send.** The double of a cache,
  an HTTP client or an SDK **throws** on a call shape the code under test does not use, instead of
  accepting silently. A double more permissive than the service does not fail the day someone adds
  the wrong command.
- ⚠️ **A double of THIS project's own service IMPORTS and calls the real predicate** — never
  rewrites an "equivalent" rule beside it. The proof that the double is not what is being tested is
  mutation **at the origin**: mutate the production function and watch the file go red.
- **A double of a piece the test MUST exercise is the real piece over a fake of what sits beneath
  it.** A mock returning `{ ok: true }` lets through a service that never expires a code and never
  counts an attempt; the real service over a fake store does not. Practical rule: if the case is
  called "the code comes back", what decides it cannot be a canned resolved value.
- **A fake does not lie about the model.** Faking a field that the ORM's default scope removes has
  let a real bug through: if the scope removes it, the fake removes it too.

## Which test to write

Comes from the **risk zone** of the file (`docs/test-strategy.md`): money, core domain computations
and authorization deserve real tests; CRUD periphery does not pay. Only the test types that are
possible today are available — a unit test on a pure function, a module-boot test, a fitness test
over metadata; integration, end-to-end and authorization matrices depend on a database the suite may
not have. **Code without a test** only when there is no way to reach it today (an entry point, a
path that needs a real database or network), and that becomes **a note in the report**, not silence.

## What makes a test decorative

- **An assertion on the return of its own mock** is a tautology: it proves the fake, not the code.
- **A sweep or reflection test that goes green by finding nothing.** Shield it with a discovery
  assertion.
- **An assertion that names a subset** (a list of versions, scopes, routes): require, in a case,
  that the hand-written list is the **complete** set — otherwise adding an item leaves everything
  green. Injecting a new entry into a map of texts once left **17 of 17** cases green.
- **An assertion comparing two values with a common origin** (interpolation, template): pin the
  **literal bytes** of each. A comparison between derived values is blind to what they share.
- ⚠️ **A double that exists to prove an ABSENCE records the contact; the case asserts the record.**
  A double that merely **throws** on any call does not prove the code did not call it, because a
  `try/catch` in the code under test swallows the exception and the case stays green. The shape
  that fails is the double storing `touched = true` and the case asserting `wasTouched() === false`.
- ⚠️ **A query is proven by the `where` it hands the ORM, not by what the caller passed.** A
  repository double between the case and the query moves the assertion to the wrong side of the
  boundary: what gets proven is that the caller **passes** the scope along, not that it reaches the
  database. For a new query: one case that spies the model's static method and asserts the **whole**
  `where` with strict equality, plus one case with an empty filter proving that "no filter" means
  *this tenant*.
- ⚠️ **Before writing the case: "what OTHER rule of this code would reach the same result?"** If
  there is one, the case isolates nothing. A case about a duplicate-sample lock passed with the lock
  deleted, because a time-ordering discard rule produced the same final result — it only became
  proof when the scenario was built so that **only** the rule under test could act.
- ⚠️ **A cache-degradation test exercises the DIVERGENCE between the cache and the source**, not the
  mere absence of the cache. The question when writing it: *"what does the source NOT keep that the
  cache kept?"* — if there is an answer, the rebuild path **approximates**, and an approximation on
  top of a threshold becomes a wrong decision.

## The gate

`node tools/test-baseline.mjs` — compares the **names** of failing cases with `test-baseline.json`,
never a count. A count hides the swap: a new failure enters, an old one is fixed, the total does not
move. If you fixed one of the baseline's failures, `node tools/test-baseline.mjs --update` and commit
the file.

⚠️ **"The suite" is the whole suite; running one file does not count.** The question before the
task's commit: *"does this task change a **default** — a constant, a current version, an omitted
argument — that another test reads as a fixture?"* If yes, the touched file passes and another one
breaks.
