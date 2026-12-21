import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, relative, dirname } from 'node:path';
const repo = '/home/user/.relevo-worktrees/relevo-300';
const snap = (dir) => readdirSync(dir, { withFileTypes: true, recursive: true }).map((e) => { const p = join(e.parentPath ?? e.path, e.name); return `${relative(dir, p)}${e.isFile() ? `=${JSON.stringify(readFileSync(p, 'utf8'))}` : ''}`; }).sort().join('\n');
const req = (n, extra = '') => `### Requirement: ${n}\nThe system SHALL ${n}.\n\n#### Scenario: ${n} works\n- **WHEN** x\n- **THEN** y\n${extra}`;
const main = (...r) => `# cap Specification\n\n## Purpose\n\nA purpose long enough to satisfy the fifty character threshold of it.\n\n## Requirements\n${r.join('\n')}`;
const add = (...r) => `## ADDED Requirements\n\n${r.join('\n')}`;
const mod = (...r) => `## MODIFIED Requirements\n\n${r.join('\n')}`;
const rem = (...n) => `## REMOVED Requirements\n\n${n.map((x) => `### Requirement: ${x}\n`).join('\n')}`;
const ren = (a, b) => `## RENAMED Requirements\n\n- FROM: \`### Requirement: ${a}\`\n- TO: \`### Requirement: ${b}\`\n`;
const S = 'openspec/specs/cap/spec.md', D = 'openspec/changes/c/specs/cap/spec.md', M = 'openspec/changes/c/.openspec.yaml';
const retire = 'schema: spec-driven\ncreated: 2026-01-01\nretire_capabilities: true\n';
const cases = {
  orderOk: { [S]: main(req('A'), req('B'), req('C')), [D]: [add(req('N')), mod(req('Z', '- **AND** more\n').replace(/Z works/, 'A works')), rem('B'), ren('A', 'Z')].join('\n') },
  metaUnknownSchema: { [M]: 'schema: nope\n', [D]: add(req('A')) },
  metaBadYaml: { [M]: '::: [\n', [D]: add(req('A')) },
  metaBadYamlRetire: { [S]: main(req('A')), [M]: 'retire_capabilities: true\n:: [\n', [D]: rem('A') },
  metaNoSchemaRetire: { [S]: main(req('A')), [M]: 'retire_capabilities: true\n', [D]: rem('A') },
  metaPreset: { [M]: 'schema: spec-driven\npreset: nope\n', [D]: add(req('A')) },
  configPreset: { 'openspec/config.yaml': 'schema: spec-driven\n', [D]: add(req('A')) },
  retireOneOfTwo: { [S]: main(req('A')), 'openspec/specs/other/spec.md': main(req('A')), [D]: rem('A'), [M]: retire },
  retireWithSibling: { [S]: main(req('A')), 'openspec/specs/cap/notes.md': 'n', [D]: rem('A'), [M]: retire },
  frontmatter: { [S]: main(req('A')), [D]: '---\nowner: me\n---\n' + add(req('B')) },
  preamble: { [S]: main('preamble text\n', req('A'), '\n\n\n## After\n\nstuff\n'), [D]: add(req('B')) },
  noReqSection: { [S]: '# cap\n\n## Purpose\n\nA purpose long enough to satisfy the fifty character threshold of it.\n', [D]: add(req('B')) },
  duplicateDelta: { [D]: add(req('A'), req('A')) },
  emptySpecsDir: { 'openspec/changes/c/specs/.keep': '', 'openspec/changes/c/proposal.md': 'x' },
  order: { [S]: main(req('A'), req('B'), req('C')), [D]: [ren('A', 'Z'), rem('B'), mod(req('Z', '- **AND** more\n')), add(req('N'))].join('\n') },
  clashModify: { [S]: main(req('A')), [D]: mod(req('Nope')) },
  clashAdd: { [S]: main(req('A')), [D]: add(req('A', '- **AND** other\n')) },
  removeAbsent: { [S]: main(req('A')), [D]: rem('Nope') + '\n' + add(req('B')) },
  synced: { [S]: main(req('A')), [D]: add(req('A')) },
  newCap: { [D]: add(req('A')) },
  newCapPurpose: { [D]: `## Purpose\n\nShort purpose.\n\n${add(req('A'))}` },
  newCapCommentPurpose: { [D]: `## Purpose\n\n<!-- todo -->\n\n${add(req('A'))}` },
  newCapModify: { [D]: mod(req('A')) },
  newCapRemove: { [D]: rem('A') },
  crlf: { [S]: main(req('A')).replace(/\n/g, '\r\n'), [D]: add(req('B')).replace(/\n/g, '\r\n') },
  bom: { [S]: '\uFEFF' + main(req('A')), [D]: '\uFEFF' + add(req('B')) },
  fence: { [S]: main(req('A', '\n```md\n### Requirement: B\n\n\n\n## Other\n```\n')), [D]: add(req('B')) },
  comment: { [S]: main(req('A')), [D]: `<!--\n### Requirement: Hidden\n-->\n${add(req('B'))}` },
  commentInSection: { [S]: main(req('A')), [D]: add('<!--\n### Requirement: H\nThe system SHALL h.\n-->\n', req('B')) },
  caseAdd: { [S]: main(req('Log In')), [D]: add(req('log   in')) },
  caseRemove: { [S]: main(req('Log In')), [D]: rem('log in') },
  caseRename: { [S]: main(req('Log In')), [D]: ren('Log In', 'log in') },
  spacingHeading: { [S]: main(req('A')), [D]: mod(req('A', '- **AND** z\n').replace('### Requirement: A', '###Requirement:   A   ###')) },
  retireAll: { [S]: main(req('A')), [D]: rem('A'), [M]: retire },
  retireNoMarker: { [S]: main(req('A')), [D]: rem('A') },
  retireNote: { [S]: main(req('A'), '\n## Notes\n\nkeep me\n'), [D]: rem('A'), [M]: retire },
  retireAbsentCap: { [D]: rem('A'), [M]: retire },
  noScenario: { [S]: main(req('A')), [D]: add('### Requirement: B\nThe system SHALL b.\n') },
  noOps: { [D]: 'just text\n' },
  noOpsEmptySection: { [D]: '## ADDED Requirements\n' },
  noDeltas: { 'openspec/changes/c/proposal.md': 'x' },
  skipSpecs: { [M]: 'schema: spec-driven\nskip_specs: true\n', 'openspec/changes/c/proposal.md': 'x' },
  skipSpecsBad: { [M]: 'skip_specs: true\n', 'openspec/changes/c/proposal.md': 'x' },
  orphanRequirements: { [S]: main(req('A')), [D]: `## DEPRECATED Requirements\n\n${req('Q')}\n${add(req('B'))}` },
  unpaired: { [S]: main(req('A')), [D]: '## RENAMED Requirements\n\n- FROM: `### Requirement: A`\n' },
  rootSpec: { 'openspec/changes/c/specs/spec.md': add(req('B')) },
  unread: { 'openspec/changes/c/specs/cap.md': add(req('B')) },
  badMain: { [S]: '# cap\n\n## Requirements\n' + req('A'), [D]: add(req('B')) },
  scenarioLoss: { [S]: main(req('A', '\n#### Scenario: second\n- **WHEN** a\n- **THEN** b\n')), [D]: mod(req('A')) },
  nestedCap: { 'openspec/changes/c/specs/area/cap/spec.md': add(req('A')) },
  dated: { 'openspec/changes/2026-01-01-c/proposal.md': 'x', 'openspec/changes/2026-01-01-c/specs/cap/spec.md': add(req('A')) },
  wrapper: { 'openspec/changes/c/inner/proposal.md': 'x' },
  secondBad: { [D]: add(req('A')), 'openspec/changes/c/specs/zz/spec.md': mod(req('A')) },
  exists: { [D]: add(req('A')), [`openspec/changes/archive/${new Date().toISOString().slice(0, 10)}-c/x`]: 'x' },
  metaComment: { [M]: 'schema: spec-driven # c\ncreated: 2026-01-01\nskip_specs: true\naffected_areas:\n  - a\ngoal: "x: y"\n', 'openspec/changes/c/proposal.md': 'x' }
};
const only = process.argv[2];
for (const [label, files] of Object.entries(cases)) {
  if (only && label !== only) continue;
  const [a, b] = [0, 1].map(() => { const d = mkdtempSync(join(tmpdir(), 'edge-')); mkdirSync(join(d, 'openspec/changes/archive'), { recursive: true }); for (const [p, t] of Object.entries(files)) { mkdirSync(dirname(join(d, p)), { recursive: true }); writeFileSync(join(d, p), t); } return d; });
  const name = label === 'dated' ? '2026-01-01-c' : 'c';
  const r1 = spawnSync('openspec', ['archive', name, '-y'], { cwd: a, env: { ...process.env, OPENSPEC_TELEMETRY: '0' }, encoding: 'utf8' });
  const r2 = spawnSync(process.execPath, [join(repo, 'scripts/spec.mjs'), 'archive', name, '-y'], { cwd: b, encoding: 'utf8' });
  const x = snap(join(a, 'openspec')), y = snap(join(b, 'openspec'));
  console.log(label, x === y ? 'same' : 'DIFF', r2.status);
  if (x !== y || only) console.log(x, '\n---\n', y, '\n', r1.stdout, r1.stderr, r2.stdout, r2.stderr);
  for (const d of [a, b]) rmSync(d, { recursive: true });
}
