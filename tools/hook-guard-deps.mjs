#!/usr/bin/env node
/**
 * hook-guard-deps — PreToolUse on the shell and on the edit tools. A command that ADDS a named
 * package, or an edit that adds one to a manifest, goes to the human. With the stack pack of that
 * ecosystem installed, the question carries what its public registry says about the name.
 *
 * ## Why
 *
 * A new dependency is a material fork (`.claude/rules/material-forks.md`): it enters the image and
 * the CVE surface. And models invent package names — plausible ones, the same ones repeatedly —
 * which attackers then register ("slopsquatting", https://en.wikipedia.org/wiki/Slopsquatting).
 * A name that does not exist on the registry is denied outright; a name created in the last
 * `verification.newPackageDays` days is flagged in the question, because a package younger than
 * the conversation that suggested it is the shape of the attack.
 *
 * ## What it reads
 *
 * npm / yarn / pnpm / bun `add|install|i <names>`, `pip install <names>`, `uv add`,
 * `poetry add`, `cargo add` and `go get` are read here; which registry knows a name is the
 * stack's to say. A bare `npm install` / `pip install -r requirements.txt` installs what the
 * manifest already declares and passes untouched.
 *
 * Some managers add by editing the manifest, not by a command. An edit to a known manifest is
 * compared before and after. Where a stack module (`tools/stacks/`) can read the file, only a new
 * name is asked about; where none can, the lines the edit adds are shown, whatever they are — the
 * human is who knows if one is a dependency. A manifest written through the SHELL is not seen.
 *
 * Only the PACKAGE NAME leaves the machine (a stack may add a version, to date it), and only to
 * the public registry of that manager.
 * `verification.registryLookup: false` (or `HARNESS_NO_NETWORK=1`) turns the lookup off: the
 * question is still asked, and says the name was not verified.
 */

import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, loadStacks, readStdin, relPath, repoRoot, verification } from './verify-common.mjs';
import { commands } from './shell-words.mjs';
import { logEvent } from './run-log.mjs';

/** Options that take a value, per tool: the value is neither the sub-command nor a package. */
const VALUED = {
  npm: ['--prefix', '-C', '-w', '--workspace', '--registry', '--cache', '--loglevel', '--userconfig'],
  pnpm: ['--filter', '-F', '-C', '--dir', '--registry'],
  yarn: ['--cwd', '--registry'],
  bun: ['--cwd', '--registry'],
  pip: ['-r', '-c', '-e', '--requirement', '--constraint', '--editable', '-i', '--index-url', '--extra-index-url', '-t', '--target', '--cache-dir', '--python'],
  uv: ['--project', '--directory', '--index-url', '--group'],
  poetry: ['-C', '--directory', '--group', '-G'],
  cargo: ['--manifest-path', '-p', '--package', '--features', '-F'],
  go: ['-C', '-modfile', '-tags'],
};

/** The words that are neither options nor the value of one. */
function operands(args, tool) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    if (VALUED[tool]?.includes(args[i])) i++;
    else if (!args[i].startsWith('-')) out.push(args[i]);
  }
  return out;
}

