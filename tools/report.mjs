#!/usr/bin/env node
/**
 * report — what the last sessions cost, how long they took, and how the gates went.
 *
 *   node tools/report.mjs                 the last 5 sessions of this repository
 *   node tools/report.mjs --last 20
 *   node tools/report.mjs --session <id>
 *   node tools/report.mjs --json
 *   node tools/report.mjs --dir <folder>  another transcripts folder
 *
 * ## Where each number comes from
 *
 * - **Time, tokens, cost, roles:** Claude Code's transcripts on this machine. Cost is the tokens
 *   times `tools/prices.json`, which says its date and its source. It is the API list price: under a
 *   subscription it measures consumption, not a bill. A model the table does not know is NAMED, never
 *   counted as free.
 * - **Gates:** `.harness/runs.jsonl`, written by the hooks (`run-log.mjs`). Sessions older than the
 *   log have no gate numbers.
 * - **Tasks:** `task.mjs` events in the same log. A task's cost is the calls of its session made between
 *   its start and its end, subagents included; with two open at once, the later one takes the call.
 *   Passed or failed is what the caller declared.
 * - **Rework:** git. A `fix` commit that touches a file another commit changed in the 14 days before.
 *
 * ## What is not measured, said out loud
 *
 * Whether the result was right. A gate passing and a fix commit not appearing are proxies; a defect
 * nobody found yet counts as success here. Nor is what the human had to correct by hand, nor any
 * model call Claude Code makes outside the transcripts.
 */

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { git, repoRoot } from './verify-common.mjs';
import { readEvents } from './run-log.mjs';
import { listSessions, projectDir, readTranscript, subagentFiles } from './transcripts.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};

const PRICES = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./prices.json', import.meta.url)), 'utf8'));
/** A pause longer than this is somebody away, not the agent working. */
const IDLE_MS = 5 * 60 * 1000;
const REWORK_DAYS = 14;

/** Dollars of one reply, or null when the table has no such model. */
function cost(call) {
  const id = call.model.replace(/\[.*\]$/, '').replace(/-\d{8}$/, '');
  const entry = PRICES.models[id];
  if (!entry) return null;
  const u = call.usage;
  const oneHour = u.cache_creation?.ephemeral_1h_input_tokens || 0;
  const written = u.cache_creation_input_tokens || 0;
  const tokens = [u.input_tokens || 0, written - oneHour, oneHour, u.cache_read_input_tokens || 0, u.output_tokens || 0];
  const prompt = tokens[0] + written + tokens[3];
  const rates = entry.longPrompt && prompt > entry.longPrompt.over ? entry.longPrompt.rates : entry.rates;
  let usd = tokens.reduce((sum, n, i) => sum + (n * rates[i]) / 1e6, 0);
  if (u.speed === 'fast') usd *= entry.fast || 1;
  if (u.inference_geo === 'us') usd *= PRICES.usOnlyMultiplier;
  return usd + ((u.server_tool_use?.web_search_requests || 0) * PRICES.webSearchPerThousand) / 1000;
}

/** Minutes between consecutive entries, long pauses left out. `times` is sorted. */
function activeMinutes(times) {
  let active = 0;
  for (let i = 1; i < times.length; i++) if (times[i] - times[i - 1] <= IDLE_MS) active += times[i] - times[i - 1];
  return Math.round(active / 60000);
}

