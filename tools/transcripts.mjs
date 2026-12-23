/**
 * transcripts — reads what Claude Code keeps on this machine about a session
 * (`~/.claude/projects/<this repository>/<session>.jsonl` and `<session>/subagents/*.jsonl`).
 *
 * A module shared by `token-usage.mjs` (where the tokens went) and `report.mjs` (time, cost and
 * how the gates went). Reading only.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Claude Code names a project's folder after its path, every other character turned into `-`. */
export const projectDir = (root) =>
  path.join(os.homedir(), '.claude', 'projects', path.resolve(root).replace(/[^A-Za-z0-9]/g, '-'));

function times(file) {
  const s = fs.statSync(file);
  return { mtime: s.mtimeMs, born: s.birthtimeMs };
}

export function listSessions(dir, { only = null, last = 5 } = {}) {
  return fs
    .readdirSync(dir)
    .filter((n) => n.endsWith('.jsonl') && (!only || n.startsWith(only)))
    .map((n) => ({ id: n.replace(/\.jsonl$/, ''), file: path.join(dir, n), ...times(path.join(dir, n)) }))
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, only ? undefined : last);
}

/** The subagent transcripts of a session, each with the agent type its `.meta.json` names. */
export function subagentFiles(dir, session) {
  const sub = path.join(dir, session, 'subagents');
  if (!fs.existsSync(sub)) return [];
  return fs
    .readdirSync(sub)
    .filter((n) => n.endsWith('.jsonl'))
    .map((n) => {
      let type = 'subagent';
      try {
        type = JSON.parse(fs.readFileSync(path.join(sub, n.replace(/\.jsonl$/, '.meta.json')), 'utf8')).agentType || type;
      } catch {
        /* no meta file: it is still a subagent */
      }
      return { file: path.join(sub, n), type };
    });
}

const sizeOf = (c) =>
  typeof c === 'string' ? c.length : Array.isArray(c) ? c.reduce((s, x) => s + (x?.text?.length || (typeof x === 'string' ? x.length : 0)), 0) : 0;

function labelOf(block) {
  const i = block.input || {};
  if (block.name === 'Skill') return `Skill:${i.skill}`;
  if (block.name === 'Agent' || block.name === 'Task') return `Agent:${i.subagent_type || 'general'}`;
  if (block.name === 'Bash' || block.name === 'PowerShell') {
    const words = String(i.command || '').trim().split(/\s+/);
    const first = words.find((w) => !/^(cd|&&|\w+=)/.test(w) && !w.includes('/') && !w.includes('\\')) || words[0] || '';
    return `${block.name}:${first === 'node' ? path.basename(words[words.indexOf('node') + 1] || '') : first}`.slice(0, 50);
  }
  return block.name;
}

/**
 * One transcript. A reply is written as several lines that repeat its id and its usage, so each id
 * counts once, with the line that reports the most output.
 */
export function readTranscript(file) {
  const out = { calls: [], models: {}, tools: {}, big: [], title: null, start: null, times: [], toolCalls: 0, toolErrors: 0 };
  const byId = new Map();
  const toolById = {};
  let lines = [];
  try {
    lines = fs.readFileSync(file, 'utf8').split('\n');
  } catch {
    return out;
  }
  for (const line of lines) {
    if (!line.trim()) continue;
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      continue;
    }
    if (o.type === 'ai-title' && o.aiTitle) out.title = o.aiTitle;
    if (o.type === 'custom-title' && o.customTitle) out.title = o.customTitle;
    if (o.timestamp) {
      out.start ||= o.timestamp;
      const t = Date.parse(o.timestamp);
      if (Number.isFinite(t)) out.times.push(t);
    }
    const msg = o.message;
    if (o.type === 'assistant' && msg) {
      const id = msg.id || o.requestId || o.uuid;
      const seen = byId.get(id);
      if (msg.usage && (!seen || (msg.usage.output_tokens || 0) > (seen.usage.output_tokens || 0)))
        byId.set(id, { id, model: msg.model || 'unknown', usage: msg.usage, at: seen?.at ?? Date.parse(o.timestamp) });
      for (const b of Array.isArray(msg.content) ? msg.content : []) if (b.type === 'tool_use') toolById[b.id] = labelOf(b);
    }
    if (o.type === 'user' && Array.isArray(msg?.content)) {
      for (const b of msg.content) {
        if (b.type !== 'tool_result') continue;
        const label = toolById[b.tool_use_id] || 'unknown';
        const size = sizeOf(b.content);
        const t = (out.tools[label] ||= { calls: 0, chars: 0 });
        t.calls++;
        t.chars += size;
        out.big.push({ label, size });
        out.toolCalls++;
        if (b.is_error) out.toolErrors++;
      }
    }
    if (o.type === 'attachment') {
      const size = JSON.stringify(o.attachment || '').length;
      const t = (out.tools['(attachments: CLAUDE.md, rules, hook output, reminders)'] ||= { calls: 0, chars: 0 });
      t.calls++;
      t.chars += size;
    }
  }
  out.calls = [...byId.values()];
  for (const c of out.calls) {
    const m = (out.models[c.model] ||= { input: 0, cacheWrite: 0, cacheRead: 0, output: 0, calls: 0 });
    m.input += c.usage.input_tokens || 0;
    m.cacheWrite += c.usage.cache_creation_input_tokens || 0;
    m.cacheRead += c.usage.cache_read_input_tokens || 0;
    m.output += c.usage.output_tokens || 0;
    m.calls++;
  }
  out.big.sort((a, b) => b.size - a.size);
  return out;
}
