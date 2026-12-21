// The contract of the spec engine: on the same openspec/ folder, `spec.mjs archive <change> -y` and `openspec archive
// <change> -y` of OpenSpec 2.4.1 leave the same bytes, or both refuse the change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const REFERENCE = '2.4.1';
const CLI = fileURLToPath(new URL('../scripts/spec.mjs', import.meta.url));
const REPOSITORY = fileURLToPath(new URL('../openspec', import.meta.url));

const found = spawnSync('openspec', ['--version'], { encoding: 'utf8' }).stdout?.trim();
const skip = found === REFERENCE ? false : `the contract test needs OpenSpec ${REFERENCE}; openspec --version gives ${found || 'nothing (it is not installed)'}`;

// Both tools name the archive after the local date: a zone where it is about noon keeps a run off midnight.
const offset = new Date().getUTCHours() - 12;
const TZ = `Etc/GMT${offset < 0 ? offset : `+${offset}`}`;
const TODAY = new Date(Date.now() - offset * 3_600_000).toISOString().slice(0, 10);

/** Two empty projects with the same files, one for each tool, removed when the test ends. */
function pair(t, files = {}) {
  const base = mkdtempSync(join(tmpdir(), 'spec-contract-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const roots = ['reference', 'engine'].map((side) => join(base, side));
  for (const root of roots) {
    mkdirSync(join(root, 'openspec/changes/archive'), { recursive: true });
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
  }
  // No settings or schemas of the person who runs the tests.
  const env = { ...process.env, TZ, OPENSPEC_TELEMETRY: '0', XDG_CONFIG_HOME: join(base, 'config'), XDG_DATA_HOME: join(base, 'data') };
  return { roots, env };
}

/** Every folder and file under openspec/, with the bytes of each file. */
function snapshot(root) {
  const base = join(root, 'openspec');
  return readdirSync(base, { withFileTypes: true, recursive: true }).map((entry) => {
    const path = join(entry.parentPath ?? entry.path, entry.name);
    const name = relative(base, path);
    if (entry.isDirectory()) return `${name}/`;
    return `${name}=${entry.isFile() ? readFileSync(path).toString('latin1') : 'not a file'}`;
  }).sort();
}

/** Archives `name` with both tools, compares the two folders and returns what happened. */
function archiveBoth({ roots: [reference, engine], env }, name) {
  const run = (command, args, cwd) => spawnSync(command, [...args, 'archive', name, '-y'], { cwd, env, encoding: 'utf8' });
  const before = snapshot(reference);
  const theirs = run('openspec', [], reference);
  const ours = run(process.execPath, [CLI], engine);
  const said = `\nOpenSpec: ${theirs.stdout}${theirs.stderr}\nengine: ${ours.stdout}${ours.stderr}`;
  assert.deepEqual(snapshot(engine), snapshot(reference), `${name} differs${said}`);
  // OpenSpec does not always exit with an error when it stops; an untouched folder says that it refused.
  const refused = isDeepStrictEqual(snapshot(reference), before);
  assert.ok(ours.status === 0 || ours.status === 1, `${name}: the engine ended with ${ours.status}${said}`);
  assert.equal(ours.status === 1, refused, `${name}: only one of the two refused${said}`);
  return refused ? 'refused' : 'archived';
}

test('Every archived change is replayed', { skip }, (t) => {
  const projects = pair(t, { 'openspec/config.yaml': readFileSync(join(REPOSITORY, 'config.yaml'), 'utf8') });
  const history = join(REPOSITORY, 'changes/archive');
  const dated = readdirSync(history, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  const outcomes = dated.map((folder) => {
    const name = folder.replace(/^\d{4}-\d{2}-\d{2}-/, '');
    for (const root of projects.roots) cpSync(join(history, folder), join(root, 'openspec/changes', name), { recursive: true });
    const outcome = archiveBoth(projects, name);
    // A refused change would be in the way of a later one with the same name.
    for (const root of projects.roots) rmSync(join(root, 'openspec/changes', name), { recursive: true, force: true });
    return outcome;
  });
  assert.ok(outcomes.includes('archived'), 'no archived change went through the merge');
});

const requirement = (name, extra = '') => `### Requirement: ${name}\nThe system SHALL ${name}.\n\n#### Scenario: ${name} works\n- **WHEN** x\n- **THEN** y\n${extra}`;
const main = (...blocks) => `# cap Specification\n\n## Purpose\n\nA purpose long enough to satisfy the fifty character threshold of it.\n\n## Requirements\n${blocks.join('\n')}`;
const added = (...blocks) => `## ADDED Requirements\n\n${blocks.join('\n')}`;
const modified = (...blocks) => `## MODIFIED Requirements\n\n${blocks.join('\n')}`;
const removed = (...names) => `## REMOVED Requirements\n\n${names.map((name) => `### Requirement: ${name}\n`).join('\n')}`;
const renamed = (from, to) => `## RENAMED Requirements\n\n- FROM: \`### Requirement: ${from}\`\n- TO: \`### Requirement: ${to}\`\n`;
const crlf = (text) => text.replace(/\n/g, '\r\n');

const SPEC = 'openspec/specs/cap/spec.md';
const DELTA = 'openspec/changes/c/specs/cap/spec.md';
const METADATA = 'openspec/changes/c/.openspec.yaml';
const PROPOSAL = 'openspec/changes/c/proposal.md';
const CONFIG = 'openspec/config.yaml';
const RETIRE = 'schema: spec-driven\ncreated: 2026-01-01\nretire_capabilities: true\n';
const OWN_SCHEMA = {
  [CONFIG]: 'schema: mine\n',
  'openspec/schemas/mine/schema.yaml': 'name: mine\nversion: 1\ndescription: d\nartifacts:\n  - id: notes\n    generates: notes.md\n    description: d\n    template: notes.md\n    requires: []\n',
  'openspec/schemas/mine/templates/notes.md': 'notes\n'
};

const ARCHIVED = {
  'operations apply in order': { [SPEC]: main(requirement('A'), requirement('B'), requirement('C')), [DELTA]: [added(requirement('N')), modified(requirement('Z', '- **AND** more\n').replace('Z works', 'A works')), removed('B'), renamed('A', 'Z')].join('\n') },
  'a new capability': { [DELTA]: added(requirement('A')) },
  'a new capability with a short purpose': { [DELTA]: `## Purpose\n\nShort purpose.\n\n${added(requirement('A'))}` },
  'a new capability whose purpose is a comment': { [DELTA]: `## Purpose\n\n<!-- todo -->\n\n${added(requirement('A'))}` },
  'a nested capability': { 'openspec/changes/c/specs/area/cap/spec.md': added(requirement('A')) },
  'CRLF line endings': { [SPEC]: crlf(main(requirement('A'))), [DELTA]: crlf(added(requirement('B'))) },
  'byte order marks': { [SPEC]: `\uFEFF${main(requirement('A'))}`, [DELTA]: `\uFEFF${added(requirement('B'))}` },
  'front matter in a delta': { [SPEC]: main(requirement('A')), [DELTA]: `---\nowner: me\n---\n${added(requirement('B'))}` },
  'text around the requirements section': { [SPEC]: main('preamble text\n', requirement('A'), '\n\n\n## After\n\nstuff\n'), [DELTA]: added(requirement('B')) },
  'a main specification without a requirements section': { [SPEC]: '# cap\n\n## Purpose\n\nA purpose long enough to satisfy the fifty character threshold of it.\n', [DELTA]: added(requirement('B')) },
  'a heading inside a fence': { [SPEC]: main(requirement('A', '\n```md\n### Requirement: B\n\n\n\n## Other\n```\n')), [DELTA]: added(requirement('B')) },
  'a heading inside a comment': { [SPEC]: main(requirement('A')), [DELTA]: `<!--\n### Requirement: Hidden\n-->\n${added(requirement('B'))}` },
  'a rename that changes only the case': { [SPEC]: main(requirement('Log In')), [DELTA]: renamed('Log In', 'log in') },
  'a removal of a requirement that is not there': { [SPEC]: main(requirement('A')), [DELTA]: `${removed('Nope')}\n${added(requirement('B'))}` },
  'an addition already in the specification': { [SPEC]: main(requirement('A')), [DELTA]: added(requirement('A')) },
  'every requirement removed': { [SPEC]: main(requirement('A')), [DELTA]: removed('A'), [METADATA]: RETIRE },
  'one of two capabilities retired': { [SPEC]: main(requirement('A')), 'openspec/specs/other/spec.md': main(requirement('A')), [DELTA]: removed('A'), [METADATA]: RETIRE },
  'a retired capability with another file': { [SPEC]: main(requirement('A')), 'openspec/specs/cap/notes.md': 'n', [DELTA]: removed('A'), [METADATA]: RETIRE },
  'a retirement of a capability that is not there': { [DELTA]: removed('A'), [METADATA]: RETIRE },
  'a change without deltas': { [PROPOSAL]: 'x' },
  'skip_specs': { [METADATA]: 'schema: spec-driven # c\ncreated: 2026-01-01\nskip_specs: true\naffected_areas:\n  - a\ngoal: "x: y"\n', [PROPOSAL]: 'x' },
  'an unknown schema in the metadata': { [METADATA]: 'schema: nope\n', [DELTA]: added(requirement('A')) },
  'metadata that is not YAML': { [METADATA]: '::: [\n', [DELTA]: added(requirement('A')) },
  'a preset key that OpenSpec does not read': { [CONFIG]: 'schema: spec-driven\npreset: team\n', [DELTA]: added(requirement('A')) },
  'a project with its own schema': { ...OWN_SCHEMA, [DELTA]: added(requirement('A')) }
};

const REFUSED = {
  'a modification of a requirement that is not there': { [SPEC]: main(requirement('A')), [DELTA]: modified(requirement('Nope')) },
  'an addition of a requirement that exists': { [SPEC]: main(requirement('A')), [DELTA]: added(requirement('A', '- **AND** other\n')) },
  'a modification in a new capability': { [DELTA]: modified(requirement('A')) },
  'only removals in a new capability': { [DELTA]: removed('A') },
  'one of two capabilities with a clash': { [DELTA]: added(requirement('A')), 'openspec/changes/c/specs/zz/spec.md': modified(requirement('A')) },
  'a requirement added twice': { [DELTA]: added(requirement('A'), requirement('A')) },
  'a name that differs in spacing and case, added': { [SPEC]: main(requirement('Log In')), [DELTA]: added(requirement('log   in')) },
  'a name that differs in case, removed': { [SPEC]: main(requirement('Log In')), [DELTA]: removed('log in') },
  'a heading written with other spacing': { [SPEC]: main(requirement('A')), [DELTA]: modified(requirement('A', '- **AND** z\n').replace('### Requirement: A', '###Requirement:   A   ###')) },
  'a comment inside a delta section': { [SPEC]: main(requirement('A')), [DELTA]: added('<!--\n### Requirement: H\nThe system SHALL h.\n-->\n', requirement('B')) },
  'a lost scenario': { [SPEC]: main(requirement('A', '\n#### Scenario: second\n- **WHEN** a\n- **THEN** b\n')), [DELTA]: modified(requirement('A')) },
  'a requirement without a scenario': { [SPEC]: main(requirement('A')), [DELTA]: added('### Requirement: B\nThe system SHALL b.\n') },
  'a requirement under an unknown section': { [SPEC]: main(requirement('A')), [DELTA]: `## DEPRECATED Requirements\n\n${requirement('Q')}\n${added(requirement('B'))}` },
  'a rename without its new name': { [SPEC]: main(requirement('A')), [DELTA]: '## RENAMED Requirements\n\n- FROM: `### Requirement: A`\n' },
  'a delta without operations': { [DELTA]: 'just text\n' },
  'a delta section without entries': { [DELTA]: '## ADDED Requirements\n' },
  'a delta at the root of specs/': { 'openspec/changes/c/specs/spec.md': added(requirement('B')) },
  'a delta outside a spec.md': { 'openspec/changes/c/specs/cap.md': added(requirement('B')) },
  'a main specification without a purpose': { [SPEC]: `# cap\n\n## Requirements\n${requirement('A')}`, [DELTA]: added(requirement('B')) },
  'every requirement removed without the marker': { [SPEC]: main(requirement('A')), [DELTA]: removed('A') },
  'a retirement that would lose a section': { [SPEC]: main(requirement('A'), '\n## Notes\n\nkeep me\n'), [DELTA]: removed('A'), [METADATA]: RETIRE },
  'a retirement in metadata that is not YAML': { [SPEC]: main(requirement('A')), [METADATA]: 'retire_capabilities: true\n:: [\n', [DELTA]: removed('A') },
  'a retirement in metadata without a schema': { [SPEC]: main(requirement('A')), [METADATA]: 'retire_capabilities: true\n', [DELTA]: removed('A') },
  'skip_specs without a schema': { [METADATA]: 'skip_specs: true\n', [PROPOSAL]: 'x' },
  'a preset that is not linked': { [METADATA]: 'schema: spec-driven\npreset: nope\n', [DELTA]: added(requirement('A')) },
  'a folder that wraps changes': { 'openspec/changes/c/inner/proposal.md': 'x' },
  'a folder that wraps changes of the own schema of the project': { ...OWN_SCHEMA, 'openspec/changes/c/inner/notes.md': 'x' },
  'an archive that is already there': { [DELTA]: added(requirement('A')), [`openspec/changes/archive/${TODAY}-c/proposal.md`]: 'x' },
  'a change that does not exist': { [SPEC]: main(requirement('A')) }
};

for (const [expected, fixtures] of [['archived', ARCHIVED], ['refused', REFUSED]]) {
  for (const [label, files] of Object.entries(fixtures)) {
    test(`Same result as OpenSpec, ${expected}: ${label}`, { skip }, (t) => {
      assert.equal(archiveBoth(pair(t, files), 'c'), expected);
    });
  }
}
