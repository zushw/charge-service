#!/usr/bin/env node
/**
 * token-usage — where the tokens of this project's Claude Code sessions went, read from the
 * transcripts Claude Code keeps on this machine (`~/.claude/projects/<this repository>/*.jsonl`).
 *
 *   node tools/token-usage.mjs                 the last 5 sessions
 *   node tools/token-usage.mjs --last 20
 *   node tools/token-usage.mjs --session <id>
 *   node tools/token-usage.mjs --dir <folder>  another transcripts folder
 *
 * ## Why measure before cutting
 *
 * "The harness is expensive" is a feeling until it is a table. Two numbers decide almost every
 * optimisation, and this prints both:
 *
 * - **Per model**: input, cache write, cache read and output tokens. In a long session cache
 *   READ dominates: every turn resends the whole conversation, so what entered early is paid for on
 *   every turn after it.
 * - **Per tool and per skill**: how many characters each one's RESULTS put into the conversation
 *   (≈ characters / 4 tokens), and the largest single results. A sweep whose output stays in the
 *   conversation is paid once when it arrives and again on every later turn — that is what a
 *   subagent, a quieter hook or a script that prints only failures saves.
 *
 * Subagent transcripts (`<session>/subagents/*.jsonl`) are counted apart, with their own model.
 *
 * Reading only: it prints, writes nothing, and sends nothing anywhere. No price table on purpose —
 * prices change and a stale multiplier is a wrong number with a confident face; multiply by the
 * current price list if money is the question — or run `report.mjs`, which does it from a dated table.
 */

import fs from 'node:fs';
import { repoRoot } from './verify-common.mjs';
import { listSessions, projectDir, readTranscript, subagentFiles } from './transcripts.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};

const root = repoRoot() || process.cwd();
const dir = opt('--dir', projectDir(root));
if (!fs.existsSync(dir)) {
  console.log(`No transcripts at ${dir}. Pass --dir with the folder under ~/.claude/projects for this project.`);
  process.exit(1);
}

const only = opt('--session', null);
const sessions = listSessions(dir, { only, last: Number(opt('--last', 5)) });

const k = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n));

function printModels(models, indent = '  ') {
  for (const [model, m] of Object.entries(models))
    console.log(
      `${indent}${model.padEnd(28)} ${String(m.calls).padStart(5)} calls · input ${k(m.input).padStart(7)} · cache write ${k(m.cacheWrite).padStart(7)} · cache read ${k(m.cacheRead).padStart(8)} · output ${k(m.output).padStart(7)}`,
    );
}

const total = { models: {}, tools: {} };
const merge = (into, from) => {
  for (const [name, m] of Object.entries(from.models)) {
    const t = (into.models[name] ||= { input: 0, cacheWrite: 0, cacheRead: 0, output: 0, calls: 0 });
    for (const key of Object.keys(t)) t[key] += m[key];
  }
  for (const [name, x] of Object.entries(from.tools)) {
    const t = (into.tools[name] ||= { calls: 0, chars: 0 });
    t.calls += x.calls;
    t.chars += x.chars;
  }
};

console.log(`token-usage — ${sessions.length} session(s) from ${dir}\n`);
for (const s of sessions) {
  const main = readTranscript(s.file);
  const subs = subagentFiles(dir, s.id).map((x) => readTranscript(x.file));
  console.log(`■ ${s.id}  ${main.start ? main.start.slice(0, 16).replace('T', ' ') : ''}  ${main.title || ''}`);
  printModels(main.models);
  if (subs.length) {
    const agg = { models: {}, tools: {} };
    for (const x of subs) merge(agg, x);
    console.log(`  subagents (${subs.length}):`);
    printModels(agg.models, '    ');
    merge(total, agg);
  }
  const top = Object.entries(main.tools).sort((a, b) => b[1].chars - a[1].chars).slice(0, 8);
  if (top.length) {
    console.log('  what entered the conversation (tool results, ≈ chars/4 tokens):');
    for (const [label, t] of top) console.log(`    ${label.padEnd(40)} ${String(t.calls).padStart(4)}×  ≈${k(Math.round(t.chars / 4)).padStart(7)} tokens`);
  }
  const big = main.big.slice(0, 3).filter((b) => b.size > 8000);
  if (big.length) console.log(`  largest single results: ${big.map((b) => `${b.label} ≈${k(Math.round(b.size / 4))}`).join(' · ')}`);
  console.log('');
  merge(total, main);
}

if (sessions.length > 1) {
  console.log('■ all of the above');
  printModels(total.models);
  console.log('  top tools by what they put into the conversation:');
  for (const [label, t] of Object.entries(total.tools).sort((a, b) => b[1].chars - a[1].chars).slice(0, 12))
    console.log(`    ${label.padEnd(40)} ${String(t.calls).padStart(4)}×  ≈${k(Math.round(t.chars / 4)).padStart(7)} tokens`);
}