/** A forked session starts with a copy of the one it came from: `counted` keeps each reply once. */
function session(dir, s, counted, allTimes, priced) {
  const out = { id: s.id, title: null, start: null, calls: 0, costUSD: 0, unpriced: [], copied: 0, roles: {}, toolCalls: 0, toolErrors: 0 };
  const times = [];
  const parts = [{ file: s.file, type: 'main' }, ...subagentFiles(dir, s.id)];
  for (const part of parts) {
    const t = readTranscript(part.file);
    if (part.type === 'main') Object.assign(out, { title: t.title, start: t.start });
    times.push(...t.times);
    out.toolCalls += t.toolCalls;
    out.toolErrors += t.toolErrors;
    for (const call of t.calls) {
      if (counted.has(call.id)) {
        out.copied++;
        continue;
      }
      counted.add(call.id);
      const usd = cost(call);
      priced.push({ session: s.id, at: call.at, usd: usd || 0, type: part.type });
      const used = Object.values(call.usage).some((v) => typeof v === 'number' && v > 0);
      if (usd === null && used && !out.unpriced.includes(call.model)) out.unpriced.push(call.model);
      const role = (out.roles[part.type] ||= { calls: 0, costUSD: 0, models: [] });
      role.calls++;
      role.costUSD += usd || 0;
      if (used && !role.models.includes(call.model)) role.models.push(call.model);
      out.calls++;
      out.costUSD += usd || 0;
    }
  }
  times.sort((a, b) => a - b);
  allTimes.push(...times);
  out.elapsedMinutes = times.length ? Math.round((times.at(-1) - times[0]) / 60000) : 0;
  out.activeMinutes = activeMinutes(times);
  return out;
}

function rework(root) {
  const log = root && git(root, ['log', '--no-merges', '--since=90.days', '--reverse', '--name-only', '--pretty=format:%x01%ct%x02%s']);
  if (!log) return null;
  const touched = new Map();
  const out = { commits: 0, fixes: 0, fixesOfRecentWork: 0, days: REWORK_DAYS };
  for (const block of log.split('\x01').filter(Boolean)) {
    const [head, ...files] = block.split('\n').filter(Boolean);
    const [seconds, subject = ''] = head.split('\x02');
    const at = Number(seconds);
    out.commits++;
    if (/^fix(\(.*\))?!?:/i.test(subject)) {
      out.fixes++;
      if (files.some((f) => touched.has(f) && at - touched.get(f) <= REWORK_DAYS * 86400)) out.fixesOfRecentWork++;
    }
    for (const f of files) touched.set(f, at);
  }
  return out;
}

/** One entry per task id and session, its attempts added up. */
function tasks(events, calls) {
  const spans = [];
  const open = new Map();
  for (const e of events) {
    if (e.gate !== 'task') continue;
    const key = `${e.session}/${e.ids?.[0]}`;
    if (e.outcome === 'start') {
      const span = { key, session: e.session, id: e.ids?.[0], level: e.ids?.[1], from: Date.parse(e.at), to: Infinity, result: 'open', costUSD: 0, agents: new Set() };
      spans.push(span);
      open.set(key, span);
    } else if (open.has(key)) {
      Object.assign(open.get(key), { to: Date.parse(e.at), result: e.outcome });
      open.delete(key);
    }
  }
  for (const call of calls) {
    const inside = spans.filter((s) => s.session === call.session && call.at >= s.from && call.at <= s.to);
    if (!inside.length) continue;
    const span = inside.sort((a, b) => b.from - a.from)[0];
    span.costUSD += call.usd;
    if (call.type !== 'main') span.agents.add(call.type);
  }
  const byKey = new Map();
  for (const s of spans) {
    const t = byKey.get(s.key) || { id: s.id, session: s.session, attempts: 0, costUSD: 0, agents: [] };
    byKey.set(s.key, Object.assign(t, { level: s.level, result: s.result, attempts: t.attempts + 1, costUSD: t.costUSD + s.costUSD, agents: [...new Set([...t.agents, ...s.agents])] }));
  }
  const list = [...byKey.values()];
  const count = (result) => list.filter((t) => t.result === result).length;
  const passed = count('passed');
  const spent = list.filter((t) => t.result !== 'open').reduce((n, t) => n + t.costUSD, 0);
  return { list, passed, failed: count('failed'), open: count('open'), costPerPassedUSD: passed ? spent / passed : null };
}

function gates(events) {
  const stop = { passedFirst: 0, blocked: 0, fixed: 0, left: 0 };
  const names = { passed: 'passedFirst', block: 'blocked', fixed: 'fixed', left: 'left' };
  const other = {};
  for (const e of events) {
    if (e.gate === 'task') continue;
    if (e.gate === 'stop') {
      if (names[e.outcome]) stop[names[e.outcome]]++;
    } else {
      const g = (other[e.gate] ||= {});
      g[e.outcome] = (g[e.outcome] || 0) + 1;
    }
  }
  return { stop, other };
}

