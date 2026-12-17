/**
 * shell-words — what a command line would EXECUTE, as a list of simple commands.
 *
 * It is a module, not a hook. `hook-guard-merge.mjs`, `hook-guard-deps.mjs` and
 * `hook-after-tool.mjs` share it, because each of them once read a command with its own regular
 * expression and each was wrong in both directions: it fired on a command merely MENTIONED inside
 * a quoted message or a heredoc, and it missed the same command behind `-C`, `bash -c` or `&`.
 *
 * It reads quotes, comments, heredocs, PowerShell here-strings, command substitutions and a shell
 * started inside the shell, for both Bash and PowerShell. It is NOT a shell: a command held in a
 * variable (`$g push`), a PowerShell alias or a script file is not seen. The net for those is the
 * server, or a git `pre-push` hook.
 */

/** Words that run what follows them, each with its options that take a value. */
const WRAPPERS = {
  sudo: ['-u', '-g', '-h', '-p', '-C', '-D'],
  env: ['-u', '-C', '-S'],
  nice: ['-n'],
  timeout: ['-s', '-k', '--signal', '--kill-after'],
  xargs: ['-I', '-n', '-P', '-L', '-d', '-a', '-E', '-s'],
  wsl: ['-d', '-u', '--distribution', '--user', '--cd'],
  command: [], exec: [], nohup: [], time: [], stdbuf: [], then: [], do: [], else: [], if: [], elif: [], while: [], until: [], '!': [], '&': [], '.': [],
};
const POSIX_SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh']);

/** The index of the `)` closing the `(` that sits just before `from`, or -1. */
function closing(text, from) {
  let depth = 1;
  let quote = null;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '#' && /\s/.test(text[i - 1] ?? ' ')) {
      while (i + 1 < text.length && text[i + 1] !== '\n') i++;
    } else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
  }
  return -1;
}

