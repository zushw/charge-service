# Pending decisions and missing numbers

> Everything here **blocks a test**. Not because it is hard to test, but because there is no right
> answer until someone decides. Writing the test before the decision freezes a guess.
>
> Divided into: product and architecture decisions (§1), missing numbers (§2), test policy (§3) and
> what still needs research (§4).

---

**Nothing is open.** Checked on 2026-12-21: no rule in this folder has the status `PENDING` or
`AMBIGUOUS`. What the owner decided not to do yet (client keys through the API, rate limiting,
sending alerts, the AWS deploy) is scope, listed in [`../guide/architecture.md`](../guide/architecture.md)
and in the [roadmap](../roadmap.md), and blocks no test.

## 1. Product and architecture decisions

None. A new one enters as `D<n>`: the question, the rule it affects with that rule's sentence, what
the code does today, what keeping and changing each mean for a person, and a recommendation.

## 2. Missing numbers

None.

## 3. Test policy

None. How the service is tested: [`../test-strategy.md`](../test-strategy.md).

## 4. Still to research

None that blocks a rule.
