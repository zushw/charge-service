#!/usr/bin/env node
/**
 * hook-rule-by-path — injects a path-scoped rule when the SHELL is about to touch a
 * file it covers.
 *
 * ## Why this file exists
 *
 * Claude Code already loads a rule with `paths:` on demand — when the agent reads, writes or edits
 * a matching file through its tools, or views it with a shell command that counts as a read. A file
 * changed by a shell command such as `sed -i` does not load it
 * (https://code.claude.com/docs/en/memory#path-specific-rules, read on 2026-12-22).
 *
 * Measured in the origin, and the cost was concrete: a whole session edited dozens of
 * test files through scripts run in the shell, and the testing rule **never** loaded.
 * It loaded the instant a test file was read through the read tool. Between the two
 * moments, a test double was written reimplementing a service rule instead of calling
 * it — which is literally the first item of the rule that was not loaded.
 *
 * So path-scoped rules are reliable for whoever edits through the edit tool, and
 * **decoration** for whoever edits through the shell. This hook closes that: it looks
 * at the command about to run and, if it mentions a path some rule covers, injects
 * that rule.
 *
 * ## Two design decisions, and the why of each
 *
 * **1. Matches by MENTION of a path, not by "will write".** Detecting a write in a
 * shell command is undecidable in practice: the path a session edited most was
 * **inside** a heredoc, invisible to any redirection parse. So the criterion is wider:
 * if the command mentions `tests/x.spec.ts`, the testing rule enters. Running that
 * file's tests triggers it too — and that is right, because whoever runs that file is
 * working on it.
 *
 * **2. Once per session, per rule.** It is what the native mechanism does (injected,
 * it stays), and without it the same rule would come back on every command. The state
 * lives in a temp file keyed by the `session_id` the hook receives.
 *
 * HARD RULE, same as the other hooks: it never brings a session down. Every error is
 * swallowed and the hook exits 0 — a hook that fails and blocks the start is worse than
 * no hook.
 *
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const RULES_DIR = '.claude/rules';

/** The root comes from git, not from `cwd` — resolve before reading the disk. */
function repoRoot() {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], {
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

/** `src/**\/*.ts` → RegExp. Only what rule globs use. */
function globToRegex(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        // `**/` matches zero or more segments; `**` at the end matches the rest
        if (glob[i + 2] === '/') {
          re += '(?:[^/]+/)*';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else {
        re += '[^/]*';
      }
    } else if (c === '{') {
      const end = glob.indexOf('}', i);
      if (end === -1) re += '\\{';
      else {
        re += '(?:' + glob.slice(i + 1, end).split(',').join('|') + ')';
        i = end;
      }
    } else if ('.+?^$()[]|\\'.includes(c)) {
      re += '\\' + c;
    } else {
      re += c;
    }
  }
  return new RegExp('^' + re + '$');
}

/** Reads the rules that carry `paths:` — name, globs and body. */
function scopedRules(base) {
  const dir = path.join(base, RULES_DIR);
  let files;
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
  } catch {
    return [];
  }
  const out = [];
  for (const name of files) {
    let text;
    try {
      text = fs.readFileSync(path.join(dir, name), 'utf8');
    } catch {
      continue;
    }
    const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
    if (!fm) continue; // no frontmatter = always loaded, not this hook's business
    const globs = [...fm[1].matchAll(/^\s*-\s*["']?([^"'\r\n]+?)["']?\s*$/gm)].map((m) => m[1]);
    if (!globs.length) continue;
    out.push({
      name,
      globs,
      regex: globs.map(globToRegex),
      body: text.slice(fm[0].length).trim(),
    });
  }
  return out;
}

/**
 * The paths the command MENTIONS.
 *
 * Wide on purpose (see decision 1 at the top): any token that looks like a path,
 * including inside a string, a heredoc or an argument of another program.
 */
function mentionedPaths(cmd) {
  const rough = cmd.match(/[\w./@-]*[\w@-]\.[A-Za-z0-9]{1,5}\b|[\w.@-]+\/[\w./@-]+/g) || [];
  return [
    ...new Set(
      rough
        .map((t) => t.replace(/^\.\//, '').replace(/^['"]|['"]$/g, ''))
        .filter((t) => t.includes('/') || /\.[A-Za-z0-9]{1,5}$/.test(t)),
    ),
  ];
}

function stateFile(session) {
  const key = String(session || 'no-session').replace(/[^\w-]/g, '');
  return path.join(os.tmpdir(), `claude-rules-injected-${key}.json`);
}

let raw = '';
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('error', () => process.exit(0));
process.stdin.on('end', () => {
  try {
    const input = JSON.parse(raw);
    const cmd = (input?.tool_input?.command || '').toString();
    if (!cmd) process.exit(0);

    const base = repoRoot();
    if (!base) process.exit(0);

    const rules = scopedRules(base);
    if (!rules.length) process.exit(0);

    const paths = mentionedPaths(cmd.replace(/\\/g, '/'));
    if (!paths.length) process.exit(0);

    const stateF = stateFile(input?.session_id);
    let injected = [];
    try {
      injected = JSON.parse(fs.readFileSync(stateF, 'utf8'));
    } catch {
      injected = [];
    }

    const matched = rules.filter(
      (r) => !injected.includes(r.name) && paths.some((p) => r.regex.some((re) => re.test(p))),
    );
    if (!matched.length) process.exit(0);

    const parts = matched.map(
      (r) =>
        `## Rule of this repository for \`${r.globs.join('`, `')}\`\n\n` +
        `Loaded because the command about to run touches a file it covers — and the native\n` +
        `loading only fires on READING through the tools, not on writing through the shell.\n` +
        `It applies to this whole task, not only to this command.\n\n` +
        r.body,
    );

    try {
      fs.writeFileSync(stateF, JSON.stringify([...injected, ...matched.map((r) => r.name)]), 'utf8');
    } catch {
      /* failing to save the state only costs re-injecting; not a reason to fail */
    }

    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          additionalContext: parts.join('\n\n---\n\n'),
        },
      }),
    );
  } catch {
    /* unreadable input: not the moment to get in the way */
  }
  process.exit(0);
});
