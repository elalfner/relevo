import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withdrawOnEdit } from '../scripts/lib/withdraw-on-edit.mjs';

const payload = (labels, changes = { body: { from: 'old' } }) => ({
  action: 'edited', issue: { number: 7, title: 't', body: 'new', labels: labels.map((name) => ({ name })) }, changes, sender: { login: 'eva' },
});
const TIMELINE = [{ event: 'labeled', label: { name: 'relevo:ready' }, actor: { login: 'ana' }, created_at: '2026-12-01T10:00:00Z' }];

// A fake gh: `live` are the labels of the issue now, `fail(call)` throws for the calls it names.
function fake({ live, timeline = TIMELINE, fail = () => false }) {
  const calls = [];
  const gh = (args) => {
    calls.push(args);
    if (fail(args)) throw Object.assign(new Error('boom'), { stderr: 'HTTP 500' });
    const path = args.find((a) => a.startsWith('repos/')) ?? '';
    if (args.includes('--slurp')) return JSON.stringify([timeline]);
    if (/\/issues\/7$/.test(path)) return JSON.stringify({ labels: live.map((name) => ({ name })) });
    return '{}';
  };
  return { gh, calls };
}
const writes = (calls) => calls.filter((a) => a.includes('-X'));

test('Scenario: An approved issue is edited - the labels leave and the comment names the editor and the approver', () => {
  const { gh, calls } = fake({ live: ['relevo:ready', 'relevo:go', 'relevo:urgent'] });
  const r = withdrawOnEdit({ gh, repo: 'o/r', payload: payload(['relevo:ready', 'relevo:go', 'relevo:urgent']) });
  assert.equal(r.action, 'withdrawn');
  assert.deepEqual(r.removed.sort(), ['relevo:go', 'relevo:ready']);
  const w = writes(calls);
  assert.deepEqual(w.slice(0, 2).map((a) => a[3]).sort(), ['repos/o/r/issues/7/labels/relevo%3Ago', 'repos/o/r/issues/7/labels/relevo%3Aready']);
  const comment = w.at(-1);
  assert.equal(comment[3], 'repos/o/r/issues/7/comments');
  assert.match(comment.at(-1), /^body=The body of #7 was edited by @eva after @ana approved it/);
  assert.equal(calls.some((a) => a.includes('graphql')), false, 'no GraphQL request');
});

test('Scenario: The text is saved unchanged - no request is made', () => {
  const { gh, calls } = fake({ live: ['relevo:ready'] });
  assert.equal(withdrawOnEdit({ gh, repo: 'o/r', payload: payload(['relevo:ready'], { body: { from: 'new' } }) }).action, 'none');
  assert.equal(calls.length, 0);
});

test('Scenario: An issue that is not approved or is already claimed - nothing is read or written', () => {
  [[], ['relevo:needs-spec'], ['relevo:building'], ['relevo:ready', 'relevo:built']].forEach((labels) => {
    const { gh, calls } = fake({ live: labels });
    assert.equal(withdrawOnEdit({ gh, repo: 'o/r', payload: payload(labels) }).action, 'none');
    assert.equal(calls.length, 0, labels.join());
  });
});

test('a run that came first already withdrew the approval: the live labels end it', () => {
  const { gh, calls } = fake({ live: [] });
  assert.equal(withdrawOnEdit({ gh, repo: 'o/r', payload: payload(['relevo:ready']) }).action, 'none');
  assert.equal(writes(calls).length, 0);
});

test('Scenario: The cloud is paused - nothing in the withdrawal reads the variable', () => {
  const { gh } = fake({ live: ['relevo:queued', 'relevo:go'] });
  const before = process.env.RELEVO_CLOUD_GO;
  process.env.RELEVO_CLOUD_GO = 'off';
  try {
    assert.equal(withdrawOnEdit({ gh, repo: 'o/r', payload: payload(['relevo:queued', 'relevo:go']) }).action, 'withdrawn');
  } finally {
    if (before === undefined) delete process.env.RELEVO_CLOUD_GO; else process.env.RELEVO_CLOUD_GO = before;
  }
});

test('an approver that cannot be read is left out of the comment; the approval is still withdrawn', () => {
  const { gh, calls } = fake({ live: ['relevo:blocked'], fail: (a) => a.includes('--slurp') });
  assert.equal(withdrawOnEdit({ gh, repo: 'o/r', payload: payload(['relevo:blocked']), config: { language: 'es' } }).action, 'withdrawn');
  assert.match(writes(calls).at(-1).at(-1), /^body=La descripción de #7 se editó por @eva después de que se aprobara/);
});

test('Scenario: The workflow fails - a label or a comment that cannot be written fails the run', () => {
  const label = fake({ live: ['relevo:ready'], fail: (a) => a.includes('DELETE') });
  assert.throws(() => withdrawOnEdit({ gh: label.gh, repo: 'o/r', payload: payload(['relevo:ready']) }), /boom/);
  const comment = fake({ live: ['relevo:ready'], fail: (a) => a.includes('POST') });
  assert.throws(() => withdrawOnEdit({ gh: comment.gh, repo: 'o/r', payload: payload(['relevo:ready']) }), /boom/);
  const read = fake({ live: ['relevo:ready'], fail: (a) => /issues\/7$/.test(a.at(-1)) });
  assert.throws(() => withdrawOnEdit({ gh: read.gh, repo: 'o/r', payload: payload(['relevo:ready']) }), /boom/);
});

test('a label that is already gone is not a failure', () => {
  const gone = fake({ live: ['relevo:ready'], fail: () => false });
  const gh = (args) => { if (args.includes('DELETE')) throw Object.assign(new Error('x'), { stderr: 'HTTP 404: Label does not exist' }); return gone.gh(args); };
  assert.equal(withdrawOnEdit({ gh, repo: 'o/r', payload: payload(['relevo:ready']) }).action, 'withdrawn');
});

test('an event with no editor fails instead of mentioning nobody', () => {
  const { gh } = fake({ live: ['relevo:ready'] });
  const p = payload(['relevo:ready']);
  delete p.sender;
  assert.throws(() => withdrawOnEdit({ gh, repo: 'o/r', payload: p }), /who edited/);
  p.sender = { login: 'bad login @x' };
  assert.throws(() => withdrawOnEdit({ gh, repo: 'o/r', payload: p }), /who edited/);
});

test('the script exits 0 and prints none for an event that needs nothing, and 2 without arguments', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wd-'));
  const file = join(dir, 'event.json');
  writeFileSync(file, JSON.stringify(payload([])));
  const script = new URL('../scripts/withdraw-on-edit.mjs', import.meta.url).pathname;
  const ok = spawnSync('node', [script, '--repo', 'o/r', '--event', file, '--config', join(dir, 'none.yml')], { encoding: 'utf8' });
  assert.equal(ok.status, 0);
  assert.equal(JSON.parse(ok.stdout).action, 'none');
  assert.equal(spawnSync('node', [script], { encoding: 'utf8', env: { ...process.env, GITHUB_REPOSITORY: '', GITHUB_EVENT_PATH: '' } }).status, 2);
});
