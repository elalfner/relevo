// The archive of the spec engine. The expected texts are what OpenSpec 2.4.1 writes for the same input.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_PATTERNS } from '../scripts/lib/restricted-paths.mjs';
import { archiveChange } from '../scripts/lib/spec-engine/archive.mjs';

const CLI = fileURLToPath(new URL('../scripts/spec.mjs', import.meta.url));
const SPEC = 'openspec/specs/cap/spec.md';
const DELTA = 'openspec/changes/c/specs/cap/spec.md';
const METADATA = 'openspec/changes/c/.openspec.yaml';
const RETIRE = 'schema: spec-driven\nretire_capabilities: true\n';
const PURPOSE = 'A purpose long enough to satisfy the fifty character threshold of it.';

const block = (name, scenario = name) => `### Requirement: ${name}\nThe system SHALL ${scenario}.\n\n#### Scenario: ${scenario} works\n- **WHEN** x\n- **THEN** y`;
const spec = (...blocks) => `# cap Specification\n\n## Purpose\n\n${PURPOSE}\n\n## Requirements\n\n${blocks.join('\n\n')}\n`;
const added = (...blocks) => `## ADDED Requirements\n\n${blocks.join('\n\n')}\n`;
const modified = (...blocks) => `## MODIFIED Requirements\n\n${blocks.join('\n\n')}\n`;
const removed = (...names) => `## REMOVED Requirements\n\n${names.map((n) => `### Requirement: ${n}\n`).join('\n')}`;
const renamed = (from, to) => `## RENAMED Requirements\n\n- FROM: \`### Requirement: ${from}\`\n- TO: \`### Requirement: ${to}\`\n`;

