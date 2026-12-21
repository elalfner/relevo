// The parsers ported from OpenSpec 2.4.1: the rules of each that the archive tests do not reach.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCodeFenceMask } from '../scripts/lib/spec-engine/code-fence.mjs';
import { detectLineEnding, matchLineEnding } from '../scripts/lib/spec-engine/line-endings.mjs';
import { buildUpdatedSpec } from '../scripts/lib/spec-engine/merge.mjs';
import { extractRequirementsSection, foldRequirementName, normalizeRequirementName, parseDeltaSpec } from '../scripts/lib/spec-engine/requirement-blocks.mjs';
import { findMainSpecStructureIssues } from '../scripts/lib/spec-engine/spec-structure.mjs';

const mask = (text) => buildCodeFenceMask(text.split('\n')).map(Number).join('');

test('a fence closes only with its own marker, at least as long', () => {
  assert.equal(mask('````\n```\n~~~~\n````\nout'), '11110');
  assert.equal(mask('```npm test```\nout'), '00');
  assert.equal(mask('~~~\nnever closed'), '11');
});

test('delta sections are found by name in any case, repeated ones together', () => {
  const plan = parseDeltaSpec('## added requirements ##\n### Requirement: A\n## Added Requirements\n### Requirement: B\n```\n## REMOVED Requirements\n```\n');
  assert.deepEqual(plan.added.map((b) => b.name), ['A', 'B']);
  assert.deepEqual(plan.sectionPresence, { added: true, modified: false, removed: false, renamed: false });
});

test('a commented-out requirement outside the delta sections is not reported', () => {
  assert.deepEqual(parseDeltaSpec('<!--\n### Requirement: Draft\n-->\n').orphanedRequirements, []);
  assert.equal(parseDeltaSpec('### Requirement: Loose\n').orphanedRequirements[0].name, 'Loose');
});

test('a byte order mark and CRLF do not hide a heading', () => {
  assert.equal(parseDeltaSpec('\uFEFF## ADDED Requirements\r\n### Requirement: A\r\n').added[0].name, 'A');
  assert.equal(extractRequirementsSection('## Requirements\r\n### Requirement: A\r\n').bodyBlocks[0].raw, '### Requirement: A');
});

test('a specification keeps its dominant line ending', () => {
  assert.equal(detectLineEnding('a\r\nb\nc\r\n'), '\r\n');
  assert.equal(matchLineEnding('x\ny\n', 'a\r\nb\n'), 'x\r\ny\r\n');
  assert.equal(matchLineEnding('x\ny\n', 'no break'), 'x\ny\n');
});

test('case and spacing fold only for near misses', () => {
  assert.equal(normalizeRequirementName('Log  In ###'), 'Log  In');
  assert.equal(foldRequirementName('Log  In'), 'log in');
});

test('a main specification with delta headers or duplicates cannot be updated', () => {
  const issues = findMainSpecStructureIssues('## Requirements\n### Requirement: A\n### Requirement: A ##\n## ADDED Requirements\n### Requirement: B\n');
  assert.deepEqual(issues.map((i) => i.kind), ['duplicate-requirement', 'delta-header', 'requirement-outside-requirements']);
});

test('text the merge does not carry is named in a warning', () => {
  const { warnings } = buildUpdatedSpec({ id: 'cap', source: 'intro\n## ADDED Requirements\n### Requirement: A\n## Notes\nlater\n' }, 'c');
  assert.equal(warnings.length, 2);
  assert.match(warnings[1], /section "## Notes"/);
});
