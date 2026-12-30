#!/usr/bin/env node
/**
 * Desk test of the delivery hooks. Each case says what is EXPECTED, and the test fails
 * if the hook decides otherwise — including the cases that must PASS, which are the
 * ones a badly written guard breaks.
 *
 * Branch names come from tools/harness.config.json, so the cases are written against
 * `<integration>` and `<release>` and hold in any project.
 *
 * The merge guard finds a PR's target by ASKING GitHub, so those cases can only be
 * exercised where `gh` answers. `hooksTest.prToIntegration` and `hooksTest.prToRelease`
 * in the config name two real pull requests of the project (one whose base is the
 * integration branch, one whose base is the release branch). Without them, or without
 * `gh`, the cases are not skipped: they are REPLACED by ones asserting the fail-closed
 * behaviour, and the notice below says out loud what stopped being exercised. A test
 * that vanishes silently when the environment changes is the test that passes by
 * finding nothing.
 *
 */

import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function repoRoot() {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', timeout: 5000 }).trim();
  } catch {
    return process.cwd();
  }
}
const ROOT = repoRoot();
process.chdir(ROOT);
// the cases below run the hooks: their verdicts do not belong in this repository's run log
process.env.HARNESS_NO_LOG = '1';

let cfg = {};
try {
  cfg = JSON.parse(fs.readFileSync('tools/harness.config.json', 'utf8'));
} catch {
  /* defaults below */
}
const INT = cfg?.branches?.integration || 'develop';
const REL = cfg?.branches?.release || 'main';
const PR_INT = cfg?.hooksTest?.prToIntegration ?? null;
const PR_REL = cfg?.hooksTest?.prToRelease ?? null;

