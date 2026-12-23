# Material forks — what is NOT decided alone

A material fork is a decision whose content is **not recoverable** from the request, from the
existing code or from a repository convention, and which changes **a contract** (signature, data
format, schema, route, payload), **a boundary** (where a responsibility lives) or **an acceptance
criterion**.

> A project that has measured its own state of one of these items writes the measurement
> here, with the command beside it. Stack-specific items live in the stack pack.

Each item below is material **by default** — never a silent local decision:

- **A query without the isolation boundary.** In a multi-tenant system it is *the* rule, and the
  state of it — whether anything mechanical checks it — belongs in `CLAUDE.md`. What matters here:
  **a precedent in the code does not authorise one more.** Widening a search, accepting a
  client-supplied `id` without scope, or a global `unique` on a tenant table.
- **A new route, or a change to a guard.** Which declaration a route receives is the decision, and
  a fitness test that pins the set of undeclared routes at zero is a gate: loosening it is lowering
  a gate. Anything near an admin bypass.
- **The HTTP contract** — route, DTO, status, response shape. The consumers are other applications
  that **are not redeployed together** with this one.
- **A schema change.** Column, index, constraint, `ON DELETE` — and the `down` is part of the
  proposal, including the order between migration and deploy.
- **A new attribute on a model.** It enters every implicit `SELECT` and breaks a rolling deploy
  while the migration is pending. The model↔migration order is a decision.
- **The shape of a shared JSON blob.** Blobs stored as JSON are an implicit contract between
  modules, with no write validation. Count them, and write the count with its command.
- **The money chain.** Formula, rounding, moment of materialisation, reversal. Money is decimal end
  to end and never a float; the only floats are physical measures. Where the largest services of the
  chain have no tests, there is no net.
- **Dates and time zones.** Revenue is dated by the business event and cut in the **company's**
  zone. Changing a report's temporal anchor changes a financial number already reported.
- **Queues and asynchronous work.** Where a new job lives is material — and never in a dead stack
  that is only being kept alive until it leaves.
- **Sockets and event payloads.** The client parses the payload; a new field is a contract. A
  namespace without authentication is not something to build on without saying so.
- **An effect that leaves the system** — e-mail, push, SMS, a chat message, a charge. A test that
  fires it for real reaches a **real person**. Always material.
- **State that lives only at a vendor.** The default is to hold our own copy of whatever has to
  survive the SaaS.
- **A new dependency in the manifest** — it enters the image and the CVE surface.
- **A new environment variable** — there are three places: the config that reads it, the example
  file and the docs. A config that falls back to a wrong default should **refuse to start**.
- **Anything anchored to a business rule.** A `LIVE` rule contradicted is a regression; a `DEFECT`
  "fixed in passing" changes behaviour something else may depend on; a `PENDING` decision **has no
  answer yet** → stop and report, do not guess.
- **Lowering a gate** — a test expectation, a `.skip`, or adjusting the test to the code so the
  suite turns green. A red test pointing at changed code is often a **correct** test.
- **A secret.** Nothing new enters; any handling is declared.

## How to decide, when it is our turn to propose

**Anchor in market practice, not in deduction.** Authentication design, token format, data model,
API contract, personal-data handling are justified by what providers at scale **actually implement**
(Cognito, Firebase, Entra, Twilio, Auth0) and by what the standard requires (NIST SP 800-63, RFCs,
OWASP, carrier terms), **with the source cited**. Only then comes the adaptation.

The rule exists because deduction gets the shape right and the expensive detail wrong: a
sign-up identifier proposed from first principles was right in concept — it was Entra's
`continuation_token` — and wrong in two details the source corrected. Say **which part is market
practice and which is our adaptation**, and when the human's decision goes against the dominant
pattern, say so out loud.

⚠️ **"With the source cited" means CHECKABLE:** a link, a DOI, an `arXiv` id, an RFC number, or a
file and line in this repository. **Without it the claim does not enter** — not weakened, not with
"according to the documentation". Two changes to the origin's contract came from a "study of 2,500
repositories" that could not be found the next day, and the study that actually measured that
found **no** effect. Requiring the reference would have stopped the sentence.

**Sources that disagree are declared, with both** — quietly picking the one that confirms what was
already going to be done is easier precisely **after** researching, because then there is material
to choose from. And what was deduced from the source, rather than read in it, is marked as
**inference** in the same sentence.

## When NOT to ask

A detail already settled by a convention visible in the repository; a decision already closed in the
request; cheaply reversible (a local variable name, import order, formatting). And **saturation**:
two consecutive answers of the "either way" kind → stop asking and keep deciding, recording each
decision as one line in the plan.

⚠️ This does **not** become "ask the minimum at any cost". A gap that affects a contract, a boundary
or an acceptance criterion becomes a question. What is avoided is cosmetic refinement, not the
validation of a real gap.
