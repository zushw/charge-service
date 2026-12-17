#!/usr/bin/env node
/**
 * hook-guard-deps — PreToolUse on the shell and on the edit tools. A command that ADDS a named
 * package, or an edit that adds one to a `pom.xml`, goes to the human, with what the public
 * registry says about that name.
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
 * npm / yarn / pnpm / bun `add|install|i <names>` → registry.npmjs.org; `pip install <names>`,
 * `uv add`, `poetry add` → pypi.org. Other managers (`cargo add`, `go get`) are asked about
 * without a lookup. A bare `npm install` / `pip install -r requirements.txt` installs what the
 * manifest already declares and passes untouched.
 *
 * Maven has no command that adds a dependency: the manifest is edited. So an edit to a `pom.xml`
 * is compared before and after, and every new `groupId:artifactId` (dependency, plugin, extension,
 * annotation processor, parent) is looked up on Maven Central. A version change passes. A name
 * Central does not have is denied, except when it may live elsewhere: the project's own group, or a
 * pom that declares `<repositories>`. A `pom.xml` written through the SHELL is not seen.
 *
 * Only the PACKAGE NAME (for Maven, also its first version, to date it) leaves the machine, and
 * only to the public registry of that manager.
 * `verification.registryLookup: false` (or `HARNESS_NO_NETWORK=1`) turns the lookup off: the
 * question is still asked, and says the name was not verified.
 */

import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, readStdin, repoRoot, verification } from './verify-common.mjs';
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
  go: ['-C'],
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
    else if (tool === 'go' && sub === 'get') eco = 'other';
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
  return spec.split(/[\[<>=!~;\s]/)[0];
}

/** What a pom pulls in, as `groupId:artifactId`, and what it says about itself. */
export function readPom(text) {
  const xml = String(text).replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  const HOLDERS = ['dependency', 'plugin', 'extension', 'path', 'parent'];
  const names = new Set();
  const own = new Set();
  const stack = [];
  for (const [, closing, tag, selfClosed, body] of xml.matchAll(/<(\/?)([\w.:-]+)(?:\s[^<>]*?)?(\/?)>([^<]*)/g)) {
    if (selfClosed) continue;
    if (!closing) {
      stack.push({ tag, text: body.trim(), child: {} });
      continue;
    }
    const el = stack.pop();
    if (!el) break;
    const up = stack.at(-1);
    if (up && (tag === 'groupId' || tag === 'artifactId')) up.child[tag] = el.text;
    if (tag === 'groupId' && (up?.tag === 'project' || (up?.tag === 'parent' && stack.at(-2)?.tag === 'project'))) own.add(el.text);
    if (!HOLDERS.includes(tag) || !el.child.artifactId) continue;
    const group = el.child.groupId || (tag === 'plugin' ? 'org.apache.maven.plugins' : '');
    // a module of this same build
    if (group && !/^\$\{(project|pom)\.groupId\}$/.test(group)) names.add(`${group}:${el.child.artifactId}`);
  }
  return { names, own, otherRepositories: /<(repositories|pluginRepositories)>/.test(xml) };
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

async function lookupMaven(name) {
  const [group, artifact] = name.split(':');
  if (![group, artifact].every((p) => /^[\w-]+(\.[\w-]+)*$/.test(p))) return { unknown: 'its name is not literal' };
  const base = `https://repo1.maven.org/maven2/${group.replaceAll('.', '/')}/${artifact}`;
  const get = (url, method = 'GET') => fetch(url, { method, signal: AbortSignal.timeout(6000) });
  const res = await get(`${base}/maven-metadata.xml`);
  if (res.status === 404) return { exists: false };
  if (!res.ok) return { unknown: `the registry answered ${res.status}` };
  // the list is in publication order, and the registry dates each file
  const first = (await res.text()).match(/<version>([\w.+-]+)<\/version>/)?.[1];
  const pom = first && (await get(`${base}/${first}/${artifact}-${first}.pom`, 'HEAD'));
  const modified = pom?.ok ? pom.headers.get('last-modified') : null;
  return { exists: true, created: modified };
}

export async function lookup(eco, name) {
  const unreachable = (e) => ({ unknown: e?.name === 'TimeoutError' ? 'the registry did not answer in time' : 'the registry could not be reached' });
  if (eco === 'maven') return lookupMaven(name).catch(unreachable);
  const url =
    eco === 'npm'
      ? `https://registry.npmjs.org/${name.replace('/', '%2F')}`
      : `https://pypi.org/pypi/${encodeURIComponent(name)}/json`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { accept: 'application/json' } });
    if (res.status === 404) return { exists: false };
    if (!res.ok) return { unknown: `the registry answered ${res.status}` };
    const body = await res.json();
    let created = null;
    if (eco === 'npm') created = body?.time?.created;
    else {
      const uploads = Object.values(body?.releases || {})
        .flat()
        .map((f) => f?.upload_time_iso_8601)
        .filter(Boolean)
        .sort();
      created = uploads[0] || null;
    }
    return { exists: true, created };
  } catch (e) {
    return unreachable(e);
  }
}

async function main() {
  const input = JSON.parse((await readStdin()) || '{}');
  const tool = input.tool_name;
  const shell = tool === 'Bash' || tool === 'PowerShell';
  const pomFile = ['Edit', 'Write', 'MultiEdit'].includes(tool) ? String(input.tool_input?.file_path || '') : '';
  if (!shell && path.basename(pomFile) !== 'pom.xml') return;
  const root = repoRoot(input.cwd || process.cwd()) || process.cwd();
  const cfg = loadConfig(root);
  const v = verification(cfg);
  if (!v.guardDependencies) return;
  let installs = [];
  // names the public registry may rightly not have
  let elsewhere = () => false;
  if (shell) installs = parseInstalls(input.tool_input?.command || '', { powershell: tool === 'PowerShell' });
  else {
    const pair = beforeAfter(path.resolve(root, pomFile), tool, input.tool_input);
    if (!pair) return;
    const [before, after] = pair.map(readPom);
    const names = [...after.names].filter((n) => !before.names.has(n));
    if (names.length) installs = [{ ecosystem: 'maven', names }];
    elsewhere = (name) => after.otherRepositories || after.own.has(name.split(':')[0]);
  }
  if (!installs.length) return;

  const online = v.registryLookup && process.env.HARNESS_NO_NETWORK !== '1';
  const lines = [];
  const missing = [];
  for (const { ecosystem, names } of installs) {
    for (const spec of names) {
      const name = ecosystem === 'maven' ? spec : bareName(ecosystem, spec);
      if (ecosystem === 'other' || !online) {
        lines.push(`${name}: not verified against a registry`);
        continue;
      }
      const r = await lookup(ecosystem, name);
      if (r.exists === false && elsewhere(name)) lines.push(`${name}: not on Maven Central — check which repository serves it`);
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
  logEvent(root, cfg, { session: input.session_id, gate: 'dependency', outcome: deny ? 'deny' : 'ask' });
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: deny ? 'deny' : 'ask', permissionDecisionReason: reason },
    }),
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
