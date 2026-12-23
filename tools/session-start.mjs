#!/usr/bin/env node
/**
 * session-start — what every session needs to know before opening the first file.
 *
 * Runs on the `SessionStart` hook and prints two things:
 *   1. the state of the working tree — the "step zero" of Phase 0, which used to depend
 *      on the session remembering to run four commands, and the four run here:
 *      `fetch --prune`, `status -sb`, `status --porcelain` and `log --oneline`;
 *   2. the state board (`paths.stateBoard` in tools/harness.config.json; default
 *      docs/dev/state.md).
 *
 * It is not free: it is a few dozen lines per session. It is the price of the state
 * arriving without anyone opening a file — and the defect it fixes is concrete: the
 * state section lived a thousand lines from the top of a diary, and spent four days
 * saying a PR did not exist after it had been merged.
 *
 * HARD RULE: this script never brings a session down. Every error is swallowed and
 * becomes a warning line — a hook that fails and blocks the start is worse than none.
 *
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

function git(args, { timeout = 5000 } = {}) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    return null;
  }
}

function stateBoardPath() {
  const root = git(['rev-parse', '--show-toplevel']) || process.cwd();
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(root, 'tools', 'harness.config.json'), 'utf8'));
    return cfg?.paths?.stateBoard || 'docs/dev/state.md';
  } catch {
    return 'docs/dev/state.md';
  }
}

const BOARD = stateBoardPath();
const lines = [];
lines.push('## State of this working tree');
lines.push('');

/**
 * The fetch comes FIRST, and its absence was a defect.
 *
 * The git rule puts `git fetch --prune` at the top of step zero, with the reason written:
 * *"BEFORE the diagnosis, otherwise `behind` measures against a stale copy"*. This hook
 * promised to replace the four commands of that step and ran three — the first one was
 * missing. On a machine whose last fetch was days ago, the `behind` warning below simply
 * did not appear while the branch was genuinely behind, and the session started on a
 * dead base. Found by a clean-context pass.
 *
 * Short timeout and silent failure on purpose: being offline cannot cost the session's
 * start — but it costs trust in the number, so that is SAID.
 */
const fetchOk = git(['fetch', '--prune', '--quiet'], { timeout: 15000 }) !== null;
if (!fetchOk) {
  lines.push(
    '- ⚠️ **could not fetch from the remote** (offline, or no credentials). The `behind` below measures' +
      ' against the local copy, which may be stale — `git fetch --prune` before trusting it.',
  );
}

const sb = git(['status', '-sb']);
const porcelain = git(['status', '--porcelain']);

if (sb === null) {
  lines.push('- could not read git (outside a repository, or the command failed).');
} else {
  const first = sb.split('\n')[0];
  lines.push('- `git status -sb`: `' + first + '`');

  if (/\bbehind\b/.test(first)) {
    lines.push(
      '  - ⚠️ **behind the remote.** The base already moved on the server: `git pull` before' +
        ' starting, or the work is born on a stale base.',
    );
  }
  if (!first.includes('...')) {
    lines.push('  - ⚠️ **this branch does not exist on the remote.** The work exists only on this machine.');
  }

  if (porcelain) {
    const files = porcelain.split('\n').filter(Boolean);
    lines.push(`- ⚠️ **DIRTY tree — ${files.length} file(s):**`);
    for (const f of files.slice(0, 12)) lines.push('  - `' + f + '`');
    if (files.length > 12) lines.push(`  - … and ${files.length - 12} more`);
    lines.push(
      '  - **This is a STOP, not context.** A file this session did not write belongs to another' +
        ' session or an abandoned experiment. Never `git stash`, never `git checkout --`, never' +
        ' sweep it into the first commit: ask what to do with each one.',
    );
  } else {
    lines.push('- clean tree.');
  }

  const log = git(['log', '--oneline', '-3']);
  if (log) {
    lines.push('- last commits:');
    for (const l of log.split('\n')) lines.push('  - `' + l + '`');
  }
}

if (fs.existsSync('.githooks/pre-push') && git(['config', '--get', 'core.hooksPath']) !== '.githooks') {
  lines.push('- ⚠️ **the `pre-push` hook is off in this clone:** `git config core.hooksPath .githooks` turns it on.');
}

lines.push('');

if (fs.existsSync(BOARD)) {
  const board = fs.readFileSync(BOARD, 'utf8').replace(/\r\n/g, '\n');
  // maintenance HTML comments do not enter the context
  lines.push(board.replace(/<!--[\s\S]*?-->\n?/g, '').trim());
} else {
  lines.push(`## State of the work\n\n- \`${BOARD}\` does not exist in this tree.`);
}

console.log(lines.join('\n'));
