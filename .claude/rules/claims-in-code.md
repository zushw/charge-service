---
paths:
  - "src/**"
  - "service/src/**"
  - "lib/**"
  - "app/**"
  - "packages/**"
---

# A claim written in code is proven the same way a claim written in a document is

Loads when the session touches source, because that is the only moment this applies — and with no
stack pack installed it is otherwise **the only rule that does**. Three rules load every session
and two load on `.claude/` and on test files; before this one, an agent editing a service had no
scoped rule at all.

The doctrine is the one in [`material-forks.md`](material-forks.md): a source is checkable or the
claim does not enter. What follows is that doctrine where the claim happens to be a comment.

## The two claims a reader cannot check, and how each is proven

⚠️ **A NEGATIVE claim is proven by ENUMERATION, not by reading.** *"does not leave here"*, *"is born
and dies in this function"*, *"never reaches"*, *"only X writes this column"* — every one asserts
what does **not** exist, and reading the file does not prove it. What proves it is the `grep` that
lists the reaches, run and looked at. In the origin a comment said a value was born and died in its
own function, and the function **returned** it: it reached seven modules, and a test on the other
side asserted the literal value.

⚠️ **A claim about ANOTHER file pastes that file's line** — never "check X". Open it, find the line
that decides, and either quote it or name the function and the line. If the line cannot be found,
the claim does not enter. This holds for docblocks, for API documentation, for business rules, for
notes — **and for `CLAUDE.md`**, which is the highest source and therefore the one that misleads
most people when it ages.

## And the ordinary case

- **A comment justifies; it does not narrate.** A comment repeating what the line does is noise. A
  comment saying why the obvious alternative was rejected is the reason comments exist.
- **A file or class header states purpose and constraint** — what this is for, and what it may not do.

## What this rule is NOT

It is not a style guide, and it says nothing about formatting, naming or types: those belong to a
stack pack, because they are only answerable once the language and the linter are known.

Adjust the `paths:` above to where your code lives. That frontmatter is law, not configuration —
the same as [`testing.md`](testing.md), and the runbook says so at install time.
