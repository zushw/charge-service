---
name: cross-service-impact
effort: medium
description: Detects when a change in this repository forces another service of the product to change, warns the human, and opens the issue in the corresponding repository. Use ALWAYS when the change touches an HTTP contract (route, DTO, status, response shape), a socket or SSE payload, a shared JSON blob shape, a queue contract, legal text a client displays, an environment variable another service also reads, or the schema of a table another service queries directly. Also use when the human asks "open the card in repo X", "warn the front end", "does this break the app?", or when reviewing a diff before a PR to check external impact.
---

# Cross-service impact

A product with several repositories that consume each other and **are not redeployed together**
turns a contract change here into a silent break there — discovered in production, by the user.
This skill exists so that becomes a card before, not an incident after.

**Central rule: warn the human BEFORE opening any issue.** Creating an issue is an external action,
visible to the team. Detecting is your job; publishing is their decision.

> The service map below is filled by the project, and `siblingRepos` in
> `tools/harness.config.json` lists the same repositories, so the documentation gate
> recognises their commit hashes as theirs.

---

## 0. Before starting

**Read `docs/dev/lessons-learned.md`, the rows whose *Phase* column mentions "external contract" or
"another repository".** They are the reason several of the rules below exist, and two of
the costliest lessons had the **same root**: asserting what another repository does without opening it.

When done, §9 sends you back there.

---

## 1. The map of services — filled by the project

| Repository | What it is | Consumes from this repo |
|---|---|---|
| `<org>/<this-repo>` | this service | — |
| `<org>/<web>` | web front end | which routes, response shapes, SSE, sockets |
| `<org>/<mobile>` | mobile app | the same routes, plus multipart uploads and push |
| `<org>/<other-service>` | a service **we** consume | its endpoints we call |

Confirm with `gh repo list <org>` — the list changes. ⚠️ **Watch the remotes:** a local clone may
have `origin` pointing at a personal fork. Issues go to the **organisation**. When in doubt, ask.

---

## 2. What triggers this skill

Each item below is external impact by default, even when it looks small:

**HTTP contract**
- a field that becomes required, or stops existing
- a new field the client has to send
- a change of status code, or of an error message the client displays
- a change in the response shape, including an **added** field (the client may parse strictly)
- a new or changed rate limit → the client has to handle **429**
- a route renamed, moved or removed
- a change in the **order of validation** — it changes which error the user sees first

**Outside HTTP**
- a socket or SSE payload
- the shape of a shared JSON blob — count them, with the command beside the count
- a queue message contract
- an environment variable another service also reads — in particular a cloud region
- legal text the front end must display literally (consent)
- a column or index another service queries directly

**Does not trigger:** internal refactoring with no observable change, comments, tests, docs,
formatting, logs.

Practical rule: if a client written yesterday against the API behaves differently tomorrow, it is
external impact.

---

## 3. How to detect before asserting

Do not trust the memory of the diff. Make the pass:

```bash
git diff --stat <integration>...HEAD
git diff <integration>...HEAD -- '**/dto/**' '**/*.controller.*'   # HTTP contract
git diff <integration>...HEAD -- '**/gateways/**' '**/sse/**'       # socket and SSE
git diff <integration>...HEAD -- '<migrations root>/**'             # schema
git diff <integration>...HEAD -- '.env.example' '<deploy config>'   # config and deploy
```

For each change found, answer in writing:

1. **Who calls this?** A route → web and mobile. A queue → the consumer. If you do not know, search
   the consuming repository with `gh search code`.
2. **What breaks if the client does not change?** A visible error, a frozen screen, a field
   disappearing, silence.
3. **Can it be backwards compatible?** An optional field, a new route beside the old one, a
   tolerance window. **Always propose this to the human** — the card is plan B, not plan A.
4. **Is an old version installed?** For a mobile app the answer is always yes. That becomes its own
   section in the card.

---

## 4. The warning to the human

Before any `gh issue create`, present:

- **What changed**, in one sentence, without jargon.
- **Which services are affected**, and what breaks in each.
- **Whether the break can be avoided**, with the backwards-compatible alternative.
- **What you intend to write** in the card, summarised.
- **In which repository**, named in full.

And then ask. If there is more than one candidate repository, or an ambiguous remote, **ask which**
instead of choosing.

Opening an issue on one's own initiative is not the agent's, even when certain of the impact.

---

## 5. The card pattern

**No detail may be missing.** A card that forces the other team to read our code has failed.

### The structure that worked

1. **State header** — which branch it is on, whether it has merged, whether it is in production. A
   card about unmerged code says so in the first line.
2. **Before/after table per field.** Not prose: a table.
3. **Accepted formats, exhaustive.** If there is normalisation, list input → output, including what
   is refused.
4. **Error messages verbatim**, in a table situation → exact string. The other team will compare
   strings.
5. **Validation order**, when more than one error is possible.
6. **Rate limits**, with the number and the status.
7. **Literal strings** the client must display — in a code block, byte for byte, with what the
   comparison forgives and what it does not.
8. **What did NOT change.** It keeps the other team from refactoring what was right.
9. **Known blockers**, if any. A card honest about what does not work yet is worth more than an
   optimistic one.
