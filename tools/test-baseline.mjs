#!/usr/bin/env node
/**
 * test-baseline — the suite gate by case NAME, not by number.
 *
 * Why it exists: the total number lies on its own — it rises when someone adds a case
 * and falls when someone deletes another, and the two together give zero. The rule
 * "the gate is by name" used to be executed from memory, rereading the runner's
 * output. Now it has a file.
 *
 *   node tools/test-baseline.mjs --update   writes test-baseline.json with the names of
 *                                           the cases that fail today
 *   node tools/test-baseline.mjs            runs the suite and compares with the file;
 *                                           exits != 0 if any new name fails
 *
 * The runner comes from `tests.runner` in tools/harness.config.json:
 *   command — for "jest-json", with `{out}` where the JSON report path goes
 *   format  — "jest-json", "junit-xml", or "none", which declares that the project has no
 *             suite report to compare (this exits 0, saying so). Add a parser below to support
 *             another runner, and say so in the config.
 *   reports — "junit-xml" only: globs of the report files or of the folders holding them.
 *             Not needed when the command takes `{out}`, the path of one report file.
 *
 * "junit-xml" reads only the files written by THIS run: a report left from an earlier one would
 * turn a build that no longer compiles into a green gate. For the same reason a command that
 * exits non-zero with no failing case in its reports is an error, never a pass. A build that stops
 * at its first failing module hides the ones after it, so tell it to go on.
 *
 * Lives in the development-tooling folder on purpose: tooling must not ship in the
 * production image.
 *
 */

import { spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { globToRegex } from './verify-common.mjs';

function repoRoot() {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', timeout: 5000 }).trim();
  } catch {
    return process.cwd();
  }
}
process.chdir(repoRoot());

const BASELINE = 'test-baseline.json';
const update = process.argv.includes('--update');

let cfg = {};
try {
  cfg = JSON.parse(fs.readFileSync('tools/harness.config.json', 'utf8'));
} catch {
  /* defaults */
}
const runner = { format: 'jest-json', ...(cfg?.tests?.runner || {}) };
if (runner.format === 'jest-json') runner.command ||= 'npx jest --silent --json --outputFile={out}';

/**
 * ⚠️ **"none" is a declaration, not a missing value, and it exits 0.** A project whose code
 * is tooling, or that has no suite producing a machine-readable report, still has the law
 * telling every session to run this gate — and a gate that exits 2 on such a project teaches
 * the session to skip it, which is the habit this file exists to prevent. So "none" answers
 * the question and says the baseline is not the gate here.
 *
 * A format that is merely UNIMPLEMENTED is the other case and still exits 2: there is a suite,
 * its report cannot be read, and nobody should believe the silence means green.
 */
if (runner.format === 'none') {
  console.log(
    'test-baseline: tests.runner.format is "none" — this project declares no suite report to compare, ' +
      'so there is no baseline gate here. Set tests.runner in tools/harness.config.json when it has one.',
  );
  process.exit(0);
}

if (!['jest-json', 'junit-xml'].includes(runner.format)) {
  console.error(
    `test-baseline: report format "${runner.format}" is not implemented. Only "jest-json", "junit-xml" ` +
      'and the declaration "none" are. Add a parser to tools/test-baseline.mjs for your runner, or set ' +
      'tests.runner in tools/harness.config.json.',
  );
  process.exit(2);
}

if (!runner.command) {
  console.error('test-baseline: tests.runner.command is not set — "junit-xml" has no default command.');
  process.exit(2);
}

