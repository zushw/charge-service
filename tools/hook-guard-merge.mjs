#!/usr/bin/env node
/**
 * hook-guard-merge — denies the merge that publishes, and only that one.
 *
 * Runs on `PreToolUse`, for Bash and PowerShell, over `git merge` / `pull` / `rebase` /
 * `cherry-pick` / `push`, `gh pr merge` and `gh api` writes. What a command would execute is
 * read by `shell-words.mjs`, so a command quoted in a message is not one, and a command behind
 * `bash -c` or `git -C` is.
 *
 * A push passes only when every destination can be READ and none is the release branch. A bare
 * push is resolved from the current branch and the push configuration.
 *
 * The rule: merging into the RELEASE branch is publishing — and where pushing the
 * release branch deploys, it is deploying, with no test in the path. So a merge whose
 * TARGET is the release branch is never the agent's — not even when the human seems to
 * have approved, because approval of a push is not approval of a deploy.
 *
 * What stays ALLOWED, and is the care that matters: convergence. Bringing the
 * integration branch (or the release branch) INTO the work branch is the move a
 * project makes every week, and a guard that denied "anything with the release branch
 * in the command" would break exactly that.
 *
 * Merging a PR into the INTEGRATION branch is the agent's, after a yes from the human.
 * Into the release branch, no — and the guard finds out the target by asking GitHub,
 * denying whenever the answer is not exactly the integration branch.
 *
 * Branch names come from tools/harness.config.json (`branches.integration`,
 * `branches.release`, `branches.pushToReleaseDeploys`); defaults: develop, main, true.
 *
 * Output convention (Claude Code hook contract):
 *   exit 0                     → proceed
 *   permissionDecision deny    → refused, with the reason going to the agent
 *
 * Three of the rules below were learned by being broken: decide by the INTENT of the
 * command and not by the current branch; publishing has five shapes, not one; and a
 * guard that fires on MENTION instead of ACTION gets disabled.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { commands } from './shell-words.mjs';
import { loadConfig, repoRoot as rootOf } from './verify-common.mjs';
import { logEvent } from './run-log.mjs';

function repoRoot() {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], {
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return process.cwd();
  }
}

function loadBranches() {
  const defaults = { integration: 'develop', release: 'main', pushToReleaseDeploys: true };
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(repoRoot(), 'tools', 'harness.config.json'), 'utf8'));
    return { ...defaults, ...(cfg.branches || {}) };
  } catch {
    return defaults;
  }
}

const BR = loadBranches();
const REL = BR.release;
const INT = BR.integration;
const DEPLOY_NOTE = BR.pushToReleaseDeploys
  ? `and here publishing \`${REL}\` is a DEPLOY to production, with no test in the path`
  : `and \`${REL}\` is the release branch: publishing there is the human's, through the interface`;

function gitOutput(dir, args) {
  try {
    return execFileSync('git', args, {
      cwd: dir,
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

const currentBranch = (dir) => gitOutput(dir, ['rev-parse', '--abbrev-ref', 'HEAD']);

/** Who is asking, for the run log. */
let asked = { session: null, cwd: process.cwd() };

function deny(reason) {
  const root = rootOf(asked.cwd);
  logEvent(root, root && loadConfig(root), { session: asked.session, gate: 'publish', outcome: 'deny' });
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason,
      },
    }),
  );
  process.exit(0);
}

const denyPush = (what) =>
  deny(`This \`git push\` ${what}, ${DEPLOY_NOTE}. Publishing is the human's decision, through the GitHub interface.`);

/** Git Bash writes `C:\` as `/c/`; Node would read that as a folder named `c`. */
const resolveDir = (from, to) =>
  path.resolve(from, process.platform === 'win32' ? String(to).replace(/^\/([a-z])(\/|$)/i, '$1:/') : String(to));

/** `git [global options] <sub> …` → the sub-command, its arguments, its folder and its `-c` pairs. */
function parseGit(args, cwd) {
  let dir = cwd;
  let i = 0;
  const config = [];
  for (; i < args.length && args[i].startsWith('-'); i++) {
    if (args[i] === '-C') dir = resolveDir(dir, args[++i] ?? '.');
    else if (args[i] === '-c') config.push('-c', args[++i] ?? '');
    else if (args[i].startsWith('--config-env')) config.push('-c', 'push.default=matching'); // unreadable: assume the worst
    else if (['--git-dir', '--work-tree', '--namespace'].includes(args[i])) i++;
  }
  return { sub: args[i], rest: args.slice(i + 1), dir, config };
}