10. **A checklist** at the end.

### Content rules

- **Write from inside the destination repository.** It is not a cut-out of our plan; it is what that
  team needs to do.
- **Verbatim is verbatim.** Copy messages and texts from the code, not from memory.
- **Say the why when the why changes the implementation.** "The text is legal evidence, so it cannot
  be translated" prevents a wrong decision; "we changed it for consistency" is noise.
- **Point out platform-specific traps.** Form data with booleans on mobile, strict parsing on the
  web, old versions installed.
- **Declare our inconsistencies** instead of hiding them. If error messages are in two languages,
  say so — the other team will find out anyway, and better through the card.
- **Never promise what you did not verify.** If you did not run it, say you did not run it.

---

## 6. Mechanics

```bash
# Always check whether a card on the same subject already exists
gh issue list -R <org>/<repo> --state all --search "<term>"

# Write the body to a file (never inline: long markdown in a shell breaks)
gh issue create -R <org>/<repo> \
  --title "<a sentence saying what changed, not 'update sign-up'>" \
  --body-file <path>
```

- Write the body in the **scratchpad**, not in the repository.
- One card per destination repository. Web and mobile receive **derived** cards, not identical
  ones: same base, own sections.
- If an existing card covers the subject, **comment on it** instead of opening another. **And "the
  subject" is the BRANCH, not the technical topic.** In one case two cards were opened on a web
  from the same branch — one about throttling, one about visibility — because technically they were
  different subjects; for the receiver they were two threads about the same deploy from the same
  team. The right question is *"will the other team read this in the same week, about the same
  deploy?"* — if yes, it is a comment.
- Return the URLs to the human.

---

## 7. After opening

- Record in the Stage's plan that the card exists, with the URL.
- If the change has a corresponding business rule, cite the card in its evidence.
- If the other service becomes a **dependency** of our delivery, say so: what is blocked until the
  card is resolved.
- If the contract changes again before the card is worked, **update the card**. A stale card is
  worse than no card — the other team implements what is written.

---

## 8. Mistakes not to repeat

- **Opening the card before verifying the real behaviour.** Documenting a contract you did not
  exercise produces a wrong card, and the other team builds on it. If an earlier gate prevents the
  path from running, that goes in the card as a blocker.
- **Choosing the repository alone** when there is more than one candidate.
- **Relaying an error message without checking the string in the code.**
- **Forgetting the mobile app.** Web and mobile consume the same routes; a card for only one leaves
  half the users broken.
- **Assuming two twin flows behave the same.** When the same feature exists in two places — the
  main sign-up and a portal sign-up, for example — verify **each one separately** and describe both
  in the card. A card documenting one flow and presuming the other produces a front end that works on
  one screen and breaks on its sibling.
- **Describing behaviour you changed without rereading the twin.** The grep that confirms "the card
  is complete" is not about the card's text: it is about the diff. List each touched endpoint and
  match them one by one.
- **Treating an added field as harmless.** A client with strict parsing breaks on a new field.
- **Recording in our docs a dependency the other service never knew exists.** Two tasks for a
  sibling service were born from our analysis, went into our in-flight docs and our rules, and
  **never became a request in their repository**. One of them started blocking a provisioning, and
  on their side nobody could have guessed. Our doc is not a request: if the conclusion is "the other
  service needs to do X", either the card exists or the dependency was not communicated. It applies
  equally to a dependency **discovered in the middle of another task** — that is exactly when it does
  not become a card.
- **Asserting what the other repository does without opening the other repository.** Our doc once
  said a sibling "does not expose consent revocation", and it did, ready for weeks. The claim became
  a `blocked` status on a rule and nearly a request to reimplement what existed. Without a local
  clone, `gh api repos/<org>/<repo>/contents/<path>` answers — and takes less time than writing the
  assumption.

---

## 9. Afterwards: record what escaped

**If a card came out wrong, incomplete, or did not come out — and that was discovered later —, it
becomes a row in `docs/dev/lessons-learned.md` before the final report.**

It applies in both directions of the error: the card that **was not opened** and the card that was
opened **describing what nobody verified**.

A lesson is only learned when it has become **a mechanical check or an item on a named list** of
this file — §8 is that list, and the new row reaches it as `docs-close-the-stage` §6 says. Recording in the lessons file without
propagating to §8 is committing the same error again, with a different subject.

---

## When NOT to use

- **A change that does not leave the process:** a doc, a skill, a rule, a tool under `tools/`. None
  of it reaches the app or the site, and opening a card for it trains the other side to ignore the
  cards.
- ⚠️ **A card for that branch already exists in the other repository.** Then **comment on it**, do
  not open a second one — it is one card per branch, not per topic.
- **An internal change that does not alter a shape:** renaming a variable, extracting a function,
  swapping an implementation behind the same response.

## What to load

The diff restricted to controllers, DTOs, socket gateways and shared JSON shapes; this skill's
service map; and the consumer's file via `gh api`, because the rule of the house is to **open** the
other repository before asserting what it does.

**Do NOT load:** the whole consuming repository. One `gh api` call on the specific path answers in
seconds, and cloning the other side "to take a look" is exactly the cost this skill exists to avoid.
