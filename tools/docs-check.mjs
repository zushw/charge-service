#!/usr/bin/env node
/**
 * docs-check — the freshness checks of the documentation, outside the agent's session.
 *
 * Each check here exists because an error escaped a gate and the corresponding lesson
 * demanded a MECHANICAL verification. The name of each one is citable: when this
 * script accuses, it says which check failed, and docs/design/failure-classes.md of the
 * harness says why the check exists.
 *
 *   node tools/docs-check.mjs                    run everything
 *   node tools/docs-check.mjs --only=X           run only check X
 *   node tools/docs-check.mjs --list             list the checks
 *   node tools/docs-check.mjs --rewrite-env-keys rewrite the env-key consumers snapshot
 *
 * Everything that varies per project is in tools/harness.config.json (see DEFAULTS
 * below for every key). A stack pack can add checks and inventories through
 * `extensions` — see stacks/nestjs-sequelize/docs-check.ext.nestjs.mjs for the contract.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';

/**
 * The root comes from git, not from `cwd` — and it has to be resolved HERE, before any
 * disk read. Running from a subdirectory once made fourteen checks sleep and the
 * command print "all green" having checked nothing.
 */
function repoRoot() {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', timeout: 5000 }).trim();
  } catch {
    return null;
  }
}

const root = repoRoot();
if (!root) {
  console.error(
    'docs-check: not inside a git repository, so I do not know what to check. ' +
      'Running here would only produce an empty green, which is worse than not running.',
  );
  process.exit(2);
}
process.chdir(root);

// ------------------------------------------------------------------ configuration

const DEFAULTS = {
  project: { name: null, repository: null },
  branches: { integration: 'develop', release: 'main', pushToReleaseDeploys: true },
  paths: {
    stateBoard: 'docs/dev/state.md',
    adr: 'docs/adr',
    businessRules: 'docs/business-rules',
    stages: 'docs/stages',
    roadmap: 'docs/roadmap',
    roadmapIndex: 'docs/roadmap.md',
    docsRoots: ['docs', 'vault', '.claude'],
    historyDirName: 'history',
    sourceRoots: ['src'],
    testRoots: ['tests', 'test', 'src'],
    docsCheckMap: 'tools/docs-check.map.json',
    docsCheckIgnore: 'tools/docs-check.ignore.json',
    envSnapshot: 'tools/docs-check.env.json',
  },
  tests: { filePatterns: ['**/*.spec.ts', '**/*.test.ts'] },
  architecture: { style: null, layers: [] },
  packageManager: null,
  siblingRepos: [],
  externalPaths: ['.temp/'],
  boundedContexts: ['shared', 'transversal'],
  adr: { maxLines: 80 },
  staleMarkerDays: 30,
  envExample: '.env.example',
  extensions: [],
  floors: {
    businessRuleFiles: 1,
    adrs: 1,
    testFiles: 0,
    markdowns: 20,
    skills: 8,
    documents: 20,
    citedCommits: 0,
    envKeys: 0,
    envKeysWithConsumer: 0,
    countsInProse: 0,
    countPairs: 0,
    stagesWithPlan: 0,
    routes: 0,
    migrations: 0,
    packageScripts: 0,
  },
};

function deepMerge(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) return b === undefined ? a : b;
  if (typeof a === 'object' && a && typeof b === 'object' && b) {
    const out = { ...a };
    for (const k of Object.keys(b)) out[k] = deepMerge(a[k], b[k]);
    return out;
  }
  return b === undefined ? a : b;
}

let CONFIG = DEFAULTS;
if (fs.existsSync('tools/harness.config.json')) {
  const rawConfig = fs.readFileSync('tools/harness.config.json', 'utf8');
  try {
    CONFIG = deepMerge(DEFAULTS, JSON.parse(rawConfig));
  } catch (e) {
    console.error('docs-check: tools/harness.config.json is not valid JSON: ' + e.message);
    process.exit(2);
  }
  /**
   * ⚠️ **An unrendered placeholder in the config is a DEFEAT, not a cosmetic leftover.**
   *
   * This file carries `{{ }}` and is rendered at install time. Left unrendered, its
   * values are still strings — and a truthy string is worse than an absent one, because
   * a check that guards itself with "is this configured?" concludes yes. Measured: a
   * placeholder left in `project.repository` makes `thisRepo` the trailing string
   * `repository }}`, so the disarm branch of `cited-commit` never fires and **every**
   * `github.com/<owner>/<repo>` in the tree excuses the hash beside it — the exact hole
   * that branch exists to close, reopened by an install that forgot one step.
   *
   * So the gate refuses to run at all, and names the key where it can. A checker that proceeds
   * on a half-installed configuration reports a green it did not earn.
   *
   * WARNING: the REFUSAL is any placeholder anywhere in the file; naming the key is a courtesy
   * on top. The first version refused only on the shape `"key": "{{ … }}"`, so a placeholder
   * inside an array (`"siblingRepos": ["{{ … }}"]`) or standing as a key itself let the
   * gate run. Nothing shipped had one in those positions, which is exactly why it would have
   * survived: the hole opens the day a seed grows an array of names to fill in.
   */
  const anyPlaceholder = /\{\{\s*[\w./-]+\s*\}\}/.test(rawConfig);
  const unrendered = [...rawConfig.matchAll(/"([^"]+)"\s*:\s*"[^"]*\{\{[^"]*"/g)].map((m) => m[1]);
  if (anyPlaceholder) {
    console.error(
      'docs-check: tools/harness.config.json still carries unrendered placeholders' +
        (unrendered.length ? ', in: ' + unrendered.join(', ') : ' (not in a plain value — search the file for `{{`)') +
        '\n\nThe config is rendered at install time (harness.manifest.json → core.render.files). An\n' +
        'unrendered value is a non-empty string, so a check asking "is this configured?" answers yes\n' +
        'and guards nothing — `project.repository` left as a placeholder makes every cited commit of\n' +
        'any repository look foreign. Fill them in before running the gate.',
    );
    process.exit(2);
  }
}
const P = CONFIG.paths;
const FLOOR = CONFIG.floors;
const HISTORY = `/${P.historyDirName}/`;

const TODAY = new Date();

// -------------------------------------------------------------------- utilities

const args = process.argv.slice(2);
const only = (args.find((a) => a.startsWith('--only=')) || '').split('=')[1];
const list = args.includes('--list');

/**
 * What each sweep actually found, by floor name. A floor at 0 is an unguarded sweep, and
 * saying so is only half the job: the project cannot know WHEN the inventory has grown
 * enough to be held to it. So every check that counts something records the number here,
 * and the run tells a project which floors it has outgrown.
 */
const INVENTORY = {};
const record = (floor, n) => {
  INVENTORY[floor] = n;
};

const violations = [];
const debtsToPrint = [];
function accuse(check, file, line, message) {
  violations.push({ check, file, line, message });
}

function read(f) {
  return fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
function lines(f) {
  return read(f).split('\n');
}

/** A nested worktree or clone carries its own `.git`: it is another tree, on another branch. */
const isOtherCheckout = (dir) => fs.existsSync(path.join(dir, '.git'));

/** Versioned markdown, by path. `history/` is history: it stays out of almost everything. */
function markdowns({ includeHistory = false } = {}) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name).replace(/\\/g, '/');
      if (e.isDirectory()) {
        if (e.name === 'node_modules' || e.name === '_generated' || isOtherCheckout(p)) continue;
        walk(p);
      } else if (e.name.endsWith('.md')) {
        if (!includeHistory && p.includes(HISTORY)) continue;
        out.push(p);
      }
    }
  };
  for (const r of P.docsRoots) if (fs.existsSync(r)) walk(r);
  /**
   * ⚠️ **Every VERSIONED markdown at the root, not a list of two — and git decides which.**
   * This read `['CLAUDE.md', 'README.md']`, and the two runbooks an installer follows were
   * outside every markdown check there is: no link resolved, no count confirmed, no stale
   * marker seen. A document at the root of a repository is a document someone reads; naming
   * the ones that count is how the rest go unread by the gate.
   *
   * ⚠️ And the first attempt at this read the directory instead of asking git, which pulled in
   * files git is told to ignore — `CLAUDE.local.md`, which the shipped `.gitignore` snippet
   * creates as the per-machine private document, went straight into the sweep and could turn
   * the gate red on a note nobody else can see. Worse than the false red: the verdict then
   * depends on files CI cannot see, so the same commit passes on one machine and fails on
   * another. `git ls-files` is the same source `lsFilesMd` uses, so both halves of the gate
   * agree on what a document is.
   *
   * A versioned root file that genuinely does not belong goes in
   * `tools/docs-check.ignore.json`, which demands a reason and the condition under which the
   * exception leaves — one entry per check it trips.
   */
  try {
    const rootDocs = execFileSync('git', ['ls-files', ':(glob)*.md'], { encoding: 'utf8', timeout: 5000 })
      .split('\n')
      .filter(Boolean);
    out.push(...rootDocs);
  } catch {
    /* not a git repository: the root sweep contributes nothing rather than guessing */
  }
  return out;
}

/** The documents where a number copied into prose misleads the next session. */
function processDocs() {
  return markdowns().filter(
    (f) => f === 'CLAUDE.md' || f.startsWith('docs/dev/') || f.startsWith('.claude/'),
  );
}

/**
 * Declared exceptions. Each entry carries `reason` and `leavesWhen` on purpose: an
 * exception with no exit condition is an exception nobody revisits, and the file would
 * become a place to hide a finding instead of declaring it.
 */
const IGNORE = fs.existsSync(P.docsCheckIgnore) ? JSON.parse(fs.readFileSync(P.docsCheckIgnore, 'utf8')) : {};
const usedExceptions = new Set();

/**
 * `pattern` matches the violation's key (a case name, or a file path). The optional
 * `containing` narrows the exception to what it really excuses: a per-file exception
 * once muffled a dead pointer on the same page it was declared for.
 */
function ignored(check, key, line = '') {
  const rules = (IGNORE[check] || []).filter((r) => typeof r === 'object');
  const hit = rules.find((r) => key.includes(r.pattern) && (!r.containing || line.includes(r.containing)));
  if (hit) usedExceptions.add(`${check} :: ${hit.pattern}`);
  return Boolean(hit);
}

/** Reads a document's frontmatter as key→value pairs. */
function frontmatter(f) {
  const ls = lines(f);
  if (ls[0] !== '---') return null;
  const end = ls.indexOf('---', 1);
  if (end < 0) return null;
  const out = {};
  for (const l of ls.slice(1, end)) {
    const m = l.match(/^([a-z_]+):\s*(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

/** `**\/*.spec.ts` → RegExp over a posix path. */
function globToRegex(glob) {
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
    } else if ('.+?^$()[]|\\{}'.includes(c)) re += '\\' + c;
    else re += c;
  }
  return new RegExp('^' + re + '$');
}
const TEST_GLOBS = CONFIG.tests.filePatterns.map(globToRegex);
const isTestFile = (p) => TEST_GLOBS.some((re) => re.test(p));
/**
 * The basename part of each test glob, as a regex for a cited token (`foo.spec.ts`).
 *
 * ⚠️ **A basename made only of wildcards names nothing, and must not contribute one.**
 * `tests/**` — the pattern a project writes at install without a second thought, because
 * it is a correct answer to *"where are your test files"* — has the basename `**`, which
 * became the regex `^[^/]*$`. Every backticked word in every document then looked like a
 * cited test file, and the check accused each one of not existing in the tree (verified:
 * `README` and `package.json` both matched). A check that accuses everything is a check that
 * gets switched off.
 *
 * So a pattern contributes a name matcher only when its basename carries a literal word
 * character: `*.spec.ts` does, `**` and `*` do not. The path side (`isTestFile`) still uses
 * every pattern — `tests/**` is a perfectly good way to say where the files are; it is
 * just not a way to recognise one by its name in prose.
 */
const TEST_BASENAME_RES = CONFIG.tests.filePatterns
  .map((g) => g.split('/').pop())
  .filter((base) => /[A-Za-z0-9_]/.test(base.replace(/\*/g, '')))
  .map(globToRegex);
// A bare extension such as `.spec.ts` is a pattern being DISCUSSED, not a file being cited: the name has to start with a word character.
const looksLikeTestFile = (token) => {
  const base = token.split('/').pop();
  return /^[A-Za-z0-9_]/.test(base) && TEST_BASENAME_RES.some((re) => re.test(base));
};

/** Every file under the given roots, from disk. */
function filesUnder(roots, filter) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name).replace(/\\/g, '/');
      if (e.isDirectory()) {
        if (e.name !== 'node_modules' && e.name !== '.git' && !isOtherCheckout(p)) walk(p);
      } else if (!filter || filter(p)) out.push(p);
    }
  };
  for (const r of roots) if (fs.existsSync(r)) walk(r);
  return out;
}

