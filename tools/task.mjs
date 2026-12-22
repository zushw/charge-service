#!/usr/bin/env node
/**
 * task — marks where one task starts and ends, so `report.mjs` can price it.
 *
 *   node tools/task.mjs start <id> [--level <1-4>]
 *   node tools/task.mjs end <id> passed|failed
 *
 * The id is a slug, never a sentence: the run log carries no typed text (`run-log.mjs`). The result
 * is what the caller declares; running the check that justifies it is the caller's job.
 * A retry of the same task reuses the id, and the report adds the attempts up.
 */

import { loadConfig, repoRoot } from './verify-common.mjs';
import { logEvent } from './run-log.mjs';

const [action, id, ...rest] = process.argv.slice(2);
const level = rest.includes('--level') ? rest[rest.indexOf('--level') + 1] || '' : null;
const slug = /^[a-z0-9][a-z0-9-]{0,39}$/.test(id || '');
let event = null;
const known = rest.length === 0 || (rest.length === 2 && /^[1-4]$/.test(level || ''));
if (slug && action === 'start' && known) event = { outcome: 'start', ids: level ? [id, level] : [id] };
if (slug && action === 'end' && /^(passed|failed)$/.test(rest[0] || '')) event = { outcome: rest[0], ids: [id] };

if (!event) {
  console.error('usage: node tools/task.mjs start <slug> [--level <1-4>]  |  node tools/task.mjs end <slug> passed|failed');
  process.exit(1);
}
const root = repoRoot() || process.cwd();
logEvent(root, loadConfig(root), { session: process.env.CLAUDE_CODE_SESSION_ID || null, gate: 'task', ...event });
console.log(`task ${id}: ${event.outcome}`);
