#!/usr/bin/env node
/**
 * hook-guard-tests — PreToolUse on the edit tools. An edit that WEAKENS an existing test goes to
 * the human instead of happening silently.
 *
 * ## Why
 *
 * "Lowering a gate" is a material fork in `.claude/rules/material-forks.md`: a skip, a removed
 * assertion, a case deleted, or the test bent to fit the code so the suite turns green. The rule
 * says so in prose, and prose is probabilistic. Agents under a red suite reach for exactly this
 * move, and it is the one move that makes every other gate lie: the stop gate sees a test run,
 * the suite is green, and the case that should have failed is gone.
 *
 * ## What counts as weakening — measured on the text, before and after
 *
 * - a skip or focus marker appears (`.skip(`, `xit(`, `.only(`, `it.todo(`, `@pytest.mark.skip`,
 *   `t.Skip(`, `@Disabled`, `[Ignore]` …) — `.only` because it silently skips every other case;
 * - the count of assertions goes down (`expect(`, `assert`, `should`, `t.equal`, `require.` …);
 * - the count of cases goes down (`it(`, `test(`, `def test_`, `func Test`, `@Test` …).
 *
 * Anything else — a new test file, a new case, an assertion made stricter — passes untouched.
 * The decision is `ask`, never `deny`: deleting an obsolete case is sometimes right, and the
 * human is who knows. The reason shown names what dropped, with the numbers.
 *
 * ## The gap, said out loud
 *
 * An edit made through the SHELL (`sed`, a heredoc, a script) does not pass through here: the
 * edit tools are the only ones whose before and after are known at this instant. The testing
 * rule is injected when the shell touches a test file (`hook-rule-by-path.mjs`), and the CI suite
 * compares failing cases by name (`test-baseline.mjs`) — those are the nets for that door.
 */

import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, loadStacks, matchesAny, readStdin, relPath, repoRoot, verification } from './verify-common.mjs';
import { logEvent } from './run-log.mjs';

const SKIP = [
  /\.(skip|only|todo)\s*\(/g,
  /\b(xit|xdescribe|xtest|fit|fdescribe)\s*\(/g,
  /@pytest\.mark\.(skip|skipif|xfail)\b/g,
  /\bpytest\.skip\s*\(/g,
  /\bt\.Skip(Now|f)?\s*\(/g,
  /@(Disabled|Ignore)\b/g,
  /\[(Ignore|Skip)\b/g,
  /#\[ignore\]/g,
];
const ASSERT = [
  /\bexpect\s*\(/g,
  /\bassert[A-Za-z_.]*\s*[(\s]/g,
  /\.should\b/g,
  /\bt\.(equal|deepEqual|ok|is|true|false|throws|same|match)\w*\s*\(/g,
  /\b(require|assert)\.\w+\s*\(/g,
  /\bself\.assert\w*\s*\(/g,
];
const CASE = [
  /(^|[^.\w])(it|test)\s*\(/g,
  /\bdef\s+test_\w*/g,
  /\bfunc\s+Test\w*/g,
  /@Test\b/g,
  /#\[test\]/g,
];

const count = (text, res) => res.reduce((n, re) => n + (String(text).match(re) || []).length, 0);

/** The text before and after this edit, as far as the tool input tells. */
function beforeAfter(root, tool, ti) {
  const abs = path.resolve(root, ti.file_path);
  let current = null;
  try {
    current = fs.readFileSync(abs, 'utf8');
  } catch {
    return null; // a new file weakens nothing
  }
  if (tool === 'Write') return [current, String(ti.content ?? '')];
  if (tool === 'Edit') return [String(ti.old_string ?? ''), String(ti.new_string ?? '')];
  if (tool === 'MultiEdit' && Array.isArray(ti.edits))
    return [ti.edits.map((e) => e.old_string ?? '').join('\n'), ti.edits.map((e) => e.new_string ?? '').join('\n')];
  return null;
}

async function main() {
  const input = JSON.parse((await readStdin()) || '{}');
  const tool = input.tool_name;
  if (!['Edit', 'Write', 'MultiEdit'].includes(tool)) return;
  const root = repoRoot(input.cwd || process.cwd());
  if (!root) return;
  const cfg = loadConfig(root);
  if (!verification(cfg).guardTests) return;
  const file = relPath(root, input.tool_input?.file_path);
  if (!file || !matchesAny(file, cfg?.tests?.filePatterns)) return;

  const pair = beforeAfter(root, tool, input.tool_input || {});
  if (!pair) return;
  const [before, after] = pair;

  const stacks = await loadStacks(root);
  const extended = (core, kind) => [...core, ...stacks.flatMap((s) => s.weakening?.[kind] || [])];
  const [skips, asserts, cases] = [extended(SKIP, 'skip'), extended(ASSERT, 'assert'), extended(CASE, 'case')];

  const drops = [];
  const sb = count(before, skips), sa = count(after, skips);
  if (sa > sb) drops.push(`a skip or focus marker appears (${sb} → ${sa})`);
  const ab = count(before, asserts), aa = count(after, asserts);
  if (aa < ab) drops.push(`assertions go down (${ab} → ${aa})`);
  const cb = count(before, cases), ca = count(after, cases);
  if (ca < cb) drops.push(`test cases go down (${cb} → ${ca})`);
  if (!drops.length) return;
  logEvent(root, cfg, { session: input.session_id, gate: 'test-weakening', outcome: 'ask' });

  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'ask',
        permissionDecisionReason:
          `This edit weakens the test file ${file}: ${drops.join('; ')}. ` +
          'Lowering a gate is a material fork — approve only if the case is really obsolete, not because it went red.',
      },
    }),
  );
}

main()
  .catch(() => {})
  .finally(() => process.exit(0));
