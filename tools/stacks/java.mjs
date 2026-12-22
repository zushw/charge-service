/**
 * The Java stack: what the core hooks cannot know without knowing Maven, Gradle and JUnit.
 * Installed as tools/stacks/java.mjs; the hooks load every module of that folder. It imports
 * nothing, so that it works from wherever it is copied.
 */

/** What a pom pulls in, as `groupId:artifactId`, and what it says about itself. */
function readPom(text) {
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

/** Flags with which a Maven build skips the tests, or passes whether or not they do. */
const SKIPPED = /^-D(skipTests|maven\.test\.skip|maven\.test\.failure\.ignore|testFailureIgnore)(=true)?$/;

export default {
  testCommands: [
    // Maven: a phase that runs the tests, never a plugin's goal such as `spotless:check`
    '\\bmvnw?( [^ ]+)* ((surefire:)?test|(failsafe:)?integration-test|verify|package|install|deploy)(?![^ ])',
    '\\bgradlew?( [^ ]+)* ([\\w.-]*:)*(test|check|build)(?![^ ])',
  ],
  testRunners: ['mvn', 'mvnw', 'gradle', 'gradlew'],
  skipsTests(tool, words) {
    if (/^mvnw?$/.test(tool)) return words.some((x) => SKIPPED.test(x));
    if (!/^gradlew?$/.test(tool)) return false;
    return words.some((x, i) => x === '--dry-run' || x === '-m' || (/^(-x|--exclude-task)$/.test(words[i - 1]) && /(^|:)(test|check)$/.test(x)));
  },
  weakening: { case: [/@(ParameterizedTest|RepeatedTest|TestFactory|TestTemplate)\b/g] },
  registries: {
    maven: (name) => lookupMaven(name),
  },
  manifests: [
    {
      file: /^pom\.xml$/,
      ecosystem: 'maven',
      read(text) {
        const pom = readPom(text);
        return { names: pom.names, elsewhere: (name) => pom.otherRepositories || pom.own.has(name.split(':')[0]) };
      },
    },
  ],
};
