# Git and delivery

Loaded in every session on purpose: where merging is deploying, the expensive mistake happens
before any code is read. Branch names and deploy semantics come from `tools/harness.config.json`
(`branches.integration`, `branches.release`, `branches.pushToReleaseDeploys`); the defaults below
are `develop` and `main`.

> Branch names and whether a push to the release branch deploys are configuration, in
> `tools/harness.config.json`; the rules below do not change with them.

## Step zero — the tree, before the first read

**The four commands have already run** — the session-start hook executes and prints them:
`git fetch --prune`, `git status -sb`, `git status --porcelain`, `git log --oneline`. Do not repeat
them; what the hook does not do is decide what to do with the result, and it runs **once**:
repeating it at every task is yours.

- **A dirty tree is a STOP, not context.** A modified file this session did not write belongs to
  another session or an abandoned experiment, and that is not decided alone. **Never** `git stash`,
  **never** `git checkout --`, **never** sweep it into the first commit: all three erase someone
  else's work without a trace. The only way out is **declared dirt** — write out "the tree is clean
  except `X`, which is not mine" and keep it out of every commit.
- **A tree that is behind is a STOP too.** `behind` means the base moved on the server; without
  `...origin/` the branch never went up and the work exists only on this machine.
- **The four results go into the Phase 0 block, in one line** — copied from what the hook printed,
  not measured again. Without it the phase did not happen.
- **And the step repeats at every task:** an empty `git status --porcelain` is also what proves the
  previous task closed in a commit.

## Branch

- **Never commit directly to the release branch.** Where `pushToReleaseDeploys` is true this is not
  hygiene: a push there reaches production with no test in the path.
- **A new branch is born from the updated integration branch**, and the PR points at it:
  `git fetch --prune` → `git switch <integration>` → `git pull` → `git switch -c <type>/<slug>`.
  The release branch is the release; integration → release is the act of publishing.
- A branch that continues existing work checks **two** things: that it is the right branch (the
  Stage's plan says which) and that it is not behind the integration branch. Branches are merged and
  deleted on the remote, but the local clone stays on them with the tracking intact — work stacked
  there is born on a dead base.
- Convergence is `git merge <integration>` **into** the work branch. A merge whose target is the
  release branch is never the agent's.
- ⚠️ **A gate that counts COMMITS runs after the commit, not before — and not only at the merge.**
  It measures against `HEAD`, so a change still in the tree does not count, and the gate comes out
  green on a number the very next commit invalidates. Seen twice, in two different shapes:
  the gate came out green with a merge sitting in the index and red in fifteen documents at the
  merge commit, with the same content; and a freshness debt was rewritten as 91 with the gate green
  on the tree, and CI failed with **92**, because the commit that closed the review had touched the
  area and nobody had counted it. **The practical rule: rewriting a count is the LAST thing, and the
  gate that counts is the one that runs on a clean tree.** `git status --porcelain` empty before
  trusting the green.

## Commit

- **One task per commit.** It is a count, not a style: a commit with two tasks cannot be reverted
  without taking the correct one along. The check runs **before starting the next task** —
  `git status --porcelain` empty (or only the declared dirt).
- **A formatter with `--fix` writes to files, so `git status --porcelain` runs AFTER it and BEFORE
  `git add`.** A reformatted file that is not part of the task goes in **its own commit** — it has
  swept production files into a commit about moving tests. And "it is only formatting" is a claim
  to prove: normalise whitespace, commas and parentheses in both versions and compare hashes; do
  not read the diff.
- **A data or generated file is rewritten with the SAME formatting.** Rewriting a JSON with a
  different indent makes **every** line appear changed and hides the few values that actually moved.
  The check is mechanical: `git diff --numstat <file>` proportional to what changed.
- Format and trailer: `CLAUDE.md`. A prose sentence saying what **became true**, a long body
  explaining **why**.
- **No tool signature.** A commit message and a pull request body carry no `Co-Authored-By` of a
  model, no "generated with" line and no session link. `.claude/settings.json` sets `attribution`
  to empty; a line added by hand is removed before the commit.
- **The conversation stays out of the repository.** What the human wrote to the agent is not quoted,
  paraphrased or narrated in a commit, a pull request, an issue or a versioned file, unless they ask
  for that text to go there. The message says what became true and how it was verified.
- **Show the diff before committing**, and do not commit on your own initiative while the human is
  in the session. What the rule forbids is the opposite: reaching the end with three tasks done and
  no commit. A Stage carried out by the `stage-runner` subagent is the exception: it commits each
  task, and the human is shown the whole Stage before any push (skill `task-routing`).
- If another session edits the same file, check the result on `HEAD` and **not** in the tree: the
  gates run on the tree and what is delivered is `HEAD`. `git show HEAD:<file> | grep -c '<the
  inserted line>'` has to match the number of insertions.
- The documentation-closing commit is always the **last**: `git log --oneline <its hash>..HEAD`
  has to come out empty, otherwise the documentation gate reopens.

## The five levels, and why the last one has a name

**READ → WRITE → EXECUTE → NETWORK → DEPLOY**, and **one does not imply the next**: being able to
write is not being able to run, being able to run is not being able to reach the internet, and none
of that is being able to publish. Ask for, and use, the **smallest** level that solves the task.

Where the release branch deploys on push, the level that needs a name is **DEPLOY**, because it has
no door of its own: the step that publishes is the same `push` as always, and the only thing between
a wrong commit and production is this rule. That is why the merge that publishes has its own guard
(`tools/hook-guard-merge.mjs`) and why the order below is never anticipated.

A corollary about tooling: **development tooling must not ship in the production image.** Keep it
in a folder the build does not copy (`tools/` here), and say in `CLAUDE.md` which folders do ship.

## Push and PR

Fixed order, never anticipated: audit → documentation closes the stage → gates with evidence →
report → **one question to the human** → with their yes, `git push`, the PR and, once its checks
pass, **the merge into the integration branch**.

- **"Done" is not permission.** Neither is the approved plan, nor the approval of a previous stage.
  The push is the first irreversible step: from there on someone else can build on the work.
- **The question names the three steps, and one yes covers them, for this Stage only.** An issue for
  the harness (skill `docs-close-the-stage` §6) is a fourth step, when the question names it. A narrower
  answer ("only push") is followed as given. A red check, a conflict or a commit made after the yes
  that is not a merge of the integration branch → stop and ask again. First time,
  `git push -u origin <branch>`.
- **Merging the PR into the integration branch is the agent's only after a yes**, because joining
  the integration base is not done on one's own. Wait with `gh pr checks <n> --watch`; a repository
  with no checks merges on the gates of the report. **Into the release branch it never is**: there,
  merging is deploying. The guard learned the difference by asking GitHub for the target
  (`gh pr view <n> --json baseRefName`) and **denying everything not provably the integration
  branch** — no PR number in the command, `--admin`, a failing lookup, or no network all deny.
  ⚠️ So `gh pr merge` **always carries the number**: without it the command merges the PR of the
  current branch, which the guard has no way to check before answering.
- **The state board speaks of Stages, as they will read once merged**, and is written at the
  documentation closing. Push, PR and merge are asked of GitHub (`gh pr list`), never committed.
- `--force` on a branch already pushed is the human's decision, always.
- `.env`, service-account keys and real credentials never enter a commit — not in a doc, not in a
  fixture. A secret that reached git is **rotated**, not deleted: the old commit keeps it.
