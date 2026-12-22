// The archive of the spec engine. The expected texts are what OpenSpec 2.4.1 writes for the same input.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs, { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { syncBuiltinESMExports } from 'node:module';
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

/** The functions of node:fs a test has replaced, put back before anything is removed. */
const restores = [];
const restoreAll = () => restores.splice(0).forEach((restore) => restore());

/** A temporary project with these files, removed when the test ends. */
function project(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'spec-engine-'));
  t.after(() => {
    restoreAll();
    rmSync(root, { recursive: true, force: true });
  });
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

test('A retirement through a link', (t) => {
  const retire = { [METADATA]: RETIRE, [DELTA]: removed('A'), 'openspec/specs/kept/spec.md': spec(block('A')) };
  // The specification file links back inside, from a folder that is outside: the capability's own, then one above it.
  for (const [link, holder] of [['openspec/specs/cap', 'docs/cap'], ['openspec/specs/area', 'docs/area']]) {
    const nested = link.endsWith('area');
    const root = project(t, { ...retire, 'docs/keep': 'x' });
    const delta = nested ? 'openspec/changes/c/specs/area/cap/spec.md' : DELTA;
    if (nested) {
      rmSync(join(root, DELTA));
      write(root, { [delta]: removed('A') });
    }
    const folder = nested ? `${holder}/cap` : holder;
    mkdirSync(join(root, folder), { recursive: true });
    symlinkSync(join(root, 'openspec/specs/kept/spec.md'), join(root, folder, 'spec.md'));
    symlinkSync(join(root, holder), join(root, link));
    refuses(root, /leads outside openspec/);
    assert.ok(existsSync(join(root, folder, 'spec.md')), link);
  }
});

test('A restricted target', (t) => {
  const restricted = (root, list) => {
    const before = snapshot(root);
    assert.throws(() => archiveChange({ root, name: 'c', list: [...BASE_PATTERNS, ...list], today: '2026-03-04' }), { name: 'RestrictedPathError' });
    assert.deepEqual(snapshot(root), before);
  };
  // By its name, for a specification that does not exist yet.
  restricted(project(t, { [DELTA]: added(block('A')) }), ['openspec/specs/cap/']);
  // By where it resolves.
  const aliased = project(t, { [DELTA]: added(block('A')), 'openspec/locked/keep': 'x' });
  mkdirSync(join(aliased, 'openspec/specs'), { recursive: true });
  symlinkSync('../locked', join(aliased, 'openspec/specs/cap'));
  restricted(aliased, ['openspec/locked/']);
  // Through openspec/ being a link into a restricted folder.
  const linked = project(t, { [SPEC]: spec(block('A')), [DELTA]: added(block('B')) });
  mkdirSync(join(linked, 'secrets'));
  fs.renameSync(join(linked, 'openspec'), join(linked, 'secrets/os'));
  symlinkSync('secrets/os', join(linked, 'openspec'));
  restricted(linked, []);
});

/** Replaces a function of node:fs, for the engine too, until the test ends. */
function patch(name, replacement) {
  const original = fs[name];
  const restore = () => {
    fs[name] = original;
    syncBuiltinESMExports();
  };
  restores.push(restore);
  fs[name] = (...args) => replacement(original, ...args);
  syncBuiltinESMExports();
  return restore;
}

const failure = (code) => Object.assign(new Error(`${code}: injected`), { code });
const CHANGE_FOLDER = /changes[\\/]c$/;
const ARCHIVE = 'openspec/changes/archive/2026-03-04-c';

/** Makes the change folder impossible to rename, so that it is copied. */
const noRename = (code = 'EXDEV') => patch('renameSync', (rename, from, to) => {
  if (CHANGE_FOLDER.test(from)) throw failure(code);
  return rename(from, to);
});

const copied = () => ({ [SPEC]: spec(block('A')), [DELTA]: added(block('B')), 'openspec/changes/c/proposal.md': 'why' });

test('a change that cannot be renamed is copied to the archive', (t) => {
  const root = project(t, copied());
  noRename('EPERM');
  assert.deepEqual(archive(root).left, []);
  assert.equal(read(root, `${ARCHIVE}/proposal.md`), 'why');
  assert.ok(!existsSync(join(root, 'openspec/changes/c')));
});

