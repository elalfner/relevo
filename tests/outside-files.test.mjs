import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { outsideFiles, outsideText } from '../scripts/lib/outside-files.mjs';
import { checkIssueDraft, SCENARIOS_WARN } from '../scripts/lib/issue-check.mjs';

const wrap = (inner, extra = '') => `## Summary\nA summary.\n\n## Scenarios\n${inner}\n\n## Edge cases\n- none: nothing\n${extra}`;
const find = (inner, opts = {}, extra = '') => outsideFiles({ body: wrap(inner, extra), within: 'api', ...opts });
const platforms = { api: { path: 'api' }, web: { path: 'web' } };

test('Scenario: A file outside the folder - names the file, the line and the Allow-paths: line to propose', () => {
  const [o] = find('- **WHEN** the build runs\n- **THEN** it changes web/src/app.ts');
  assert.deepEqual([o.path, o.folder, o.section], ['web/src/app.ts', 'api', 'Scenarios']);
  assert.match(outsideText(o), /Allow-paths: web\/src\/app\.ts/);
});

test('Scenario: The line covers it, and a file inside the folder, say nothing', () => {
  assert.deepEqual(find('- **THEN** it changes web/src/app.ts', { allow: ['web/src/**'] }, '\nAllow-paths: web/src/**\n'), []);
  assert.deepEqual(find('- **THEN** it changes api/src/app.ts'), []);
});

test('Scenario: The platform is the root - nothing is outside', () => {
  assert.deepEqual(find('- **THEN** it changes web/src/app.ts', { within: '.' }), []);
  assert.deepEqual(find('- **THEN** it changes web/src/app.ts', { within: null }), []);
});

test('Scenario: Documentation and the specification are not outside', () => {
  assert.deepEqual(find('- **THEN** it updates GLOSSARY.md\n- **THEN** it adds docs/adr/0001-x.md\n- **THEN** it edits openspec/changes/x/design.md'), []);
});

test('pointer sections, fences, negations and a protected path are not read here', () => {
  assert.deepEqual(find('- **THEN** ok', {}, '\n## Out of scope\n- it changes web/a.ts\n'), []);
  assert.deepEqual(find('- **THEN** it does not change web/a.ts'), []);
  assert.deepEqual(find('- **THEN** it updates CLAUDE.md', { rulesFile: 'CLAUDE.md' }), []);
});

test('the check warns about the outside file and never fails because of it', () => {
  const body = wrap('- **WHEN** x\n- **THEN** it changes web/src/app.ts', '\nPlatform: api\n');
  const r = checkIssueDraft({ title: 'x', body, platforms });
  assert.equal(r.ok, true);
  assert.match(r.warnings.join('\n'), /outside the folder of the platform \(api\)/);
  assert.doesNotMatch(checkIssueDraft({ title: 'x', body: `${body}Allow-paths: web/src/**\n`, platforms }).warnings.join('\n'), /outside the folder/);
  assert.doesNotMatch(checkIssueDraft({ title: 'x', body }).warnings.join('\n'), /outside the folder/);
});

const draft = (n, edges = 1) => `## Summary\nS.\n\n## Scenarios\n${Array.from({ length: n }, (_, i) => `- **WHEN** case ${i}\n- **THEN** result ${i}`).join('\n\n')}\n\n## Edge cases\n${Array.from({ length: edges }, (_, i) => `- edge ${i}: nothing`).join('\n')}\n`;

test('Scenario: More than 10 scenarios - the warning says how many and does not fail', () => {
  const r = checkIssueDraft({ title: 'x', body: draft(12) });
  assert.equal(r.ok, true);
  assert.match(r.warnings.join('\n'), /has 12 scenarios/);
});

test('Scenario: Exactly 10 scenarios, and edge cases do not count - no size warning', () => {
  assert.equal(SCENARIOS_WARN, 10);
  assert.doesNotMatch(checkIssueDraft({ title: 'x', body: draft(10) }).warnings.join('\n'), /scenarios, over/);
  assert.doesNotMatch(checkIssueDraft({ title: 'x', body: draft(10, 6) }).warnings.join('\n'), /scenarios, over/);
  assert.match(checkIssueDraft({ title: 'x', body: draft(11) }).warnings.join('\n'), /has 11 scenarios/);
});

test('check-issue.mjs --platform-paths gives the folders; none or a root path gives no warning', () => {
  const dir = mkdtempSync(join(tmpdir(), 'oc-'));
  const file = join(dir, 'b.md');
  writeFileSync(file, wrap('- **WHEN** x\n- **THEN** it changes web/src/app.ts', '\nPlatform: api\n'));
  const run = (...extra) => spawnSync('node', ['scripts/check-issue.mjs', '--title', 'x', '--body-file', file, '--repo-root', dir, '--platforms', 'api,web', ...extra], { encoding: 'utf8' });
  assert.match(run('--platform-paths', 'api=api,web=web').stderr, /outside the folder of the platform \(api\)/);
  assert.doesNotMatch(run().stderr, /outside the folder/);
  assert.doesNotMatch(run('--platform-paths', 'api=.,web=web').stderr, /outside the folder/);
});