/**
 * The source files: what git knows PLUS what is on disk. The asymmetry (markdown from
 * disk, code from git) produced both a false green and a false red in the origin: a file
 * not yet `git add`-ed did not exist for half the check.
 */
function sourceFiles(ext = ['.ts', '.js', '.mjs', '.tsx', '.py', '.go']) {
  const seen = new Set();
  try {
    const patterns = P.sourceRoots.map((r) => `${r}/*`);
    for (const f of execFileSync('git', ['ls-files', ...patterns], { encoding: 'utf8' }).split('\n').filter(Boolean))
      if (ext.some((e) => f.endsWith(e))) seen.add(f);
  } catch {
    return null;
  }
  for (const f of filesUnder(P.sourceRoots, (p) => ext.some((e) => p.endsWith(e)))) seen.add(f);
  return [...seen].sort();
}

/** What git TRACKS — not what exists on this disk. A link is good only if it resolves for whoever clones. */
let tracked = null;
function isTracked(abs) {
  if (tracked === null) {
    try {
      const out = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      tracked = new Set(out.split('\0').filter(Boolean));
    } catch {
      tracked = new Set();
    }
  }
  if (!tracked.size) return fs.existsSync(abs);
  const rel = path.relative(process.cwd(), abs).replace(/\\/g, '/');
  if (tracked.has(rel)) return true;
  const withSlash = rel.endsWith('/') ? rel : rel + '/';
  for (const t of tracked) if (t.startsWith(withSlash)) return true;
  return false;
}

/** The `git ls-files` glob for a docs root. */
const lsFilesMd = (roots) => {
  try {
    // `:(glob)*.md` is root-level only — in that pathspec magic `*` does not cross a `/`. Every
    // markdown at the root, not a list of two: the runbooks an installer follows were neither.
    return execFileSync('git', ['ls-files', ...roots.map((r) => `${r}/*.md`), ':(glob)*.md'], {
      encoding: 'utf8',
    })
      .split('\n')
      .filter(Boolean)
      .filter((f) => !f.includes(HISTORY));
  } catch {
    return null;
  }
};

// ------------------------------------------------- 1 · business-rules-scoreboard

/**
 * Each business-rules file declares its own scoreboard in a footer line ("Scoreboard of
 * this file: N rules"), and the index declares the total ("**N rules**") and a per-file
 * table. The check recounts the `| BR-XXX-n` rows and requires the declared numbers to
 * match — recount, never copy.
 */
function businessRulesScoreboard() {
  const dir = P.businessRules;
  if (!fs.existsSync(dir)) return `asleep: no ${dir}/`;
  const files = fs
    .readdirSync(dir)
    .filter((f) => /^[1-8]\d?-/.test(f) && f.endsWith('.md'))
    .sort();

  let realSum = 0;
  const perFile = {};
  for (const name of files) {
    const f = `${dir}/${name}`;
    const ls = lines(f);
    const n = ls.filter((l) => /^\| BR-[A-Z]+-\d+/.test(l)).length;
    perFile[name] = n;
    realSum += n;

    /**
     * ⚠️ **The anchor is the exact phrase, and it is found from the END.**
     *
     * A bare `/Scoreboard/i` over any line is not an anchor: the first sentence of prose
     * that happens to mention a scoreboard — a pointer to another file's, a comment in
     * the template explaining the convention — becomes the footer, and the recount is
     * read off the wrong line. A clean-context review of this harness caught the
     * loosening; the origin anchored on a fixed phrase and this restores that.
     *
     * `findLastIndex` because the footer belongs at the end of the file: if a document
     * both explains the convention and then carries its own footer, the one that counts
     * is the last.
     */
    const iFooter = ls.findLastIndex((l) => /Scoreboard of this file/i.test(l));
    if (iFooter < 0) {
      accuse(
        'business-rules-scoreboard',
        f,
        1,
        'has no "Scoreboard of this file: <n> rules" line — the scoreboard is not verifiable. The ' +
          'phrase is the anchor, so it is fixed on purpose: any line mentioning a scoreboard would ' +
          'let the recount be read off the wrong one',
      );
      continue;
    }
    const all = [...ls[iFooter].matchAll(/(\d+)\s+(?:rules|rows)/g)].map((x) => Number(x[1]));
    if (!all.length) {
      accuse('business-rules-scoreboard', f, iFooter + 1, 'the scoreboard line does not declare "<n> rules"');
      continue;
    }
    if (!all.includes(n)) {
      accuse(
        'business-rules-scoreboard',
        f,
        iFooter + 1,
        `declares ${all.join(' and ')} but the table has ${n} \`^| BR-\` rows (recount, do not copy)`,
      );
    }
  }

  const idx = `${dir}/00-INDEX.md`;
  if (fs.existsSync(idx)) {
    const ls = lines(idx);
    const iTot = ls.findIndex((l) => /\*\*\d+ rules\*\*/.test(l));
    if (iTot >= 0) {
      const declared = Number(ls[iTot].match(/\*\*(\d+) rules\*\*/)[1]);
      if (declared !== realSum) {
        accuse('business-rules-scoreboard', idx, iTot + 1, `the consolidated scoreboard says ${declared} and the files add up to ${realSum}`);
      }
    }
    ls.forEach((l, i) => {
      const m = l.match(/^\| \[([0-9]+-[a-z-]+)\]\([^)]+\) \| (\d+) \|/);
      if (!m) return;
      const target = Object.keys(perFile).find((k) => k.startsWith(m[1].split('-')[0]));
      if (target && Number(m[2]) !== perFile[target]) {
        accuse('business-rules-scoreboard', idx, i + 1, `the table says ${m[2]} for ${target} and the file has ${perFile[target]}`);
      }
    });
  }
  record('businessRuleFiles', files.length);
  return `${files.length} rule files, ${realSum} rules`;
}

// -------------------------------------------------------- 2 · test-file-exists

/**
 * A cited test file exists. A citation WITH a path is checked by the whole path; one
 * without a path is checked by name — the citation promised no location. The regex
 * accepts `/` on purpose: without it, path-shaped citations were invisible and seven
 * stale ones survived a move of the test tree.
 */
function testFileExists() {
  // No pattern names a file (every basename is a bare wildcard), so no citation can be recognised.
  // Said out loud rather than returned as a green line with zero citations behind it.
  if (!TEST_BASENAME_RES.length) {
    return 'asleep: no pattern in `tests.filePatterns` names a file — a citation of a test file in prose is not checked';
  }
  const all = filesUnder([...new Set([...P.testRoots, ...P.sourceRoots])], isTestFile);
  const byName = new Set(all.map((p) => p.split('/').pop()));
  const byPath = new Set(all);

  let cited = 0;
  for (const f of markdowns()) {
    lines(f).forEach((l, i) => {
      for (const m of l.matchAll(/`([\w./-]+)`/g)) {
        const token = m[1];
        if (!looksLikeTestFile(token) || token.includes('*')) continue;
        cited++;
        if (ignored('test-file-exists', token, l)) continue;
        const hasPath = token.includes('/');
        const found = hasPath ? byPath.has(token) : byName.has(token);
        if (found) continue;
        const name = token.split('/').pop();
        const hint =
          hasPath && byName.has(name) ? ` — the file exists, but at ${[...byPath].find((c) => c.endsWith('/' + name))}` : '';
        accuse('test-file-exists', f, i + 1, `cites \`${token}\`, which does not exist in the tree${hint}`);
      }
    });
  }
  record('testFiles', byPath.size);
  return `${cited} test-file citations (${byPath.size} test files in the tree, checked by path when the citation has one)`;
}

// -------------------------------------------------------- 3 · test-case-exists

/** A case name cited in a business rule — the convention is ("case name", "other") — exists in some test file. */
function testCaseExists() {
  const dir = P.businessRules;
  if (!fs.existsSync(dir)) return `asleep: no ${dir}/`;
  let blob = '';
  for (const p of filesUnder([...new Set([...P.testRoots, ...P.sourceRoots])], isTestFile)) blob += fs.readFileSync(p, 'utf8');

  let checked = 0;
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.md'))) {
    const f = `${dir}/${name}`;
    lines(f).forEach((l, i) => {
      for (const group of l.matchAll(/\("([^)]*)"\)/g)) {
        for (const cite of group[0].matchAll(/"([^"]{12,})"/g)) {
          const caseName = cite[1];
          checked++;
          if (!blob.includes(caseName) && !ignored('test-case-exists', caseName)) {
            accuse('test-case-exists', f, i + 1, `cites the case "${caseName}", which no test file contains`);
          }
        }
      }
    });
  }
  return `${checked} case names checked`;
}

// ----------------------------------------------------------- 4 · dated-marker

/** A dated "pending / not fixed / blocked / [finding]" marker older than the configured days: is it still true? */
function datedMarker() {
  /*
   * Whole words: a substring match reads a word as a status — `blocked` inside
   * **unblocked** is the opposite of the marker. The origin's commit that claimed this fix
   * changed only a comment, and the collision stayed; the boundaries are the fix.
   */
  const markers = /\[finding\]|\bnot fixed\b|\bunfixed\b|\bpending\b|\bblocked\b|\buntil Stage\b|\bnot yet\b/i;
  let seen = 0;
  for (const f of markdowns()) {
    lines(f).forEach((l, i) => {
      if (!markers.test(l)) return;
      const dates = [...l.matchAll(/(20\d\d)-(\d\d)-(\d\d)/g)];
      if (!dates.length) return;
      seen++;
      const newest = dates.map((d) => new Date(`${d[1]}-${d[2]}-${d[3]}T00:00:00Z`)).sort((a, b) => b - a)[0];
      const days = Math.floor((TODAY - newest) / 86400000);
      if (days > CONFIG.staleMarkerDays && !ignored('dated-marker', f, l)) {
        accuse('dated-marker', f, i + 1, `marker from ${newest.toISOString().slice(0, 10)} (${days} days) — is it still true?`);
      }
    });
  }
  return `${seen} dated markers`;
}

// -------------------------------------------------------- 5 · count-in-prose

const COUNT_NOUNS =
  'suites|cases|tests|failures|commits|rules|routes|files|columns|blobs|specs|lines|citations|skills|ADRs|lessons|models|areas|entries|occurrences|calls|checks|hooks|documents|keys|consumers|violations|exceptions|placeholders|parameters|steps|stages|tasks|migrations|controllers|services|modules|tables|endpoints|handlers|packages';

