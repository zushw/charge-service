# Pending decisions and missing numbers

> Everything here **blocks a test**. Not because it is hard to test, but because there is no right
> answer until someone decides. Writing the test before the decision freezes a guess.
>
> Divided into: product and architecture decisions (§1), missing numbers (§2), test policy (§3) and
> what still needs research (§4).

---

## 1. Product and architecture decisions

Each one has a recommendation. The recommendation is the agent's reading of the evidence, not a
decision taken.

### D1 · <the question, as a question>

| | |
|---|---|
| **Rule affected** | `BR-XXX-nn` in `10-<domain>.md` — <the sentence saying what it is> |
| **Product document** | <what the intended product says, with the section> |
| **Code** | <what the code does today, with the file and the line that decides> |
| **Consequences of keeping** | <for a real person, with numbers> |
| **Consequences of changing** | <idem> |

**Recommendation:** <one paragraph. Which option, and why, anchored in what the system already does
or in market practice with the source cited.>

<!-- When decided: replace the block with one line "Decided on YYYY-MM-DD → ADR N.M.NNNN", and the
     rule's status changes with the evidence. -->

---

## 2. Missing numbers

<!-- Rules with status AMBIGUOUS: which value is missing, who owns the answer. -->

| Rule | What is missing | Who decides |
|---|---|---|

---

## 3. Test policy

<!-- Decisions about how to test that are the human's: whether a DEFECT test stays red or marked,
     whether an integration layer gets a database, what the coverage target of the money chain is. -->

---

## 4. Still to research

<!-- Questions whose answer is a fact nobody has measured yet — with the command or the experiment
     that would answer each. -->
