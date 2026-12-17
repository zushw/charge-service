/**
 * run-log — what each gate decided, one JSON line per event in `.harness/runs.jsonl`.
 *
 * A module, not a hook. The hooks call `logEvent`; `report.mjs` reads the file.
 *
 * ## What goes in, and what never does
 *
 * Time, session id, gate name, outcome and the ids of the findings. No command text, no file
 * content, nothing anybody typed: a log that can carry a secret or a conversation is one that has
 * to be guarded, and this one does not.
 *
 * The folder ignores itself (`.harness/.gitignore` holds `*`), so a destination needs no line in
 * its own `.gitignore`. Turned off by `telemetry.enabled: false` in `tools/harness.config.json`,
 * or by the environment variable HARNESS_NO_LOG.
 *
 * HARD RULE: logging never changes a verdict. Every error is swallowed.
 */

import fs from 'node:fs';
import path from 'node:path';

export const logDir = (root) => path.join(root, '.harness');
export const logFile = (root) => path.join(logDir(root), 'runs.jsonl');

export function logEvent(root, cfg, { session = null, gate, outcome, ids }) {
  try {
    if (!root || process.env.HARNESS_NO_LOG || cfg?.telemetry?.enabled === false) return;
    fs.mkdirSync(logDir(root), { recursive: true });
    const ignore = path.join(logDir(root), '.gitignore');
    if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, '*\n');
    fs.appendFileSync(logFile(root), JSON.stringify({ at: new Date().toISOString(), session, gate, outcome, ids }) + '\n');
  } catch {
    /* a measure that breaks the thing it measures is worse than no measure */
  }
}

export function readEvents(root) {
  let text = '';
  try {
    text = fs.readFileSync(logFile(root), 'utf8');
  } catch {
    return [];
  }
  const out = [];
  for (const line of text.split('\n')) {
    try {
      if (line.trim()) out.push(JSON.parse(line));
    } catch {
      /* a line cut by two writers is one event lost, not a report lost */
    }
  }
  return out;
}