/**
 * A count in prose has a source within reach: a command, a generated file, or a
 * checkable citation. Ceilings ("at most 80 lines") are targets, not measurements, and
 * are not charged.
 */
function countInProse() {
  const magnitude = new RegExp(`(\\d[\\d,.]*)\\s*(${COUNT_NOUNS})\\b`);
  const isCeiling =
    /(?:≤|<=|<|>|up to|at most|max(?:imum)?|ceiling|limit|more than|less than|at least|above|below|over|under|\d\s*[–—-])\s*(?:\*{1,2}|:|~|\s)*$/i;
  const hasSource =
    /`(yarn|npm|pnpm|npx|git|grep|node|for |ls |cat |wc |find |awk |sed |rg |comm )[^`]*`|^\s*(yarn|npm|pnpm|npx|git|grep|node|for|ls|cat|wc|find|awk|sed|rg|comm)\s/m;
  const hasGenerated = /test-baseline\.json|docs-check|`wc -l`/;
  const hasCitation = /\]\(https?:\/\/|\barxiv\b|\bdoi\b|\bRFC\s?\d/i;
  const WINDOW = 8;
  let seen = 0;
  for (const f of processDocs()) {
    const ls = lines(f);
    ls.forEach((l, i) => {
      const m = l.match(magnitude);
      if (!m) return;
      if (isCeiling.test(l.slice(0, m.index))) return;
      if (Number(m[1].replace(/[,.]/g, '')) < 3) return; // "2 tasks", "1 rule": noise
      seen++;
      const near = ls.slice(Math.max(0, i - WINDOW), i + WINDOW + 1).join('\n');
      if (!hasSource.test(near) && !hasGenerated.test(near) && !hasCitation.test(near) && !ignored('count-in-prose', `${f}:${i + 1}`, l)) {
        accuse('count-in-prose', f, i + 1, `"${m[1]} ${m[2]}" with no command or generated file it came from, neither on the line nor nearby`);
      }
    });
  }
  /*
   * The floor: this sweep hangs on one regex, and an escape broken in it makes the sweep
   * read nothing and print `ok` — which is how the origin found it needed one.
   */
  if (FLOOR.countsInProse > 0 && seen < FLOOR.countsInProse) {
    accuse('count-in-prose', 'docs/', 1, `only ${seen} count(s) in prose found, floor ${FLOOR.countsInProse} — a sweep that finds almost nothing passes green`);
  }
  record('countsInProse', seen);
  return `${seen} counts in prose`;
}

// ---------------------------------------------------------- 6 · count-agrees

/**
 * The executing sibling of the check above: there a command must EXIST beside the
 * number; here the command RUNS and its output must appear among the numbers cited
 * nearby. Provenance was checked for weeks while four numbers sat wrong with the
 * correct command glued to each.
 *
 * The danger of this check is itself: it executes text taken from a document. The
 * containment is an allowlist, not a denylist — only the read-only programs below, only
 * `|` as connector, and nothing that opens a subshell, redirects or chains. Anything
 * outside that is SKIPPED in silence, never run on the benefit of the doubt.
 */
const READ_ONLY_PROGRAMS = new Set(['grep', 'find', 'wc', 'sort', 'uniq', 'head', 'tail', 'ls', 'cat', 'comm', 'cut', 'tr', 'rg']);
const DANGER = /[$><;&`\n]|\b-i\b|-exec|-delete|-print0\s*\|\s*xargs/;

/** Splits on `|` OUTSIDE quotes: a recount command may carry an escaped pipe inside its regex. */
function partsOutsideQuotes(cmd) {
  const parts = [];
  let cur = '';
  let quote = null;
  for (const c of cmd) {
    if (quote) {
      if (c === quote) quote = null;
      cur += c;
    } else if (c === "'" || c === '"') {
      quote = c;
      cur += c;
    } else if (c === '|') {
      parts.push(cur);
      cur = '';
    } else cur += c;
  }
  parts.push(cur);
  return quote === null ? parts.map((p) => p.trim()) : null; // unbalanced quotes: do not judge
}

/**
 * The options each program may carry. An allowed program is not a read-only one: `sort -o` and
 * `find -fprintf` write, `sort --compress-program` runs a program, `uniq a b` writes `b`. So the
 * options are listed too, and whatever is not listed is not run. `flags` take nothing, `valued`
 * take a value glued to them or as the next word, `words` are whole predicates or long options.
 */
const OPTIONS = {
  grep: { flags: 'crRnivwxEFPohHlLqs', valued: 'efmABC', words: /^--(include|exclude|exclude-dir)=/ },
  rg: { flags: 'cinlvwxoF', valued: 'egtT', words: /^--(count|files)$|^--(glob|type)=/ },
  find: { flags: '', valued: '', words: /^-(name|iname|path|ipath|type|maxdepth|mindepth|not|o|a|newer|size|empty|regex|prune|print)$/ },
  wc: { flags: 'lwcm', valued: '' },
  sort: { flags: 'unrfVh', valued: 'ktS' },
  uniq: { flags: 'cdui', valued: '' },
  head: { flags: '0123456789', valued: 'nc' },
  tail: { flags: '0123456789', valued: 'nc' },
  ls: { flags: 'alAhrtSR1d', valued: '' },
  cat: { flags: 'n', valued: '' },
  comm: { flags: '123', valued: '' },
  cut: { flags: 's', valued: 'dfc' },
  tr: { flags: 'dsc', valued: '' },
};

/** The words bash would hand the program: quotes removed. Null when it cannot be read for sure. */
function shellWords(part) {
  const words = [];
  let word = null;
  let quote = null;
  for (let i = 0; i < part.length; i++) {
    const c = part[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === '\\' && quote === '"') return null;
      else word += c;
    } else if (c === "'" || c === '"') {
      quote = c;
      word ??= '';
    } else if (/\s/.test(c)) {
      if (word !== null) words.push(word);
      word = null;
    } else if (c === '\\' || c === '{' || c === '}') return null;
    else word = (word ?? '') + c;
  }
  if (quote) return null;
  if (word !== null) words.push(word);
  return words;
}

function allowedCall(words) {
  const [program, ...args] = words;
  if (!READ_ONLY_PROGRAMS.has(program)) return false;
  const spec = OPTIONS[program];
  let operands = 0;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('-') || a === '-') {
      operands++;
      continue;
    }
    if (spec.words?.test(a)) continue;
    if (program === 'find' || a.startsWith('--')) return false;
    for (let j = 1; j < a.length; j++) {
      if (spec.valued.includes(a[j])) {
        if (j === a.length - 1) i++;
        break;
      }
      if (!spec.flags.includes(a[j])) return false;
    }
  }
  // the second file of `uniq` is the one it writes
  return !(program === 'uniq' && operands > 1);
}

function safeCommand(cmd) {
  if (DANGER.test(cmd)) return false;
  const parts = partsOutsideQuotes(cmd);
  if (!parts || !parts.length) return false;
  return parts.every((p) => {
    const words = shellWords(p);
    return words !== null && words.length > 0 && allowedCall(words);
  });
}

function countAgrees() {
  // `\*{0,2}` between digits and noun: the number almost always comes in bold.
  const numberNear = new RegExp(`(\\d[\\d,.]*)\\s*\\*{0,2}\\s*(${COUNT_NOUNS})\\b`, 'g');
  let checked = 0;
  for (const f of processDocs()) {
    const ls = lines(f);
    ls.forEach((l, i) => {
      const cmds = [...l.matchAll(/`([^`]{8,200})`/g)].map((m) => m[1].trim()).filter(safeCommand);
      if (cmds.length !== 1) return; // two commands on one line do not say which produces which number
      const near = ls.slice(Math.max(0, i - 3), i + 4).join('\n');
      const cited = new Set([...near.matchAll(numberNear)].map((m) => m[1].replace(/[,.]/g, '')));
      // A bold number counts even with no noun beside it: "There are **78**, recounted with…".
      for (const m of near.matchAll(/\*\*(\d[\d,.]*)\*\*/g)) cited.add(m[1].replace(/[,.]/g, ''));
      if (!cited.size) return;
      let out;
      try {
        // stderr is CAPTURED: noise there separates "the count is zero" from "these paths do not exist here".
        const r = spawnSync('bash', ['-c', cmds[0]], { cwd: root, encoding: 'utf8', timeout: 20000 });
        if (r.error || r.status !== 0 || (r.stderr || '').trim()) return;
        out = (r.stdout || '').trim();
      } catch {
        return;
      }
      if (!/^\d+$/.test(out)) return;
      checked++;
      if (cited.has(out)) return;
      if (ignored('count-agrees', `${f}:${i + 1}`, l)) return;
      accuse(
        'count-agrees',
        f,
        i + 1,
        `the command \`${cmds[0]}\` returns **${out}**, and that number is not among the ones cited nearby (${[...cited].join(', ')}) — the provenance is here, the agreement is not`,
      );
    });
  }
  if (FLOOR.countPairs > 0 && checked < FLOOR.countPairs) {
    accuse('count-agrees', 'docs/', 1, `only ${checked} executable number–command pair(s), floor ${FLOOR.countPairs} — a sweep that finds almost nothing passes green`);
  }
  record('countPairs', checked);
  return `${checked} counts confirmed by running the cited command`;
}

// ------------------------------------------------------- 7 · internal-anchor

/** GitHub's heading id: lowercase, inline markup removed, punctuation removed, EACH space becomes a hyphen — without collapsing. Underscores stay. */
function slug(title) {
  return title
    .replace(/`|\*|~|\[|\]|\(|\)/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_\s-]/gu, '')
    .replace(/ /g, '-');
}

function internalAnchor() {
  let ok = 0;
  for (const f of markdowns({ includeHistory: true })) {
    const src = read(f);
    const ls = src.split('\n');
    const anchors = new Set(ls.filter((l) => /^#{1,6} /.test(l)).map((l) => slug(l.replace(/^#{1,6} /, '').trim())));
    const dir = path.dirname(f);
    ls.forEach((l, i) => {
      if (/^\s*[-*]?\s*`.*\]\(/.test(l)) return; // prose that SHOWS link syntax is not a link
      for (const m of l.matchAll(/\]\((?!https?:|mailto:)([^)\s#]*)(#[^)\s]*)?\)/g)) {
        const target = m[1];
        const anchor = m[2];
        if (target) {
          const abs = path.resolve(dir, target);
          if (!isTracked(abs)) {
            accuse('internal-anchor', f, i + 1, `link to \`${target}\`, which is not in the repository — it does not exist, or it is in a gitignored folder, and either way the link breaks for whoever clones`);
            continue;
          }
          ok++;
          continue; // an anchor in ANOTHER file is not checked (high cost, low gain)
        }
        if (anchor) {
          const a = anchor.slice(1);
          if (a && !anchors.has(a) && !ignored('internal-anchor', `${f}#${a}`)) {
            accuse('internal-anchor', f, i + 1, `anchor \`#${a}\` matches no heading of the file`);
          } else ok++;
        }
      }
    });
  }
  return `${ok} links and anchors resolve`;
}

// ------------------------------------------------------------- 8 · adr-*

function adrsInFolder() {
  if (!fs.existsSync(P.adr)) return [];
  return fs
    .readdirSync(P.adr)
    .filter((f) => f.endsWith('.md') && f !== 'INDEX.md' && !f.startsWith('validation'))
    .map((f) => `${P.adr}/${f}`);
}

