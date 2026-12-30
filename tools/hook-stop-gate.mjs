#!/usr/bin/env node
/**
 * hook-stop-gate — the Stop hook. Before the agent ends a turn in which the repository CHANGED,
 * it asks the questions the human used to ask by hand at the end of every session — "is the
 * documentation up to date? is anything left pending? did the tests run, and do they cover it?" —
 * and answers them with commands, not with the agent's memory.
 *
 * ## When it speaks
 *
 * Only when something changed since the session began (the commit recorded at SessionStart, see
 * `--baseline`) AND that exact change has not already passed. A turn that only talked, or a stop
 * after a green pass with nothing new, costs one `git diff` and prints nothing.
 *
 * ## What it checks — each one a sentence the human no longer has to type
 *
 * | the human's question | the check |
 * |---|---|
 * | "is the documentation up to date?" | `tools/docs-check.mjs` is green; code changed ⇒ some document changed |
 * | "is anything pending?" | no TODO/FIXME added in the diff; no unchecked `- [ ]` in a Stage plan this session touched |
 * | "did you try to bring it down before proposing it?" | a Stage plan with every task pending has `## The proposal, attacked`, with no empty cell |
 * | "why did this get through, and what stops it next time?" | a Stage plan with every task done has `**What escaped:**` answered, and each lesson it names has no empty cell |
 * | "did the tests run?" | a test command ran AFTER the last edit to code (the clock `hook-after-tool.mjs` keeps) |
 * | "do they cover it?" | code changed ⇒ some test file changed; `verification.stop.commands` (coverage, mutation on the diff…) pass |
 *
 * ## How it blocks, and why it cannot loop
 *
 * Findings → `{"decision":"block","reason":…}`: the agent keeps working, with the list. Each item is
 * fixed, or answered in ONE line saying why it does not apply — some are judgement ("this rename
 * changes no behaviour, so no document"), and a gate that cannot be answered is a gate that gets
 * switched off. Stopping again with the SAME findings on the SAME diff lets the turn end, and the
 * list goes to the human as a `systemMessage`: what the agent left standing is visible, never
 * silent. Any new change re-arms the gate. (Claude Code also caps consecutive Stop blocks.)
 *
 * A failing test or a failing command of `verification.stop.commands` is not answered with a line: it
 * holds `verification.stop.maxBlocks` times (2) before the turn ends, saying so to the human. The count
 * starts again when the diff or the findings change.
 *
 * ## Whose change
 *
 * With the session-start baseline run with `--track`, only the files this session changed are asked
 * about (the list `hook-after-tool.mjs` keeps). Without it, every change since the baseline is.
 *
 * HARD RULE, same as the other hooks: an internal error never blocks. It exits 0.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync, spawnSync } from 'node:child_process';
import {
  changedFiles,
  classify,
  ensureBaseline,
  git,
  loadConfig,
  loadState,
  readStdin,
  repoRoot,
  saveState,
  sha,
  tail,
  verification,
} from './verify-common.mjs';
import { logEvent } from './run-log.mjs';

const ATTACK = 'The proposal, attacked';
const LESSONS = 'docs/dev/lessons-learned.md';

function fingerprint(root, base, files, untracked) {
  const diff = files.length ? git(root, ['diff', base || 'HEAD', '--', ...files]) || '' : '';
  const objs = untracked.length ? git(root, ['hash-object', '--', ...untracked]) || '' : '';
  return sha(diff + '\0' + untracked.join('\n') + '\0' + objs);
}

/**
 * Added lines carrying a marker, in code — documents have their own dated-marker check. The marker
 * has to open a COMMENT (`// TODO`, `# FIXME`, `/* XXX`, `-- HACK`): code that merely names the word,
 * like the default list in verify-common.mjs, is not unfinished work.
 */
