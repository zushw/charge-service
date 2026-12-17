#!/usr/bin/env node
/**
 * hook-after-tool — PostToolUse on the edit tools and on the shell. Two jobs, both cheap:
 *
 * **1. After an edit, the fast checks of THAT file run now.** `verification.afterEdit` in
 * `tools/harness.config.json` lists `{ "files": [globs], "command": "… {file} …" }`. A failing
 * command exits 2 with the tail of its output, which Claude Code hands to the agent beside the
 * tool result — the type error is fixed in the same breath it was made, instead of surfacing
 * thirty edits later in a suite run whose output costs ten times the tokens. A passing command
 * prints NOTHING: a hook that talks when all is well spends context on every edit.
 *
 * **2. It keeps the clock the stop gate reads.** The last edit to a source or test file, and the
 * last time a test command ran (`verification.testCommandPattern`, matched against the shell
 * command). "Tests ran after the last edit" is then a comparison of two timestamps, not a
 * question the human has to ask at the end of the session.
 *
 * Only a run that EXITED 0 is recorded, and not by reading the output: a shell command that fails
 * is a failed tool call, which Claude Code reports to PostToolUseFailure, not here. Observed on this
 * repository's first session with the gate: a command that ran the hooks test and then failed on a
 * later step left the clock where it was, and the stop gate asked for the tests again. So "tests
 * ran after the last edit" means the whole command that ran them succeeded — a suite piped into
 * `tail` hides its own exit code, and that run counts as green.
 *
 * **3. It keeps the list of what THIS session changed,** so the stop gate does not hold a session
 * for the work of another one in the same folder. An edit tool names its file. A shell command does
 * not, so the changed files are measured before it (`--before`, on PreToolUse) and after it: what
 * moved in between is this session's. A failed command is measured too (PostToolUseFailure), and a
 * test run that fails there is remembered until a run passes. The gap, said out loud: what another
 * session writes WHILE a command of this one runs is counted as this one's.
 *
 * HARD RULE, same as the other hooks: an internal error never blocks. It exits 0.
 */

import { execSync } from 'node:child_process';
import {
  classify,
  ensureBaseline,
  loadConfig,
  loadState,
  matchesAny,
  readStdin,
  relPath,
  repoRoot,
  saveState,
  snapshot,
  tail,
  verification,
} from './verify-common.mjs';
import { commands } from './shell-words.mjs';
import { logEvent } from './run-log.mjs';

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

/** Programs that run tests. A viewer, an editor or a linter naming a test file is not one. */
const RUNNERS = new Set(
  'jest vitest mocha pytest phpunit rspec go cargo node dotnet npm pnpm yarn bun deno make mvn mvnw gradle gradlew composer php mix swift flutter tox nox'.split(' '),
);
/** Programs that only launch the next word. */
const LAUNCHERS = /^(npx|bunx|py|python(3(\.\d+)?)?|bundle|poetry|uv|pipenv)$/;

/** Flags with which a Maven build skips the tests, or passes whether or not they do. */
const SKIPPED = /^-D(skipTests|maven\.test\.skip|maven\.test\.failure\.ignore|testFailureIgnore)(=true)?$/;

/**
 * Whether some command of this line runs the tests, with its failure able to fail the line. With
 * `last`, only the final command counts: in `test && push` the failure may be the push's.
 */
