import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApprovalRecord, matchApprovedText, readApprovalRecord, recordApproval } from '../scripts/lib/approval-record.mjs';
import { issueHash } from '../scripts/lib/issue-hash.mjs';

const READY_AT = '2026-12-01T10:00:00Z';
const payload = (issue = {}, extra = {}) => ({
  action: 'labeled', label: { name: 'relevo:ready' },
  issue: { number: 7, title: 'Title', body: 'Body\r\nsecond line', updated_at: READY_AT, ...issue },
  ...extra,
});
const bot = (body, extra = {}) => ({ user: { login: 'github-actions[bot]', type: 'Bot' }, body, created_at: '2026-12-01T10:00:30Z', updated_at: '2026-12-01T10:00:30Z', ...extra });
const recorded = (issue, extra) => bot(buildApprovalRecord({ payload: payload(issue) }).body, extra);
const match = (comments, text = {}) => matchApprovedText({ comments, title: 'Title', body: 'Body\nsecond line', readyAt: READY_AT, ...text });

test('Scenario: Ready is applied - a comment on the issue records the fingerprint of the approved title and body', () => {
  const calls = [];
  const result = recordApproval({ gh: (args) => { calls.push(args); return '{}'; }, repo: 'o/r', payload: payload() });
  const hash = issueHash({ title: 'Title', body: 'Body\nsecond line' });
  assert.deepEqual(result, { action: 'recorded', issue: 7, hash, at: READY_AT });
  assert.equal(calls.length, 1, 'nothing is read: the text comes from the event');
  assert.deepEqual(calls[0].slice(0, 4), ['api', '-X', 'POST', 'repos/o/r/issues/7/comments']);
  const body = calls[0].at(-1).replace(/^body=/, '');
  assert.match(body, new RegExp(`fingerprint ${hash.slice(0, 8)}`));
  assert.deepEqual(readApprovalRecord({ comments: [bot(body)], readyAt: READY_AT }), { hash, at: READY_AT });
  assert.equal(match([bot(body)]), 'match');
});

test('Scenario: The text is edited before the record is written - the record is of the text of the event and the edit does not match', () => {
  assert.equal(match([recorded()], { body: 'rewritten' }), 'mismatch');
  assert.equal(match([recorded()], { title: 'Renamed' }), 'mismatch');
});

test('Scenario: No record can be made - a comment that cannot be posted fails the run, and with no record the answer is none', () => {
  const gh = () => { throw new Error('boom'); };
  assert.throws(() => recordApproval({ gh, repo: 'o/r', payload: payload() }), /boom/);
  assert.throws(() => recordApproval({ gh, repo: 'o/r', payload: payload({ updated_at: undefined }) }), /when the label was applied/);
  assert.equal(match([]), 'none');
});

test('Scenario: A record of an earlier approval - it counts as no record', () => {
  const earlier = recorded({ updated_at: '2026-11-30T09:00:00Z' });
  assert.equal(match([earlier]), 'none');
  // The record of the latest approval wins, whatever the order in which the jobs finished.
  const latest = recorded({ body: 'new text', updated_at: '2026-12-02T09:00:00Z' });
  assert.equal(match([latest, recorded()], { body: 'new text' }), 'match');
  assert.equal(match([recorded()], { readyAt: null }), 'none', 'an approval with no known moment has no record');
});

test('Scenario: A record that cannot be trusted - another author, an edit or a quoted marker count as no record', () => {
  const { body } = buildApprovalRecord({ payload: payload() });
  const untrusted = [
    bot(body, { user: { login: 'eva', type: 'User' } }),
    bot(body, { user: { login: 'other[bot]', type: 'Bot' } }),
    bot(body, { user: { login: 'github-actions[bot]', type: 'User' } }),
    bot(body, { updated_at: '2026-12-01T11:00:00Z' }),
    bot(body, { created_at: undefined, updated_at: undefined }),
    bot(`What is missing:\n${body}`),
    bot(`${body}\nmore text`),
  ];
  untrusted.forEach((comment) => assert.equal(match([comment]), 'none', JSON.stringify(comment)));
});