function addedMarkers(root, base, files, untracked, cfg, markers) {
  const words = markers.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  // A comment opener right after a quote or a backtick is an EXAMPLE of a marker — in a string, or in
  // prose quoting one — not a marker.
  const re = new RegExp(`(?:^|[^'"\`])(\\/\\/|#|\\/\\*|^\\s*\\*|--|<!--)\\s*@?(${words})\\b`);
  const hits = [];
  let file = null;
  for (const line of (git(root, ['diff', '-U0', base || 'HEAD', '--', ...files]) || '').split('\n')) {
    if (line.startsWith('+++ ')) file = line.slice(4).replace(/^b\//, '');
    else if (line.startsWith('+') && file && classify(file, cfg) !== 'doc' && re.test(line)) hits.push(`${file}: ${line.slice(1).trim().slice(0, 100)}`);
  }
  for (const f of untracked) {
    if (classify(f, cfg) === 'doc') continue;
    let text = '';
    try {
      text = fs.readFileSync(path.join(root, f), 'utf8');
    } catch {
      continue;
    }
    if (text.length > 2_000_000) continue;
    for (const l of text.split('\n')) if (re.test(l)) hits.push(`${f}: ${l.trim().slice(0, 100)}`);
  }
  return hits;
}

const section = (text, title) => {
  const lines = text.split(/\r?\n/);
  const from = lines.findIndex((l) => l.startsWith(`## ${title}`));
  if (from < 0) return [];
  const to = lines.findIndex((l, i) => i > from && l.startsWith('## '));
  return lines.slice(from + 1, to < 0 ? undefined : to);
};
const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());
const tasksOf = (text) => section(text, 'State').filter((l) => /^\s*\|\s*\d+\s*\|/.test(l)).map(cells);
const isEmpty = (c) => /^(|-|—|…|\.\.\.|\?)$/.test(c);

/**
 * What a plan that has not started still owes. Its criteria are open by definition, so they are not
 * asked about; what the human is about to read is a proposal, and it has to have been attacked.
 * Returns null when the plan has started (or has no `## State` table to say so), '' when it owes nothing.
 * It sees that the table is filled, never whether the reasoning in it is right.
 */
function owedByProposal(text) {
  const tasks = tasksOf(text);
  if (!tasks.length || !tasks.every((c) => c.includes('pending'))) return null;

  const body = section(text, ATTACK);
  if (body.some((l) => /^\s*No choice:\s*\S/.test(l))) return '';
  const table = body.filter((l) => /^\s*\|/.test(l)).map(cells);
  const width = table[0]?.length || 0;
  const options = table.slice(2);
  if (!options.length)
    return `has no table under \`## ${ATTACK}\`. Before the human reads the proposal, try to bring it down (skill \`stage-plan\` §2.2): one row per option that survives the reckoning, or \`No choice: <why>\`.`;
  const empty = options.filter((o) => o.length < width || o.some(isEmpty)).length;
  return empty ? `has ${empty} option(s) with an empty cell under \`## ${ATTACK}\`. An unanswered cell is an open question about the proposal: answer it, or withdraw the recommendation.` : '';
}

/** The commits in `range` that only repair: a `fix`, or one that touches the state board and nothing else. */
function corrections(root, range, cfg) {
  const out = git(root, ['log', '--no-merges', '--format=%x01%h %s', '--name-only', ...range]) || '';
  return out.split('\x01').filter(Boolean).flatMap((c) => {
    const [head, ...files] = c.split('\n').filter((l) => l.trim());
    const boardOnly = files.length === 1 && files[0] === (cfg?.paths?.stateBoard || 'docs/dev/state.md');
    return /^\S+ fix\b/.test(head) || boardOnly ? [`  ${head.slice(0, 120)}`] : [];
  });
}

/**
 * What a finished plan still owes: the answer to what got past its checks. It is asked when every
 * task is done, and asked again when a `fix` is committed after the plan was last written — an error
 * found after "done" is the one most worth a lesson. It sees that the cells are filled, never
 * whether the cause in them is the real one.
 */
