// Scans for temporary markers and credentials.
// Used before every commit, push and merge, and when validating relevo.yml.
// Findings never include the secret itself, only what kind of secret it looks like.

const MARKER_RE = /(\/\/|#|<!--|\/\*)\s*(NOCOMMIT|TEMP|DO NOT COMMIT)\b/;

const CREDENTIAL_PATTERNS = [
  { name: 'anthropic-key', re: /sk-ant-[A-Za-z0-9_-]{10,}/ },
  { name: 'github-token', re: /\bgh[pousr]_[A-Za-z0-9]{20,}/ },
  { name: 'github-fine-grained-token', re: /\bgithub_pat_[A-Za-z0-9_]{20,}/ },
  { name: 'aws-access-key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'slack-token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}/ },
  { name: 'private-key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  {
    // A name that holds a secret, assigned a long value. The value decides (see `assignedSecret`): code that only names
    // a secret (a variable, a call, a member) is not one.
    name: 'assigned-secret',
    re: /\b(api[_-]?key|secret|token|password|passwd)\b["']?\s*[:=]\s*(["'])?([A-Za-z0-9_\-/+=]{16,})/gi,
    accept: assignedSecret,
  },
];

/**
 * Is this match of the `assigned-secret` pattern a literal secret? A quoted value is. An unquoted one is only when it
 * looks like generated text (letters mixed with digits, or `/`, `+` or `=` as in base64) and is not the start of a call
 * (`(`), a member access (`.`) or an index (`[`): `token: someLongVariableName` and `password = readPasswordFromVault(x)` are code.
 */
function assignedSecret(match, text) {
  const [whole, , quote, value] = match;
  if (quote) return true;
  const next = text[match.index + whole.length];
  if (next === '(' || next === '.' || next === '[') return false;
  return (/[A-Za-z]/.test(value) && /\d/.test(value)) || /[/+=]/.test(value);
}

// A long unbroken token is only suspicious in a configuration value, not in code.
const OPAQUE_TOKEN_RE = /^[A-Za-z0-9+/_-]{40,}$/;

/** Returns [{ name }] for every credential-looking pattern in `text`. */
export function findCredentials(text, { strict = false } = {}) {
  const found = CREDENTIAL_PATTERNS.filter(({ re, accept }) => {
    if (!accept) return re.test(text);
    return [...text.matchAll(re)].some((match) => accept(match, text));
  }).map(({ name }) => ({ name }));
  if (strict && OPAQUE_TOKEN_RE.test(text.trim())) found.push({ name: 'opaque-token' });
  return found;
}

/**
 * Returns [{ name, start, end }] for every credential-looking match in `text`, with where it sits: the same matches as
 * `findCredentials` (which reports a kind once, however many matches it has), without the opaque-token check, which needs `strict`.
 */
export function credentialMatches(text) {
  const out = [];
  CREDENTIAL_PATTERNS.forEach(({ name, re, accept }) => {
    const all = re.global ? re : new RegExp(re.source, `${re.flags}g`);
    for (const match of text.matchAll(all)) {
      if (!accept || accept(match, text)) out.push({ name, start: match.index, end: match.index + match[0].length });
    }
  });
  return out;
}

/** Returns the marker found in a line of text, or null. */
export function findMarker(text) {
  const m = text.match(MARKER_RE);
  return m ? m[2] : null;
}

/** The name inside a quoted path of git: C-style escapes, octal bytes (UTF-8) included. */
export function unquoteGit(text) {
  const simple = { a: 7, b: 8, f: 12, n: 10, r: 13, t: 9, v: 11, '"': 34, '\\': 92 };
  const bytes = [];
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    const octal = c === '\\' ? /^[0-7]{3}/.exec(text.slice(i + 1)) : null;
    if (octal) {
      bytes.push(parseInt(octal[0], 8));
      i += 3;
    } else if (c === '\\' && text[i + 1] in simple) {
      bytes.push(simple[text[i + 1]]);
      i += 1;
    } else bytes.push(...Buffer.from(c));
  }
  return Buffer.from(bytes).toString('utf8');
}

/** The file of a `+++ ` line, or null for `/dev/null`. */
function targetOf(line) {
  const target = line.slice(4).trim();
  if (target === '/dev/null') return null;
  const quoted = /^"(.*)"$/.exec(target);
  return (quoted ? unquoteGit(quoted[1]) : target).replace(/^b\//, '');
}

/** The added lines of a unified diff as [{ file, line, text }]. */
export function addedLines(diffText) {
  const out = [];
  let file = null;
  let line = 0;
  // Lines the current hunk still holds, of each side: within it, `+++ ` is an added line that starts with `++ `, not a header.
  let before = 0;
  let after = 0;
  String(diffText).split('\n').forEach((raw) => {
    if (raw.startsWith('diff --git')) {
      before = after = 0;
      return;
    }
    const hunk = raw.match(/^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (hunk) {
      before = Number(hunk[1] ?? 1);
      line = Number(hunk[2]);
      after = Number(hunk[3] ?? 1);
      return;
    }
    const inHunk = before > 0 || after > 0;
    if (!inHunk && raw.startsWith('+++ ')) {
      file = targetOf(raw);
    } else if (raw.startsWith('+')) {
      out.push({ file, line, text: raw.slice(1) });
      line += 1;
      after -= 1;
    } else if (raw.startsWith('-')) {
      before -= 1;
    } else if (raw.startsWith(' ')) {
      line += 1;
      before -= 1;
      after -= 1;
    }
  });
  return out;
}

/**
 * Scan a unified diff (for example `git diff --cached`). Only added lines are checked.
 * Returns [{ file, line, kind: 'marker' | 'credential', detail }].
 */
export function scanDiff(diffText) {
  const findings = [];
  for (const { file, line, text } of addedLines(diffText)) {
    const marker = findMarker(text);
    if (marker) findings.push({ file, line, kind: 'marker', detail: marker });
    findCredentials(text).forEach(({ name }) => findings.push({ file, line, kind: 'credential', detail: name }));
  }
  return findings;
}

export function formatFindings(findings) {
  return findings
    .map((f) => `${f.file ?? '(unknown file)'}:${f.line}  ${f.kind === 'marker' ? 'temporary marker' : 'possible credential'} (${f.detail})`)
    .join('\n');
}