/** Text → `[{ words, sep, heredocs }]`, plus the substitutions found, in order of appearance. */
function split(text, powershell) {
  const out = [];
  let braces = 0;
  let words = [];
  let word = null;
  let heredocs = [];
  let pending = [];
  const add = (s) => (word = (word ?? '') + s);
  const endWord = () => {
    if (word !== null) words.push(word);
    word = null;
  };
  const endCommand = (sep) => {
    endWord();
    if (words.length) out.push({ words, sep, heredocs });
    else if (out.length && sep !== '\n') out[out.length - 1].sep = sep;
    words = [];
    heredocs = [];
  };
  /** `$(…)` or a backtick pair: what is inside runs, and the word it sits in cannot be read. */
  const substitution = (i) => {
    if (text[i] === '$' && text[i + 1] === '(') {
      const end = closing(text, i + 2);
      if (end < 0) return -1;
      out.push(...split(text.slice(i + 2, end), powershell));
      add('$()');
      return end;
    }
    if (text[i] === '`' && !powershell) {
      const end = text.indexOf('`', i + 1);
      if (end < 0 || text.slice(i + 1, end).includes('\n')) return -1;
      out.push(...split(text.slice(i + 1, end), powershell));
      add('$()');
      return end;
    }
    return -1;
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1];
    // line continuation, Bash and PowerShell
    if ((c === '\\' || c === '`') && (next === '\n' || (next === '\r' && text[i + 2] === '\n'))) {
      i += next === '\r' ? 2 : 1;
      continue;
    }
    // PowerShell: the backtick escapes the next character, and `<# #>` is a comment
    if (powershell && c === '`') {
      add(next ?? '');
      i++;
      continue;
    }
    if (c === '<' && next === '#') {
      const end = text.indexOf('#>', i + 2);
      endWord();
      i = end < 0 ? text.length : end + 1;
      continue;
    }
    // PowerShell here-string: one literal word, whatever it holds
    if (c === '@' && (next === "'" || next === '"') && /^\r?\n/.test(text.slice(i + 2, i + 4))) {
      const end = text.indexOf(`\n${next}@`, i + 2);
      if (end >= 0) {
        add(text.slice(i + 2, end).replace(/^\r?\n/, ''));
        i = end + 2;
        continue;
      }
    }
    if (c === "'") {
      const end = text.indexOf("'", i + 1);
      add(text.slice(i + 1, end < 0 ? undefined : end));
      i = end < 0 ? text.length : end;
      continue;
    }
    if (c === '"') {
      add('');
      let j = i + 1;
      for (; j < text.length && text[j] !== '"'; j++) {
        if (powershell ? text[j] === '`' : text[j] === '\\' && '"\\$`'.includes(text[j + 1])) {
          add(text[++j]);
          continue;
        }
        const end = substitution(j);
        if (end >= 0) j = end;
        else add(text[j]);
      }
      i = j;
      continue;
    }
    const end = substitution(i);
    if (end >= 0) {
      i = end;
      continue;
    }
    if (c === '\\' && ` "'\\;&|()`.includes(next)) {
      add(next);
      i++;
      continue;
    }
    if (c === '#' && word === null) {
      while (i + 1 < text.length && text[i + 1] !== '\n') i++;
      continue;
    }
    if (c === '<' && next === '<' && text[i + 2] === '<') {
      endWord();
      words.push('<<<');
      i += 2;
      continue;
    }
    if (c === '<' && next === '<') {
      const m = text.slice(i).match(/^<<-?[ \t]*\\?(['"]?)([A-Za-z_]\w*)\1/);
      if (m) {
        endWord();
        pending.push({ delimiter: m[2], quoted: Boolean(m[1]), into: heredocs });
        i += m[0].length - 1;
        continue;
      }
    }
    if (c === '\n') {
      endCommand('\n');
      for (const h of pending) {
        const lines = [];
        while (i + 1 < text.length) {
          const nl = text.indexOf('\n', i + 1);
          const line = text.slice(i + 1, nl < 0 ? undefined : nl);
          i = nl < 0 ? text.length : nl;
          if (line.trim() === h.delimiter) break;
          lines.push(line);
        }
        const body = lines.join('\n');
        h.into.push(body);
        // with an unquoted delimiter the shell runs the substitutions inside the body
        if (!h.quoted)
          for (let k = body.indexOf('$('); k >= 0; k = body.indexOf('$(', k + 2)) {
            const end = closing(body, k + 2);
            if (end > 0) out.push(...split(body.slice(k + 2, end), powershell));
          }
      }
      pending = [];
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r') {
      endWord();
      continue;
    }
    // `2>&1` and `&>file` are redirections, not the end of a command
    if (c === '&' && (next === '>' || (word ?? '').endsWith('>'))) {
      add(c);
      continue;
    }
    if (c === '&' && next !== '&' && word === null && !words.length) {
      words.push('&');
      continue;
    }
    if (c === '&' || c === '|') {
      if (next === c) i++;
      endCommand(next === c ? c + c : c);
      continue;
    }
    if (c === ';' || c === '(' || c === ')') {
      endCommand(c);
      continue;
    }
    // a block opens where a word could not hold the brace: `{ …`, `%{…`, `){…`; `${x}` and `{a,b}` are words
    if (c === '{' && (word === null || word === '%') && /^\{(\s|$|[^{}]*\s)/.test(text.slice(i))) {
      braces++;
      endCommand(c);
      continue;
    }
    if (c === '}' && (braces > 0 || (word === null && (next === undefined || /\s/.test(next))))) {
      braces--;
      endCommand(c);
      continue;
    }
    add(c);
  }
  endCommand('');
  return out;
}

const baseName = (w) =>
  String(w)
    .split(/[\\/]/)
    .pop()
    .replace(/\.(exe|cmd|bat|ps1)$/i, '')
    .toLowerCase();

/** Drops redirections, with the file they name. */
function withoutRedirections(words) {
  const out = [];
  for (let i = 0; i < words.length; i++) {
    if (words[i] === '<<<') out.push(words[i]);
    else if (/^(\d|&|\*)?(>>?|<)$/.test(words[i])) i++;
    else if (!/^(\d|&|\*)?(>>?|<)./.test(words[i])) out.push(words[i]);
  }
  return out;
}

/**
 * Every simple command the line runs, as `{ head, args, sep }` in order: `head` is the program's
 * bare lower-case name, `sep` the operator that follows it. `unreadable` marks a command whose
 * text is encoded and cannot be inspected.
 */
export function commands(line, { powershell = false, depth = 0 } = {}) {
  const out = [];
  if (depth > 4) return out;
  let previous = '';
  for (const c of split(String(line), powershell)) {
    const piped = previous === '|';
    previous = c.sep;
    const words = withoutRedirections(c.words);
    let i = 0;
    let appended = false;
    const env = [];
    for (;;) {
      const w = words[i];
      if (w === undefined) break;
      const wrapper = w === '&' || w === '.' ? w : baseName(w);
      if (/^[A-Za-z_]\w*=/.test(w)) env.push(words[i++]);
      else if (/^\$[\w:]+$/.test(w) && words[i + 1] === '=') i += 2;
      else if (Object.hasOwn(WRAPPERS, wrapper)) {
        appended ||= wrapper === 'xargs';
        i++;
        while (words[i]?.startsWith('-')) i += WRAPPERS[wrapper].includes(words[i]) ? 2 : 1;
        if (wrapper === 'timeout') i++;
      } else break;
    }
    if (words[i] === undefined) continue;
    const head = baseName(words[i]);
    const args = words.slice(i + 1);
    const cmd = { head, args, sep: c.sep, env, appended };
    out.push(cmd);

    let inner = null;
    let ps = powershell;
    if (POSIX_SHELLS.has(head)) {
      const k = args.findIndex((a) => /^-[a-z]*c$/.test(a));
      if (k >= 0) inner = args[k + 1];
      else if (c.heredocs.length) inner = c.heredocs.join('\n');
      else if (args.includes('<<<')) inner = args[args.indexOf('<<<') + 1];
      else if (piped && args.every((a) => a.startsWith('-'))) cmd.fromInput = true;
    } else if (head === 'powershell' || head === 'pwsh') {
      ps = true;
      const flag = (a, name) => a.length > 1 && a[0] === '-' && name.startsWith(a.slice(1).toLowerCase());
      if (args.some((a) => flag(a, 'encodedcommand') || /^-ec$/i.test(a))) cmd.unreadable = true;
      let k = 0;
      for (; k < args.length && args[k].startsWith('-'); k++) {
        if (flag(args[k], 'command')) break;
        if (flag(args[k], 'file')) k = args.length;
        else if (/^-(ex|ep|executionpolicy|windowstyle|w|version|v)/i.test(args[k])) k++;
      }
      if (k < args.length) inner = args.slice(args[k].startsWith('-') ? k + 1 : k).join(' ');
    } else if (head === 'cmd') {
      const k = args.findIndex((a) => /^\/\/?[ck]$/i.test(a));
      if (k >= 0) inner = args.slice(k + 1).join(' ');
    } else if (head === 'eval' || head === 'iex' || head === 'invoke-expression') {
      inner = args.join(' ');
      if (!inner && piped) cmd.fromInput = true;
    } else if (head === 'start-process' || head === 'saps') {
      inner = args.filter((a) => !/^-(filepath|argumentlist|args|wait|nonewwindow|passthru)$/i.test(a)).join(' ').replace(/,/g, ' ');
    } else if (head === 'find') {
      const k = args.findIndex((a) => /^-(exec|execdir|ok)$/.test(a));
      if (k >= 0) inner = args.slice(k + 1).filter((a) => !['{}', ';', '+'].includes(a)).join(' ');
    }
    if (inner) out.push(...commands(inner, { powershell: ps, depth: depth + 1 }));
  }
  return out;
}