/** → [{ ecosystem, names[] }] for every install-with-names in the command. */
export function parseInstalls(command, { powershell = false } = {}) {
  const found = [];
  for (let { head: tool, args } of commands(command, { powershell })) {
    if (tool === 'npx') [tool, ...args] = [args[0], ...args.slice(1)];
    if (/^(py|python(3(\.\d+)?)?)$/.test(tool) && args.includes('-m')) [tool, ...args] = args.slice(args.indexOf('-m') + 1);
    if (/^pip3?$/.test(tool)) tool = 'pip';
    if (!VALUED[tool]) continue;
    let [sub, ...rest] = operands(args, tool);
    if (tool === 'yarn' && sub === 'workspace') [sub, ...rest] = rest.slice(1);
    let eco = null;
    // every spelling `npm install --help` accepts
    const adds = ['i', 'install', 'add', 'in', 'ins', 'inst', 'insta', 'instal', 'isnt', 'isnta', 'isntal', 'isntall', 'it', 'install-test'];
    if ((tool === 'npm' && adds.includes(sub)) || (tool === 'pnpm' && ['i', 'install', 'add'].includes(sub))) eco = 'npm';
    else if (tool === 'bun' && ['i', 'install', 'add', 'a'].includes(sub)) eco = 'npm';
    else if (tool === 'yarn' && sub === 'add') eco = 'npm';
    else if (tool === 'pip' && sub === 'install') eco = 'pypi';
    else if ((tool === 'uv' || tool === 'poetry') && sub === 'add') eco = 'pypi';
    else if (tool === 'uv' && sub === 'pip' && rest[0] === 'install') [eco, rest] = ['pypi', rest.slice(1)];
    else if (tool === 'cargo' && sub === 'add') eco = 'other';
    // a word with no host names a toolchain or the standard library, and `@none` removes
    else if (tool === 'go' && sub === 'get') [eco, rest] = ['go', rest.filter((w) => w.split(/[/@]/)[0].includes('.') && !w.endsWith('@none'))];
    if (!eco) continue;
    const names = rest.filter((w) => w !== '.' && !/^[./~]/.test(w) && !/[/\\]$/.test(w) && !/^(git\+|https?:|file:)/.test(w));
    if (names.length) found.push({ ecosystem: eco, names });
  }
  return found;
}