/** cmd.exe does not run `./name`; the same config has to work there and in a POSIX shell. */
const shellCommand = (c) => (process.platform === 'win32' ? c.replace(/^\.\//, '.\\') : c);

function runJest() {
  const out = path.join(os.tmpdir(), `test-baseline-${process.pid}.json`);
  const cmd = shellCommand(runner.command).replace('{out}', out);
  const res = spawnSync(cmd, { stdio: ['ignore', 'ignore', 'inherit'], shell: true });
  if (res.error) {
    console.error('could not run the suite:', res.error.message);
    process.exit(2);
  }
  if (!fs.existsSync(out)) {
    console.error('the runner produced no JSON report — the suite did not even run.');
    process.exit(2);
  }
  const raw = JSON.parse(fs.readFileSync(out, 'utf8'));
  fs.rmSync(out, { force: true });
  return raw;
}

/** The report files the configured globs name: a file, or every `*.xml` of a folder. */
function reportFiles() {
  const globs = (runner.reports || []).map((g) => globToRegex(g.replace(/\/$/, '')));
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir || '.', { withFileTypes: true })) {
      if (e.name === '.git' || e.name === 'node_modules') continue;
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (!e.isDirectory()) {
        if (globs.some((g) => g.test(rel))) files.push({ folder: dir, file: rel });
      } else if (fs.existsSync(`${rel}/.git`)) {
        continue; // a nested worktree or clone: its reports are another tree's
      } else if (globs.some((g) => g.test(rel))) {
        for (const f of fs.readdirSync(rel)) if (f.endsWith('.xml')) files.push({ folder: rel, file: `${rel}/${f}` });
      } else walk(rel);
    }
  };
  walk('');
  return files;
}

const unescapeXml = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|quot|apos|amp);/gi, (_, e) => {
    if (e[0] === '#') return String.fromCodePoint(Number(e[1] === 'x' ? `0${e.slice(1)}` : e.slice(1)));
    return { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[e];
  });