function owedByClosing(root, file, text, baseHead, cfg) {
  const tasks = tasksOf(text);
  if (!tasks.length || !tasks.every((c) => /^[\s*_`✅]*done\b/i.test(c[2] || ''))) return '';
  let lessons;
  try {
    lessons = fs.readFileSync(path.join(root, LESSONS), 'utf8').split(/\r?\n/);
  } catch {
    return '';
  }
  const list = (a) => (a.length ? `\nCorrections to start from:\n${a.slice(0, 10).join('\n')}${a.length > 10 ? `\n  and ${a.length - 10} more` : ''}` : '');
  const how = `For each error found late — by the review, by a gate, by the human — add a row to ${LESSONS} saying why it happened, why nothing caught it and which check stops it now (skill \`docs-close-the-stage\` §6)`;

  const answer = (section(text, 'State').join('\n').match(/^\W*What escaped:\**[ \t]*(.*)$/m)?.[1] || '').trim();
  const ids = answer.match(/\bL\d+\b/g) || [];
  const integration = cfg?.branches?.integration || 'develop';
  if (!ids.length && !/^nothing\W+\w/i.test(answer)) {
    const base = [`origin/${integration}`, integration].map((r) => (git(root, ['merge-base', 'HEAD', r]) || '').trim()).find(Boolean);
    const head = (git(root, ['rev-parse', 'HEAD']) || '').trim();
    const from = base && base !== head ? base : baseHead;
    return `is finished and does not say what escaped. ${how}. Then write \`**What escaped:** L<n>\` under \`## State\`, or \`**What escaped:** nothing — <why>\`.${list(from ? corrections(root, [`${from}..HEAD`], cfg) : [])}`;
  }
  const width = cells(lessons.find((l) => /^\s*\|\s*#\s*\|/.test(l)) || '').length;
  const bad = ids.filter((id) => {
    const row = lessons.find((l) => new RegExp(`^\\s*\\|\\s*${id}\\s*\\|`).test(l));
    return !row || cells(row).length < width || cells(row).some(isEmpty);
  });
  if (bad.length) return `names ${bad.join(', ')}, and ${LESSONS} has no such row or leaves a cell of it empty. An empty cell is a question nobody answered.`;

  if ((git(root, ['status', '--porcelain', '--', file]) || '').trim()) return '';
  const last = (git(root, ['log', '-1', '--format=%H', '--', file]) || '').trim();
  // what already is on the integration branch was delivered, or came from somebody else's Stage
  const delivered = git(root, ['rev-parse', '--verify', '-q', `origin/${integration}`]) ? [`^origin/${integration}`] : [];
  const late = last ? corrections(root, [`${last}..HEAD`, ...delivered], cfg) : [];
  return late.length ? `was finished before these corrections. ${how}, and bring \`**What escaped:**\` up to date in the plan.${list(late)}` : '';
}

function runDocsCheck(root) {
  if (!fs.existsSync(path.join(root, 'tools/docs-check.mjs'))) return null;
  const r = spawnSync(process.execPath, ['tools/docs-check.mjs'], { cwd: root, encoding: 'utf8', timeout: 180000 });
  if (r.status === 0) return null;
  const out = (r.stdout || '') + (r.stderr || '');
  const sep = out.lastIndexOf('──────');
  return tail(sep >= 0 ? out.slice(out.indexOf('\n', sep)) : out, 20);
}

function runCommand(root, c) {
  try {
    execSync(c.command, { cwd: root, encoding: 'utf8', timeout: c.timeoutMs || 120000, stdio: ['ignore', 'pipe', 'pipe'] });
    return null;
  } catch (e) {
    return tail((e.stdout || '') + '\n' + (e.stderr || ''), c.maxLines || 20) || `exit ${e.status}`;
  }
}

async function main() {
  const input = JSON.parse((await readStdin()) || '{}');
  const root = repoRoot(input.cwd || process.cwd());
  if (!root) return;
  const session = input.session_id;
  let state = loadState(session);

  if (process.argv.includes('--baseline')) {
    // `--track` says the hooks that record each change are wired; only for a session that starts now
    const fresh = !state.baseHead;
    state = ensureBaseline(root, session, state);
    if (fresh && process.argv.includes('--track')) saveState(session, { ...state, tracked: true });
    return;
  }

  const cfg = loadConfig(root);
  const v = verification(cfg);
  if (!v.stop.enabled) return;
  state = ensureBaseline(root, session, state);

  const all = changedFiles(root, state.baseHead);
  const mine = state.tracked ? new Set(state.touched || []) : null;
  const files = mine ? all.files.filter((f) => mine.has(f)) : all.files;
  const untracked = mine ? all.untracked.filter((f) => mine.has(f)) : all.untracked;
  if (!files.length) return;
  const fp = fingerprint(root, state.baseHead, files, untracked) + (state.testFailed?.at || '');
  if (state.passed === fp) return;

  const kinds = { source: [], test: [], doc: [], other: [] };
  for (const f of files) kinds[classify(f, cfg)].push(f);
  const codeChanged = kinds.source.length + kinds.test.length > 0;
  const list = (a) => a.slice(0, 5).join(', ') + (a.length > 5 ? ` and ${a.length - 5} more` : '');

  const findings = [];
  const add = (id, text) => findings.push({ id, text });

  if (v.stop.docsCheck) {
    const out = runDocsCheck(root);
    if (out) add('docs-check', `The documentation gate is red (\`node tools/docs-check.mjs\`):\n${out}`);
  }
  if (v.stop.requireDocChange && kinds.source.length && !kinds.doc.length)
    add('doc-change', `Code changed (${list(kinds.source)}) and no document did. Update what describes this behaviour — the state board, a business rule, an ADR, the plan — or say in one line why nothing describes it.`);
  if (v.stop.requireTestRun && codeChanged) {
    if (state.testFailed)
      add('test-failed', `The last test run FAILED (\`${state.testFailed.command}\`). Fix what it names and run it until it passes.`);
    else if (!state.lastTestRun) add('test-run', 'Code changed and no test command ran in this session. Run the tests that cover it and read the result.');
    else if (state.lastCodeEdit && state.lastCodeEdit > state.lastTestRun)
      add('test-run', `The last edit to code (${state.lastCodeFile}) came AFTER the last test run (\`${state.lastTestCommand}\`). Run the tests again.`);
  }
  if (v.stop.requireTestChange && kinds.source.length && !kinds.test.length)
    add('test-change', `Code changed (${list(kinds.source)}) and no test file did. Add the case that would have failed without this change, or say in one line why no behaviour changed.`);
  const markers = addedMarkers(root, state.baseHead, files, untracked, cfg, v.stop.markers);
  if (markers.length)
    add('markers', `Markers of unfinished work were added:\n${markers.slice(0, 10).map((m) => '  ' + m).join('\n')}\nFinish them, or turn each into an issue and say which.`);
  const stagesDir = cfg?.paths?.stages;
  if (stagesDir) {
    for (const f of files.filter((x) => x.startsWith(stagesDir.replace(/\/$/, '') + '/') && x.endsWith('.md'))) {
      let text = '';
      try {
        text = fs.readFileSync(path.join(root, f), 'utf8');
      } catch {
        continue;
      }
      const owed = owedByProposal(text);
      if (owed) add(`proposal:${f}`, `${f} ${owed}`);
      if (owed !== null) continue;
      const open = (text.match(/^\s*[-*] \[ \]/gm) || []).length;
      if (open) add(`plan:${f}`, `${f} has ${open} unchecked item(s). Finish them, or say which stay open and why.`);
      const lesson = owedByClosing(root, f, text, state.baseHead, cfg);
      if (lesson) add(`escaped:${f}`, `${f} ${lesson}`);
    }
  }
  for (const c of v.stop.commands) {
    if (!c?.command) continue;
    const out = runCommand(root, c);
    if (out) add(`cmd:${c.name || 'unnamed'}`, `\`${c.name || c.command}\` failed:\n${out}`);
  }

  const log = (outcome) => logEvent(root, cfg, { session, gate: 'stop', outcome, ids: findings.map((f) => f.id) });

  if (!findings.length) {
    log(state.blockedKey ? 'fixed' : 'passed');
    state.passed = fp;
    delete state.blockedKey;
    saveState(session, state);
    return;
  }

  const key = sha(fp + findings.map((f) => f.id).join('|'));
  // a red test or a failed check is not answered with a sentence: it holds longer, and is not endless
  const red = findings.some((f) => f.id === 'test-failed' || f.id.startsWith('cmd:'));
  const tries = state.blockedKey === key ? state.tries || 1 : 0;
  const numbered = findings.map((f, i) => `${i + 1}. ${f.text}`).join('\n\n');
  if (tries >= (red ? v.stop.maxBlocks : 1)) {
    log('left');
    state.passed = fp;
    saveState(session, state);
    process.stdout.write(
      JSON.stringify({
        systemMessage: `${red ? `Stop gate: the session ended with tests or checks FAILING, after ${tries} attempts. ` : ''}Stop gate: the session ended with ${findings.length} item(s) answered by the agent instead of fixed — check its reply for the reason given for each:\n\n${numbered}`,
      }),
    );
    return;
  }
  log('block');
  state.blockedKey = key;
  state.tries = tries + 1;
  saveState(session, state);
  process.stdout.write(
    JSON.stringify({
      decision: 'block',
      reason:
        `Stop gate — ${findings.length} item(s) in what this session changed (${files.length} file(s) since it began):\n\n${numbered}\n\n` +
        'Fix each one. Where a fix does not apply, say why in ONE line in your reply — stopping again with the same items ends the turn and shows this list to the human.',
    }),
  );
}

main()
  .catch(() => {})
  .finally(() => process.exit(0));