/** The specifications written from now on. */
function specWrites() {
  const written = [];
  patch('writeFileSync', (writeFile, path, ...rest) => {
    if (/openspec[\\/]specs[\\/]/.test(path)) written.push(path);
    return writeFile(path, ...rest);
  });
  return written;
}

test('the copy refuses a change that holds a restricted file before it writes anything', (t) => {
  const refused = (root, list = []) => {
    noRename();
    const written = specWrites();
    const before = snapshot(root);
    assert.throws(() => archiveChange({ root, name: 'c', list: [...BASE_PATTERNS, ...list], today: '2026-03-04' }), /restricted file, so the change cannot be copied/);
    assert.deepEqual(snapshot(root), before);
    assert.deepEqual(written, []);
    restoreAll();
  };
  refused(project(t, { ...copied(), 'openspec/changes/c/.env': 'SECRET=1' }));
  // By where the file is, with openspec/changes a link to another folder of openspec/.
  const linked = project(t, { ...copied(), 'openspec/changes/c/private.txt': 'TOPSECRET' });
  fs.renameSync(join(linked, 'openspec/changes'), join(linked, 'openspec/work'));
  symlinkSync('work', join(linked, 'openspec/changes'));
  refused(linked, ['openspec/work/*/private.txt']);
  // By the name the copy would write.
  refused(project(t, { ...copied(), 'openspec/changes/c/notes/private.txt': 'x' }), ['openspec/changes/archive/*/notes/private.txt']);
});

test('a change with a restricted file is renamed, as OpenSpec does, and renamed back when a write fails', (t) => {
  const root = project(t, { ...copied(), 'openspec/changes/c/.env': 'SECRET=1' });
  const restore = patch('writeFileSync', (writeFile, path, ...rest) => {
    if (/specs[\\/]cap[\\/]spec\.md$/.test(path)) throw failure('ENOSPC');
    return writeFile(path, ...rest);
  });
  assert.throws(() => archive(root), /ENOSPC/);
  assert.ok(existsSync(join(root, 'openspec/changes/c/.env')));
  assert.ok(!existsSync(join(root, ARCHIVE)));
  assert.equal(read(root, SPEC), spec(block('A')));
  restore();
  assert.deepEqual(archive(root).left, []);
  assert.ok(existsSync(join(root, ARCHIVE, '.env')));
  assert.equal(read(root, SPEC), spec(block('A'), block('B')));
});