function adrInIndex() {
  if (!fs.existsSync(P.adr)) return `asleep: ${P.adr}/ does not exist yet`;
  const idx = `${P.adr}/INDEX.md`;
  if (!fs.existsSync(idx)) {
    accuse('adr-in-index', `${P.adr}/`, 1, 'the folder exists and has no INDEX.md');
    return 'no index';
  }
  const text = read(idx);
  const files = adrsInFolder().map((f) => path.basename(f));
  for (const a of files) if (!text.includes(a)) accuse('adr-in-index', idx, 1, `ADR ${a} has no line in the index`);
  for (const m of text.matchAll(/\(([\w.-]+\.md)\)/g)) {
    if (m[1] === 'INDEX.md') continue;
    if (!fs.existsSync(`${P.adr}/${m[1]}`)) accuse('adr-in-index', idx, 1, `the index cites ${m[1]}, which does not exist in ${P.adr}/`);
  }
  record('adrs', files.length);
  return `${files.length} ADRs`;
}

function adrSize() {
  const all = adrsInFolder();
  if (!all.length) return 'asleep: no ADR yet';
  for (const f of all) {
    const n = lines(f).filter((l, i, a) => !(i === a.length - 1 && l === '')).length;
    if (n > CONFIG.adr.maxLines) {
      accuse('adr-size', f, 1, `${n} lines, ceiling ${CONFIG.adr.maxLines} — what does not fit in an ADR is a \`[decision]\` in the Stage's technical plan`);
    }
  }
  return `${all.length} ADRs, the largest with ${Math.max(...all.map((f) => lines(f).length))} lines`;
}

function adrStatus() {
  const all = adrsInFolder();
  if (!all.length) return 'asleep: no ADR yet';
  const ids = new Set(all.map((f) => path.basename(f).split('-')[0]));
  for (const f of all) {
    const fm = frontmatter(f);
    if (!fm) {
      accuse('adr-status', f, 1, 'no frontmatter — `id`, `status` and `bounded_context` are mandatory');
      continue;
    }
    if (!['proposed', 'accepted', 'superseded'].includes(fm.status)) {
      accuse('adr-status', f, 1, `status \`${fm.status || '(empty)'}\`: use proposed, accepted or superseded`);
    }
    if (fm.status === 'superseded' && !fm.superseded_by) accuse('adr-status', f, 1, 'is `superseded` and does not say by which — `superseded_by` is mandatory there');
    if (fm.superseded_by && !ids.has(fm.superseded_by.split('-')[0])) accuse('adr-status', f, 1, `\`superseded_by: ${fm.superseded_by}\` points at an ADR that does not exist`);
    const fileId = path.basename(f).split('-')[0];
    if (fm.id && fm.id !== fileId) accuse('adr-status', f, 1, `the frontmatter \`id\` (${fm.id}) does not match the file name (${fileId})`);
  }
  return `${all.length} ADRs with a valid status`;
}

function adrContext() {
  const all = adrsInFolder();
  if (!all.length) return 'asleep: no ADR yet';
  const roadmap = [
    ...(fs.existsSync(P.roadmap)
      ? fs.readdirSync(P.roadmap).filter((f) => /^step-\d+\.md$/.test(f)).map((f) => read(`${P.roadmap}/${f}`))
      : []),
    ...(fs.existsSync(P.roadmapIndex) ? [read(P.roadmapIndex)] : []),
  ].join('\n');
  for (const f of all) {
    const fm = frontmatter(f);
    if (!fm) continue;
    if (!CONFIG.boundedContexts.includes(fm.bounded_context)) {
      accuse('adr-context', f, 1, `\`bounded_context: ${fm.bounded_context || '(empty)'}\` is not in \`boundedContexts\` of tools/harness.config.json`);
    }
    const st = fm.context_stage;
    if (st && st !== '—' && roadmap && !roadmap.includes(`**${st}**`)) {
      accuse('adr-context', f, 1, `\`context_stage: ${st}\` appears in no roadmap file`);
    }
  }
  return `${all.length} ADRs with a valid context and Stage`;
}

// ------------------------------------------------------ 9 · external-pointer

/** A versioned document routes nobody to a path outside the repository (gitignored, machine-local). */
function externalPointer() {
  if (!CONFIG.externalPaths.length) return 'asleep: no externalPaths configured';
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const outside = new RegExp(CONFIG.externalPaths.map(esc).join('|'));
  let seen = 0;
  for (const f of markdowns()) {
    lines(f).forEach((l, i) => {
      if (!outside.test(l)) return;
      seen++;
      if (!ignored('external-pointer', f, l)) {
        accuse('external-pointer', f, i + 1, `points at a path outside the repository (${CONFIG.externalPaths.join(', ')}) — it resolves on this machine and for nobody who clones`);
      }
    });
  }
  return `${seen} mentions of an external path`;
}

// ---------------------------------------------------------- 10 · doc-vs-code

/**
 * The question no other check asks: did the CODE move under this document? Each
 * reference document carries `last_verified_commit`; the check counts the commits that
 * entered the area's paths since then. Registered debt is charged on WORSENING, not on
 * the absolute value — a checker that is born red with old findings cannot tell new
 * drift from old debt.
 */
function docVsCode() {
  if (!fs.existsSync(P.docsCheckMap)) return 'asleep: no code→doc map';
  const raw = JSON.parse(fs.readFileSync(P.docsCheckMap, 'utf8'));
  const areas = raw.areas || {};
  const late = [];
  let checked = 0;
  let noField = 0;

  for (const [name, area] of Object.entries(areas)) {
    if (name.startsWith('_')) continue; // `_example` and friends document the shape; they are not areas
    const paths = [];
    for (const p of area.code || []) {
      if (fs.existsSync(p)) paths.push(p);
      else accuse('doc-vs-code', P.docsCheckMap, 1, `area \`${name}\` declares \`${p}\`, which does not exist`);
    }
    if (!paths.length) {
      accuse('doc-vs-code', P.docsCheckMap, 1, `area \`${name}\` has no code path that exists`);
      continue;
    }
    const docs = [];
    for (const d of area.docs || []) {
      if (!fs.existsSync(d)) {
        accuse('doc-vs-code', P.docsCheckMap, 1, `area \`${name}\` cites \`${d}\`, which does not exist`);
        continue;
      }
      if (fs.statSync(d).isDirectory()) for (const e of fs.readdirSync(d)) if (e.endsWith('.md')) docs.push(`${d}/${e}`);
      else docs.push(d);
    }
    for (const doc of docs) {
      checked++;
      const fm = frontmatter(doc);
      const commit = fm?.last_verified_commit;
      if (!commit) {
        noField++;
        const never = (raw.neverVerified || {})[doc];
        if (never) {
          late.push(`${doc} (NEVER verified, declared on ${never.since})`);
          continue;
        }
        accuse('doc-vs-code', doc, 1, `describes area \`${name}\` and does not say which commit it was verified against (\`last_verified_commit\` in the frontmatter) — without it nobody knows whether it aged`);
        continue;
      }
      let n;
      try {
        n = Number(execFileSync('git', ['rev-list', '--count', `${commit}..HEAD`, '--', ...paths], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).trim());
      } catch {
        accuse('doc-vs-code', doc, 1, `\`last_verified_commit: ${commit}\` is not a commit of this repository`);
        continue;
      }
      const limit = area.limit ?? 25;
      const debt = (raw.knownDebt || {})[doc];
      if (debt) {
        late.push(`${doc} (${n}, debt of ${debt.commits} on ${debt.since})`);
        if (n > debt.commits) {
          accuse('doc-vs-code', doc, 1, `the debt WORSENED: area \`${name}\` moved **${n} commits** since the verification, and the debt registered on ${debt.since} was ${debt.commits}. Reread the doc and bump \`last_verified_commit\` — or, if the reading proves it still holds, bump the field and rewrite the debt as 0.`);
        }
        continue;
      }
      if (n > limit) {
        accuse('doc-vs-code', doc, 1, `area \`${name}\` moved **${n} commits** since the last verification (limit ${limit}) — reread and bump \`last_verified_commit\`, or register the debt with the number and the date`);
      }
    }
  }
  const withDebt = late.length ? `, ${late.length} with registered debt` : '';
  debtsToPrint.push(...late);
  return `${Object.keys(areas).length} areas, ${checked} docs${noField ? `, ${noField} without the field` : ''}${withDebt}`;
}

// ------------------------------------------------------------ 11 · board-fresh