function write(root, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

/** A temporary project with these files, removed when the test ends. */
function project(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'spec-engine-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'openspec/changes/archive'), { recursive: true });
  write(root, files);
  return root;
}

const read = (root, path) => readFileSync(join(root, path), 'utf8');
const archive = (root, name = 'c') => archiveChange({ root, name, list: BASE_PATTERNS, today: '2026-03-04' });

/** Every path and file text of a folder. */
function snapshot(root) {
  return readdirSync(root, { withFileTypes: true, recursive: true }).map((entry) => {
    const path = join(entry.parentPath ?? entry.path, entry.name);
    return `${relative(root, path)}${entry.isFile() ? `=${readFileSync(path, 'utf8')}` : ''}`;
  }).sort();
}

/** Asserts that the archive is refused and that nothing in the project changes. */
function refuses(root, pattern, name = 'c') {
  const before = snapshot(root);
  assert.throws(() => archive(root, name), pattern);
  assert.deepEqual(snapshot(root), before);
}

test('Operations apply in order', (t) => {
  const root = project(t, {
    [SPEC]: spec(block('A'), block('B'), block('C')),
    [DELTA]: [added(block('N')), modified(`${block('Z', 'A')}\n- **AND** more`), removed('B'), renamed('A', 'Z')].join('\n')
  });
  const result = archive(root);
  assert.equal(read(root, SPEC), spec(`${block('Z', 'A')}\n- **AND** more`, block('C'), block('N')));
  assert.deepEqual(result.specs, [{ id: 'cap', outcome: 'write', counts: { added: 1, modified: 1, removed: 1, renamed: 1 } }]);
});

test('A clash is refused', (t) => {
  const root = project(t, {
    [SPEC]: spec(block('A')),
    [DELTA]: [modified(block('Gone')), added(block('A', 'differs'))].join('\n'),
    'openspec/changes/c/specs/other/spec.md': modified(block('Elsewhere'))
  });
  refuses(root, (err) => /MODIFIED failed.*Gone/.test(err.message) && /ADDED failed.*"### Requirement: A" - already exists/.test(err.message)
    && /other: target spec does not exist/.test(err.message));
});

test('A new capability', (t) => {
  const root = project(t, { [DELTA]: `## Purpose\n\n${PURPOSE}\n\n${added(block('A'))}`, 'openspec/changes/c/specs/area/bare/spec.md': added(block('B')) });
  archive(root);
  assert.equal(read(root, SPEC), spec(block('A')));
  assert.equal(read(root, 'openspec/specs/area/bare/spec.md'),
    `# area/bare Specification\n\n## Purpose\n\nTBD - created by archiving change c. Update Purpose after archive.\n\n## Requirements\n\n${block('B')}\n`);
});

test('The change folder is archived', (t) => {
  const root = project(t, { 'openspec/changes/c/proposal.md': 'why', 'openspec/changes/2026-01-01-d/proposal.md': 'why' });
  assert.equal(archive(root).archivedAs, '2026-03-04-c');
  assert.equal(archive(root, '2026-01-01-d').archivedAs, '2026-01-01-d');
  assert.deepEqual(readdirSync(join(root, 'openspec/changes')), ['archive']);
  assert.deepEqual(readdirSync(join(root, 'openspec/changes/archive')).sort(), ['2026-01-01-d', '2026-03-04-c']);
  assert.equal(read(root, 'openspec/changes/archive/2026-03-04-c/proposal.md'), 'why');
});

test('CRLF line endings', (t) => {
  const crlf = (text) => text.replace(/\n/g, '\r\n');
  const root = project(t, { [SPEC]: crlf(spec(block('A'))), [DELTA]: crlf(added(block('B'))) });
  archive(root);
  assert.equal(read(root, SPEC), crlf(spec(block('A'), block('B'))));
});

test('A heading inside a fence or a comment', (t) => {
  const fenced = `${block('A')}\n\n\`\`\`md\n### Requirement: B\n\n\n## Other\n\`\`\``;
  const root = project(t, { [SPEC]: spec(fenced), [DELTA]: `<!--\n### Requirement: Hidden\n-->\n${added(block('B'))}` });
  archive(root);
  assert.equal(read(root, SPEC), spec(fenced, block('B')));
});

test('Names that differ only in case or spacing', (t) => {
  for (const delta of [added(block('log   in', 'z')), removed('log in'), renamed('log in', 'Sign in')]) {
    refuses(project(t, { [SPEC]: spec(block('Log In')), [DELTA]: delta }), /Log In|source not found/);
  }
  const root = project(t, { [SPEC]: spec(block('Log In')), [DELTA]: renamed('Log In', 'log in') });
  archive(root);
  assert.equal(read(root, SPEC), spec(block('log in', 'Log In')));
});

test('Every requirement is removed', (t) => {
  const files = { [SPEC]: spec(block('A')), [DELTA]: removed('A') };
  const root = project(t, { ...files, [METADATA]: RETIRE });
  assert.equal(archive(root).specs[0].outcome, 'retire');
  assert.deepEqual(readdirSync(join(root, 'openspec/specs')), []);

  refuses(project(t, files), /set retire_capabilities: true/);
  refuses(project(t, { ...files, [SPEC]: `${spec(block('A'))}\n## Notes\n\nkeep me\n`, [METADATA]: RETIRE }), /specification of cap is not valid/);
});

test('No change to archive', (t) => {
  const root = project(t, { 'openspec/changes/archive/2026-01-01-done/proposal.md': 'why' });
  for (const name of ['missing', 'done', '2026-01-01-done', 'archive', '..', 'a/b']) {
    refuses(root, /not found|not the name of a change/, name);
  }
  write(root, { 'openspec/changes/c/proposal.md': 'x', 'openspec/changes/archive/2026-03-04-c/proposal.md': 'x' });
  refuses(root, /already exists/);
});

test('A path leads outside', (t) => {
  const outside = project(t, { 'secret/spec.md': added(block('S')), 'cap/spec.md': spec(block('A')) });
  const links = [
    ['openspec/changes/c/specs/cap', join(outside, 'secret')],
    ['openspec/changes/c/notes', join(outside, 'secret')],
    ['openspec/specs/cap', join(outside, 'cap')],
    ['openspec/changes/archive', join(outside, 'secret')],
    ['openspec/changes/c/dangling', join(outside, 'nowhere')]
  ];
  const untouched = snapshot(outside);
  for (const [path, target] of links) {
    const root = project(t, { 'openspec/changes/c/proposal.md': 'x', [DELTA]: added(block('B')) });
    mkdirSync(dirname(join(root, path)), { recursive: true });
    rmSync(join(root, path), { recursive: true, force: true });
    symlinkSync(target, join(root, path));
    assert.throws(() => archive(root), /outside openspec|cannot be followed/, path);
    assert.ok(existsSync(join(root, 'openspec/changes/c/proposal.md')), path);
  }
  assert.deepEqual(snapshot(outside), untouched);
});

test('the checks that stop OpenSpec stop the archive', async (t) => {
  const stops = {
    'a requirement without a scenario': [{ [DELTA]: added('### Requirement: B\nThe system SHALL b.') }, /at least one scenario/],
    'a delta file without operations': [{ [DELTA]: 'just text\n' }, /no operations/],
    'delta sections the archive never reads': [{ 'openspec/changes/c/specs/cap.md': added(block('B')) }, /never archived/],
    'a rebuilt specification without a purpose': [{ [SPEC]: `# cap\n\n## Requirements\n${block('A')}\n`, [DELTA]: added(block('B')) }, /Purpose/],
    'a lost scenario': [{ [SPEC]: spec(block('A')), [DELTA]: modified(block('A', 'other')) }, /scenario\(s\) not present/],
    'skip_specs in metadata without a schema': [{ [METADATA]: 'skip_specs: true\n', 'openspec/changes/c/proposal.md': 'x' }, /skip_specs/],
    'a folder that wraps changes': [{ 'openspec/changes/c/inner/proposal.md': 'x' }, /wraps other changes/],
    'a folder a schema of the project could make a wrapper': [{ 'openspec/config.yaml': 'schema: mine\n', 'openspec/changes/c/inner/notes.md': 'x' }, /does not read the project's schemas/],
    'a preset': [{ [METADATA]: 'preset: team\n' }, /preset/]
  };
  for (const [label, [files, pattern]] of Object.entries(stops)) {
    await t.test(label, (st) => refuses(project(st, files), pattern));
  }
});

test('a write that fails puts the specifications back', (t) => {
  const root = project(t, {
    [SPEC]: spec(block('A')), [DELTA]: added(block('B')),
    'openspec/changes/c/specs/fresh/spec.md': added(block('C')),
    // A file where the folder of the new capability has to be.
    'openspec/specs/fresh': 'in the way'
  });
  refuses(root, /EEXIST|ENOTDIR/);
});

test('a restricted file is never read', (t) => {
  const root = project(t, { [DELTA]: added(block('A')) });
  write(root, { 'openspec/changes/c/.env': 'SECRET=1' });
  symlinkSync('../../.env', join(root, 'openspec/changes/c/specs/cap/notes.md'));
  refuses(root, { name: 'RestrictedPathError' });
});

test('Tests without OpenSpec', (t) => {
  const root = project(t, { [DELTA]: added(block('A')) });
  const env = { ...process.env, PATH: '' };
  const usage = spawnSync(process.execPath, [CLI, 'archive', 'c'], { cwd: root, env, encoding: 'utf8' });
  assert.equal(usage.status, 2);
  const done = spawnSync(process.execPath, [CLI, 'archive', 'c', '-y'], { cwd: join(root, 'openspec/changes'), env, encoding: 'utf8' });
  assert.equal(done.status, 0, done.stderr);
  assert.match(done.stdout, /archived "c" as openspec\/changes\/archive\/\d{4}-\d{2}-\d{2}-c/);
  const again = spawnSync(process.execPath, [CLI, 'archive', 'c', '-y'], { cwd: root, env, encoding: 'utf8' });
  assert.equal(again.status, 1);
  assert.match(again.stderr, /not found[^]*nothing was archived/);
});
