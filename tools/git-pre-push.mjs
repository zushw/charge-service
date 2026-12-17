#!/usr/bin/env node
/**
 * git-pre-push — refuses a push that writes the release branch. It is a GIT hook, not an agent
 * hook: git runs it for every push of this clone, whoever typed it and from whatever shell, and
 * hands it the refs on stdin, one `<local ref> <local sha> <remote ref> <remote sha>` per line.
 * There is no command line to misread, which is what it adds to `hook-guard-merge.mjs`.
 *
 * It applies to the human too. The door is `git push --no-verify`, which the publishing guard
 * denies to the agent. It is a local net: a clone that did not turn it on has none, and only
 * branch protection on the server binds everybody.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { logEvent } from './run-log.mjs';

let root;
let config;

function releaseBranch() {
  try {
    root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', timeout: 5000 }).trim();
  } catch {
    root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  }
  try {
    config = JSON.parse(fs.readFileSync(path.join(root, 'tools/harness.config.json'), 'utf8'));
  } catch {
    /* no config: the default name */
  }
  return config?.branches?.release || 'main';
}

const release = releaseBranch();
const refs = fs.readFileSync(0, 'utf8').split('\n');
if (refs.some((line) => line.split(' ')[2] === `refs/heads/${release}`)) {
  process.stderr.write(
    `pre-push: refused. This push writes \`${release}\`, the release branch, and publishing is a human decision: ` +
      'merge a pull request, or, if you are the human and mean it, repeat with `git push --no-verify`.\n',
  );
  logEvent(root, config, { gate: 'pre-push', outcome: 'deny' });
  process.exit(1);
}
