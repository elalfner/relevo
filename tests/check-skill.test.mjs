import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { planLenses } from '../scripts/lib/lens-plan.mjs';

const root = new URL('../', import.meta.url).pathname;
const read = (p) => readFileSync(`${root}${p}`, 'utf8');
const AGG = `${root}scripts/qa-aggregate.mjs`;

function aggregate(retries) {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-chk-'));
  const plan = planLenses({ interfaceKind: 'mobile', extraRules: 2, bugsMode: 'off', specification: false });
  writeFileSync(join(dir, 'plan.json'), JSON.stringify({ lenses: plan }));
  writeFileSync(join(dir, 'ok.md'), 'QA PASSED\n\nLeft for on-device review: none\n');
  writeFileSync(join(dir, 'ui.md'), 'QA REJECTED\n\n1. Reset text is 3.7:1 on white; the rule asks for 4.5:1.\n   Class: fixable\n');
  const r = spawnSync('node', [AGG, '--plan', join(dir, 'plan.json'), '--attempt', '1', '--retries', String(retries), '--report', `security=${join(dir, 'ok.md')}`, '--report', `code=${join(dir, 'ok.md')}`, '--report', `interface=${join(dir, 'ui.md')}`], { encoding: 'utf8' });
  return { status: r.status, out: JSON.parse(r.stdout) };
}

test('Scenario: A visual defect - with --attempt 1 --retries 1 the interface lens blocks and the result is QA REJECTED', () => {
  const r = aggregate(1);
  assert.equal(r.status, 1);
  assert.equal(r.out.result, 'QA REJECTED');
  assert.deepEqual(r.out.findings.map((f) => f.lens), ['interface']);
});

test('with --retries 0 the same report would only be an advisory note, which is why check does not use it', () => {
  const r = aggregate(0);
  assert.equal(r.out.result, 'QA PASSED');
  assert.equal(r.out.advisory.length, 1);
});

test('the check skill and the QA reference both say to aggregate with --attempt 1 --retries 1 and never to retry', () => {
  const skill = read('skills/check/SKILL.md');
  const ref = read('skills/go/references/qa-run.md');
  assert.match(skill, /--attempt 1 --retries 1/);
  assert.match(ref, /`--attempt 1 --retries 1`/);
  assert.match(ref, /never go on to the retry of step 5, and never launch `relevo:dev`/);
  assert.doesNotMatch(skill, /<qa_retries>` 0/, 'the old value is gone');
});

test('Scenario: Check - a red test carries the notice and nothing is prepared', () => {
  const skill = read('skills/check/SKILL.md');
  assert.match(skill, /local-instance\.mjs notice/);
  assert.match(skill, /Never run `review\.prepare`/);
  assert.doesNotMatch(skill, /local-instance\.mjs (run|approve)/);
});