/** The cases of one JUnit XML report, or null if the file is another kind of XML. */
function readReport(file) {
  // captured output lives in CDATA and may quote these very tags
  const xml = fs.readFileSync(file, 'utf8').replace(/<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->/g, '');
  if (!/<testsuites?[\s/>]/.test(xml)) return null;
  if (!/<\/testsuites?>\s*$|<testsuites?\b[^<]*\/>\s*$/.test(xml)) {
    console.error(`${file} is cut short — the process writing it died.`);
    process.exit(2);
  }
  const cases = [];
  let suite = '';
  let current = null;
  const tags = /<(\/?)([\w.:-]+)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  for (const [, closing, tag, attrs, selfClosed] of xml.matchAll(tags)) {
    const attr = {};
    for (const [, k, a, b] of attrs.matchAll(/([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attr[k] = unescapeXml(a ?? b);
    if (tag === 'testsuite' && !closing) suite = attr.name || '';
    else if (tag === 'testcase' && !closing) {
      let cls = attr.classname || suite;
      // some engines write the bare class name; the suite has the package
      if (suite.endsWith(`.${cls}`)) cls = suite;
      current = { cls, name: attr.name || '<the class did not load>', failed: false };
      cases.push(current);
      if (selfClosed) current = null;
    } else if (tag === 'testcase') current = null;
    else if (current && !closing && (tag === 'failure' || tag === 'error')) current.failed = true;
  }
  return cases;
}

function runJunit() {
  // the file system's own clock says which reports are from this run
  const marker = path.join(os.tmpdir(), `test-baseline-${process.pid}.start`);
  fs.writeFileSync(marker, '');
  const since = fs.statSync(marker).mtimeMs;
  fs.rmSync(marker, { force: true });
  const out = runner.command.includes('{out}') ? path.join(os.tmpdir(), `test-baseline-${process.pid}.xml`) : null;
  if (!out && !runner.reports?.length) {
    console.error('test-baseline: "junit-xml" needs tests.runner.reports, or a command with {out}.');
    process.exit(2);
  }
  if (out) fs.rmSync(out, { force: true });
  const res = spawnSync(shellCommand(runner.command).replace('{out}', out), { stdio: ['ignore', 'ignore', 'inherit'], shell: true });
  if (res.error) {
    console.error('could not run the suite:', res.error.message);
    process.exit(2);
  }
  const reports = [];
  for (const { folder, file } of out ? (fs.existsSync(out) ? [{ folder: '', file: out }] : []) : reportFiles()) {
    if (fs.statSync(file).mtimeMs < since) continue;
    const cases = readReport(file);
    // the module, in a build of several: two of them may have a class of the same name
    if (cases) reports.push({ module: folder.split('/').slice(0, -2).join('/'), cases });
  }
  if (!reports.some((r) => r.cases.length)) {
    console.error('the runner produced no JUnit report — the suite did not even run.');
    process.exit(2);
  }
  if (res.status !== 0 && !reports.some((r) => r.cases.some((c) => c.failed))) {
    console.error(`the command exited ${res.status} and no case failed — the build broke outside the tests.`);
    process.exit(2);
  }
  const failing = new Set();
  let failedSuites = 0;
  for (const { module, cases } of reports) {
    for (const c of cases) if (c.failed) failing.add(`${module ? `${module}/` : ''}${c.cls} :: ${c.name}`);
    if (cases.some((c) => c.failed)) failedSuites++;
  }
  return {
    failing: [...failing].sort(),
    totals: {
      suites: reports.length,
      tests: reports.reduce((n, r) => n + r.cases.length, 0),
      failures: failing.size,
      failedSuites,
    },
  };
}

/** Full case name + file, because two files may have the same case name. */
function collectFailures(report) {
  const failing = [];
  for (const suite of report.testResults ?? []) {
    const file = path.relative(process.cwd(), suite.name).replace(/\\/g, '/');
    // A suite that does not even load (import error, module that does not boot) has no
    // assertionResults: it fails whole, and that has to show up by name.
    if (suite.status === 'failed' && (suite.assertionResults ?? []).length === 0) {
      failing.push(`${file} :: <the suite did not load>`);
      continue;
    }
    for (const t of suite.assertionResults ?? []) {
      if (t.status === 'failed') failing.push(`${file} :: ${t.fullName}`);
    }
  }
  return failing.sort();
}

function totals(report) {
  return {
    suites: report.numTotalTestSuites ?? 0,
    tests: report.numTotalTests ?? 0,
    failures: report.numFailedTests ?? 0,
    failedSuites: report.numFailedTestSuites ?? 0,
  };
}

const report = runner.format === 'junit-xml' ? runJunit() : runJest();
const failing = report.failing ?? collectFailures(report);
const t = report.totals ?? totals(report);
const summary = `${t.suites} suites / ${t.tests} cases / ${t.failures} failures in ${t.failedSuites} suites`;

if (update) {
  const payload = {
    _readMe:
      'Generated by `node tools/test-baseline.mjs --update`. The gate compares NAMES, not numbers: ' +
      'the totals are here for citation in documentation, and are not a failure criterion.',
    measuredAt: new Date().toISOString().slice(0, 10),
    totals: t,
    failing,
  };
  fs.writeFileSync(BASELINE, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`baseline written to ${BASELINE}`);
  console.log(summary);
  console.log(`${failing.length} failing cases, by name:`);
  for (const f of failing) console.log('  ' + f);
  process.exit(0);
}

if (!fs.existsSync(BASELINE)) {
  console.error(`${BASELINE} does not exist. Run \`node tools/test-baseline.mjs --update\` once to create it.`);
  process.exit(2);
}

const base = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
const before = new Set(base.failing ?? []);
const now = new Set(failing);
const regressed = failing.filter((f) => !before.has(f));
const fixed = [...before].filter((f) => !now.has(f));

console.log(`now: ${summary}`);
console.log(`baseline of ${base.measuredAt}: ${base.totals?.failures ?? '?'} failures`);

if (regressed.length === 0 && fixed.length === 0) {
  console.log('\nthe same failures, by the same names. Gate green.');
  process.exit(0);
}

if (regressed.length) {
  console.error(`\nREGRESSION — ${regressed.length} case(s) that did not fail started failing:`);
  for (const f of regressed) console.error('  + ' + f);
}
if (fixed.length) {
  console.error(`\nBASELINE STALE — ${fixed.length} case(s) of the baseline no longer fail:`);
  for (const f of fixed) console.error('  - ' + f);
  console.error('  (if you fixed them, run `node tools/test-baseline.mjs --update` and commit the file)');
}
process.exit(1);