function runsTests(line, pattern, powershell, extra, last = false) {
  const all = commands(line, { powershell });
  return (last ? all.slice(-1) : all).some(({ head, args, sep }) => {
    if (sep === '||') return false;
    let words = [head, ...args];
    while (words.length > 1 && LAUNCHERS.test(words[0])) words = words.slice(1).filter((w, i) => i > 0 || !['-m', 'run', 'exec'].includes(w));
    const tool = words[0]?.split('/').pop();
    if (!RUNNERS.has(tool) && !extra.includes(tool)) return false;
    if (/^(npm|pnpm|yarn|bun)$/.test(tool) && words.some((x) => /^(i|install|add|rm|remove|uninstall)$/.test(x))) return false;
    if (words.some((x) => /^(--check|--version|--help|--listTests|--collect-only|list)$/.test(x))) return false;
    if (tool === 'node' && words.includes('-c')) return false;
    if (/^mvnw?$/.test(tool) && words.some((x) => SKIPPED.test(x))) return false;
    if (/^gradlew?$/.test(tool) && words.some((x, i) => /^(-x|--exclude-task)$/.test(words[i - 1]) && /(^|:)(test|check)$/.test(x))) return false;
    if (/^gradlew?$/.test(tool) && words.some((x) => x === '--dry-run' || x === '-m')) return false;
    // an argument with spaces is a quoted text or an inline script, not a runner's name
    return pattern.test([tool, ...words.slice(1).filter((x) => !/\s/.test(x))].join(' '));
  });
}

async function main() {
  const input = JSON.parse((await readStdin()) || '{}');
  const root = repoRoot(input.cwd || process.cwd());
  if (!root) return 0;
  const cfg = loadConfig(root);
  const v = verification(cfg);
  const session = input.session_id;
  const state = ensureBaseline(root, session, loadState(session));
  const touched = new Set(state.touched || []);
  const touch = (file) => {
    touched.add(file);
    state.touched = [...touched];
    const kind = classify(file, cfg);
    if (kind === 'source' || kind === 'test') {
      state.lastCodeEdit = Date.now();
      state.lastCodeFile = file;
    }
  };

  if (input.tool_name === 'Bash' || input.tool_name === 'PowerShell') {
    const call = input.tool_use_id || 'shell';
    if (process.argv.includes('--before')) {
      (state.pending ||= {})[call] = snapshot(root, state.baseHead);
      saveState(session, state);
      return 0;
    }
    const before = state.pending?.[call];
    if (before) {
      for (const [file, mark] of Object.entries(snapshot(root, state.baseHead))) if (before[file] !== mark) touch(file);
      delete state.pending[call];
    }
    // after the files: a command that writes and then tests has tested what it wrote
    const cmd = String(input.tool_input?.command || '');
    const failed = input.hook_event_name === 'PostToolUseFailure';
    if (cmd && !input.is_interrupt && runsTests(cmd, new RegExp(v.testCommandPattern), input.tool_name === 'PowerShell', v.testRunners, failed)) {
      if (failed) state.testFailed = { at: Date.now(), command: cmd.slice(0, 200) };
      else {
        state.lastTestRun = Date.now();
        state.lastTestCommand = cmd.slice(0, 200);
        delete state.testFailed;
      }
      logEvent(root, cfg, { session, gate: 'tests', outcome: failed ? 'fail' : 'run' });
    }
    saveState(session, state);
    return 0;
  }

  if (!EDIT_TOOLS.has(input.tool_name)) return 0;
  const file = relPath(root, input.tool_input?.file_path || input.tool_input?.notebook_path);
  if (!file) return 0;

  touch(file);
  saveState(session, state);

  const failures = [];
  for (const check of v.afterEdit) {
    if (!check?.command || !matchesAny(file, check.files || ['**'])) continue;
    const cmd = check.command.replaceAll('{file}', JSON.stringify(file));
    try {
      execSync(cmd, { cwd: root, encoding: 'utf8', timeout: check.timeoutMs || 20000, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      if (e.code === 'ETIMEDOUT' || e.signal) {
        failures.push(`\`${cmd}\` did not finish within ${check.timeoutMs || 20000} ms — a per-edit check must be fast; move it to verification.stop.commands`);
      } else {
        failures.push(`\`${cmd}\` failed:\n${tail((e.stdout || '') + '\n' + (e.stderr || ''), check.maxLines || 25)}`);
      }
    }
  }
  if (failures.length) {
    logEvent(root, cfg, { session, gate: 'edit-check', outcome: 'fail' });
    process.stderr.write(`The checks for ${file} failed. Fix them before the next edit:\n\n${failures.join('\n\n')}\n`);
    return 2;
  }
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch(() => process.exit(0));