/** `-n` or `--dry-run` in force: a later `--no-dry-run` undoes it, and `-on` is `-o n`. */
function isDryRun(flags) {
  let dry = false;
  for (const f of flags) {
    if (f === '--dry-run' || /^-[a-np-z46]*n/i.test(f)) dry = true;
    if (f === '--no-dry-run') dry = false;
  }
  return dry;
}

function checkPush(rest, dir, config) {
  const read = (args) => gitOutput(dir, [...config, ...args]);
  const valued = new Set(['-o', '--push-option', '--repo', '--receive-pack', '--exec']);
  const flags = [];
  const positional = [];
  for (let i = 0; i < rest.length; i++) {
    if (valued.has(rest[i])) flags.push(rest[i++]);
    else if (rest[i].startsWith('-')) flags.push(rest[i]);
    else positional.push(rest[i]);
  }
  if (isDryRun(flags)) return;
  if (flags.some((f) => /^--no-veri/.test(f))) denyPush('uses `--no-verify`, which skips the `pre-push` hook');
  if (config.some((c) => /^core\.hookspath=/i.test(c))) denyPush('points the git hooks elsewhere, which skips the `pre-push` hook');
  if (flags.some((f) => ['--all', '--mirror', '--branches'].includes(f))) denyPush(`sends every branch, \`${REL}\` included`);

  const repoFlag = flags.some((f) => f === '--repo' || f.startsWith('--repo='));
  let specs = repoFlag ? positional : positional.slice(1);
  const branch = currentBranch(dir);

  if (!specs.length) {
    if (flags.includes('--tags') && !flags.includes('--follow-tags')) return;
    const remote =
      positional[0] ||
      read(['config', `branch.${branch}.pushRemote`]) ||
      read(['config', 'remote.pushDefault']) ||
      read(['config', `branch.${branch}.remote`]) ||
      'origin';
    const configured = read(['config', '--get-all', `remote.${remote}.push`]);
    if (configured) specs = configured.split('\n');
    else {
      const mode = read(['config', 'push.default']);
      const merge = read(['config', `branch.${branch}.merge`]);
      if (mode === 'matching') denyPush(`runs with \`push.default=matching\`, which sends \`${REL}\` too`);
      if (!branch || branch === 'HEAD') denyPush('names no destination and the current branch cannot be read');
      if (branch === REL) denyPush(`names no destination and you are on \`${REL}\``);
      if ((mode === 'upstream' || mode === 'tracking') && merge === `refs/heads/${REL}`)
        denyPush(`follows the upstream of this branch, which is \`${REL}\``);
      return;
    }
  }

  for (let i = 0; i < specs.length; i++) {
    if (specs[i] === 'tag') {
      i++;
      continue;
    }
    const spec = specs[i].replace(/^\+/, '');
    if (/[$`*?{}()\[\]\\'"+, ]/.test(spec) || spec === ':')
      denyPush(`has a destination I cannot read (\`${specs[i]}\`), and it could be \`${REL}\``);
    let dst = spec.slice(spec.lastIndexOf(':') + 1);
    if (dst === 'HEAD' || dst === '@') dst = branch;
    if (!dst) denyPush('has a destination I cannot read');
    if (dst.replace(/^(refs\/)?heads\//, '') === REL) denyPush(`has \`${REL}\` as its destination`);
  }
}

/**
 * `gh pr merge` — allowed ONLY when the target is provably the integration branch.
 *
 * The target is not in the command, so it is ASKED of GitHub — and anything that is
 * not a clear answer naming the integration branch is denied.
 *
 * Fail-closed on every path, and that is the part that matters: no PR number,
 * `--admin`, a failing lookup, no network, or any base other than the integration
 * branch → DENY. A deploy guard that lets through when it cannot verify is not a guard.
 *
 * The window that remains is honest and stated: between the lookup and the merge,
 * someone could change the PR's base on GitHub. It is seconds, it needs write access,
 * and the alternative — denying everything — is what the owner asked to lift.
 */
function checkPrMerge(args, repo, dir) {
  if (args.some((a) => a === '--admin' || a.startsWith('--admin='))) {
    deny(
      'This `gh pr merge` uses `--admin`, which overrides GitHub\'s own protections. That is not ' +
        'the agent\'s on any target. If the merge really has to be forced, it is the human\'s ' +
        'decision, through the interface.',
    );
  }

  const number = /^\d+$/.test(args[0] ?? '') ? args[0] : null;
  if (!number) {
    deny(
      `Say WHICH pull request: \`gh pr merge <number>\`. Without the number the command merges the ` +
        `PR of the current branch, and I cannot check the target beforehand — ${DEPLOY_NOTE}.`,
    );
  }

  let base = null;
  try {
    base = execFileSync(
      'gh',
      ['pr', 'view', number, ...(repo ? ['-R', repo] : []), '--json', 'baseRefName', '-q', '.baseRefName'],
      { cwd: dir, encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
  } catch {
    base = null; // no network, no such PR, gh not authenticated — all deny
  }

  if (base !== INT) {
    deny(
      `I could not confirm that PR #${number} targets \`${INT}\` (I read: ${base ?? 'nothing'}). ` +
        `Merging is the agent's only when the target is provably \`${INT}\`; into \`${REL}\` it is ` +
        `publishing, ${DEPLOY_NOTE}, and that is the human's through the GitHub interface.`,
    );
  }
}

/** The API is the same door as the command: a write that merges or moves the release branch. */
function checkApi(args) {
  const text = args.join(' ');
  const valued = /^(-X|--method|-f|-F|--field|--raw-field|--input|-H|--header|-q|--jq|-t|--template|--hostname|--cache|-p|--preview)$/;
  let endpoint = '';
  for (let i = 0; i < args.length && !endpoint; i++) {
    if (valued.test(args[i])) i++;
    else if (!args[i].startsWith('-')) endpoint = args[i];
  }
  let method = null;
  for (let i = 0; i < args.length; i++) {
    const m = args[i].match(/^(?:-X|--method)=?(.*)$/);
    if (m) method = (m[1] || args[i + 1] || '').toUpperCase();
  }
  const sends = args.some((a) => /^(-f|-F|--field|--raw-field|--input)/.test(a));
  method ||= sends ? 'POST' : 'GET';
  const name = REL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const releaseRef = new RegExp(`heads/${name}($|\\?)`);
  const releaseField = new RegExp(`(^|\\s)(-[fF]\\s*|--(raw-)?field[= ])?(branch|base|ref)=(refs/heads/)?${name}(\\s|$)`);

  let publishes = false;
  if (endpoint === 'graphql') {
    publishes =
      /mergePullRequest|enqueuePullRequest|enablePullRequestAutoMerge|mergeBranch|createCommitOnBranch|updateRefs?\b|deleteRef|query=@|query=\$|--input/i.test(text);
  } else if (method !== 'GET') {
    publishes =
      endpoint.includes('$') ||
      /pulls\/[^/]+\/merge\b|\/merges\b/.test(endpoint) ||
      releaseRef.test(endpoint) ||
      (/\/git\/refs\b|\/merges\b/.test(endpoint) && (releaseField.test(text) || /\$/.test(text))) ||
      (/\/contents\//.test(endpoint) && (!/branch=/.test(text) || releaseField.test(text)));
  }
  if (publishes) {
    deny(`This \`gh api\` call writes what publishing writes (a merge, or the \`${REL}\` ref), ${DEPLOY_NOTE}. It is the human's.`);
  }
}

/**
 * The decision comes from the INTENT of the command, not the state of the environment.
 *
 * The first version asked "am I on the release branch?" and decided by that. A
 * clean-context pass knocked it down with a one-line command:
 * `git switch <release> && git merge <integration>`. At the hook's instant the current
 * branch is NOT yet the release branch, so the answer was "pass" — and the shell then
 * switched and merged. So: if SOME segment switches to the release branch and SOME later
 * one publishes, deny, wherever the branch is right now.
 */
function check(line, cwd, powershell) {
  let dir = cwd;
  let goesToRelease = false;
  let configured = false;
  // the branches this line itself moves between, so that `switch -` means what it will mean
  let now = null;
  let before = null;
  for (const { head, args, sep, env, appended, unreadable, fromInput } of commands(line, { powershell })) {
    if (unreadable || (fromInput && /\b(push|merge)\b/.test(line)))
      deny(`This command runs a script that cannot be inspected (encoded, or read from a pipe), ${DEPLOY_NOTE}. Run the command directly.`);
    if (['cd', 'pushd', 'set-location', 'sl', 'push-location'].includes(head)) {
      const to = args.find((a) => !/^-(path|literalpath)?$/i.test(a));
      if (to) dir = resolveDir(dir, to);
      continue;
    }
    if (head === 'gh') {
      let repo = null;
      const rest = [];
      for (let i = 0; i < args.length; i++) {
        if (args[i] === '-R' || args[i] === '--repo') repo = args[++i];
        else if (args[i].startsWith('--repo=')) repo = args[i].slice(7);
        else rest.push(args[i]);
      }
      if (rest[0] === 'pr' && rest[1] === 'merge') checkPrMerge(rest.slice(2), repo, dir);
      else if (rest[0] === 'api') checkApi(rest.slice(1));
      continue;
    }
    if (head !== 'git') continue;

    let { sub, rest, dir: where, config } = parseGit(args, dir);
    const alias = sub && gitOutput(where, [...config, 'config', '--get', `alias.${sub}`]);
    if (alias?.startsWith('!')) check(`${alias.slice(1)} ${rest.join(' ')}`, where, false);
    else if (alias) [sub, ...rest] = [...alias.split(/\s+/), ...rest];

    // the pre-push hook is the net under this guard: it may be turned on, never moved or removed
    if (sub === 'config') {
      const k = rest.findIndex((a) => /^core\.hookspath$/i.test(a));
      if (k >= 0) {
        const unsets = rest.some((a) => /^(--)?(unset|unset-all|remove-section)$/.test(a));
        const reads = !unsets && (rest.some((a) => /^(--)?(get|get-all)$/.test(a)) || rest[k + 1] === undefined);
        if (!reads && (unsets || rest[k + 1] !== '.githooks'))
          deny(`This changes where git looks for its hooks, which removes the \`pre-push\` hook, ${DEPLOY_NOTE}. That is the human's.`);
      }
    }
    if (sub === 'config' && /(^| )(alias|push|remote|branch)\./.test(rest.join(' '))) configured = true;
    else if (configured && !['add', 'commit', 'status', 'log', 'diff', 'fetch'].includes(sub))
      deny(`This line changes the git configuration and then runs \`git ${sub}\`, which I cannot resolve beforehand, ${DEPLOY_NOTE}. Run them separately.`);

    if (sub === 'switch' || sub === 'checkout') {
      // `checkout <ref> -- <path>` restores files and changes no branch
      if (rest.includes('--')) continue;
      let target = rest.find((a) => a === '-' || !a.startsWith('-'));
      if (target === '-' || target === '@{-1}') target = before ?? (gitOutput(where, ['rev-parse', '--abbrev-ref', '@{-1}']) || REL);
      if (target) {
        before = now ?? currentBranch(where);
        now = target;
        goesToRelease = target === REL || target === `origin/${REL}`;
      }
    } else if (sub === 'push') {
      if (goesToRelease) denyPush(`comes after a switch to \`${REL}\``);
      if (env.some((e) => e.startsWith('GIT_CONFIG'))) denyPush('takes configuration from the environment, which I cannot read');
      if (appended) denyPush('takes its destination from standard input');
      if (sep === '(') denyPush('has an argument in parentheses, which I cannot read');
      checkPush(rest, where, config);
    } else if (sub === 'send-pack') {
      denyPush('goes through `send-pack`, whose destination I do not read');
    } else if (['merge', 'pull', 'rebase', 'cherry-pick'].includes(sub)) {
      if (goesToRelease) {
        deny(
          `This command switches to \`${REL}\` and publishes on it in the same step, ${DEPLOY_NOTE}. I do ` +
            'not decide this by the state of the branch right now, precisely because the `switch` happens ' +
            'after I answer. Publishing is the human\'s.',
        );
      }
      // Being ON the release branch and publishing is publishing. Bringing another branch INTO a
      // work branch is convergence, and it is exactly what must keep working.
      if (currentBranch(where) === REL) {
        deny(
          `You are on the \`${REL}\` branch, ${DEPLOY_NOTE}. Go back to the work branch ` +
            '(`git switch <branch>`). Publishing is the human\'s decision, through the interface.',
        );
      }
    }
  }
}

let raw = '';
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  let cmd = '';
  let cwd = process.cwd();
  let powershell = false;
  try {
    const input = JSON.parse(raw);
    powershell = input?.tool_name === 'PowerShell';
    cmd = (input?.tool_input?.command || '').toString();
    cwd = input?.cwd || cwd;
    asked = { session: input?.session_id, cwd };
  } catch {
    process.exit(0); // could not read the input: not the moment to block anything
  }
  try {
    check(cmd, cwd, powershell);
  } catch (e) {
    // A guard that breaks on a command that may publish does not get to wave it through.
    if (/\b(push|merge)\b/.test(cmd)) deny(`The publishing guard failed while reading this command (${e.message}). Run it in a simpler form.`);
  }
  process.exit(0);
});
process.stdin.on('error', () => process.exit(0));