/** `react@18` → react; `@scope/x@1` → @scope/x; `requests[socks]>=2` → requests. */
export function bareName(eco, spec) {
  if (eco === 'npm') {
    const at = spec.lastIndexOf('@');
    return at > 0 ? spec.slice(0, at) : spec;
  }
  if (eco === 'go') return spec.replace(/@.*$/, '').replace(/\/\.\.\.$/, '');
  return spec.split(/[\[<>=!~;\s]/)[0];
}

/** The files that declare dependencies, by name. No language is read here: only which file to watch. */
const MANIFESTS =
  /^(package\.json|pom\.xml|requirements[\w.-]*\.txt|pyproject\.toml|Pipfile|Cargo\.toml|go\.mod|composer\.json|Gemfile|[\w.-]+\.gemspec|build\.gradle(\.kts)?|libs\.versions\.toml|pubspec\.yaml|Package\.swift|[\w.-]+\.[cf]sproj|Directory\.Packages\.props)$/;

/** The lines the edit adds that say something: not blank, not punctuation alone. */
function addedLines(before, after) {
  const had = new Map();
  const trim = (l) => l.trim().replace(/,$/, '');
  for (const l of before.split('\n').map(trim)) had.set(l, (had.get(l) || 0) + 1);
  return after
    .split('\n')
    .map(trim)
    .filter((l) => {
      if (had.get(l)) return had.set(l, had.get(l) - 1) && false;
      return /[A-Za-z0-9]/.test(l);
    });
}

/** The whole file before and after this edit, or null when the tool input does not say. */
function beforeAfter(file, tool, ti) {
  let before = '';
  try {
    before = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    /* a new file: everything in it is new */
  }
  const lf = (s) => String(s ?? '').replace(/\r\n/g, '\n');
  if (tool === 'Write') return [before, lf(ti.content)];
  const edits = tool === 'Edit' ? [ti] : ti.edits;
  if (!Array.isArray(edits)) return null;
  let after = before;
  for (const e of edits) {
    const [old, next] = [lf(e.old_string), lf(e.new_string)];
    after = e.replace_all ? after.split(old).join(next) : after.replace(old, () => next);
  }
  return [before, after];
}

/** What the registry of this ecosystem says, asked through the stack that knows it. */
export async function lookup(eco, name, stacks = []) {
  const registry = stacks.find((s) => s.registries?.[eco])?.registries[eco];
  if (!registry) return { unknown: 'no stack pack installed knows its registry' };
  try {
    return await registry(name);
  } catch (e) {
    return { unknown: e?.name === 'TimeoutError' ? 'the registry did not answer in time' : 'the registry could not be reached' };
  }
}

async function main() {
  const input = JSON.parse((await readStdin()) || '{}');
  const tool = input.tool_name;
  const shell = tool === 'Bash' || tool === 'PowerShell';
  const edited = ['Edit', 'Write', 'MultiEdit'].includes(tool) ? String(input.tool_input?.file_path || '') : '';
  if (!shell && !edited) return;
  const root = repoRoot(input.cwd || process.cwd()) || process.cwd();
  const cfg = loadConfig(root);
  const v = verification(cfg);
  if (!v.guardDependencies) return;
  const stacks = await loadStacks(root);
  const manifest = edited && stacks.flatMap((s) => s.manifests || []).find((m) => m.file.test(path.basename(edited)));
  if (!shell && !manifest) {
    if (!MANIFESTS.test(path.basename(edited))) return;
    const pair = beforeAfter(path.resolve(root, edited), tool, input.tool_input);
    const added = pair ? addedLines(...pair) : [];
    if (!added.length) return;
    const shown = added.slice(0, 8).map((l) => l.slice(0, 100)).join(' | ');
    return decide(
      root,
      cfg,
      input.session_id,
      'ask',
      `${relPath(root, edited) || edited} declares dependencies, and this edit adds ${added.length} line(s): ${shown}${added.length > 8 ? ' | …' : ''}. If one is a new dependency, it is a material fork (it enters the image and the CVE surface).`,
    );
  }
  let installs = [];
  // names the public registry may rightly not have
  let elsewhere = () => false;
  if (shell) installs = parseInstalls(input.tool_input?.command || '', { powershell: tool === 'PowerShell' });
  else {
    const pair = beforeAfter(path.resolve(root, edited), tool, input.tool_input);
    if (!pair) return;
    const [before, after] = pair.map((text) => manifest.read(text));
    const names = [...after.names].filter((n) => !before.names.has(n));
    if (names.length) installs = [{ ecosystem: manifest.ecosystem, names }];
    elsewhere = after.elsewhere || elsewhere;
  }
  if (!installs.length) return;

  const online = v.registryLookup && process.env.HARNESS_NO_NETWORK !== '1';
  const lines = [];
  const missing = [];
  for (const { ecosystem, names } of installs) {
    for (const spec of names) {
      // a manifest reader already returns bare names; a command spells versions and extras
      const name = shell ? bareName(ecosystem, spec) : spec;
      if (ecosystem === 'other' || !online) {
        lines.push(`${name}: not verified against a registry`);
        continue;
      }
      const r = await lookup(ecosystem, name, stacks);
      if (r.exists === false && elsewhere(name)) lines.push(`${name}: not on the public registry — check which repository serves it`);
      else if (r.exists === false) missing.push(name);
      else if (r.unknown) lines.push(`${name}: not verified — ${r.unknown}`);
      else {
        const days = r.created ? Math.floor((Date.now() - Date.parse(r.created)) / 86400000) : null;
        if (days !== null && days < v.newPackageDays)
          lines.push(`${name}: ⚠️ first published ${days} day(s) ago — a package younger than ${v.newPackageDays} days is the shape of a squatted name`);
        else lines.push(`${name}: exists${days !== null ? `, first published ${days} days ago` : ''}`);
      }
    }
  }

  const deny = missing.length > 0;
  const reason = deny
    ? `Not installed: ${missing.join(', ')} does not exist on the public registry. A name that does not exist is often one a model invented — check the real package name in its documentation.`
    : `A new dependency is a material fork (it enters the image and the CVE surface). ${lines.join('; ')}.`;
  decide(root, cfg, input.session_id, deny ? 'deny' : 'ask', reason);
}

function decide(root, cfg, session, decision, reason) {
  logEvent(root, cfg, { session, gate: 'dependency', outcome: decision });
  process.stdout.write(
    JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason } }),
  );
}

// Run only as a hook, not when hooks-test imports the parser.
if (process.argv[1]?.replace(/\\/g, '/').endsWith('tools/hook-guard-deps.mjs')) {
  // No process.exit() here: called while fetch's sockets are still closing, Node on Windows aborts
  // with a libuv assertion and a non-zero code — and Claude Code ignores the JSON of a hook that did
  // not exit 0. Letting the event loop drain ends the process cleanly with the code set below.
  main()
    .catch(() => {})
    .finally(() => {
      process.exitCode = 0;
    });
}