const root = repoRoot() || process.cwd();
const dir = opt('--dir', projectDir(root));
if (!fs.existsSync(dir)) {
  console.log(`No transcripts at ${dir}. Pass --dir with the folder under ~/.claude/projects for this project.`);
  process.exit(1);
}
const only = opt('--session', null);
const counted = new Set();
const allTimes = [];
const priced = [];
// oldest file first, so what a fork copied stays with the session it came from
const sessions = listSessions(dir, { only, last: Number(opt('--last', 5)) })
  .sort((a, b) => a.born - b.born)
  .map((s) => session(dir, s, counted, allTimes, priced));
allTimes.sort((a, b) => a - b);
const total = { costUSD: sessions.reduce((n, s) => n + s.costUSD, 0), activeMinutes: activeMinutes(allTimes) };
const ids = new Set(sessions.map((s) => s.id));
// a push refused by git has no session: it belongs to the repository
const events = readEvents(root).filter((e) => !e.session || ids.has(e.session));
const { stop, other } = gates(events);
const result = { prices: { asOf: PRICES.asOf, source: PRICES.source }, sessions, total, stop, gates: other, tasks: tasks(events, priced), rework: rework(root) };

if (args.includes('--json')) {
  console.log(JSON.stringify(result, null, 2));
} else {
  const usd = (n) => `US$ ${n.toFixed(2)}`;
  console.log(`report — ${sessions.length} session(s) · prices of ${PRICES.asOf} (API list price)\n`);
  for (const s of sessions) {
    console.log(`■ ${s.id.slice(0, 8)}  ${(s.start || '').slice(0, 16).replace('T', ' ')}  ${s.title || ''}`);
    console.log(
      `  ${usd(s.costUSD)} · ${s.activeMinutes} min working (${s.elapsedMinutes} min open) · ${s.calls} model calls · ${s.toolErrors} of ${s.toolCalls} tool calls failed`,
    );
    for (const [name, r] of Object.entries(s.roles))
      console.log(`    ${name.padEnd(18)} ${usd(r.costUSD).padStart(11)}  ${String(r.calls).padStart(5)} calls  ${r.models.join(', ')}`);
    if (s.copied) console.log(`  ${s.copied} replies copied from another session are counted there`);
    if (s.unpriced.length) console.log(`  ⚠️ no price for ${s.unpriced.join(', ')}: its cost is NOT in the total`);
    console.log('');
  }
  console.log(`■ all of the above: ${usd(total.costUSD)} · ${total.activeMinutes} min working`);
  const ended = stop.passedFirst + stop.fixed + stop.left;
  console.log(
    ended || stop.blocked
      ? `  end of turn with changes: ${stop.passedFirst} passed at once · ${stop.blocked} held back · ${stop.fixed} then fixed · ${stop.left} ended with items left`
      : '  end of turn: nothing logged for these sessions',
  );
  for (const [name, o] of Object.entries(other))
    console.log(`  ${name}: ${Object.entries(o).map(([k, n]) => `${n} ${k}`).join(' · ')}`);
  const k = result.tasks;
  if (k.list.length) {
    console.log(`  tasks: ${k.passed} passed · ${k.failed} failed · ${k.open} still open${k.passed ? ` · ${usd(k.costPerPassedUSD)} per passed task` : ''}`);
    for (const t of k.list) console.log(`    ${t.id.padEnd(40)} ${(t.level ? `level ${t.level}` : '').padEnd(7)}  ${t.result.padEnd(6)} ${usd(t.costUSD).padStart(11)}  ${t.attempts} attempt(s)${t.agents.length ? `  with ${t.agents.join(', ')}` : ''}`);
  } else console.log('  tasks: none marked (tools/task.mjs)');
  const r = result.rework;
  if (r) console.log(`  rework (git, 90 days): ${r.fixes} fix commits in ${r.commits}, ${r.fixesOfRecentWork} of them on files changed in the ${r.days} days before`);
  console.log('  not measured: whether the result was right, and what was corrected by hand.');
}