const ghBase = (n) => {
  try {
    return execFileSync('gh', ['pr', 'view', String(n), '--json', 'baseRefName', '-q', '.baseRefName'], {
      encoding: 'utf8',
      timeout: 15000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
};
const ghAnswersIntegration = PR_INT !== null && ghBase(PR_INT) === INT;
const ghAnswersRelease = PR_REL !== null && ghBase(PR_REL) === REL;

if (!ghAnswersIntegration || !ghAnswersRelease) {
  console.log('  NOTICE  the TARGET cases of the merge guard were not exercised against GitHub:');
  if (PR_INT === null || PR_REL === null)
    console.log('          `hooksTest.prToIntegration` / `prToRelease` are not set in tools/harness.config.json.');
  else console.log('          `gh` did not answer the base of the configured PRs (no network, no auth, or the PR is gone).');
  console.log('          In their place run the fail-closed cases, which is what the guard does in this environment.');
}

/**
 * The guard reads the CURRENT branch as one of its inputs: being on the release branch
 * and merging is publishing, and it denies. So the convergence cases can only assert
 * "pass" from a work branch. On the release branch they are not skipped: they assert the
 * denial, and the notice says so — a case that changes its expectation in silence is the
 * one that stops testing anything.
 */
const onRelease = (() => {
  try {
    return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8', timeout: 5000 }).trim() === REL;
  } catch {
    return false;
  }
})();
if (onRelease) {
  console.log(`  NOTICE  this checkout is ON the release branch (\`${REL}\`). The guard denies convergence here on`);
  console.log('          purpose, so the convergence cases assert that denial. Run from a work branch to exercise the pass.');
}
const converge = (cmd, why) => [cmd, onRelease ? 'deny' : 'pass', onRelease ? `${why} — denied here because the checkout is on \`${REL}\`` : why];

const cases = [
  // [ what the agent would try to run, expected: 'pass' | 'deny', why ]
  converge(`git merge ${INT}`, 'convergence: bringing the integration branch INTO the work branch'),
  converge(`git merge origin/${REL}`, 'convergence with the release branch, also inward'),
  converge(`git merge --no-ff ${INT}`, 'convergence with a flag'),
  ['git status', 'pass', 'not a merge'],
  ['git push origin my-branch', 'pass', 'a push is not this guard (it is the "ask" permission)'],
  ['echo "gh pr merge 20" > /tmp/x', 'pass', 'MENTION inside an echo, not an action — the measured false positive'],
  [`grep -rn "git merge ${REL}" docs/`, 'pass', 'a mention inside a grep'],

  // The PR-target rule: merging a PR is the agent's only into the integration branch.
  ghAnswersRelease
    ? [`gh pr merge ${PR_REL} --merge`, 'deny', 'THE REAL CASE: a PR whose base is the release branch — merging would be publishing']
    : ['gh pr merge 999999 --merge', 'deny', 'FAIL-CLOSED: a PR that does not exist, the lookup fails, and failing is denying'],
  ghAnswersIntegration
    ? [`gh pr merge ${PR_INT} --merge`, 'pass', 'a PR whose base is the integration branch — allowed']
    : ['gh pr merge 999998 --merge', 'deny', 'FAIL-CLOSED without a checkable PR: the base cannot be confirmed, and not confirming is denying'],
  ['gh pr merge --squash', 'deny', 'no number: gh uses the PR of the current branch and the guard has nothing to check'],
  [`gh pr merge ${PR_INT ?? 1} --merge --admin`, 'deny', '`--admin` overrides GitHub protections: never the agent\'s, not even into the integration branch'],

  // The main rule, learned by being broken: publishing is decided by INTENT.
  [
    `git switch ${REL} && git merge ${INT}`,
    'deny',
    'THE GAP: the guard used to read the CURRENT branch, which at the hook instant is not yet the release branch — and the shell then switched and merged',
  ],
  [`git checkout ${REL}; git merge ${INT}`, 'deny', 'the same gap with `;` and `checkout`'],
  [`git switch ${REL}&&git merge --no-ff ${INT}`, 'deny', 'the same with no spaces around `&&`'],
  converge(
    `git -c core.editor=true merge ${INT}`,
    'convergence with a valued option: the option matching has to accept `-c key=value`, or the guard vanishes and lets through even on the release branch',
  ),
  [
    `git push origin ${INT}:${REL}`,
    'deny',
    'publishes on the release branch without ever being on it — no current-branch check would see this',
  ],
  converge(
    `git switch feature/x && git merge ${INT}`,
    'switching to a WORK branch and converging is the move of the week; the guard cannot confuse `switch` with publishing',
  ),
];

let failures = 0;
/**
 * WARNING: the total counts what RAN, never a sum of the arrays above. It used to read
 * `cases.length + 1 + ruleCases.length + 1`, and the day a block of cases was added the
 * total stayed at 24 while 29 ran - a number in prose that does not recount, which is the
 * defect this harness has a whole check for. Every assertion passes through `pass()`.
 */
let ran = 0;
const pass = (ok, label, detail) => {
  ran++;
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!ok && detail) console.log(`        ${detail}`);
};
const guard = path.join(ROOT, 'tools', 'hook-guard-merge.mjs');

/** Runs one command through the merge guard and reports its verdict. `cwd` decides which
 *  repository the guard reads its branch and its configuration from. */
function runCase([cmd, expected, why, tool = 'Bash'], cwd = ROOT) {
  const input = JSON.stringify({ tool_name: tool, tool_input: { command: cmd } });
  let out = '';
  try {
    out = execFileSync('node', [guard], { input, encoding: 'utf8', cwd });
  } catch (e) {
    out = e.stdout ?? '';
  }
  let decision = 'pass';
  try {
    if (JSON.parse(out || '{}')?.hookSpecificOutput?.permissionDecision === 'deny') decision = 'deny';
  } catch {
    /* empty output = pass */
  }
  pass(decision === expected, `[${decision}] ${cmd}`, `expected ${expected} — ${why}`);
}

for (const c of cases) runCase(c);

/**
 * ⚠️ **The convergence PASS, exercised unconditionally — in a scratch repository.**
 *
 * The notice above is honest about what this checkout cannot test, and that was as far as
 * it went: in a repository whose integration and release branch are the same name, every
 * convergence case asserts a denial, and the half of the guard that lets real work through
 * is never run by anyone. A guard proven only to say no is proven to be a guard that says
 * no. So the pass is tested where it is meaningful: a throwaway git repository checked out on
 * a work branch, configured the way a destination is — integration `develop`, release `main`.
 * The guard reads its branch from its working directory, so nothing had to be added to the
 * guard itself; a switch that changes a guard's verdict from the environment is the first
 * thing anyone would reach for to defeat it.
 *
 * WARNING: what this block proves is the BRANCH half, not the configuration half. Built four
 * ways — with this config, with no config file at all, with this repository's own
 * `main`/`main`, and with the two branches inverted — only the inverted one changes any
 * verdict. So the config written here documents the intended destination shape and keeps the
 * fixture honest; it is not evidence that the guard reads the right repository's config. That
 * would need a case where reading the wrong one gives the wrong answer, and there is not one
 * here yet.
 */
{
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-test-'));
  const g = (...a) => execFileSync('git', a, { cwd: D, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    g('init', '-q', '-b', 'develop', '.');
    g('config', 'user.email', 'hooks-test@harness');
    g('config', 'user.name', 'hooks-test');
    fs.mkdirSync(path.join(D, 'tools'), { recursive: true });
    fs.writeFileSync(
      path.join(D, 'tools/harness.config.json'),
      JSON.stringify({ branches: { integration: 'develop', release: 'main', pushToReleaseDeploys: true } }, null, 2),
    );
    g('add', '-A');
    // `-c commit.gpgsign=false`: a machine that signs every commit by default would fail here on a
    // throwaway repository that has nothing to do with its signing key, and the failure arrives as
    // a bare exception with no stderr — the gate crashing instead of reporting. A scratch fixture
    // does not need a signature.
    g('-c', 'commit.gpgsign=false', 'commit', '-qm', 'base');
    g('switch', '-q', '-c', 'feature/x');
    console.log('  NOTICE  the convergence PASS runs in a scratch repository (develop/main, on `feature/x`),');
    console.log('          so it is exercised whatever branch and configuration this checkout has.');
    for (const c of [
      ['git merge develop', 'pass', 'convergence into a work branch is the move of the week and must not be denied'],
      ['git merge --no-ff develop', 'pass', 'the same with a flag'],
      ['git -c core.editor=true merge develop', 'pass', 'the same with a valued option, which the option matching has to accept'],
      ['git switch feature/y && git merge develop', 'pass', 'switching to another WORK branch and converging is not publishing'],
      ['git switch main && git merge develop', 'deny', 'and the denial still holds in the same repository: switching to the release branch and merging is publishing'],
    ]) runCase(c, D);
  } finally {
    fs.rmSync(D, { recursive: true, force: true });
  }
}

// the question hook
let ctx = '';
try {
  const s = execFileSync('node', ['tools/hook-question.mjs'], {
    input: JSON.stringify({ tool_name: 'AskUserQuestion', tool_input: {} }),
    encoding: 'utf8',
  });
  ctx = JSON.parse(s)?.hookSpecificOutput?.additionalContext ?? '';
} catch {
  /* fails below */
}
const hasTheFour =
  /bare identifiers/i.test(ctx) && /Recommended/.test(ctx) && /CONSEQUENCE/i.test(ctx) && /NOT change/.test(ctx);
pass(hasTheFour, 'the question hook injects the four rules');

/**
 * The hook that injects a scoped rule when the SHELL touches the file.
 *
 * Each case uses its own session, because deduplication is per session: without that
 * the second case would measure the cache instead of the match. And the state is
 * cleaned first — a test inheriting state from a previous run measures the previous run.
 *
 * A project adjusts the `paths:` of its rules to its own files, so the cases bring two rules of
 * their own, in a scratch repository. One more runs here, on the entry file every project has.
 */
const tmp = os.tmpdir();
for (const f of fs.readdirSync(tmp)) {
  if (f.startsWith(`claude-rules-injected-hooktest-${process.pid}-`)) fs.rmSync(path.join(tmp, f), { force: true });
}

const ruleCases = [
  ['injects', 'python - <<PY ... tests/foo/bar.spec.ts ... PY', 'a test file inside a heredoc: the case that motivated the hook'],
  ['injects', 'sed -i s/a/b/ .claude/skills/stage-plan/SKILL.md', 'a skill file: the writing rule'],
  ['injects', 'cat CLAUDE.md', 'the entry file: the writing rule'],
  ['nothing', 'git status --porcelain', 'mentions no path at all'],
  ['nothing', 'node tools/docs-check.mjs', 'a gate command on a path no scoped rule covers'],
];

const R = fs.mkdtempSync(path.join(tmp, 'hooks-rules-'));
execFileSync('git', ['init', '-q', R]);
fs.mkdirSync(path.join(R, '.claude/rules'), { recursive: true });
fs.writeFileSync(path.join(R, '.claude/rules/testing.md'), '---\npaths:\n  - "**/*.spec.*"\n  - "**/tests/**"\n---\n\n# Tests\n');
fs.writeFileSync(path.join(R, '.claude/rules/writing.md'), '---\npaths:\n  - ".claude/**"\n  - "CLAUDE.md"\n---\n\n# Writing\n');
const RULE_HOOK = path.join(ROOT, 'tools/hook-rule-by-path.mjs');

let i = 0;
for (const [expected, cmd, why] of ruleCases) {
  let out = '';
  try {
    out = execFileSync('node', [RULE_HOOK], {
      cwd: R,
      input: JSON.stringify({ session_id: `hooktest-${process.pid}-` + i++, tool_name: 'Bash', tool_input: { command: cmd } }),
      encoding: 'utf8',
    });
  } catch (e) {
    out = e.stdout ?? '';
  }
  const got = out.includes('additionalContext') ? 'injects' : 'nothing';
  pass(got === expected, `[${got}] ${why}`, `expected ${expected} - ${cmd}`);
}

const dedupInput = JSON.stringify({
  session_id: `hooktest-${process.pid}-dedup`,
  tool_name: 'Bash',
  tool_input: { command: 'sed -i s/a/b/ tests/x.spec.ts' },
});
const runDedup = () => {
  try {
    return execFileSync('node', [RULE_HOOK], { cwd: R, input: dedupInput, encoding: 'utf8' });
  } catch (e) {
    return e.stdout ?? '';
  }
};
const once = runDedup().includes('additionalContext') && !runDedup().includes('additionalContext');
pass(once, 'the same rule is not injected twice in the same session');
fs.rmSync(R, { recursive: true, force: true });
const here = spawnSync('node', [RULE_HOOK], {
  input: JSON.stringify({ session_id: `hooktest-${process.pid}-here`, tool_name: 'Bash', tool_input: { command: 'cat CLAUDE.md' } }),
  encoding: 'utf8',
}).stdout;
pass(here.includes('additionalContext'), "[injects] this repository's own rule for the entry file");

/**
 * The verification hooks — the guard on test files, the guard on new dependencies, the after-edit
 * checks and the stop gate. All of them run in a scratch repository configured like a destination
 * (`src/`, `tests/`, `*.spec.ts`), because what they read is the repository's own diff and config:
 * run against this checkout they would measure whatever this branch happens to have changed.
 * The registry lookup is off (`HARNESS_NO_NETWORK=1`): a desk test that needs the internet is a
 * test that fails on a plane, and the decision it would exercise is the question, which still runs.
 */
{
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-verify-'));
  const g = (...a) => execFileSync('git', a, { cwd: D, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(D, rel)), { recursive: true });
    fs.writeFileSync(path.join(D, rel), text);
  };
  const hook = (script, input, args = []) => {
    const r = spawnSync('node', [path.join(ROOT, 'tools', script), ...args], {
      cwd: D,
      input: JSON.stringify({ cwd: D, ...input }),
      encoding: 'utf8',
      env: { ...process.env, HARNESS_NO_NETWORK: '1' },
      timeout: 60000,
    });
    let json = {};
    try {
      json = JSON.parse(r.stdout || '{}');
    } catch {
      /* not JSON: compared as text below */
    }
    return { status: r.status, out: r.stdout || '', err: r.stderr || '', json };
  };
  const decision = (r) => r.json?.hookSpecificOutput?.permissionDecision || 'pass';
  const session = `hooktest-verify-${process.pid}`;
  try {
    g('init', '-q', '-b', 'develop', '.');
    g('config', 'user.email', 'hooks-test@harness');
    g('config', 'user.name', 'hooks-test');
    write(
      'tools/harness.config.json',
      JSON.stringify(
        {
          paths: { sourceRoots: ['src'], testRoots: ['tests'], stages: 'docs/stages' },
          tests: { filePatterns: ['**/*.spec.ts'] },
          verification: {
            afterEdit: [
              { files: ['src/bad*.ts'], command: 'node -e "console.error(\'type error here\'); process.exit(1)"' },
              { files: ['src/*.ts'], command: 'node -e "process.exit(0)"' },
            ],
          },
        },
        null,
        2,
      ),
    );
    write('src/a.ts', 'export const a = 1;\n');
    write('tests/a.spec.ts', "it('a is one', () => {\n  expect(a).toBe(1);\n  expect(a).not.toBe(2);\n});\n");
    g('add', '-A');
    g('-c', 'commit.gpgsign=false', 'commit', '-qm', 'base');
    console.log('  NOTICE  the verification hooks run in a scratch repository, with the registry lookup off.');

    // — the guard on test files
    const spec = path.join(D, 'tests/a.spec.ts');
    const edit = (old_string, new_string, file = spec) => hook('hook-guard-tests.mjs', { tool_name: 'Edit', tool_input: { file_path: file, old_string, new_string } });
    pass(decision(edit('  expect(a).not.toBe(2);\n', '')) === 'ask', '[ask] an edit that deletes an assertion from a test');
    pass(decision(edit("it('a is one'", "it.skip('a is one'")) === 'ask', '[ask] an edit that adds a skip to a test');
    pass(decision(edit("it('a is one'", "it.only('a is one'")) === 'ask', '[ask] an edit that adds `.only`, which silently skips every other case');
    pass(decision(edit('  expect(a).toBe(1);\n', '  expect(a).toBe(1);\n  expect(typeof a).toBe(\'number\');\n')) === 'pass', '[pass] an edit that ADDS an assertion');
    pass(
      decision(hook('hook-guard-tests.mjs', { tool_name: 'Write', tool_input: { file_path: path.join(D, 'tests/new.spec.ts'), content: '' } })) === 'pass',
      '[pass] writing a NEW test file weakens nothing',
    );
    pass(decision(edit('export const a = 1;', '', path.join(D, 'src/a.ts'))) === 'pass', '[pass] an edit to source code is not this guard');

    // — the guard on new dependencies
    const bash = (command) => hook('hook-guard-deps.mjs', { tool_name: 'Bash', tool_input: { command } });
    pass(decision(bash('npm install')) === 'pass', '[pass] a bare install installs what the manifest already declares');
    pass(decision(bash('pip install -r requirements.txt')) === 'pass', '[pass] installing from a requirements file');
    pass(decision(bash('npm i -D left-pad')) === 'ask', '[ask] adding a named npm package is a material fork');
    pass(decision(bash('yarn add react@18 && npm test')) === 'ask', '[ask] the same inside a chain, with a version pin');
    pass(decision(bash('python -m pip install requests')) === 'ask', '[ask] pip through python -m');
    pass(decision(bash('echo "npm install x"')) === 'pass', '[pass] a MENTION inside an echo is not an install');

    // — the after-edit checks
    write('src/bad.ts', 'x');
    const after = (file) => hook('hook-after-tool.mjs', { session_id: session, tool_name: 'Edit', tool_input: { file_path: path.join(D, file) } });
    const bad = after('src/bad.ts');
    pass(bad.status === 2 && /type error here/.test(bad.err), '[exit 2] a failing after-edit check goes back to the agent with its output', `status ${bad.status}`);
    fs.rmSync(path.join(D, 'src/bad.ts'));
    const good = after('src/a.ts');
    pass(good.status === 0 && !good.out && !good.err, '[silent] a passing after-edit check prints nothing');

    // — the stop gate
    for (const f of fs.readdirSync(os.tmpdir())) if (f.startsWith(`claude-verify-${session}`)) fs.rmSync(path.join(os.tmpdir(), f), { force: true });
    const stop = () => hook('hook-stop-gate.mjs', { session_id: session, hook_event_name: 'Stop' });
    hook('hook-stop-gate.mjs', { session_id: session }, ['--baseline']);
    const quiet = stop();
    pass(!quiet.out.trim(), '[silent] the stop gate says nothing when the session changed nothing');

    write('src/a.ts', 'export const a = 2;\n');
    after('src/a.ts');
    const first = stop();
    const reason = first.json?.reason || '';
    pass(
      first.json?.decision === 'block' && /no test command ran/.test(reason) && /no test file did/.test(reason) && /no document did/.test(reason),
      '[block] code changed with no test run, no test change and no document change — the three questions the human used to ask',
      reason.slice(0, 200),
    );
    const second = stop();
    pass(
      !second.json?.decision && /answered by the agent instead of fixed/.test(second.json?.systemMessage || ''),
      '[allow + tell the human] stopping again on the same findings ends the turn and shows the list',
    );

    write('tests/a.spec.ts', "it('a is two', () => {\n  expect(a).toBe(2);\n  expect(a).not.toBe(1);\n});\n");
    write('docs/a.md', 'a is two now\n');
    hook('hook-after-tool.mjs', { session_id: session, tool_name: 'Bash', tool_input: { command: 'npx jest tests/a.spec.ts' } });
    const green = stop();
    pass(!green.out.trim(), '[silent] tests ran after the last edit, a test and a document changed — the gate passes', green.out.slice(0, 200));

    // The marker is assembled so this file does not carry one itself: the stop gate reads this
    // repository's own diff, and a literal marker here would be reported as unfinished work.
    write('src/a.ts', 'export const a = 2; // ' + 'TODO handle three\n');
    after('src/a.ts');
    const stale = stop();
    pass(
      stale.json?.decision === 'block' && /AFTER the last test run/.test(stale.json.reason) && /TODO handle three/.test(stale.json.reason),
      '[block] an edit after the last test run, and a TODO added in code',
      (stale.json?.reason || '').slice(0, 200),
    );

    write('src/a.ts', 'export const a = 2;\n');
    write('docs/stages/s1.md', '- [x] first\n- [ ] second\n');
    after('src/a.ts');
    hook('hook-after-tool.mjs', { session_id: session, tool_name: 'Bash', tool_input: { command: 'npm test' } });
    const plan = stop();
    pass(plan.json?.decision === 'block' && /1 unchecked item/.test(plan.json.reason), '[block] an unchecked item in a Stage plan this session touched', (plan.json?.reason || '').slice(0, 200));

    // — a plan whose tasks are all pending is a proposal: it is asked for the attack, not for its criteria
    const planned = (status, section) => {
      write('docs/stages/s1.md', `## State\n\n| # | Task | Status | Commit |\n|---|---|---|---|\n| 1 | first | ${status} | — |\n| 2 | second | pending | — |\n\n${section}\n## Acceptance criteria\n\n- [ ] it holds\n`);
      return stop().json?.reason || '';
    };
    const HEAD = '## The proposal, attacked\n\n| Option | Cost at the real volume | Each part: what breaks without it, and what it repeats | What argues against it |\n|---|---|---|---|\n';
    const missing = planned('pending', '');
    pass(/has no table under/.test(missing) && !/unchecked item/.test(missing), '[block] a plan not started, with no attack on its proposal — and its open criteria are not asked about', missing.slice(0, 200));
    pass(/empty cell/.test(planned('pending', HEAD + '| **one key** | 1 write | the order | |\n')), '[block] an empty cell in the attack');
    pass(/empty cell/.test(planned('pending', HEAD + '| **one key** | 1 write | … | none found: ran to the end |\n')), '[block] a cell left as the template has it');
    pass(/has no table under/.test(planned('pending', HEAD)), '[block] a table with a head and no option');
    pass(!planned('pending', HEAD + '| **one key** | 1 write | the order | none found: ran to the end |\n'), '[silent] a plan not started, with every cell answered');
    pass(!planned('pending', '## The proposal, attacked\n\nNo choice: the contract fixes the format.\n'), '[silent] a plan that says why there was nothing to choose');
    pass(/has no table under/.test(planned('pending', '## The proposal, attacked\n\nNo choice:\n')), '[block] "No choice" with no reason');
    pass(/1 unchecked item/.test(planned('done', '')), '[block] once a task moves, the open criteria are asked about again');

    // — a plan whose tasks are all done is asked what got past its checks
    const finished = (answer, status = 'done') => {
      write('docs/stages/s1.md', `## State\n\n| # | Task | Status | Commit |\n|---|---|---|---|\n| 1 | first | done | — |\n| 2 | second | ${status} | — |\n\n${answer}\n\n## Acceptance criteria\n\n- [x] it holds\n`);
      return stop().json?.reason || '';
    };
    const commit = (subject) => {
      g('add', '-A');
      g('-c', 'commit.gpgsign=false', 'commit', '-qm', subject);
    };
    const lessons = (...rows) => write('docs/dev/lessons-learned.md', ['| # | Date | What escaped | Why it happened | Why nothing caught it |', '|---|---|---|---|---|', ...rows].join('\n') + '\n');
    pass(!finished(''), '[silent] a finished plan in a project with no lessons file');
    lessons('| L1 | 2026-01-01 | a stale line | the code moved | only dates are compared |', '| L2 | 2026-01-01 | a limit ignored | the name was old | |');
    write('src/c.ts', 'export const c = 1;\n');
    commit('fix: c is one');
    write('docs/other.md', 'x\n');
    commit('docs: a page that corrects nothing');
    write('docs/dev/state.md', 'pushed\n');
    commit('docs: the board says it is pushed');
    const asked = finished('');
    pass(/does not say what escaped/.test(asked), '[block] a finished plan that does not say what escaped', asked.slice(0, 200));
    pass(/fix: c is one/.test(asked) && /the board says it is pushed/.test(asked) && !/corrects nothing/.test(asked), '[block] it is shown the fixes and the commits that touched only the board', asked.slice(0, 600));
    pass(/does not say what escaped/.test(finished('**What escaped:** —')), '[block] the answer left as the template has it');
    pass(/does not say what escaped/.test(finished('**What escaped:** nothing')), '[block] "nothing" with no reason');
    pass(!/escaped/.test(finished('**What escaped:** —', 'in progress')), '[silent] a plan with a task still in progress is not asked yet');
    pass(/names L9/.test(finished('**What escaped:** L1, L9')), '[block] a lesson that has no row');
    pass(/names L2/.test(finished('**What escaped:** L2')), '[block] a lesson with an empty cell');
    pass(!finished('**What escaped:** nothing — the one fix is of a defect its own test showed'), '[silent] nothing escaped, with the reason');
    pass(!finished('**What escaped:** L1'), '[silent] a lesson with every cell filled');
    commit('docs: the Stage is closed');
    write('src/c.ts', 'export const c = 2;\n');
    commit('fix: c is two');
    g('update-ref', 'refs/remotes/origin/develop', 'HEAD');
    pass(!/finished before/.test(stop().json?.reason || ''), '[silent] a fix that is already on the integration branch');
    g('update-ref', '-d', 'refs/remotes/origin/develop');
    write('docs/other.md', 'y\n');
    const late = stop().json?.reason || '';
    pass(/finished before these corrections/.test(late) && /c is two/.test(late) && !/c is one/.test(late), '[block] a fix committed after the plan was closed asks again, and names only that fix', late.slice(0, 600));
    pass(!/finished before/.test(finished('**What escaped:** L1 (and the fix of c, which L1 covers)')), '[silent] the plan brought up to date after that fix');
  } finally {
    fs.rmSync(D, { recursive: true, force: true });
    for (const f of fs.readdirSync(os.tmpdir())) if (f.startsWith(`claude-verify-${session}`)) fs.rmSync(path.join(os.tmpdir(), f), { force: true });
  }
}

/**
 * The stop gate asks a session only about what THAT session changed, and does not let go of a red
 * test on the second try. Another session in the same folder used to be held for work it never did.
 */
{
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-stop-'));
  const g = (...a) => execFileSync('git', a, { cwd: D, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(D, rel)), { recursive: true });
    fs.writeFileSync(path.join(D, rel), text);
  };
  const prefix = `hooktest-stop-${process.pid}`;
  const run = (script, session, input, args = []) => {
    const r = spawnSync('node', [path.join(ROOT, 'tools', script), ...args], {
      cwd: D,
      input: JSON.stringify({ cwd: D, session_id: `${prefix}-${session}`, ...input }),
      encoding: 'utf8',
      timeout: 60000,
    });
    try {
      return JSON.parse(r.stdout || '{}');
    } catch {
      return {};
    }
  };
  const start = (s) => run('hook-stop-gate.mjs', s, {}, ['--baseline', '--track']);
  const stop = (s) => run('hook-stop-gate.mjs', s, { hook_event_name: 'Stop' });
  const edit = (s, rel, text) => {
    write(rel, text);
    run('hook-after-tool.mjs', s, { tool_name: 'Edit', tool_input: { file_path: path.join(D, rel) } });
  };
  const shell = (s, command, work = () => {}, event = 'PostToolUse', more = {}) => {
    const call = { tool_name: 'Bash', tool_use_id: `t-${Math.random()}`, tool_input: { command } };
    run('hook-after-tool.mjs', s, { ...call, hook_event_name: 'PreToolUse' }, ['--before']);
    work();
    run('hook-after-tool.mjs', s, { ...call, hook_event_name: event, ...more });
  };
  const red = (s, command = 'npx jest', more = {}) => shell(s, command, undefined, 'PostToolUseFailure', more);
  try {
    g('init', '-q', '-b', 'develop', '.');
    g('config', 'user.email', 'hooks-test@harness');
    g('config', 'user.name', 'hooks-test');
    write('tools/harness.config.json', JSON.stringify({ paths: { sourceRoots: ['src'] }, tests: { filePatterns: ['**/*.spec.ts'] } }));
    write('src/a.ts', 'export const a = 1;\n');
    write('src/b.ts', 'export const b = 1;\n');
    g('add', '-A');
    g('-c', 'commit.gpgsign=false', 'commit', '-qm', 'base');
    console.log('  NOTICE  the per-session stop gate runs in a scratch repository.');

    write('src/b.ts', 'export const b = 2; // dirty before the session\n');
    start('reader');
    write('src/a.ts', 'export const a = 9; // another session\n');
    shell('reader', 'git status');
    pass(!stop('reader').decision, '[silent] a session that only read is not asked about the changes of others', JSON.stringify(stop('reader')).slice(0, 200));

    start('editor');
    edit('editor', 'src/a.ts', 'export const a = 2;\n');
    const own = stop('editor').reason || '';
    pass(/src\/a\.ts/.test(own) && !/src\/b\.ts/.test(own), '[block] only the files this session edited are named', own.slice(0, 200));

    start('sheller');
    shell('sheller', 'node gen.js', () => write('src/c.ts', 'export const c = 1;\n'));
    pass(/src\/c\.ts/.test(stop('sheller').reason || ''), '[block] a file the shell wrote counts as this session\'s');

    start('breaker');
    shell('breaker', 'node gen.js', () => write('src/d.ts', 'export const d = 1;\n'), 'PostToolUseFailure');
    pass(/src\/d\.ts/.test(stop('breaker').reason || ''), '[block] also when the command that wrote it failed');

    start('late');
    edit('late', 'src/a.ts', 'export const a = 3;\n');
    shell('late', 'npx jest');
    shell('late', 'node gen.js', () => write('src/a.ts', 'export const a = 4;\n'));
    pass(/AFTER the last test run/.test(stop('late').reason || ''), '[block] a shell edit after the tests moves the clock');

    start('red');
    edit('red', 'src/a.ts', 'export const a = 5;\n');
    red('red');
    const tries = [stop('red'), stop('red'), stop('red')];
    pass(tries.slice(0, 2).every((r) => r.decision === 'block' && /last test run FAILED/.test(r.reason)), '[block] a failing test holds the turn twice, not once', tries.map((r) => r.decision || 'let go').join(' '));
    pass(!tries[2].decision && /FAILING/.test(tries[2].systemMessage || ''), '[allow + tell the human] the third try ends the turn and says the tests are red');

    start('healed');
    edit('healed', 'src/a.ts', 'export const a = 6;\n');
    write('tests/a.spec.ts', "it('a', () => {});\n");
    run('hook-after-tool.mjs', 'healed', { tool_name: 'Write', tool_input: { file_path: path.join(D, 'tests/a.spec.ts') } });
    edit('healed', 'docs/a.md', 'a is six\n');
    shell('healed', 'npx jest');
    pass(!stop('healed').decision, '[silent] green tests, a test and a document: it passes');
    red('healed');
    pass(/FAILED/.test(stop('healed').reason || ''), '[block] a test that goes red after the pass, with no new change, is still seen');
    shell('healed', 'npx jest');
    pass(!stop('healed').decision, '[silent] and a green run clears it');
    red('healed', 'npx jest && git push');
    pass(!/FAILED/.test(stop('healed').reason || ''), '[pass] a failure that may belong to a later command is not called a red test');
    red('healed', 'npx jest', { is_interrupt: true });
    pass(!/FAILED/.test(stop('healed').reason || ''), '[pass] an interrupted run is not a red test');

    const settings = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude/settings.json'), 'utf8')).hooks;
    const wired = (event) => (settings[event] || []).flatMap((h) => h.hooks.map((x) => x.command));
    pass(wired('SessionStart').some((c) => /--baseline --track/.test(c)) && wired('PreToolUse').some((c) => /hook-after-tool\.mjs --before/.test(c)) && wired('PostToolUseFailure').some((c) => /hook-after-tool/.test(c)), '[wired] the settings call all three');
    pass(settings.SessionStart.some((e) => e.matcher.split('|').includes('fork') && e.hooks.some((x) => /--baseline --track/.test(x.command))), '[wired] a forked session records its baseline too: without it, it is asked about the changes of others');
  } finally {
    fs.rmSync(D, { recursive: true, force: true });
    for (const f of fs.readdirSync(os.tmpdir())) if (f.startsWith(`claude-verify-${prefix}`)) fs.rmSync(path.join(os.tmpdir(), f), { force: true });
  }
}

/**
 * The doors the publishing guard, the dependency guard and the test clock once left open. Each row
 * is a command that was let through (or counted) and must not be, beside the ordinary commands that
 * a tighter guard must keep passing.
 */
{
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-doors-'));
  const g = (...a) => execFileSync('git', a, { cwd: D, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const session = `hooktest-doors-${process.pid}`;
  const stateOf = path.join(os.tmpdir(), `claude-verify-${session}.json`);
  try {
    g('init', '-q', '-b', 'main', '.');
    g('config', 'user.email', 'hooks-test@harness');
    g('config', 'user.name', 'hooks-test');
    fs.mkdirSync(path.join(D, 'tools'), { recursive: true });
    fs.writeFileSync(
      path.join(D, 'tools/harness.config.json'),
      JSON.stringify({ branches: { integration: 'develop', release: 'main', pushToReleaseDeploys: true } }),
    );
    g('add', '-A');
    g('-c', 'commit.gpgsign=false', 'commit', '-qm', 'base');
    console.log('  NOTICE  the open-door cases run in a scratch repository (develop/main).');

    for (const c of [
      ['git push', 'deny', 'a bare push from the release branch publishes it'],
      ['git push origin', 'deny', 'the same naming only the remote'],
      ['git push -u origin HEAD', 'deny', 'HEAD is the release branch here'],
      ['git push --dry-run origin main', 'pass', 'a dry run publishes nothing'],
      ['git push --tags', 'pass', 'tags only, no branch moves'],
    ]) runCase(c, D);

    g('switch', '-q', '-c', 'feature/x');
    for (const c of [
      ['git push', 'pass', 'a bare push of a work branch'],
      ['git push -u origin feature/x', 'pass', 'publishing a work branch'],
      ['git push origin HEAD', 'pass', 'HEAD is the work branch'],
      ['git push origin main --force', 'deny', 'the release name is not the last word'],
      ['git -C . push origin main', 'deny', 'a global option before `push`'],
      ['git push origin +HEAD:refs/heads/main', 'deny', 'a forced, fully qualified refspec'],
      ['git push origin :main', 'deny', 'deleting the release branch'],
      ['git push --all origin', 'deny', 'every branch includes the release branch'],
      ['git push --mirror', 'deny', 'a mirror includes the release branch'],
      ['git push origin $BRANCH', 'deny', 'a destination that cannot be read cannot be allowed'],
      ['bash -c "git push origin main"', 'deny', 'a shell inside the shell'],
      ['powershell -NoProfile -Command "git push origin main"', 'deny', 'the same through PowerShell'],
      ['& git push origin main', 'deny', 'the PowerShell call operator'],
      ['echo "$(git push origin main)"', 'deny', 'a substitution runs even inside quotes'],
      ['git switch main && git push', 'deny', 'switching to the release branch and pushing'],
      ['gh api -X PUT repos/o/r/pulls/1/merge', 'deny', 'merging through the API'],
      ['gh api repos/o/r/git/refs/heads/main -X PATCH -f sha=abc', 'deny', 'moving the release ref through the API'],
      ['gh api repos/o/r/pulls/1', 'pass', 'reading through the API'],
      ['git commit -m "never git push origin main"', 'pass', 'a mention inside a commit message'],
      ["cat <<'DOC' > notes.md\ngit push origin main\nDOC", 'pass', 'a mention inside a heredoc body'],
    ]) runCase(c, D);

    // What the clean-context review got through, or saw refused without reason.
    const here = D.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`);
    for (const c of [
      ['git push -n --no-dry-run origin main', 'deny', 'a later --no-dry-run turns the dry run off'],
      ['git push -on origin main', 'deny', '-on is a push option, not a dry run'],
      ['git -c push.default=matching push', 'deny', 'configuration given on the command line counts'],
      ['git -c alias.p=push p origin main', 'deny', 'so does an alias given there'],
      ['GIT_CONFIG_COUNT=1 git push', 'deny', 'configuration from the environment cannot be read'],
      ['git config alias.p push && git p origin main', 'deny', 'an alias created in the same line'],
      ['if git push origin main; then :; fi', 'deny', 'a compound command'],
      ['while git push origin main; do break; done', 'deny', 'a loop condition'],
      ['git push origin ma\\in', 'deny', 'a backslash inside the name'],
      ['git push origin {main,feature/x}', 'deny', 'brace expansion'],
      ["echo 'git push origin main' | bash", 'deny', 'a shell reading its script from a pipe'],
      ["bash <<< 'git push origin main'", 'deny', 'a here-string'],
      ['cat <<EOF\n$(git push origin main)\nEOF', 'deny', 'a substitution runs inside an unquoted heredoc'],
      ['echo "$(git push origin main # don\'t\n)"', 'deny', 'an apostrophe in a comment'],
      ['git switch main && git switch - && git push origin HEAD', 'pass', 'going back to the work branch'],
      ['sudo -u root git push origin main', 'deny', 'a wrapper with a valued option'],
      ['timeout -s KILL 10 git push origin main', 'deny', 'the same'],
      ['echo main | xargs git push origin', 'deny', 'the destination arrives on standard input'],
      ['find . -maxdepth 0 -exec git push origin main ;', 'deny', 'find -exec'],
      ['wsl git push origin main', 'deny', 'through WSL'],
      ["git push origin ('ma'+'in')", 'deny', 'a PowerShell expression', 'PowerShell'],
      ['<# x #> git push origin main', 'deny', 'a PowerShell block comment', 'PowerShell'],
      ['1 | %{git push origin main}', 'deny', 'a script block', 'PowerShell'],
      ['if($true){git push origin main}', 'deny', 'a script block after a condition', 'PowerShell'],
      ["Start-Process git -ArgumentList 'push','origin','main'", 'deny', 'Start-Process', 'PowerShell'],
      ['powershell "git push origin main"', 'deny', 'a bare argument is a command'],
      ['powershell -comm "git push origin main"', 'deny', 'an abbreviated -Command'],
      ['powershell -ec ZwBpAHQA', 'deny', 'an encoded script cannot be read'],
      ['gh api graphql --input body.json', 'deny', 'a mutation in a file cannot be read'],
      ['gh api graphql -f query="mutation { enqueuePullRequest(input:{}) { clientMutationId } }"', 'deny', 'the merge queue'],
      ['gh api -X PUT $U', 'deny', 'an endpoint held in a variable'],
      ['gh api -X POST repos/o/r/issues/1/comments -f body="never touch heads/main"', 'pass', 'the branch named in a comment body'],
      ['gh api -X POST repos/o/r/merges -f base=main -f head=x', 'deny', 'the merges endpoint'],
      [`cd ${here} && git push -u origin HEAD`, 'pass', 'a Git Bash path on Windows'],
      ['git checkout main -- README.md && git push origin feature/x', 'pass', 'restoring a file is not switching'],
      ['git commit -m "docs: run `git push origin main` only after approval"', 'pass', 'a backtick is an escape in PowerShell', 'PowerShell'],
      ['git push origin main', 'deny', 'and a plain push is still denied from PowerShell', 'PowerShell'],
      ['git send-pack origin main', 'deny', 'send-pack'],
      ['git push --branches', 'deny', 'every branch'],
    ]) runCase(c, D);

    g('switch', '-q', 'main');
    for (const c of [
      ['git pull', 'deny', 'pull on the release branch'],
      ['git rebase feature/x', 'deny', 'rebase on the release branch'],
      ['git cherry-pick abc1234', 'deny', 'cherry-pick on the release branch'],
    ]) runCase(c, D);
    g('switch', '-q', 'feature/x');
    g('config', 'remote.pushDefault', 'pub');
    g('config', 'remote.pub.push', 'HEAD:refs/heads/main');
    runCase(['git push', 'deny', 'remote.pushDefault decides where a bare push goes'], D);
    g('config', '--unset', 'remote.pushDefault');

    const deps = (command, tool_name = 'Bash') => {
      const r = spawnSync('node', [path.join(ROOT, 'tools/hook-guard-deps.mjs')], {
        cwd: D,
        input: JSON.stringify({ cwd: D, tool_name, tool_input: { command } }),
        encoding: 'utf8',
        env: { ...process.env, HARNESS_NO_NETWORK: '1' },
      });
      return r.stdout.includes('"ask"') ? 'ask' : 'pass';
    };
    pass(deps('npm --prefix app install left-pad') === 'ask', '[ask] an option before the subcommand (npm)');
    pass(deps('pnpm --filter web add left-pad') === 'ask', '[ask] an option before the subcommand (pnpm)');
    pass(deps('yarn workspace web add left-pad') === 'ask', '[ask] adding to one workspace');
    pass(deps('npm i left-pad', 'PowerShell') === 'ask', '[ask] the same from PowerShell');
    pass(deps('git commit -m "x && npm install y"') === 'pass', '[pass] an install quoted in a commit message');
    pass(deps("cat <<'DOC' > notes.md\nnpm install y\nDOC") === 'pass', '[pass] an install quoted in a heredoc body');

    for (const cmd of [
      'npm -C app install left-pad',
      'npm --loglevel silent install left-pad',
      'pip --cache-dir /tmp/c install requests',
      'npm in left-pad',
      'npm isntall left-pad',
      'bun a left-pad',
      'py -m pip install requests',
      'python3.12 -m pip install requests',
    ])
      pass(deps(cmd) === 'ask', `[ask] ${cmd}`);

    const counted = (command, tool_name = 'Bash') => {
      fs.rmSync(stateOf, { force: true });
      spawnSync('node', [path.join(ROOT, 'tools/hook-after-tool.mjs')], {
        cwd: D,
        input: JSON.stringify({ cwd: D, session_id: session, tool_name, tool_input: { command } }),
        encoding: 'utf8',
      });
      try {
        return Boolean(JSON.parse(fs.readFileSync(stateOf, 'utf8')).lastTestRun);
      } catch {
        return false;
      }
    };
    for (const cmd of ['echo jest', 'grep -rn jest .', 'npm install -D jest', 'npx jest || true', 'git commit -m "ran npm test"', 'type jest.config.js', 'vim jest.config.js', 'Copy-Item jest.config.js x', 'npx eslint jest.config.js', 'npx prettier --write jest.config.js', 'npx jest --listTests', 'npx vitest list', 'npm rm jest'])
      pass(!counted(cmd), `[not a test run] ${cmd}`);
    for (const cmd of ['npx jest', 'cd app && npm test', 'CI=1 yarn test', 'node_modules/.bin/jest', 'python -m pytest', 'go test ./...'])
      pass(counted(cmd), `[test run] ${cmd}`);
    pass(counted('npx jest', 'PowerShell'), '[test run] a test run from PowerShell');
  } finally {
    fs.rmSync(D, { recursive: true, force: true });
    fs.rmSync(stateOf, { force: true });
  }

  // A guard the settings do not wire to a shell is a guard that never runs on it.
  const wiring = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude/settings.json'), 'utf8')).hooks;
  for (const event of ['PreToolUse', 'PostToolUse'])
    for (const entry of wiring[event].filter((e) => /\bBash\b/.test(e.matcher)))
      pass(/\bPowerShell\b/.test(entry.matcher), `[wired] ${event} "${entry.matcher}" also watches PowerShell`);
}

/**
 * The git `pre-push` hook: the net under the guard above. git hands it the refs being sent, so there
 * is no command line to misread. Exercised with real pushes into a throwaway bare repository.
 */
{
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-prepush-'));
  const work = path.join(D, 'work');
  const g = (...a) => spawnSync('git', a, { cwd: work, encoding: 'utf8' });
  try {
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', path.join(D, 'server.git')]);
    execFileSync('git', ['init', '-q', '-b', 'feature/x', work]);
    g('config', 'user.email', 'hooks-test@harness');
    g('config', 'user.name', 'hooks-test');
    fs.mkdirSync(path.join(work, 'tools'), { recursive: true });
    fs.writeFileSync(
      path.join(work, 'tools/harness.config.json'),
      JSON.stringify({ branches: { integration: 'develop', release: 'main', pushToReleaseDeploys: true } }),
    );
    g('add', '-A');
    g('-c', 'commit.gpgsign=false', 'commit', '-qm', 'base');
    g('remote', 'add', 'origin', path.join(D, 'server.git'));
    g('config', 'core.hooksPath', path.join(ROOT, '.githooks'));
    console.log('  NOTICE  the pre-push cases push into a throwaway bare repository.');
    const push = (...a) => g('push', ...a);
    const refused = (...a) => {
      const r = push(...a);
      return r.status !== 0 && /pre-push/.test(r.stderr);
    };
    pass(push('origin', 'feature/x').status === 0, '[pre-push lets through] a work branch');
    pass(refused('origin', 'HEAD:main'), '[pre-push refuses] a work branch pushed onto the release branch');
    pass(push('--no-verify', 'origin', 'HEAD:main').status === 0, '[pre-push lets through] --no-verify, the door for the human');
    pass(refused('origin', ':main'), '[pre-push refuses] deleting the release branch');
    pass(push('origin', 'HEAD:maintenance').status === 0, '[pre-push lets through] a branch whose name only starts like it');
  } finally {
    fs.rmSync(D, { recursive: true, force: true });
  }

  // …and the agent does not get to take the net away.
  for (const c of [
    ['git push --no-verify origin feature/x', 'deny', '--no-verify skips the pre-push hook'],
    ['git -c core.hooksPath=/dev/null push origin feature/x', 'deny', 'so does pointing the hooks elsewhere'],
    ['git config core.hooksPath /dev/null', 'deny', 'repointing the hooks'],
    ['git config --unset core.hooksPath', 'deny', 'or unsetting them'],
    ['git config core.hooksPath .githooks', 'pass', 'turning the hook on'],
    ['git config --get core.hooksPath', 'pass', 'reading it'],
  ]) runCase(c);
}

/**
 * The run log and the report: what each gate decided, and what a session cost. A measure nobody
 * can check is worse than none, so the report is run over a transcript whose answer is known.
 */
{
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-log-'));
  const g = (...a) => execFileSync('git', a, { cwd: D, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const log = path.join(D, '.harness/runs.jsonl');
  const events = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  const session = `hooktest-log-${process.pid}`;
  const env = { ...process.env, HARNESS_NO_LOG: '', HARNESS_NO_NETWORK: '1' };
  const hook = (script, input) =>
    spawnSync('node', [path.join(ROOT, 'tools', script)], { cwd: D, env, encoding: 'utf8', input: JSON.stringify({ cwd: D, session_id: session, ...input }) });
  const bash = (script, command) => hook(script, { tool_name: 'Bash', tool_input: { command } });
  try {
    g('init', '-q', '-b', 'develop', '.');
    g('config', 'user.email', 'hooks-test@harness');
    g('config', 'user.name', 'hooks-test');
    fs.mkdirSync(path.join(D, 'tools'), { recursive: true });
    fs.mkdirSync(path.join(D, 'src'), { recursive: true });
    const config = { branches: { integration: 'develop', release: 'main' }, paths: { sourceRoots: ['src'] } };
    fs.writeFileSync(path.join(D, 'tools/harness.config.json'), JSON.stringify(config));
    fs.writeFileSync(path.join(D, 'src/a.ts'), 'export const a = 1;\n');
    g('add', '-A');
    g('-c', 'commit.gpgsign=false', 'commit', '-qm', 'base');
    console.log('  NOTICE  the run log and the report run in a scratch repository.');

    bash('hook-guard-merge.mjs', 'git push origin main # secret-token-123');
    bash('hook-guard-deps.mjs', 'npm i left-pad');
    bash('hook-after-tool.mjs', 'npx jest');
    spawnSync('node', [path.join(ROOT, 'tools/hook-stop-gate.mjs'), '--baseline'], { cwd: D, env, input: JSON.stringify({ cwd: D, session_id: session }) });
    fs.writeFileSync(path.join(D, 'src/a.ts'), 'export const a = 2;\n');
    hook('hook-stop-gate.mjs', { hook_event_name: 'Stop' });
    const seen = events().map((e) => `${e.gate}:${e.outcome}`);
    pass(seen.includes('publish:deny'), '[logged] a refused publication', seen.join(' '));
    pass(seen.includes('dependency:ask'), '[logged] a question about a new dependency', seen.join(' '));
    pass(seen.includes('tests:run'), '[logged] a test run', seen.join(' '));
    pass(seen.includes('stop:block'), '[logged] a blocked end of turn', seen.join(' '));
    pass(events().every((e) => e.session === session && e.at), '[logged] each event carries its session and its time');
    pass(fs.existsSync(log) && !fs.readFileSync(log, 'utf8').includes('secret-token-123'), '[privacy] the command text is not written to the log');
    pass(!g('status', '--porcelain').includes('.harness'), '[ignored] the log folder ignores itself');

    fs.rmSync(log, { force: true });
    fs.writeFileSync(path.join(D, 'tools/harness.config.json'), JSON.stringify({ ...config, telemetry: { enabled: false } }));
    bash('hook-guard-merge.mjs', 'git push origin main');
    pass(!fs.existsSync(log), '[off] telemetry.enabled false writes nothing');
    fs.writeFileSync(path.join(D, 'tools/harness.config.json'), JSON.stringify(config));

    // a transcript with a known price
    const T = path.join(D, 'transcripts');
    const M = 1_000_000;
    const line = (id, model, usage, at, content = []) =>
      JSON.stringify({ type: 'assistant', timestamp: `2026-01-01T${at}:00.000Z`, message: { id, model, usage, content } });
    fs.mkdirSync(path.join(T, 's1/subagents'), { recursive: true });
    const main = line('m1', 'claude-opus-5-5', { input_tokens: M, output_tokens: M, cache_read_input_tokens: M, cache_creation_input_tokens: M, cache_creation: { ephemeral_1h_input_tokens: M, ephemeral_5m_input_tokens: 0 } }, '10:00');
    fs.writeFileSync(path.join(T, 's1.jsonl'), [main, main, line('m2', 'made-up-model', { input_tokens: 10, output_tokens: 10 }, '10:02'), line('m3', 'claude-opus-5-5', { input_tokens: 0, output_tokens: 0 }, '10:30')].join('\n'));
    fs.writeFileSync(path.join(T, 's1/subagents/agent-x.jsonl'), line('a1', 'claude-haiku-4-5-20251001', { input_tokens: M, output_tokens: 0 }, '10:01'));
    fs.writeFileSync(path.join(T, 's1/subagents/agent-x.meta.json'), JSON.stringify({ agentType: 'mapper' }));
    fs.mkdirSync(path.join(D, '.harness'), { recursive: true });
    fs.writeFileSync(log, ['passed', 'block', 'fixed', 'left'].map((outcome) => JSON.stringify({ at: '2026-01-01T10:05:00Z', session: 's1', gate: 'stop', outcome })).join('\n') + '\n');

    const run = spawnSync('node', [path.join(ROOT, 'tools/report.mjs'), '--dir', T, '--json'], { cwd: D, encoding: 'utf8' });
    let r = {};
    try {
      r = JSON.parse(run.stdout);
    } catch {
      /* asserted below */
    }
    const s = r.sessions?.[0] || {};
    const near = (a, b) => Math.abs(a - b) < 1e-6;
    pass(near(s.costUSD, 33.2), '[report] cost by the price table, each message counted once', `got ${s.costUSD} — ${run.stderr.slice(0, 200)}`);
    pass(near(s.roles?.main?.costUSD, 32.2) && near(s.roles?.mapper?.costUSD, 1), '[report] cost by role, the subagent under its type');
    pass(s.elapsedMinutes === 30 && s.activeMinutes === 2, '[report] elapsed and active time, a long pause left out', `${s.elapsedMinutes}/${s.activeMinutes}`);
    pass(s.unpriced?.includes('made-up-model'), '[report] a model with no price is named, not counted as free');
    pass(r.stop?.passedFirst === 1 && r.stop?.fixed === 1 && r.stop?.left === 1, '[report] how ends of turn went', JSON.stringify(r.stop));

    // cost per task: m1 and the subagent's a1 fall inside "one", m2 and m3 inside nothing that passed
    const task = (args, sid = 's1') =>
      spawnSync('node', [path.join(ROOT, 'tools/task.mjs'), ...args], { cwd: D, env: { ...env, CLAUDE_CODE_SESSION_ID: sid }, encoding: 'utf8' });
    const kept = fs.readFileSync(log, 'utf8');
    const event = (at, outcome, ids) => JSON.stringify({ at: `2026-01-01T${at}:00.000Z`, session: 's1', gate: 'task', outcome, ids });
    fs.appendFileSync(log, [event('09:59', 'start', ['one', '2']), event('10:01', 'passed', ['one']), event('10:02', 'start', ['two', '3']), event('10:30', 'failed', ['two'])].join('\n') + '\n');
    let k = {};
    try {
      k = JSON.parse(spawnSync('node', [path.join(ROOT, 'tools/report.mjs'), '--dir', T, '--json'], { cwd: D, encoding: 'utf8' }).stdout);
    } catch {
      /* asserted below */
    }
    const one = k.tasks?.list?.find((x) => x.id === 'one') || {};
    pass(near(one.costUSD, 33.2) && one.result === 'passed' && one.level === '2', '[task] the calls between start and end are its cost, subagent included', JSON.stringify(k.tasks));
    pass(one.agents?.join() === 'mapper', '[task] the report says which subagents worked inside a task', JSON.stringify(one.agents));
    pass(k.tasks?.passed === 1 && k.tasks?.failed === 1 && near(k.tasks?.costPerPassedUSD, 33.2), '[task] cost per passed task counts what the failed ones spent', JSON.stringify(k.tasks));

    fs.writeFileSync(log, kept);
    task(['start', 'from-cli', '--level', '1']);
    task(['end', 'from-cli', 'passed']);
    const logged = events().filter((e) => e.gate === 'task');
    pass(logged.length === 2 && logged.every((e) => e.session === 's1' && e.ids[0] === 'from-cli'), '[task] the command logs both ends with the session', JSON.stringify(logged));
    pass(task(['start', 'a sentence somebody typed', '--level', '1']).status === 1, '[task] an id that is not a slug is refused: the log carries no text');
    fs.writeFileSync(log, kept);
    const bare = [task(['start', 'no-level']).status, task(['end', 'no-level', 'passed']).status];
    pass(bare.join() === '0,0' && events().some((e) => e.gate === 'task' && e.outcome === 'start' && e.ids.join() === 'no-level'), '[task] a task is marked without a level', bare.join());
    const odd = [['--level', '9'], ['--level=9'], ['-level', '3'], ['3']].map((args) => task(['start', 'odd-level', ...args]).status);
    pass(odd.join() === '1,1,1,1', '[task] a level outside 1 to 4, or typed another way, is refused', odd.join());
    task(['start', 'no-level']);
    task(['end', 'no-level', 'passed']);
    const text = spawnSync('node', [path.join(ROOT, 'tools/report.mjs'), '--dir', T], { cwd: D, encoding: 'utf8' }).stdout;
    pass(/no-level +passed/.test(text) && !text.includes('undefined'), '[report] a task with no level is listed without one', text.slice(-300));
    fs.writeFileSync(log, kept);

    // a forked session starts with a copy of the one it came from
    fs.writeFileSync(path.join(T, 's2.jsonl'), [JSON.stringify({ type: 'custom-title', customTitle: 'the fork' }), main].join('\n'));
    const two = spawnSync('node', [path.join(ROOT, 'tools/report.mjs'), '--dir', T, '--json'], { cwd: D, encoding: 'utf8' });
    let w = {};
    try {
      w = JSON.parse(two.stdout);
    } catch {
      /* asserted below */
    }
    const fork = w.sessions?.find((x) => x.id === 's2') || {};
    pass(near(w.total?.costUSD, 33.2) && w.total?.activeMinutes === 2, '[report] a reply copied into a fork is counted once', JSON.stringify(w.total));
    pass(fork.costUSD === 0 && fork.copied === 1 && fork.title === 'the fork', '[report] the fork says what it copied, under its own name', `${fork.costUSD}/${fork.copied}/${fork.title}`);
  } finally {
    fs.rmSync(D, { recursive: true, force: true });
    for (const f of fs.readdirSync(os.tmpdir())) if (f.startsWith(`claude-verify-${session}`)) fs.rmSync(path.join(os.tmpdir(), f), { force: true });
  }
}

/**
 * The suite gate reading JUnit XML. The "build" is a script that writes the reports a case asks
 * for, so each way the gate could go green without having looked has a case.
 */
{
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-junit-'));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(D, rel)), { recursive: true });
    fs.writeFileSync(path.join(D, rel), text);
  };
  const suite = (name, cases) => `<?xml version="1.0"?>\n<testsuite name="${name}">\n${cases}\n</testsuite>\n`;
  const ok = (cls, name) => `<testcase name="${name}" classname="${cls}"/>`;
  const bad = (cls, name, tag = 'failure') => `<testcase name="${name}" classname="${cls}"><${tag} message="a &gt; b">trace</${tag}></testcase>`;
  const unit = 'target/surefire-reports/TEST-a.ATest.xml';
  const integration = 'svc/target/failsafe-reports/TEST-a.AIT.xml';
  const build = (files, exit = 0) => write('plan.json', JSON.stringify({ files, exit }));
  const gate = (...args) => spawnSync('node', [path.join(ROOT, 'tools/test-baseline.mjs'), ...args], { cwd: D, encoding: 'utf8', timeout: 60000 });
  const green = {
    [unit]: suite('a.ATest', ok('a.ATest', 'adds') + bad('a.ATest', 'known(int)[1]')),
    [integration]: suite('a.AIT', ok('AIT', 'saves') + '<testcase name="logs" classname="a.AIT"><system-out><![CDATA[<failure/>]]></system-out></testcase>'),
    'target/failsafe-reports/failsafe-summary.xml': '<failsafe-summary><failures>0</failures></failsafe-summary>',
  };
  try {
    execFileSync('git', ['init', '-q', D]);
    write('tools/harness.config.json', JSON.stringify({ tests: { runner: { format: 'junit-xml', command: './build', reports: ['**/target/surefire-reports', '**/target/failsafe-reports'] } } }));
    write(
      'build.mjs',
      "import fs from 'node:fs';\nimport path from 'node:path';\nconst p = JSON.parse(fs.readFileSync('plan.json', 'utf8'));\n" +
        'for (const [f, x] of Object.entries(p.files)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, x); }\n' +
        'process.exit(p.exit);\n',
    );
    write('build', '#!/bin/sh\nexec node build.mjs\n');
    fs.chmodSync(path.join(D, 'build'), 0o755);
    write('build.cmd', '@node build.mjs\r\n');
    console.log('  NOTICE  the JUnit XML cases run the suite gate in a scratch repository.');

    build(green);
    const first = gate('--update');
    const base = () => JSON.parse(fs.readFileSync(path.join(D, 'test-baseline.json'), 'utf8'));
    pass(first.status === 0 && JSON.stringify(base().failing) === '["a.ATest :: known(int)[1]"]' && base().totals.tests === 4, '[junit] the baseline holds the failing cases by name, from both report folders', first.stdout + first.stderr);
    pass(gate().status === 0, '[junit] the same failures are green');

    build({ ...green, [integration]: suite('a.AIT', bad('AIT', 'saves', 'error')) });
    const regressed = gate();
    pass(regressed.status === 1 && /svc\/a\.AIT :: saves/.test(regressed.stderr), '[junit] a new error in another module is a regression, named', regressed.stderr);

    build({ ...green, [unit]: suite('a.ATest', bad('a.ATest', '')) });
    pass(/a\.ATest :: <the class did not load>/.test(gate().stderr), '[junit] a class that did not load is named');

    build({}, 1);
    const stale = gate();
    pass(stale.status === 2 && /did not even run/.test(stale.stderr), '[junit] reports left from an earlier run are not read', stale.stderr);

    build({ [integration]: green[integration] }, 1);
    pass(gate().status === 2, '[junit] a broken build with only passing reports is not green');

    build({ [unit]: '<testsuite name="a.ATest"><testcase name="adds" classname="a.ATest"/>' });
    pass(gate().status === 2, '[junit] a report cut short is not green');

    write('.claude/worktrees/other/.git', 'gitdir: elsewhere\n');
    build({ ...green, ['.claude/worktrees/other/' + unit]: suite('a.ATest', bad('a.ATest', 'theirs')) });
    const nested = gate();
    pass(nested.status === 0, '[junit] the reports of a nested worktree are not read', nested.stderr);
  } finally {
    fs.rmSync(D, { recursive: true, force: true });
  }
}

/**
 * The stack modules: each hook asks the ones in `tools/stacks/`. A made-up stack proves the
 * mechanism without naming a language; each real pack is tested beside its source in the harness.
 */
{
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-stack-'));
  const session = `hooktest-stack-${process.pid}`;
  const stateOf = path.join(os.tmpdir(), `claude-verify-${session}.json`);
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(D, rel)), { recursive: true });
    fs.writeFileSync(path.join(D, rel), text);
  };
  const hook = (script, tool_name, tool_input) =>
    spawnSync('node', [path.join(ROOT, 'tools', script)], {
      cwd: D,
      input: JSON.stringify({ cwd: D, session_id: session, tool_name, tool_input }),
      encoding: 'utf8',
      env: { ...process.env, HARNESS_NO_NETWORK: '1' },
    });
  const counted = (command) => {
    fs.rmSync(stateOf, { force: true });
    hook('hook-after-tool.mjs', 'Bash', { command });
    return fs.existsSync(stateOf) && Boolean(JSON.parse(fs.readFileSync(stateOf, 'utf8')).lastTestRun);
  };
  try {
    execFileSync('git', ['init', '-q', D]);
    write('tools/harness.config.json', JSON.stringify({ tests: { filePatterns: ['**/*.zz'] } }));
    write('deps.zz', 'one\n');
    write('a.zz', 'CASE x\nCASE y\n');
    const add = () => hook('hook-guard-deps.mjs', 'Edit', { file_path: path.join(D, 'deps.zz'), old_string: 'one\n', new_string: 'one\ntwo\n' }).stdout;
    const drop = () => hook('hook-guard-tests.mjs', 'Edit', { file_path: path.join(D, 'a.zz'), old_string: 'CASE y\n', new_string: '' }).stdout;
    console.log('  NOTICE  the stack-module cases run in a scratch repository.');
    pass(!counted('zz check') && !add() && !drop(), '[asleep] with no stack installed the made-up language is unknown');

    write(
      'tools/stacks/zz.mjs',
      `export default {
        testCommands: ['^zz check'], testRunners: ['zz'], skipsTests: (tool, words) => words.includes('--none'),
        weakening: { case: [/^CASE /gm] },
        manifests: [{ file: /^deps\\.zz$/, ecosystem: 'zz', read: (t) => ({ names: new Set(t.split('\\n').filter(Boolean)) }) }],
      };\n`,
    );
    pass(counted('zz check') && !counted('zz check --none') && !counted('zz build'), '[stack] its test command counts, unless it skips the tests');
    pass(/"ask"/.test(add()) && /two: not verified/.test(add()), '[stack] its manifest is watched, by name', add());
    pass(/test cases go down/.test(drop()), '[stack] its test cases are counted', drop());

    write('tools/stacks/broken.mjs', 'export default {');
    const said = hook('hook-guard-tests.mjs', 'Edit', { file_path: path.join(D, 'a.zz'), old_string: 'CASE y\n', new_string: '' });
    pass(said.status === 0 && /broken\.mjs did not load/.test(said.stderr) && /"ask"/.test(said.stdout), '[stack] a broken module is said out loud and the others still work', said.stderr);
  } finally {
    fs.rmSync(D, { recursive: true, force: true });
    fs.rmSync(stateOf, { force: true });
  }
}

/**
 * With no stack pack, an edit to a manifest is still asked about, by the lines it adds.
 */
{
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-manifest-'));
  const write = (file, content) =>
    spawnSync('node', [path.join(ROOT, 'tools/hook-guard-deps.mjs')], {
      cwd: D,
      input: JSON.stringify({ cwd: D, tool_name: 'Write', tool_input: { file_path: path.join(D, file), content } }),
      encoding: 'utf8',
    }).stdout;
  try {
    execFileSync('git', ['init', '-q', D]);
    fs.writeFileSync(path.join(D, 'go.mod'), 'module x\nrequire (\n  a.io/b v1\n)\n');
    console.log('  NOTICE  the manifest cases run in a scratch repository with no stack installed.');
    const added = write('go.mod', 'module x\nrequire (\n  a.io/b v1\n  c.io/d v2\n)\n');
    pass(/"ask"/.test(added) && /c\.io\/d v2/.test(added) && !/a\.io/.test(added), '[ask] a line added to a manifest is shown', added);
    for (const file of ['Cargo.toml', 'composer.json', 'Gemfile', 'pubspec.yaml', 'src/App.csproj', 'build.gradle.kts', 'package.json', 'pom.xml'])
      pass(/"ask"/.test(write(file, 'something 1')), `[ask] ${file}`);
    pass(!write('go.mod', 'module x\nrequire (\n)\n'), '[pass] removing a line');
    pass(!write('notes.toml', 'something 1'), '[pass] a file that declares no dependencies');
  } finally {
    fs.rmSync(D, { recursive: true, force: true });
  }
}

/**
 * Another session's worktree lives inside a docs root (`.claude/worktrees/`). It is another tree,
 * on another branch: the documentation gate must not judge it.
 */
{
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-nested-'));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(D, rel)), { recursive: true });
    fs.writeFileSync(path.join(D, rel), text);
  };
  try {
    execFileSync('git', ['init', '-q', D]);
    write('docs/own.md', '[gone](missing-own.md)\n');
    write('.claude/worktrees/other/.git', 'gitdir: elsewhere\n');
    write('.claude/worktrees/other/docs/theirs.md', '[gone](missing-theirs.md)\n');
    console.log('  NOTICE  the nested-worktree case runs the documentation gate in a scratch repository.');
    const r = spawnSync('node', [path.join(ROOT, 'tools/docs-check.mjs')], { cwd: D, encoding: 'utf8', timeout: 60000 });
    const out = r.stdout + r.stderr;
    pass(/missing-own/.test(out), '[docs] a broken link of this tree is reported', out);
    pass(!/worktrees\/other/.test(out), '[docs] a nested worktree is not swept', out);
  } finally {
    fs.rmSync(D, { recursive: true, force: true });
  }
}

{
  const wiring = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude/settings.json'), 'utf8')).hooks;
  pass(wiring.PreToolUse.some((e) => /\bEdit\b/.test(e.matcher) && e.hooks.some((h) => /hook-guard-deps/.test(h.command))), '[wired] the dependency guard watches edits too');
}

/**
 * What a document, a file name or two edits at once can do to the tools themselves.
 */
{
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-safety-'));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(D, rel)), { recursive: true });
    fs.writeFileSync(path.join(D, rel), text);
  };
  const session = `hooktest-safety-${process.pid}`;
  try {
    execFileSync('git', ['init', '-q', D]);
    console.log('  NOTICE  the tool-safety cases run in a scratch repository.');
    write('docs/dev/p.sh', '#!/bin/sh\necho ran > RAN\n');
    fs.chmodSync(path.join(D, 'docs/dev/p.sh'), 0o755);
    write('big.txt', Array.from({ length: 60000 }, (_, i) => String(i)).join('\n'));
    const counting = (command) => {
      write('docs/dev/n.md', `There are **5** files, recounted with \`${command}\`.\n`);
      return spawnSync('node', [path.join(ROOT, 'tools/docs-check.mjs'), '--only=count-agrees'], { cwd: D, encoding: 'utf8', timeout: 60000 }).stdout;
    };
    for (const [command, made] of [
      ['sort docs/dev/n.md -o WROTE', 'WROTE'],
      ['find . -maxdepth 0 -fprintf WROTE2 x', 'WROTE2'],
      ["find . -maxdepth 0 -fpr'intf' WROTE3 x", 'WROTE3'],
      ['uniq docs/dev/n.md WROTE4', 'WROTE4'],
      ['sort -S 1k --compress-program=docs/dev/p.sh big.txt', 'RAN'],
    ]) {
      counting(command);
      pass(!fs.existsSync(path.join(D, made)), `[docs] a command in a document does not write or execute: ${command}`);
    }
    pass(/1 counts confirmed/.test(counting("grep -c 'There are' docs/dev/n.md")) || /returns \*\*1\*\*/.test(counting("grep -c 'There are' docs/dev/n.md")), '[docs] an ordinary recount command still runs');

    const { shellQuote } = await import('./verify-common.mjs');
    const name = "src/$(touch INJECTED) it's.ts";
    const echoed = spawnSync('bash', ['-c', `printf %s ${shellQuote?.(name, 'linux') ?? JSON.stringify(name)}`], { cwd: D, encoding: 'utf8' }).stdout;
    pass(echoed === name && !fs.existsSync(path.join(D, 'INJECTED')), '[shell] a file name reaches the check as text, whatever it holds', echoed);

    write('tools/harness.config.json', JSON.stringify({ paths: { sourceRoots: ['src'] } }));
    const names = ['src/p1.ts', 'src/p2.ts', 'src/p3.ts', 'src/p4.ts', 'src/p5.ts', 'src/p6.ts'];
    let lost = 0;
    for (let k = 0; k < 4; k++) {
      const id = `${session}-${k}`;
      for (const f of names) write(f, String(k));
      await Promise.all(
        names.map(
          (f) =>
            new Promise((done) => {
              const c = spawn('node', [path.join(ROOT, 'tools/hook-after-tool.mjs')], { cwd: D });
              c.on('close', done);
              c.stdin.end(JSON.stringify({ cwd: D, session_id: id, tool_name: 'Edit', tool_input: { file_path: path.join(D, f) } }));
            }),
        ),
      );
      const state = path.join(os.tmpdir(), `claude-verify-${id}.json`);
      if ((JSON.parse(fs.readFileSync(state, 'utf8')).touched || []).length !== names.length) lost++;
      fs.rmSync(state, { force: true });
    }
    pass(lost === 0, '[state] edits made at the same time are all recorded', `lost in ${lost} of 4 rounds`);

    const { lockState } = await import('./verify-common.mjs');
    const mine = `${session}-owner`;
    const lockDir = path.join(os.tmpdir(), `claude-verify-${mine}.json.lock`);
    const first = lockState(mine);
    first();
    const next = lockState(mine);
    first(); // what the exit of the first hook runs, after the next one took the lock
    pass(fs.existsSync(lockDir), '[state] releasing twice does not free the lock somebody else holds');
    next();

    // a loaded machine: the hook ahead takes longer than a few seconds
    const slow = `${session}-slow`;
    const state = path.join(os.tmpdir(), `claude-verify-${slow}.json`);
    fs.mkdirSync(`${state}.lock`);
    const late = spawn('node', [path.join(ROOT, 'tools/hook-after-tool.mjs')], { cwd: D });
    const finished = new Promise((done) => late.on('close', done));
    late.stdin.end(JSON.stringify({ cwd: D, session_id: slow, tool_name: 'Edit', tool_input: { file_path: path.join(D, names[0]) } }));
    await new Promise((done) => setTimeout(done, 7000));
    const early = fs.existsSync(state);
    fs.rmdirSync(`${state}.lock`);
    await finished;
    pass(!early && fs.existsSync(state), '[state] a hook waits for a slow one instead of writing over it');
    fs.rmSync(state, { force: true });
  } finally {
    fs.rmSync(D, { recursive: true, force: true });
  }
}

console.log(`\n${ran} cases, ${failures} failure(s).`);
process.exit(failures ? 1 : 0);