test('an event that does not apply ready to an issue records nothing, and ready follows its name in relevo.yml', () => {
  const none = [
    payload({}, { action: 'unlabeled' }),
    payload({}, { label: { name: 'relevo:go' } }),
    payload({ pull_request: {} }),
    payload({ number: undefined }),
    {},
  ];
  none.forEach((p) => assert.equal(recordApproval({ gh: () => assert.fail('no request'), repo: 'o/r', payload: p }).action, 'none'));
  const config = { labels: { ready: 'approved' }, language: 'es' };
  assert.equal(buildApprovalRecord({ payload: payload(), config }).action, 'none');
  const renamed = buildApprovalRecord({ payload: payload({}, { label: { name: 'approved' } }), config });
  assert.match(renamed.body, /huella [0-9a-f]{8}/);
});

test('the script prints none for an event that needs nothing, and exits 1 for an unreadable event and 2 without arguments', () => {
  const dir = mkdtempSync(join(tmpdir(), 'record-'));
  const file = join(dir, 'event.json');
  writeFileSync(file, JSON.stringify(payload({}, { label: { name: 'bug' } })));
  const script = fileURLToPath(new URL('../scripts/record-approval.mjs', import.meta.url));
  const run = (args, env = {}) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
  const config = ['--config', join(dir, 'none.yml')];
  const ok = run(['--repo', 'o/r', '--event', file, ...config]);
  assert.equal(ok.status, 0);
  assert.equal(JSON.parse(ok.stdout).action, 'none');
  assert.equal(run(['--repo', 'o/r', '--event', join(dir, 'missing.json'), ...config]).status, 1);
  assert.equal(run([], { GITHUB_REPOSITORY: '', GITHUB_EVENT_PATH: '' }).status, 2);
});

test('the script records with the ready label and the language of relevo.yml, and exits 1 when the comment cannot be posted', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'record-gh-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const event = join(dir, 'event.json');
  const config = join(dir, 'relevo.yml');
  const sent = join(dir, 'sent.json');
  writeFileSync(event, JSON.stringify(payload({}, { label: { name: 'approved' } })));
  writeFileSync(config, 'limits:\n  run_max_cost: 5\nteam:\n  spec_writer: ana\n  members: [ana]\nlabels:\n  ready: approved\nlanguage: es\n');
  symlinkSync(process.execPath, join(dir, 'node'));
  writeFileSync(join(dir, 'gh'), `#!/usr/bin/env node
if (process.env.FAIL) { process.stderr.write('gh: Forbidden (HTTP 403)\\n'); process.exit(1); }
require('node:fs').writeFileSync(${JSON.stringify(sent)}, JSON.stringify(process.argv.slice(2)));
process.stdout.write('{}');
`);
  chmodSync(join(dir, 'gh'), 0o755);
  const script = fileURLToPath(new URL('../scripts/record-approval.mjs', import.meta.url));
  const run = (extra = {}) => spawnSync(process.execPath, [script, '--repo', 'o/r', '--event', event, '--config', config], {
    encoding: 'utf8', env: { ...process.env, PATH: `${dir}:/usr/bin:/bin`, ...extra },
  });

  const ok = run();
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).action, 'recorded');
  const args = JSON.parse(readFileSync(sent, 'utf8'));
  assert.deepEqual(args.slice(0, 4), ['api', '-X', 'POST', 'repos/o/r/issues/7/comments']);
  const hash = issueHash({ title: 'Title', body: 'Body\nsecond line' });
  assert.match(args.at(-1), new RegExp(`^body=<!-- relevo:approved-text hash=${hash} at=${READY_AT} -->\n.*Relevo registró el título y la descripción aprobados con ready \\(huella ${hash.slice(0, 8)}\\)`));

  const failed = run({ FAIL: '1' });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /could not record the approved text: gh: Forbidden \(HTTP 403\)/);
});
