/**
 * verify-common — what the verification hooks share: the repository root, the runtime config,
 * the per-session state, and the classification of a changed file into source, test or document.
 *
 * It is a module, not a hook: nothing here reads stdin or exits. The hooks that import it are
 * `hook-after-tool.mjs`, `hook-guard-tests.mjs`, `hook-guard-deps.mjs` and `hook-stop-gate.mjs`.
 *
 * The state lives in a temp file per session (`claude-verify-<session>.json`), the same shape of
 * decision `hook-rule-by-path.mjs` made for its deduplication: what one hook records (the last
 * edit, the last test run, the commit the session started on) is what another hook reads.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

/** The root comes from git, not from `cwd` — resolve before reading the disk. */
export function repoRoot(cwd = process.cwd()) {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd,
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

export function git(root, args, { timeout = 10000 } = {}) {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      timeout,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

export function loadConfig(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'tools/harness.config.json'), 'utf8'));
  } catch {
    return {};
  }
}

/** The verification block with every default filled, so a hook never branches on a missing key. */
export function verification(cfg) {
  const v = cfg?.verification || {};
  return {
    afterEdit: Array.isArray(v.afterEdit) ? v.afterEdit : [],
    testCommandPattern:
      v.testCommandPattern ||
      '\\b(jest|vitest|mocha|pytest|phpunit|rspec|go test|cargo test|node --test|dotnet test|(npm|yarn|pnpm|bun)( run)? test' +
        // Maven: a phase that runs the tests, never a plugin's goal such as `spotless:check`
        '|mvnw?( [^ ]+)* ((surefire:)?test|(failsafe:)?integration-test|verify|package|install|deploy)(?![^ ])' +
        '|gradlew?( [^ ]+)* ([\\w.-]*:)*(test|check|build)(?![^ ]))\\b',
    // programs, beyond the built-in ones, whose run counts as running the tests
    testRunners: Array.isArray(v.testRunners) ? v.testRunners : [],
    guardTests: v.guardTests !== false,
    guardDependencies: v.guardDependencies !== false,
    registryLookup: v.registryLookup !== false,
    newPackageDays: Number.isFinite(v.newPackageDays) ? v.newPackageDays : 30,
    stop: {
      enabled: v.stop?.enabled !== false,
      docsCheck: v.stop?.docsCheck !== false,
      requireTestRun: v.stop?.requireTestRun !== false,
      requireTestChange: v.stop?.requireTestChange !== false,
      requireDocChange: v.stop?.requireDocChange !== false,
      maxBlocks: Number.isFinite(v.stop?.maxBlocks) ? Math.max(1, v.stop.maxBlocks) : 2,
      markers: v.stop?.markers || ['TODO', 'FIXME', 'XXX', 'HACK'],
      commands: Array.isArray(v.stop?.commands) ? v.stop.commands : [],
    },
  };
}

/** `src/**\/*.ts` → RegExp. Only what config globs use. */
export function globToRegex(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          re += '(?:[^/]+/)*';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

export const matchesAny = (file, globs) => (globs || []).some((g) => globToRegex(g).test(file));

/** An absolute or relative path → repository-relative with forward slashes, or null if outside. */
export function relPath(root, file) {
  if (!file) return null;
  const rel = path.relative(path.resolve(root), path.resolve(root, String(file))).replace(/\\/g, '/');
  if (!rel || rel.startsWith('../') || path.isAbsolute(rel)) return null;
  return rel;
}

const under = (file, roots) => (roots || []).some((r) => file === r || file.startsWith(r.replace(/\/$/, '') + '/'));

/**
 * source | test | doc | other. A test file is decided by `tests.filePatterns` first, because test
 * roots and source roots overlap in most layouts (`src/` holds both).
 */
export function classify(file, cfg) {
  if (matchesAny(file, cfg?.tests?.filePatterns)) return 'test';
  if (/\.(md|mdx|rst|adoc)$/i.test(file)) return 'doc';
  if (under(file, cfg?.paths?.testRoots) && !under(file, cfg?.paths?.sourceRoots)) return 'test';
  if (under(file, cfg?.paths?.sourceRoots)) return 'source';
  return 'other';
}

function stateFile(session) {
  const key = String(session || 'no-session').replace(/[^\w-]/g, '');
  return path.join(os.tmpdir(), `claude-verify-${key}.json`);
}

export function loadState(session) {
  try {
    return JSON.parse(fs.readFileSync(stateFile(session), 'utf8'));
  } catch {
    return {};
  }
}

export function saveState(session, state) {
  try {
    fs.writeFileSync(stateFile(session), JSON.stringify(state), 'utf8');
  } catch {
    /* losing the state costs one extra block at the end; not a reason to fail */
  }
}

/** Every file that differs from `base`, committed or not, and which of them git does not track. */
export function changedFiles(root, base) {
  const tracked = base ? git(root, ['diff', '--name-only', base]) : git(root, ['diff', '--name-only', 'HEAD']);
  const untracked = git(root, ['ls-files', '--others', '--exclude-standard']);
  const set = new Set();
  for (const l of `${tracked || ''}\n${untracked || ''}`.split('\n')) if (l.trim()) set.add(l.trim());
  return { files: [...set].sort(), untracked: (untracked || '').split('\n').filter((l) => l.trim()) };
}

/** Size and time of each changed file: two of these, around a shell command, say what it wrote. */
export function snapshot(root, base) {
  const out = {};
  for (const f of changedFiles(root, base).files) {
    try {
      const s = fs.statSync(path.join(root, f));
      out[f] = `${s.mtimeMs}:${s.size}`;
    } catch {
      out[f] = 'gone';
    }
  }
  return out;
}

/** The commit the session started on. Recorded once; every later hook measures against it. */
export function ensureBaseline(root, session, state) {
  if (state.baseHead) return state;
  const head = (git(root, ['rev-parse', 'HEAD']) || '').trim();
  state.baseHead = head || null;
  state.baseAt = Date.now();
  saveState(session, state);
  return state;
}

export const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

export function readStdin() {
  return new Promise((resolve) => {
    let raw = '';
    process.stdin.on('data', (c) => (raw += c));
    process.stdin.on('error', () => resolve(''));
    process.stdin.on('end', () => resolve(raw));
  });
}

/** Last `n` non-empty lines — a hook's feedback is read by a model whose context is the budget. */
export const tail = (s, n = 20) =>
  String(s || '')
    .split('\n')
    .filter((l) => l.trim())
    .slice(-n)
    .join('\n');