test('the partial copy that cannot be removed is named, with why', (t) => {
  const root = project(t, copied());
  noRename();
  patch('cpSync', (cp, from, to) => {
    writeFileSync(join(to, 'half'), 'x');
    throw failure('ENOSPC');
  });
  patch('rmSync', (rm, path, options) => {
    if (path.endsWith('2026-03-04-c')) throw failure('EPERM');
    return rm(path, options);
  });
  assert.throws(() => archive(root), { name: 'Incomplete', message: /ENOSPC[^]*partial copy at .*2026-03-04-c could not be removed \(EPERM/ });
  assert.equal(read(root, SPEC), spec(block('A')));
});

test('a folder that a failed archive cannot clean up is named, with why', (t) => {
  // A folder that was made for a new capability and cannot be removed.
  const root = project(t, { [DELTA]: added(block('A')) });
  patch('renameSync', () => {
    throw failure('EIO');
  });
  patch('rmdirSync', () => {
    throw failure('EBUSY');
  });
  assert.throws(() => archive(root), { name: 'Incomplete', message: /EIO[^]*could not remove the empty folder .*specs[\\/]cap; remove it by hand \(EBUSY/ });
});

test('a lock that cannot be removed after a failure is named', (t) => {
  const root = project(t, copied());
  patch('renameSync', () => {
    throw failure('EIO');
  });
  patch('unlinkSync', () => {
    throw failure('EPERM');
  });
  assert.throws(() => archive(root), { name: 'Incomplete', message: /EIO[^]*could not remove .*\.openspec-archive\.lock; remove it by hand \(EPERM/ });
});

test('Another archive holds the lock', (t) => {
  const lock = 'openspec/changes/archive/.openspec-archive.lock';
  const root = project(t, { ...copied(), [lock]: 'theirs' });
  refuses(root, /another archive is running/);
  assert.equal(read(root, lock), 'theirs');
});

test('Two capabilities resolve to one specification file', (t) => {
  const root = project(t, { [SPEC]: spec(block('A')), [DELTA]: added(block('B')), 'openspec/changes/c/specs/other/spec.md': added(block('C')) });
  symlinkSync('cap', join(root, 'openspec/specs/other'));
  refuses(root, /cap and other resolve to the same specification file/);
});

test('a retirement through a link that stays inside openspec/', (t) => {
  const root = project(t, { 'openspec/kept/cap/spec.md': spec(block('A')), [DELTA]: removed('A'), [METADATA]: RETIRE });
  mkdirSync(join(root, 'openspec/specs'), { recursive: true });
  symlinkSync('../kept/cap', join(root, 'openspec/specs/cap'));
  refuses(root, /cannot retire cap: its spec\.md resolves outside openspec\/specs\//);
});

test('a change folder that is a link', (t) => {
  const root = project(t, { 'openspec/kept/c/proposal.md': 'why' });
  symlinkSync('../kept/c', join(root, 'openspec/changes/c'));
  refuses(root, /change "c" is a symbolic link/);
});

test('Copying the change fails', (t) => {
  const root = project(t, copied());
  noRename();
  const restore = patch('cpSync', (cp, from, to, options) => {
    writeFileSync(join(to, 'half'), 'x');
    throw failure('ENOSPC');
  });
  refuses(root, /ENOSPC/);
  restore();
  assert.equal(archive(root).archivedAs, '2026-03-04-c');
});

test('Cleaning up fails after the change is archived: the source', (t) => {
  const root = project(t, copied());
  noRename();
  patch('rmSync', (rm, path, options) => {
    if (CHANGE_FOLDER.test(path)) throw failure('EPERM');
    return rm(path, options);
  });
  const result = archive(root);
  assert.match(result.left.join(), /changes[\\/]c, which is complete in/);
  assert.equal(read(root, SPEC), spec(block('A'), block('B')));
  assert.equal(read(root, `${ARCHIVE}/proposal.md`), 'why');
});

test('Cleaning up fails after the change is archived: an emptied folder', (t) => {
  const root = project(t, { [SPEC]: spec(block('A')), [DELTA]: removed('A'), [METADATA]: RETIRE });
  patch('rmdirSync', () => {
    throw failure('EBUSY');
  });
  const result = archive(root);
  assert.match(result.warnings.join(), /could not remove the empty folder .*cap/);
  assert.ok(!existsSync(join(root, SPEC)));
  assert.ok(existsSync(join(root, ARCHIVE)));
});

test('Cleaning up fails after the change is archived: the retired specification', (t) => {
  const root = project(t, { [SPEC]: spec(block('A')), [DELTA]: removed('A'), [METADATA]: RETIRE });
  patch('unlinkSync', (unlink, path) => {
    if (path.includes('.retiring-')) throw failure('EPERM');
    return unlink(path);
  });
  assert.match(archive(root).left.join(), /spec\.md\.retiring-\d+, the retired specification/);
  assert.ok(existsSync(join(root, ARCHIVE)));
});

test('the command says what is left to remove, not that nothing was archived', (t) => {
  const root = project(t, copied());
  // The change can neither be renamed nor removed once it is copied.
  const preload = `import fs from 'node:fs';
    import { syncBuiltinESMExports } from 'node:module';
    for (const name of ['renameSync', 'rmSync']) {
      const original = fs[name];
      fs[name] = (path, ...rest) => {
        if (/changes[\\\\/]c$/.test(path)) throw Object.assign(new Error('EXDEV: injected'), { code: 'EXDEV' });
        return original(path, ...rest);
      };
    }
    syncBuiltinESMExports();`;
  const run = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(preload)}`, CLI, 'archive', 'c', '-y'], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 3, run.stderr);
  assert.match(run.stdout, /archived "c" as/);
  assert.match(run.stderr, /left to remove by hand:[^]*which is complete in/);
  assert.doesNotMatch(run.stderr, /nothing was archived/);
});

test('a retirement whose change cannot be moved is put back', (t) => {
  const root = project(t, { [SPEC]: spec(block('A')), [DELTA]: removed('A'), [METADATA]: RETIRE });
  patch('renameSync', (rename, from, to) => {
    if (CHANGE_FOLDER.test(from)) throw failure('EIO');
    return rename(from, to);
  });
  refuses(root, /EIO/);
});

test('a specification that cannot be put back is named', (t) => {
  const root = project(t, copied());
  patch('renameSync', () => {
    throw failure('EIO');
  });
  let writes = 0;
  patch('writeFileSync', (writeFile, ...args) => {
    writes += 1;
    if (writes > 1) throw failure('EACCES');
    return writeFile(...args);
  });
  assert.throws(() => archive(root), { name: 'Incomplete', message: /could not be put back[^]*spec\.md: EACCES/ });
});

test('Another archive runs at the same time', (t) => {
  const root = project(t, { [SPEC]: spec(block('A')), [DELTA]: added(block('B')) });
  // The other archive writes after this one has read the specification and before it takes the lock.
  patch('openSync', (open, path, ...rest) => {
    if (String(path).endsWith('.openspec-archive.lock')) writeFileSync(join(root, SPEC), spec(block('A'), block('Other')));
    return open(path, ...rest);
  });
  archive(root);
  assert.equal(read(root, SPEC), spec(block('A'), block('Other'), block('B')));
});

test('Ordinary metadata is read as OpenSpec reads it', (t) => {
  const marked = (...lines) => `schema: spec-driven\n${lines.join('\n')}\nskip_specs: true\n`;
  const readable = [
    ['goal: Rename the module, no behaviour change (none)'],
    ["goal: Don't lose drafts, Añadir#1"],
    ['goal: |-', '  one', '  two: three'],
    ['goal: A goal that', '  goes on'],
    ['# retire_capabilities is not needed', 'x-tracker:', '  id: 12', '  list: [1, {a: b}]'],
    ['affected_areas:', '- the api', '- "the web"']
  ];
  for (const lines of readable) {
    const root = project(t, { [METADATA]: marked(...lines), 'openspec/changes/c/proposal.md': 'x' });
    assert.equal(archive(root).archivedAs, '2026-03-04-c', lines.join('|'));
  }
});

test('Metadata that OpenSpec rejects', (t) => {
  const rejected = ['affected_areas:', 'affected_areas:\n  - true', 'affected_areas:\n  - null', 'goal: a: b', 'goal: *alias', 'goal: a\ngoal: b', 'goal:\n\t- a'];
  for (const line of rejected) {
    const root = project(t, { [SPEC]: spec(block('A')), [DELTA]: removed('A'), [METADATA]: `${RETIRE}${line}\n` });
    refuses(root, /specification of cap is not valid/);
  }
});

test('metadata in the layouts people and formatters write is read', (t) => {
  const layouts = [
    'affected_areas: [\n  api,\n  web\n]',
    'affected_areas: [\n  api, # the api\n  web\n  ]',
    'affected_areas: [\n  api,\n\t\n  web ]',
    "affected_areas: [the user's settings]",
    'x-a: [a: b]\nx-b:\tb\nárea: x\n.a: 1\n$b: 2',
    'x-a: &name b\nx-b: *name\nx-c: !!str 12',
    'goal: |\n  one\n  \ttwo',
    'x-a: b\n...'
  ];
  for (const layout of layouts) {
    const root = project(t, { [METADATA]: `schema: spec-driven\nskip_specs:\ttrue\n${layout}\n`, 'openspec/changes/c/proposal.md': 'x' });
    assert.equal(archive(root).archivedAs, '2026-03-04-c', JSON.stringify(layout));
    const retiring = project(t, { [SPEC]: spec(block('A')), [DELTA]: removed('A'), [METADATA]: `schema: spec-driven\nretire_capabilities: true\n${layout}\n` });
    assert.equal(archive(retiring).specs[0].outcome, 'retire', JSON.stringify(layout));
  }
});

const SCHEMA = 'openspec/schemas/mine/schema.yaml';
const schemaOf = (name, extra = '') => `name: ${name}\nversion: 1\nartifacts:\n  - id: notes\n    generates: notes.md\n    description: d\n    template: notes.md\n    instruction: |\n      Write it.\n${extra}`;

test('the markers are honored with a schema of the project that is valid', (t) => {
  const retiring = (schema, files) => project(t, { [SPEC]: spec(block('A')), [DELTA]: removed('A'), [METADATA]: `schema: ${schema}\nretire_capabilities: true\n`, ...files });
  const copy = 'openspec/schemas/spec-driven/schema.yaml';
  assert.equal(archive(retiring('mine', { [SCHEMA]: schemaOf('mine') })).specs[0].outcome, 'retire');
  assert.equal(archive(retiring('spec-driven', { [copy]: schemaOf('spec-driven') })).specs[0].outcome, 'retire');
  assert.equal(archive(project(t, { [SCHEMA]: schemaOf('mine'), [METADATA]: 'schema: mine\nskip_specs: true\n', 'openspec/changes/c/proposal.md': 'x' })).archivedAs, '2026-03-04-c');

  const invalid = {
    'no artifacts': 'name: mine\nversion: 1\nartifacts: []\n',
    'a version that is not a positive integer': schemaOf('mine').replace('version: 1', 'version: 1.5'),
    'a path that climbs out': schemaOf('mine').replace('generates: notes.md', 'generates: ../notes.md'),
    'a requirement that is no artifact': schemaOf('mine', '    requires: [nope]\n'),
    'a cycle': schemaOf('mine', '    requires: [notes]\n'),
    'an apply step for no artifact': schemaOf('mine', 'apply:\n  requires: [nope]\n')
  };
  for (const text of Object.values(invalid)) {
    refuses(retiring('mine', { [SCHEMA]: text }), /cannot be honored: openspec\/schemas\/mine\/schema\.yaml is not a valid schema/, 'c');
  }
  refuses(retiring('mine', {}), /cannot be honored: the schema "mine" is not in openspec\/schemas\//);
  refuses(retiring('mine', { [SCHEMA]: 'name: [\n' }), /cannot read openspec\/schemas\/mine\/schema\.yaml, at line 2/);
  // A schema folder that leads out of openspec/ is not read.
  const outside = project(t, { 'mine/schema.yaml': schemaOf('mine') });
  const root = retiring('mine', { 'openspec/schemas/keep': 'x' });
  symlinkSync(join(outside, 'mine'), join(root, 'openspec/schemas/mine'));
  refuses(root, /cannot be read: .*leads outside openspec/);
});

test('a refusal names why the marker does not count and never asks to set it again', (t) => {
  const causes = {
    'goal: ""': /cannot be honored: it holds a "goal" that OpenSpec rejects/,
    '? a\n: b': /cannot read \.openspec\.yaml, at line 3/,
    'preset_x: ]': /cannot read \.openspec\.yaml, at line 3/
  };
  for (const [line, cause] of Object.entries(causes)) {
    for (const [files, marker] of [[{ [SPEC]: spec(block('A')), [DELTA]: removed('A') }, 'retire_capabilities'], [{ 'openspec/changes/c/proposal.md': 'x' }, 'skip_specs']]) {
      const root = project(t, { ...files, [METADATA]: `schema: spec-driven\n${marker}: true\n${line}\n` });
      assert.throws(() => archive(root), (err) => cause.test(err.message) && !/set retire_capabilities/.test(err.message), `${marker} ${line}`);
    }
  }
  // Written in a way the engine does not find in a file it cannot read: it says that, not to set it.
  const unfound = project(t, { [SPEC]: spec(block('A')), [DELTA]: removed('A'), [METADATA]: 'schema: spec-driven\n? retire_capabilities\n: true\n' });
  assert.throws(() => archive(unfound), (err) => /has to be read, but the engine cannot read/.test(err.message) && !/set retire_capabilities: true/.test(err.message));
});

test('an empty list of presets links nothing', (t) => {
  const config = 'openspec/config.yaml';
  for (const text of ['presets: []\n', 'presets:\n', 'presets: [ # none\n]\n', 'schema: spec-driven\n# presets: [a]\n']) {
    assert.equal(archive(project(t, { [config]: text, [DELTA]: added(block('A')) })).archivedAs, '2026-03-04-c', text);
  }
  for (const text of ['presets:\n  - path: x\n    use: [a]\n', '{ presets: [a] }\n', 'presets: none\n']) {
    refuses(project(t, { [config]: text, [DELTA]: added(block('A')) }), /links presets/);
  }
  refuses(project(t, { [config]: 'presets: []\n? a\n', [DELTA]: added(block('A')) }), /has a "presets" key and this engine cannot read the file, at line 2/);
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