/** The state board's date is not older than the last commit on the release branch. */
function boardFresh() {
  const F = P.stateBoard;
  if (!fs.existsSync(F)) return `asleep: ${F} does not exist yet`;
  const first = lines(F).slice(0, 5).join(' ');
  const m = first.match(/(20\d\d-\d\d-\d\d)/);
  if (!m) {
    accuse('board-fresh', F, 1, 'the header carries no date of when the board was checked');
    return 'no date';
  }
  let lastMerge = null;
  try {
    lastMerge = execFileSync('git', ['log', '-1', '--format=%cs', `origin/${CONFIG.branches.release}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return `board of ${m[1]}; could not read origin/${CONFIG.branches.release}`;
  }
  if (m[1] < lastMerge) {
    accuse('board-fresh', F, 1, `the board is from ${m[1]} and \`origin/${CONFIG.branches.release}\` moved on ${lastMerge} — reconcile before trusting it`);
  }
  return `board of ${m[1]}; origin/${CONFIG.branches.release} of ${lastMerge}`;
}

// ------------------------------------------------- 12 · document-declared

/**
 * No document stays out of the accounting — not even by oversight. Every versioned
 * markdown either belongs to an area of the map (the code moves under it) or is declared
 * in `outsideFreshness` with a type and a reason. What is forbidden is the third option:
 * having no answer.
 */
function documentDeclared() {
  if (!fs.existsSync(P.docsCheckMap)) return 'asleep: no code→doc map';
  const raw = JSON.parse(fs.readFileSync(P.docsCheckMap, 'utf8'));
  const inArea = new Set();
  for (const [name, area] of Object.entries(raw.areas || {})) {
    if (name.startsWith('_')) continue;
    for (const d of area.docs || []) {
      if (fs.existsSync(d) && fs.statSync(d).isDirectory()) for (const e of fs.readdirSync(d)) if (e.endsWith('.md')) inArea.add(`${d}/${e}`);
      else inArea.add(d);
    }
  }
  const outside = raw.outsideFreshness || {};
  const declaredOutside = (f) => Object.keys(outside).find((k) => (k.endsWith('/') ? f.startsWith(k) : f === k));

  const docs = lsFilesMd(P.docsRoots);
  if (!docs) {
    accuse('document-declared', P.docsCheckMap, 1, 'could not list the versioned markdown through git');
    return 'ERROR';
  }
  if (FLOOR.documents > 0 && docs.length < FLOOR.documents) {
    accuse('document-declared', 'docs/', 1, `found ${docs.length} versioned document(s), floor ${FLOOR.documents} — a sweep that finds nothing passes green`);
    return `${docs.length} documents — BELOW THE FLOOR`;
  }

  const used = new Set();
  const byType = {};
  let undeclared = 0;
  for (const f of docs) {
    if (inArea.has(f)) {
      byType.code = (byType.code || 0) + 1;
      continue;
    }
    const key = declaredOutside(f);
    if (key) {
      used.add(key);
      const type = outside[key].type || '(no type)';
      byType[type] = (byType[type] || 0) + 1;
      if (!outside[key].reason) accuse('document-declared', P.docsCheckMap, 1, `\`${key}\` is outside the freshness accounting and does not say why — a declaration without a reason is the drawer this file exists not to become`);
      continue;
    }
    undeclared++;
    accuse('document-declared', f, 1, 'belongs to no area of the map and is not declared in `outsideFreshness` — nobody decided how this document ages, so nothing charges it. Put it in an area (the code moves under it) or declare the type and the reason');
  }
  for (const key of Object.keys(outside)) {
    if (used.has(key)) continue;
    accuse('document-declared', P.docsCheckMap, 1, `the declaration \`${key}\` in \`outsideFreshness\` matched no document — what it excused is gone, and it became a drawer. Remove`);
  }
  const summary = Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${n} ${t}`).join(', ');
  record('documents', docs.length);
  return `${docs.length} documents: ${summary}${undeclared ? `, ${undeclared} UNDECLARED` : ''}`;
}

// --------------------------------------------------- 13 · env-key-consumers

/**
 * Who started depending on an environment variable — and the description of it did not
 * know. The normal way to change what a key does is to ADD a consumer, and that never
 * touches the file describing it. The measurable signal is the SET of files that depend
 * on the key: it is snapshotted in the env file; when it moves, the check names the key
 * and the documents that speak of it.
 *
 * "Depends" is READING the environment, not citing the name: matching by citation
 * counted an enum value named like a key and dragged a hundred files with it. And the
 * one-hop import walk is not decoration: a key read by ONE file that offers a helper is
 * consumed by everyone calling the helper.
 */
const ENV_READ_PATTERNS = [
  (src, key) => new RegExp(`process\\.env\\.${key}\\b`).test(src),
  (src, key) => new RegExp(`process\\.env\\[\\s*['"\`]${key}['"\`]`).test(src),
  (src, key) => new RegExp(`os\\.environ(?:\\.get)?\\s*[\\[(]\\s*['"]${key}['"]`).test(src),
  (src, key) => new RegExp(`os\\.Getenv\\(\\s*"${key}"`).test(src),
  // indirection through a constant: `const X_ENV = 'X'` + `process.env[X_ENV]` — the type annotation stays OUT of the regex
  (src, key) => {
    const decl = src.match(new RegExp(`\\b([A-Za-z_$][\\w$]*)\\s*=\\s*['"\`]${key}['"\`]`));
    return Boolean(decl && new RegExp(`process\\.env\\[\\s*${decl[1]}\\b`).test(src));
  },
];
const extEnvReadPatterns = [];
const extImportHopStop = [];

function envKeyInventory() {
  if (!CONFIG.envExample || !fs.existsSync(CONFIG.envExample)) return [];
  const seen = new Set();
  for (const l of lines(CONFIG.envExample)) {
    const m = l.match(/^#?\s*([A-Z][A-Z0-9_]{2,})\s*=/); // a commented key counts
    if (m) seen.add(m[1]);
  }
  return [...seen].sort();
}

function readsEnv(src, key) {
  return [...ENV_READ_PATTERNS, ...extEnvReadPatterns].some((fn) => fn(src, key));
}

/** Resolves an import target in the two shapes projects use: relative, and absolute from a source root. */
function importTarget(file, spec) {
  const noExt = (p) => p.replace(/\.(ts|js|mjs|tsx)$/, '');
  if (spec.startsWith('.')) return noExt(path.posix.normalize(path.posix.join(path.posix.dirname(file), spec)));
  for (const r of P.sourceRoots) if (spec.startsWith(`${r}/`)) return noExt(path.posix.normalize(spec));
  return null;
}

function envKeySets() {
  const keys = envKeyInventory();
  const files = sourceFiles();
  if (!files) return { keys, sets: null };
  const text = new Map(files.map((f) => [f, read(f)]));
  const noExt = (p) => p.replace(/\.(ts|js|mjs|tsx)$/, '');
  const importers = new Map();
  for (const f of files) {
    for (const m of text.get(f).matchAll(/from\s+['"]([^'"]+)['"]/g)) {
      const t = importTarget(f, m[1]);
      if (!t) continue;
      if (!importers.has(t)) importers.set(t, []);
      importers.get(t).push(f);
    }
  }
  const sets = {};
  for (const k of keys) {
    const direct = files.filter((f) => readsEnv(text.get(f), k));
    if (!direct.length) continue;
    const set = new Set(direct);
    for (const f of direct) {
      if (extImportHopStop.some((re) => re.test(f))) continue;
      for (const imp of importers.get(noExt(f)) || []) set.add(imp);
    }
    sets[k] = [...set].sort();
  }
  return { keys, sets };
}

function envKeyConsumers() {
  if (!CONFIG.envExample) return 'asleep: no envExample configured';
  const { keys, sets } = envKeySets();
  if (!sets) {
    accuse('env-key-consumers', '(the check itself)', 0, 'git did not list the source files');
    return 'ERROR';
  }
  if (FLOOR.envKeys > 0 && keys.length < FLOOR.envKeys) {
    accuse('env-key-consumers', CONFIG.envExample, 1, `the inventory found ${keys.length} key(s), floor ${FLOOR.envKeys} — a sweep that finds nothing passes green`);
    return `${keys.length} keys — BELOW THE FLOOR`;
  }
  const withConsumer = Object.keys(sets).length;
  if (FLOOR.envKeysWithConsumer > 0 && withConsumer < FLOOR.envKeysWithConsumer) {
    accuse('env-key-consumers', P.envSnapshot, 1, `only ${withConsumer} key(s) have a consumer, floor ${FLOOR.envKeysWithConsumer} — the sweep stopped matching the way the code reads the environment`);
    return `${withConsumer} keys with a consumer — BELOW THE FLOOR`;
  }
  if (!keys.length) return 'asleep: the env example declares no key';
  if (!fs.existsSync(P.envSnapshot)) {
    accuse('env-key-consumers', P.envSnapshot, 1, 'the consumers snapshot does not exist — generate it with `node tools/docs-check.mjs --rewrite-env-keys`');
    return 'no snapshot';
  }
  const saved = JSON.parse(read(P.envSnapshot)).keys || {};
  const docs = markdowns().concat(fs.existsSync(CONFIG.envExample) ? [CONFIG.envExample] : []);
  let moved = 0;
  for (const k of new Set([...Object.keys(saved), ...Object.keys(sets)])) {
    const before = saved[k] || [];
    const now = sets[k] || [];
    const entered = now.filter((f) => !before.includes(f));
    const left = before.filter((f) => !now.includes(f));
    if (!entered.length && !left.length) continue;
    moved++;
    const where = docs.filter((f) => read(f).includes(k));
    const change = [
      entered.length ? `gained ${entered.length} (+ ${entered.join(', ')})` : '',
      left.length ? `lost ${left.length} (− ${left.join(', ')})` : '',
    ].filter(Boolean).join(' and ');
    accuse(
      'env-key-consumers',
      fs.existsSync(CONFIG.envExample) ? CONFIG.envExample : where[0] || P.envSnapshot,
      1,
      `key \`${k}\` ${change}. What it DOES changed with it, and its description may have gone stale — reread in ${where.length ? where.join(', ') : '(no document speaks of it)'}. If the description still holds, rewrite the snapshot with \`node tools/docs-check.mjs --rewrite-env-keys\``,
    );
  }
  const total = Object.values(sets).reduce((s, v) => s + v.length, 0);
  record('envKeys', keys.length);
  record('envKeysWithConsumer', withConsumer);
  return `${keys.length} keys, ${withConsumer} with a consumer, ${total} paths${moved ? `, ${moved} moved` : ''}`;
}

// ------------------------------------------------------ 14 · dead-identifier

/**
 * A document that promises something the code no longer has. The core knows one
 * family — package scripts cited as `<pm> <script>` — and a pack extension adds others
 * (routes, migrations) through `deadIdentifierFamilies`. Known dead citations live in
 * the map under `knownDeadCitations`, NOT in the ignore file: those are TRUE findings,
 * and hiding a true finding in an exception file is the drawer.
 */
/**
 * The subcommands of each package manager — the words after `<pm>` that are the tool's
 * own, not a script of `package.json`.
 *
 * ⚠️ **Reproduce, do not trust:** `npm help` (npm 11.12.1) and `yarn help` (yarn 1.22.22)
 * print their lists; both were read on 2026-09-11 and copied from that output. pnpm is
 * **not** reproduced from a machine here — it is assembled from https://pnpm.io/cli/run
 * and the command index of the same site, so treat it as the least reliable of the three.
 *
 * The list errs SHORT on purpose. A name missing from it surfaces as a false accusation
 * that a reader sees, argues with, and fixes in one line of `packageManagerBuiltins`. A
 * name wrongly in it is silence over a command that errors for whoever follows the
 * document — and silence is what this gate exists to prevent. The old single list carried
 * `build`, which is a subcommand of none of the three: `yarn build` with no `build` script
 * is exactly the dead citation the check is for, and the list hid it.
 */
const PM_BUILTINS_BY_PM = {
  npm: ['access', 'adduser', 'audit', 'bugs', 'cache', 'ci', 'completion', 'config', 'dedupe', 'deprecate', 'diff', 'dist-tag', 'docs', 'doctor', 'edit', 'exec', 'explain', 'explore', 'find-dupes', 'fund', 'get', 'help', 'help-search', 'init', 'install', 'install-ci-test', 'install-test', 'link', 'll', 'login', 'logout', 'ls', 'org', 'outdated', 'owner', 'pack', 'ping', 'pkg', 'prefix', 'profile', 'prune', 'publish', 'query', 'rebuild', 'repo', 'root', 'run', 'sbom', 'search', 'set', 'shrinkwrap', 'star', 'stars', 'team', 'token', 'trust', 'undeprecate', 'uninstall', 'unpublish', 'unstar', 'update', 'version', 'view', 'whoami'],
  yarn: ['access', 'add', 'audit', 'autoclean', 'bin', 'cache', 'check', 'config', 'create', 'exec', 'generate-lock-entry', 'generateLockEntry', 'global', 'help', 'import', 'info', 'init', 'install', 'licenses', 'link', 'list', 'login', 'logout', 'node', 'outdated', 'owner', 'pack', 'policies', 'publish', 'remove', 'run', 'tag', 'team', 'unlink', 'unplug', 'upgrade', 'upgrade-interactive', 'upgradeInteractive', 'version', 'versions', 'why', 'workspace', 'workspaces'],
  pnpm: ['add', 'audit', 'bin', 'cache-list', 'cat-file', 'change', 'ci', 'clean', 'config', 'create', 'dedupe', 'deploy', 'dlx', 'env', 'exec', 'fetch', 'help', 'import', 'init', 'install', 'install-test', 'licenses', 'link', 'list', 'login', 'ls', 'outdated', 'pack', 'patch', 'patch-commit', 'patch-remove', 'prune', 'publish', 'rebuild', 'remove', 'root', 'run', 'runtime', 'self-update', 'server', 'setup', 'store', 'unlink', 'update', 'version', 'why'],
};

/**
 * ⚠️ **These four are not subcommands in the sense that matters here: they RUN A SCRIPT.**
 * `npm test` is documented in `npm help` as *"run this project's tests"*, and pnpm's page
 * says every script "gets aliased in as pnpm commands". So a document citing `yarn test`
 * in a project with no `test` script is citing something that errors, exactly like
 * `yarn lint` would — waving them through as builtins was the check looking away from the
 * commands a README is most likely to name.
 */
const PM_SCRIPT_SHORTCUTS = new Set(['test', 'start', 'stop', 'restart']);

const extDeadIdentifierFamilies = [];

function knownDeadCitations() {
  if (!fs.existsSync(P.docsCheckMap)) return {};
  return JSON.parse(read(P.docsCheckMap)).knownDeadCitations || {};
}

function deadIdentifier() {
  const docs = markdowns();
  const known = knownDeadCitations();
  const inDebt = [];
  let found = 0;
  const checked = {};
  const alreadyKnown = (file, id) => {
    const key = `${file} :: ${id}`;
    if (!known[key]) return false;
    const line = `${key} (since ${known[key].since})`;
    if (!inDebt.includes(line)) inDebt.push(line);
    return true;
  };

  const families = [];
  if (CONFIG.packageManager && fs.existsSync('package.json')) {
    const scripts = new Set(Object.keys(JSON.parse(read('package.json')).scripts || {}));
    const pm = CONFIG.packageManager;
    /**
     * ⚠️ **Both forms, for every manager.** Each of the three accepts `<pm> run <script>`
     * and `<pm> <script>`, and the check used to look at one form per manager: `npm run x`
     * for npm, `yarn x` for yarn and pnpm. So `yarn run lint` captured `run`, which the
     * builtin list waved through, and a dead script cited in that shape was never seen.
     * `run` is optional in the pattern and the script name is what follows it.
     *
     * ⚠️ **And the `run` is CAPTURED, because after it only a script can follow.** Widening the
     * pattern without telling `alive` that `run` was there left the same hole one step along:
     * `yarn run why` captured `why`, the subcommand table excused it, and the citation is dead —
     * `yarn run why` errors with `Command "why" not found`. Measured: 64 npm names, 41 yarn and
     * 46 pnpm reach the builtin table through this shape, `npm run ci` and `pnpm run deploy`
     * among them. A subcommand table answers `<pm> <word>` and has nothing to say about
     * `<pm> run <word>`.
     *
     * Whitespace is `\s+` rather than one literal space: a citation written `\`yarn  lint\`` is
     * still a citation, and matching nothing there is silence, not a pass.
     */
    const cite = new RegExp(`\`${pm}\\s+(run\\s+)?([a-z0-9:._-]+)\``, 'g');
    const builtins = new Set(CONFIG.packageManagerBuiltins || PM_BUILTINS_BY_PM[pm] || []);
    if (FLOOR.packageScripts > 0 && scripts.size < FLOOR.packageScripts) {
      accuse('dead-identifier', 'package.json', 1, `only ${scripts.size} scripts, floor ${FLOOR.packageScripts} — the inventory is below the floor and the sweep would pass green`);
    } else {
      families.push({
        kind: 'command',
        cite,
        // After an explicit `run`, only a script can follow: the subcommand table is not consulted.
        // Without it, a script shortcut (test/start/stop/restart) still resolves against the scripts,
        // because running a script is what those four commands do.
        alive: (m) => scripts.has(m[2]) || (!m[1] && !PM_SCRIPT_SHORTCUTS.has(m[2]) && builtins.has(m[2])),
        id: (m) => `${pm} ${m[1] ? 'run ' : ''}${m[2]}`,
        message: (id) => `cites \`${id}\`, which is not a script of \`package.json\` — whoever follows this document gets an error from the package manager`,
      });
    }
  }
  families.push(...extDeadIdentifierFamilies);
  if (!families.length) return 'asleep: no identifier family configured (set packageManager, or install a pack extension)';

  for (const f of docs) {
    const src = read(f);
    for (const fam of families) {
      checked[fam.kind] = checked[fam.kind] || 0;
      for (const m of src.matchAll(fam.cite)) {
        if (fam.skip && fam.skip(m)) continue;
        checked[fam.kind]++;
        if (fam.alive(m)) continue;
        const id = fam.id(m);
        if (alreadyKnown(f, id)) continue;
        if (ignored('dead-identifier', f, id)) continue;
        found++;
        accuse('dead-identifier', f, 1, fam.message(id));
      }
    }
  }
  debtsToPrint.push(...inDebt);
  const debt = inDebt.length ? `, ${inDebt.length} dead with registered debt` : '';
  const summary = Object.entries(checked).map(([k, n]) => `${n} ${k}s`).join(', ');
  return `${summary} cited${found ? `, ${found} dead` : ''}${debt}`;
}

// -------------------------------------------------------- 15 · cited-commit

/**
 * A cited commit that does not exist, and the "this commit" placeholder that never
 * became a hash. Hashes under a heading that names a sibling repository, or beside an
 * explicit `github.com/<owner>/<repo>` that is not this one, are theirs and are not
 * accused. One git process resolves every hash (`cat-file --batch-check`), not one per
 * hash: the per-hash version took a two-second gate to fifty-five.
 */
const UNRESOLVED_MARKER = /\b(this commit|the closing commit|this closing commit|in this commit|the commit of this line)\b/i;

function citedCommit() {
  const known = knownDeadCitations();
  const inDebt = [];
  const alreadyKnown = (file, id) => {
    const key = `${file} :: ${id}`;
    if (!known[key]) return false;
    const line = `${key} (since ${known[key].since})`;
    if (!inDebt.includes(line)) inDebt.push(line);
    return true;
  };
  const siblings = CONFIG.siblingRepos.map((r) => r.split('/').pop()).filter(Boolean);
  const thisRepo = CONFIG.project.repository ? CONFIG.project.repository.split('/').pop() : null;
  /**
   * ⚠️ **Without `project.repository` this rule is DISARMED, and it says so.**
   *
   * The rule excuses a hash cited beside an explicit `github.com/<owner>/<repo>` that is
   * **not this repository** — and the origin's comment names why the exclusion matters:
   * otherwise a line citing one of our own pull requests by full URL excuses a genuinely
   * dead hash sitting beside it.
   *
   * Telling "not this repository" apart needs to know this repository's name. With
   * `project.repository` unset, the naive form (`m[2] !== null`) is true for EVERY URL,
   * so every github.com link in the tree would excuse the hash next to it — the exact
   * hole the exclusion exists to close, reopened by a default. Measured on this harness
   * by a clean-context pass.
   *
   * So the general form is applied only when the name is known. The explicit
   * `siblingRepos` list keeps working either way — it names repositories one by one, and
   * a list cannot accidentally include this one.
   */
  let disarmedReported = false;
  const externalRepo = (context) => {
    const hit = [...context.matchAll(/github\.com\/([\w.-]+)\/([\w.-]+)/g)].find((m) => m[2] !== thisRepo);
    if (!hit) return undefined;
    if (thisRepo) return `${hit[1]}/${hit[2]}`;
    if (!disarmedReported) {
      disarmedReported = true;
      accuse(
        'cited-commit',
        'tools/harness.config.json',
        1,
        '`project.repository` is not set, so I cannot tell a hash of THIS repository from a hash of ' +
          'another one cited by URL — and excusing every `github.com/...` line would reopen the hole ' +
          'that exclusion exists to close. Set it to `owner/name`, or list the repositories whose ' +
          'commits this documentation cites in `siblingRepos`',
      );
    }
    return undefined;
  };

  const alive = new Map();
  const resolveBatch = (hashes) => {
    const pending = hashes.filter((h) => !alive.has(h));
    if (!pending.length) return;
    let out = '';
    try {
      out = execFileSync('git', ['cat-file', '--batch-check'], { input: pending.map((h) => `${h}^{commit}`).join('\n') + '\n', encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    } catch {
      accuse('cited-commit', '(the check itself)', 0, 'git did not resolve the cited hashes');
      for (const h of pending) alive.set(h, true);
      return;
    }
    const outLines = out.split('\n').filter(Boolean);
    pending.forEach((h, i) => alive.set(h, !/\bmissing\b/.test(outLines[i] || 'missing')));
  };
  const commitExists = (h) => alive.get(h) ?? true;

  const documents = markdowns();
  const candidates = new Set();
  for (const f of documents) for (const m of read(f).matchAll(/`([0-9a-f]{7,40})`/g)) if (/[a-f]/.test(m[1])) candidates.add(m[1]);
  resolveBatch([...candidates]);

  let cited = 0;
  let foreign = 0;
  for (const f of documents) {
    let section = '';
    const all = lines(f);
    for (const [i, l] of all.entries()) {
      if (/^#{1,6}\s/.test(l)) section = l;
      // the PREVIOUS line enters the context: attribution usually sits right before the hash and the wrap falls between them
      const context = `${section}\n${all[i - 1] ?? ''}\n${l}`;
      const other = siblings.find((r) => context.includes(r)) || externalRepo(context);
      for (const m of l.matchAll(/`([0-9a-f]{7,40})`/g)) {
        const h = m[1];
        if (!/[a-f]/.test(h)) continue; // a 14-digit migration stamp is not a hash
        cited++;
        if (other) {
          foreign++;
          continue;
        }
        if (commitExists(h)) continue;
        if (alreadyKnown(f, h)) continue;
        accuse('cited-commit', f, i + 1, `cites commit \`${h}\`, which does not exist in this repository — the proof the sentence promises is nowhere. The hash moved in a rebase, or was typed wrong`);
      }
    }
  }
  if (FLOOR.citedCommits > 0 && cited < FLOOR.citedCommits) {
    accuse('cited-commit', 'docs/', 1, `found ${cited} cited commit(s), floor ${FLOOR.citedCommits} — a sweep that finds nothing passes green`);
    return `${cited} cited commits — BELOW THE FLOOR`;
  }

  let markers = 0;
  let plans = 0;
  if (fs.existsSync(P.stages)) {
    try {
      for (const f of execFileSync('git', ['ls-files', `${P.stages}/*.md`], { encoding: 'utf8' }).split('\n').filter(Boolean)) {
        if (f.endsWith('technical.md')) plans++;
        lines(f).forEach((l, i) => {
          if (!l.trim().startsWith('|') || !UNRESOLVED_MARKER.test(l)) return;
          markers++;
          if (alreadyKnown(f, 'unresolved commit marker')) return;
          accuse('cited-commit', f, i + 1, 'the state table points at "this commit" and it never became a hash — after the merge the marker identifies no commit, and this is usually the very line proving the documentation closing happened');
        });
      }
    } catch {
      accuse('cited-commit', `${P.stages}/`, 1, 'git did not list the Stage plans');
    }
    if (!plans && FLOOR.stagesWithPlan > 0) {
      accuse('cited-commit', `${P.stages}/`, 1, 'no Stage plan in git — the unresolved-marker rule checked zero files, and the summary would say "ok" without having done that work');
    }
  }
  debtsToPrint.push(...inDebt);
  const debt = inDebt.length ? `, ${inDebt.length} with registered debt` : '';
  const others = foreign ? `, ${foreign} from another repository` : '';
  record('citedCommits', cited);
  return `${cited} commits cited in prose${others}, ${plans} Stage plans, ${markers} markers${debt}`;
}

// ------------------------------------------------------ 16 · roadmap-vs-plan

const OPEN_TASK = /\b(pending|blocked|in progress|not started)\b/i;

/** The roadmap and the Stage plan tell the same story, or one of them is behind. */
function roadmapVsPlan() {
  let files;
  try {
    files = execFileSync('git', ['ls-files', `${P.stages}/*`, `${P.roadmap}/*.md`, P.roadmapIndex], { encoding: 'utf8' }).split('\n').filter(Boolean);
  } catch {
    accuse('roadmap-vs-plan', 'docs/', 1, 'git did not list the plans nor the roadmap');
    return 'ERROR';
  }
  const stageRe = new RegExp(`^${P.stages.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}/(\\d+\\.\\d+)-`);
  const stages = [...new Set(files.map((f) => (f.match(stageRe) || [])[1]).filter(Boolean))].sort();
  const steps = files.filter((f) => f === P.roadmapIndex || f.startsWith(`${P.roadmap}/`));

  if (!stages.length || !steps.length) {
    if (FLOOR.stagesWithPlan > 0) {
      accuse('roadmap-vs-plan', `${P.stages}/`, 1, `found ${stages.length} Stage(s) with a plan and ${steps.length} roadmap file(s) — without both sides there is no comparison, and the green above means nothing`);
      return 'BELOW THE FLOOR';
    }
    return `asleep: ${stages.length} Stages with a plan, ${steps.length} roadmap files`;
  }

  let cited = 0;
  let done = 0;
  let noTable = 0;
  for (const s of stages) {
    const re = new RegExp(`(?<![\\d.])${s.replace('.', '\\.')}(?![\\d.])`);
    const citing = [];
    for (const f of steps) for (const l of lines(f)) if (re.test(l)) citing.push([f, l]);
    if (!citing.length) {
      accuse('roadmap-vs-plan', `${P.stages}/${s}`, 1, `Stage ${s} has a plan and is cited in no roadmap file — the map of the work does not know it exists`);
      continue;
    }
    cited++;
    // The mark is read on the STATUS ROW of the Stage (the row that opens with its number in a table cell), not on any line citing it.
    const statusRows = citing.filter(([, l]) => re.test(l.split('|')[1] || ''));
    const considered = statusRows.length ? statusRows : citing;
    /**
     * WARNING: a status cell DECLARES a state; it does not narrate one - and the difference is
     * what makes this checkable at all.
     *
     * Two rounds of word lists failed here, and the second failed the same way as the first.
     * Searching a row for `\b(done|merged|…)\b` fires on "not done", so a negation list was
     * added; the negation list then missed "nothing done", "no work done", "none of it is
     * done", "isn't done yet" and "cannot be done until Stage 4" - five shapes measured in one
     * sitting - and it also read a done row as open when an unrelated cell mentioned something
     * that was not merged upstream. Every miss is answered by adding another word, and the next
     * sentence someone writes is not on the list either.
     *
     * So the question changed. The cell is read on its own, and it says done by BEGINNING with
     * the mark or the word: "delivered on 2026-09-11" and "merged, and no longer blocked" and
     * "**merged**" do; "not done", "nothing done" and "blocked, ticket closed" do not, and no
     * list of negations is needed to know it. A state written as a sentence reads as open, which
     * is the safe direction: an open row whose plan has no work left is accused out loud and
     * fixed in a word, while a done row that is really open is silence.
     */
    const DONE_LEAD = /^[\s*_`]*(?:\u2705[\s*_`]*)?(merged|delivered|published|done|completed)\b/i;
    const saysDone = (cell) => cell.startsWith('\u2705') || DONE_LEAD.test(cell);
    const marked = considered.some(([, l]) => l.split('|').map((c) => c.trim()).some(saysDone));
    if (marked) done++;

    const plans = files.filter((f) => f.startsWith(`${P.stages}/${s}-`) && f.endsWith('technical.md'));
    let open = 0;
    let tables = 0;
    for (const p of plans) {
      const after = read(p).split(/^##\s+State[^\n]*$/m)[1];
      if (!after) continue;
      tables++;
      for (const l of after.split(/^##\s/m)[0].split('\n')) if (l.trim().startsWith('|') && OPEN_TASK.test(l)) open++;
    }
    const where = considered[0][0];
    if (!tables) {
      noTable++;
      if (!marked) continue;
      accuse('roadmap-vs-plan', where, 1, `the roadmap gives Stage ${s} as done and no plan of hers has a state table — there is no way to know which tasks closed`);
      continue;
    }
    if (marked && open) accuse('roadmap-vs-plan', where, 1, `the roadmap gives Stage ${s} as done and her plan still has ${open} open task(s) — one of the two is wrong, and whoever reads the roadmap decides by the wrong one`);
    if (!marked && !open) accuse('roadmap-vs-plan', where, 1, `the plan of Stage ${s} has no open task left and the roadmap does not give her as done — the work finished and the map of the work fell behind`);
  }
  const nt = noTable ? `, ${noTable} without a state table` : '';
  record('stagesWithPlan', stages.length);
  return `${stages.length} Stages with a plan, ${cited} cited in the roadmap, ${done} done${nt}`;
}

// ------------------------------------------------------- 17 · skill-complete

/** Every skill says when NOT to use it and what to load. The description already says when to use it. */
const SKILL_SECTIONS = [
  ['when NOT to use', /^#{2,4}\s.*(when\s+NOT\s+to\s+use|where\s+(this\s+)?does\s+NOT\s+apply)/im],
  ['what to load', /^#{2,4}\s.*(what\s+to\s+load|context\s+to\s+load|what\s+context)/im],
];

function skillComplete() {
  const dir = '.claude/skills';
  if (!fs.existsSync(dir)) return 'asleep: no .claude/skills/';
  const skills = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => `${dir}/${e.name}/SKILL.md`)
    .filter((p) => fs.existsSync(p));
  if (FLOOR.skills > 0 && skills.length < FLOOR.skills) {
    accuse('skill-complete', dir, 1, `found ${skills.length} skill(s), floor ${FLOOR.skills} — a sweep that finds nothing passes green`);
    return `${skills.length} skills — BELOW THE FLOOR`;
  }
  let present = 0;
  let forgiven = 0;
  for (const p of skills) {
    const text = lines(p).join('\n');
    for (const [label, re] of SKILL_SECTIONS) {
      const m = text.match(re);
      let problem = null;
      if (!m) problem = `has no "${label}" section`;
      else {
        const after = text.slice(text.indexOf(m[0]) + m[0].length);
        const body = after.split(/^#{2,4}\s/m)[0].trim();
        if (body.length < 40) problem = `the "${label}" section exists and is empty (${body.length} chars)`;
      }
      if (!problem) present++;
      else if (ignored('skill-complete', `${p}::${label}`)) forgiven++;
      else accuse('skill-complete', p, 1, problem);
    }
  }
  const total = skills.length * 2;
  record('skills', skills.length);
  return `${skills.length} skills, ${present} of ${total} sections present${forgiven ? `, ${forgiven} forgiven by a declared exception` : ''}`;
}

// ------------------------------------------------------------- extensions

// ------------------------------------------------ 21 · architecture-direction

/**
 * The dependency rule of a layered architecture, checked instead of drawn.
 *
 * Ports and adapters travels across languages because what it constrains is DIRECTION,
 * not syntax: the domain knows nothing of the outside, the application layer knows the
 * domain, and adapters know both while nothing knows an adapter. A diagram asserts that
 * and nothing holds it; the day a repository imports a HTTP client, the diagram is still
 * a correct drawing of a system that no longer exists.
 *
 * So the layers are declared in `architecture.layers` — a name, the folders that are it,
 * and what it `mayImport` — and every import in every source file is read and placed. An
 * import from a layer into one it may not see is named with its file, its line and the
 * two layers.
 *
 * ⚠️ **This reads import statements as TEXT, not as a compiler would.** It catches the
 * ordinary shapes — `import x from '...'`, `require('...')`, `from x import y`, Go's
 * quoted block — and it will miss a dynamic import assembled at runtime. It is a ratchet,
 * not a proof; where a language has a real import linter, run that too and say so in
 * `CLAUDE.md`. What this earns is that the common violation cannot land unnoticed, which
 * is the failure the drawing has no answer for.
 *
 * Off unless `architecture.layers` is configured: most projects do not want four layers,
 * and a check that invents an architecture nobody chose is one that gets switched off.
 */
const IMPORT_PATTERNS = [
  /^\s*import\s+(?:[\w*{},\s]+\s+from\s+)?['"]([^'"]+)['"]/,     // ES modules
  /^\s*(?:const|let|var)?[^=]*=?\s*require\(\s*['"]([^'"]+)['"]/, // CommonJS
  /^\s*from\s+([\w.]+)\s+import\s+/,                              // Python: from x import y
  /^\s*import\s+([\w.]+)\s*$/,                                    // Python / Java: import x
  /^\s*"([^"]+)"\s*$/,                                            // Go: inside an import block
];

/** The declared layer a path belongs to, or null when it is in none of them. */
function layerOf(p, layers) {
  for (const l of layers) if (l.folders.some((f) => p === f || p.startsWith(f.replace(/\/?$/, '/')))) return l;
  return null;
}

function architectureDirection() {
  const arch = CONFIG.architecture;
  if (!arch || !Array.isArray(arch.layers) || !arch.layers.length) {
    return 'asleep: no architecture.layers configured — no layering is assumed';
  }
  const layers = arch.layers;
  const byName = new Map(layers.map((l) => [l.name, l]));
  for (const l of layers) {
    for (const m of l.mayImport || []) {
      if (m !== '*' && !byName.has(m)) {
        accuse('architecture-direction', 'tools/harness.config.json', 1, `layer \`${l.name}\` may import \`${m}\`, which is not a declared layer — a rule naming a layer that does not exist checks nothing`);
      }
    }
  }

  const files = sourceFiles();
  if (!files) return 'ERROR: git did not list the source files';
  const inLayers = files.filter((f) => layerOf(f, layers));
  if (FLOOR.layeredFiles > 0 && inLayers.length < FLOOR.layeredFiles) {
    accuse('architecture-direction', 'tools/harness.config.json', 1, `only ${inLayers.length} source file(s) fall inside a declared layer, floor ${FLOOR.layeredFiles} — the folders moved, or the globs did, and the sweep would pass green`);
    return `${inLayers.length} files in a layer — BELOW THE FLOOR`;
  }

  let imports = 0;
  let crossings = 0;
  for (const f of inLayers) {
    const from = layerOf(f, layers);
    const allowed = new Set(from.mayImport || []);
    lines(f).forEach((line, i) => {
      if (/^\s*(\/\/|#|\*)/.test(line)) return;
      let spec = null;
      for (const re of IMPORT_PATTERNS) {
        const m = line.match(re);
        if (m) {
          spec = m[1];
          break;
        }
      }
      if (!spec) return;
      imports++;
      // Only an import that lands inside another declared layer can break the rule; a
      // dependency from the registry is the package manager's business, not this one's.
      const target = resolveToLayer(spec, f, layers);
      if (!target || target.name === from.name) return;
      if (allowed.has('*') || allowed.has(target.name)) return;
      crossings++;
      if (ignored('architecture-direction', f, spec)) return;
      accuse('architecture-direction', f, i + 1, `\`${from.name}\` imports \`${target.name}\` (\`${spec}\`), and ${from.name} may import ${allowed.size ? [...allowed].join(', ') : 'nothing'} — the dependency rule points the other way`);
    });
  }
  record('layeredFiles', inLayers.length);
  return `${inLayers.length} files in ${layers.length} layers, ${imports} imports read, ${crossings} crossing the rule`;
}

/**
 * Where an import specifier lands. A relative one is resolved against the importing file;
 * anything else is matched against the layer folders by prefix, which is how a project
 * with path aliases or a Python package name writes them.
 */
function resolveToLayer(spec, from, layers) {
  if (spec.startsWith('.')) {
    const abs = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
    return layerOf(abs, layers);
  }
  const asPath = spec.replace(/^@[^/]*\//, '').replace(/\./g, '/');
  return layerOf(asPath, layers);
}

const CHECKS = {
  'business-rules-scoreboard': businessRulesScoreboard,
  'test-file-exists': testFileExists,
  'test-case-exists': testCaseExists,
  'dated-marker': datedMarker,
  'count-in-prose': countInProse,
  'count-agrees': countAgrees,
  'internal-anchor': internalAnchor,
  'adr-in-index': adrInIndex,
  'adr-size': adrSize,
  'adr-status': adrStatus,
  'adr-context': adrContext,
  'external-pointer': externalPointer,
  'doc-vs-code': docVsCode,
  'board-fresh': boardFresh,
  'document-declared': documentDeclared,
  'env-key-consumers': envKeyConsumers,
  'dead-identifier': deadIdentifier,
  'cited-commit': citedCommit,
  'roadmap-vs-plan': roadmapVsPlan,
  'skill-complete': skillComplete,
  'architecture-direction': architectureDirection,
};

/**
 * A pack extension is an ES module whose default export is a function receiving this
 * api and returning any of:
 *   checks                 — { name: fn } added to the run
 *   deadIdentifierFamilies — [{ kind, cite, alive(m), id(m), message(id), skip?(m) }]
 *   envReadPatterns        — [(src, key) => boolean]
 *   importHopStop          — [RegExp] files the one-hop walk does not cross
 */
const api = { fs, path, read, lines, markdowns, accuse, ignored, config: CONFIG, floors: FLOOR, execFileSync, sourceFiles, filesUnder, frontmatter, globToRegex };
for (const ext of CONFIG.extensions || []) {
  if (!fs.existsSync(ext)) {
    accuse('extensions', ext, 1, 'declared in tools/harness.config.json and not found');
    continue;
  }
  try {
    const mod = await import(pathToFileURL(path.resolve(ext)).href);
    const got = (mod.default || mod.extend)(api) || {};
    Object.assign(CHECKS, got.checks || {});
    extDeadIdentifierFamilies.push(...(got.deadIdentifierFamilies || []));
    extEnvReadPatterns.push(...(got.envReadPatterns || []));
    extImportHopStop.push(...(got.importHopStop || []));
  } catch (e) {
    accuse('extensions', ext, 1, 'failed to load: ' + e.message);
  }
}

// ------------------------------------------------------------ orchestration

if (args.includes('--rewrite-env-keys')) {
  const { keys, sets } = envKeySets();
  if (!sets) {
    console.error('docs-check: git did not list the source files; nothing was written.');
    process.exit(2);
  }
  const content = {
    _readMe: [
      'Snapshot: for each environment variable of the env example file, the source files that',
      'depend on it — the ones that READ the environment, plus the ones importing those.',
      '',
      'Generated by `node tools/docs-check.mjs --rewrite-env-keys`. Do not edit by hand: what is',
      'edited by hand is the DESCRIPTION of the key, in the README and the env example.',
      '',
      'When the check `env-key-consumers` accuses, it names the key and who entered or left.',
      'Rewriting without rereading the description silences the warning without doing the work.',
    ],
    generatedOn: TODAY.toISOString().slice(0, 10),
    keys: sets,
  };
  fs.writeFileSync(P.envSnapshot, `${JSON.stringify(content, null, 2)}\n`);
  const total = Object.values(sets).reduce((s, v) => s + v.length, 0);
  console.log(`${P.envSnapshot} rewritten: ${keys.length} keys in the inventory, ${Object.keys(sets).length} with a consumer, ${total} paths.`);
  process.exit(0);
}

if (list) {
  console.log('checks:');
  for (const n of Object.keys(CHECKS)) console.log('  ' + n);
  process.exit(0);
}

const names = only ? [only] : Object.keys(CHECKS);
if (only && !CHECKS[only]) {
  console.error(`unknown check: ${only}. Use --list.`);
  process.exit(2);
}

/** A merge in progress makes the commit counts LIE downward: the content is in the index, not in HEAD. */
if (fs.existsSync(path.join(root, '.git', 'MERGE_HEAD'))) {
  console.log(
    '⚠️  MERGE IN PROGRESS — the counts below measure against `HEAD`, which does NOT yet contain what\n' +
      '    this merge brings. The checks that count commits (`doc-vs-code`, `board-fresh`) measure LESS\n' +
      '    than the truth. Run again AFTER the merge commit.\n',
  );
}

console.log(`docs-check — documentation freshness${CONFIG.project.name ? ` · ${CONFIG.project.name}` : ''}\n`);
for (const name of names) {
  const before = violations.length;
  let summary;
  try {
    summary = CHECKS[name]();
  } catch (e) {
    accuse(name, '(the check itself)', 0, 'crashed: ' + e.message);
    summary = 'ERROR';
  }
  const fresh = violations.length - before;
  const mark = fresh === 0 ? 'ok  ' : `${String(fresh).padStart(3)} ✗`;
  console.log(`  ${mark} ${name.padEnd(26)} ${summary}`);
}

if (debtsToPrint.length) {
  console.log('\nregistered freshness debt (the gate charges WORSENING, not the absolute value):');
  for (const d of debtsToPrint) console.log('  ' + d);
}

/** An exception nobody used is a hidden finding — the file demands an exit condition of each entry, and this is what enforces it. */
const declared = [];
for (const [check, rules] of Object.entries(IGNORE)) {
  if (check.startsWith('_')) continue;
  for (const r of rules) if (typeof r === 'object' && r.pattern) declared.push(`${check} :: ${r.pattern}`);
}
const unused = declared.filter((d) => !usedExceptions.has(d));
if (unused.length) {
  console.log(`\n⚠️  ${unused.length} declared exception(s) that NO violation used — what they excused was fixed, and they\n    became a drawer. Remove:\n`);
  for (const d of unused) console.log('  ' + d);
  console.log('');
}

/**
 * ⚠️ **Printed BEFORE the violations, because it used to be printed after them.** The exit
 * on a violation came first, so a project carrying one unfixed finding never saw which of
 * its sweeps were unguarded, nor which floors it had outgrown — and that is the same
 * failure the floors exist for, one level up: the guarantee is off and nothing says so.
 * The state of the guarantees does not depend on today's run being clean.
 */
const FLOORS = [
  ['business-rule files', () => countFiles(P.businessRules, '.md'), FLOOR.businessRuleFiles],
  ['ADRs', () => countFiles(P.adr, '.md'), FLOOR.adrs],
  ['test files', () => filesUnder([...new Set([...P.testRoots, ...P.sourceRoots])], isTestFile).length, FLOOR.testFiles],
  ['markdowns swept', () => markdowns().length, FLOOR.markdowns],
];
/**
 * ⚠️ **A floor at 0 is an UNGUARDED sweep, and it is printed — every run.**
 *
 * The doctrine of this file is that a sweep that finds nothing must not pass green, and
 * `0` disables a floor so that a fresh project is not red on day one for having no ADR
 * yet. Those two are in tension, and the seed resolves it by shipping most floors at `0`
 * — which quietly turns the doctrine off for those sweeps and leaves no
 * trace that it happened. A clean-context review of this harness named it: the README
 * promises the guarantee, and the defaults withdraw it in silence.
 *
 * So the absence is made visible instead of being made red. Each disabled floor prints
 * what it stops guarding; the run stays green; and nobody can believe the guarantee
 * holds while it does not. Raising a floor is the project saying "I have this inventory
 * now, hold me to it".
 */
const FLOOR_GUARDS = {
  businessRuleFiles: 'the business-rules scoreboards — with no rule file, the recount checks nothing',
  adrs: 'the ADR checks — index, size, status and context all sleep with no ADR',
  testFiles: 'test-file and case-name citations — with no test file found, every citation looks fine',
  markdowns: 'every markdown sweep — the widest floor there is',
  skills: 'skill completeness — a skills folder that stopped matching passes green',
  documents: 'document accountability — a new document born invisible is not noticed',
  citedCommits: 'cited commits — a tree with no hash cited proves nothing about the rule',
  envKeys: 'the environment-key inventory — a renamed env file makes the key check sleep',
  envKeysWithConsumer: 'the key-consumer snapshot — a sweep that stopped matching how the code reads the environment',
  countsInProse: 'counts in prose — a broken pattern makes the provenance sweep read nothing',
  countPairs: 'the executable number–command pairs — with none found, count-agrees confirms nothing',
  stagesWithPlan: 'roadmap versus plan, and the unresolved-commit marker in Stage plans',
  routes: 'the route inventory of a stack pack — a citation check with no routes to compare against',
  migrations: 'the migration inventory of a stack pack',
  packageScripts: 'cited package scripts — with a short inventory, a dead command citation is not caught',
  layeredFiles: 'the dependency rule of the architecture — folders that moved make the import sweep read nothing',
};

record('markdowns', markdowns().length);
const disabled = Object.entries(FLOOR_GUARDS).filter(([k]) => !(FLOOR[k] > 0));
if (disabled.length) {
  console.log(
    `\n⚠️  ${disabled.length} floor(s) at 0 — these sweeps are UNGUARDED: if one of them stops finding\n` +
      '    anything, it passes green and says nothing. Raise the floor in tools/harness.config.json\n' +
      '    the day the inventory exists:\n',
  );
  for (const [k, guards] of disabled) {
    const seen = INVENTORY[k];
    const now = seen === undefined ? '' : `  ·  found ${seen}`;
    console.log(`  ${k.padEnd(22)} ${guards}${now}`);
  }
  console.log('');

  /**
   * The ramp. A floor at 0 on day one is right; a floor at 0 on a project that now has
   * forty documents is a guarantee the README promises and the configuration withdraws,
   * and nobody was ever told the moment had come. So the run says which floors the
   * project has OUTGROWN, and suggests a number.
   *
   * The suggestion is two thirds of what was found, rounded down: loose enough to survive
   * deleting something legitimately, tight enough that a sweep breaking cannot pass. It is
   * a starting point for a human to accept, not a value anything writes by itself — a gate
   * that raises its own floors is a gate that reports to nobody.
   */
  const OUTGROWN_AT = 6;
  const outgrown = disabled
    .map(([k]) => [k, INVENTORY[k]])
    .filter(([, seen]) => seen !== undefined && seen >= OUTGROWN_AT);
  if (outgrown.length) {
    console.log(
      `⚠️  ${outgrown.length === 1 ? 'One of those sweeps has' : `${outgrown.length} of those sweeps have`} an inventory now — the project has\n` +
        '    outgrown the 0, and nothing else will say so. A value to accept or argue with:\n',
    );
    for (const [k, seen] of outgrown) {
      console.log(`  ${k.padEnd(22)} found ${String(seen).padEnd(5)} →  "floors": { "${k}": ${Math.floor((seen * 2) / 3)} }`);
    }
    console.log('');
  }
}

if (violations.length) {
  console.log('\n' + '─'.repeat(78));
  let current = null;
  for (const v of violations) {
    if (v.check !== current) {
      current = v.check;
      console.log(`\n${current}:`);
    }
    console.log(`  ${v.file}:${v.line}  ${v.message}`);
  }
  console.log(`\n${violations.length} violation(s). Fix, or — if it is a stable false positive — declare it in ${P.docsCheckIgnore} with the reason.`);
  process.exit(1);
}

/**
 * The floor: a sweep that finds nothing passes green. A renamed folder, a new ignore
 * rule or a moved path makes a check sleep and the command say "all green". The floor is
 * the minimum inventory the project has today, loose enough not to fail on a legitimate
 * removal and tight enough to fail when the tree leaves reach. 0 disables a floor.
 */
const countFiles = (dir, ext) => {
  try {
    return fs.readdirSync(dir).filter((f) => f.endsWith(ext)).length;
  } catch {
    return 0;
  }
};
const belowFloor = FLOORS.map(([label, measure, floor]) => [label, measure(), floor]).filter(([, seen, floor]) => floor > 0 && seen < floor);
if (belowFloor.length) {
  console.log('\n' + '─'.repeat(78));
  console.log('\nEMPTY CHECK — no violation, and also no work. The inventory this checker found is below the\nfloor, so the green above means nothing:\n');
  for (const [label, seen, floor] of belowFloor) console.log(`  ${label.padEnd(22)} found ${seen}, floor ${floor}`);
  console.log('\nLikely cause: a folder was renamed or left git. If the removal is legitimate, lowering the floor in\ntools/harness.config.json is the change to make — on purpose, not by accident.');
  process.exit(1);
}

console.log('\nall green.');
