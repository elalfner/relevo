import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { editBody, editIssue } from '../scripts/lib/tracker/edit-body.mjs';
import { filesBackend } from '../scripts/lib/tracker/files.mjs';

// A fake GitHub tracker that records what it was asked to write.
function fakeTracker(labels, { state = 'OPEN', body = 'old', title = 'Old title' } = {}) {
  const calls = [];
  return {
    calls,
    issueGet: () => ({ state, labels: labels.map((name) => ({ name })), body, title }),
    issueEditBody: (n, b) => calls.push(['edit', n, b]),
    issueEdit: (n, c) => calls.push(['edit-both', n, c]),
    stateSet: (n, change) => calls.push(['state', n, change]),
  };
}
const run = (labels, extra = {}, issue = {}) => {
  const tracker = fakeTracker(labels, issue);
  const result = editBody({ tracker, number: 5, body: 'new', ...extra });
  return { result, calls: tracker.calls };
};

test('Scenario: An editable issue - written as before', () => {
  [[], ['relevo:needs-spec'], ['relevo:needs-spec', 'relevo:urgent']].forEach((labels) => {
    const { result, calls } = run(labels);
    assert.equal(result.outcome, 'edited');
    assert.deepEqual(calls, [['edit', 5, 'new']]);
  });
});

test('Scenario: A ready issue without the option - nothing changes and the person must be asked', () => {
  const { result, calls } = run(['relevo:ready']);
  assert.equal(result.ok, false);
  assert.deepEqual(calls, []);
  assert.match(result.message, /is approved \(relevo:ready\)/);
  assert.match(result.message, /editing it withdraws the approval/);
  assert.match(result.message, /Ask the person first/);
  assert.match(result.message, /--withdraw-approval/);
});

test('Scenario: A ready issue with the option - ready is removed before the text is written', () => {
  const { result, calls } = run(['relevo:ready'], { withdraw: true });
  assert.equal(result.outcome, 'withdrawn');
  assert.deepEqual(calls, [['state', 5, { remove: ['relevo:ready'] }], ['edit', 5, 'new']]);
  assert.match(result.message, /approval was withdrawn/);
  assert.match(result.message, /approved again with ready/);
});

test('the label of relevo.yml is the one removed', () => {
  const { calls } = run(['listo'], { withdraw: true, labels: { ready: 'listo' } });
  assert.deepEqual(calls[0], ['state', 5, { remove: ['listo'] }]);
});

test('Scenario: Any other refusal - nothing changes and the label and the reason are named, with or without the option', () => {
  [['relevo:queued'], ['relevo:blocked'], ['relevo:ready', 'relevo:go'], ['relevo:building'], ['relevo:built'], ['relevo:pr-open'], ['relevo:build-failed']].forEach((labels) => {
    [false, true].forEach((withdraw) => {
      const { result, calls } = run(labels, { withdraw });
      assert.equal(result.ok, false, `${labels} ${withdraw}`);
      assert.deepEqual(calls, []);
      assert.ok(labels.some((l) => result.message.includes(l)), `${result.message} names the label`);
      assert.match(result.message, /Nothing was changed/);
    });
  });
  const closed = run([], { withdraw: true }, { state: 'CLOSED' });
  assert.equal(closed.result.ok, false);
  assert.match(closed.result.message, /closed/);
});

test('Scenario: The same text - nothing is written and no label is removed, with or without the option', () => {
  [false, true].forEach((withdraw) => {
    const tracker = fakeTracker(['relevo:ready'], { body: 'same\r\n\n' });
    const result = editBody({ tracker, number: 5, body: 'same', withdraw });
    assert.equal(result.outcome, 'unchanged');
    assert.equal(result.ok, true);
    assert.deepEqual(tracker.calls, []);
  });
});

test('a failure of the tracker is not hidden', () => {
  const tracker = fakeTracker(['relevo:ready']);
  tracker.issueEditBody = () => { throw new Error('HTTP 500'); };
  assert.throws(() => editBody({ tracker, number: 5, body: 'new', withdraw: true }), /HTTP 500/);
});

// The CLI in a files project: no remote, no gh.
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'relevo-edit-body-')));
const bin = join(scratch, 'bin');
mkdirSync(bin);
symlinkSync(process.execPath, join(bin, 'node'));
writeFileSync(join(bin, 'gh'), '#!/bin/sh\nexit 1\n');
chmodSync(join(bin, 'gh'), 0o755);
const env = { ...process.env, PATH: `${bin}:/usr/bin:/bin`, HOME: scratch, GITHUB_REPOSITORY: '', GH_TOKEN: '', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const dir = join(scratch, 'project');
mkdirSync(dir);
execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, env });
writeFileSync(join(scratch, 'answers.json'), JSON.stringify({ platforms: { web: { stack: 'vue', path: '.', targets: ['web'] } }, cost: 5, language: 'en' }));
assert.equal(spawnSync('node', [new URL('../scripts/init-local.mjs', import.meta.url).pathname, 'apply', '--answers', join(scratch, 'answers.json')], { cwd: dir, encoding: 'utf8', env }).status, 0);
const tracker = (...args) => spawnSync('node', [new URL('../scripts/tracker.mjs', import.meta.url).pathname, ...args], { cwd: dir, encoding: 'utf8', env });
const fileOf = (n) => readFileSync(join(dir, `.relevo/issues/${n}.md`), 'utf8');
const labelsOf = (n) => JSON.parse(tracker('issue-get', String(n), '--fields', 'labels').stdout).labels.map((l) => l.name);

test('Scenario: Editing an approved issue of a files project - refused, then withdrawn with the option, and the stored hash is cleared', () => {
  writeFileSync(join(scratch, 'one.md'), 'first text\n');
  writeFileSync(join(scratch, 'two.md'), 'second text\n');
  assert.equal(tracker('issue-create', '--title', 'T', '--body-file', join(scratch, 'one.md')).status, 0);
  assert.equal(tracker('state-set', '1', '--add', 'relevo:ready').status, 0);

  const refused = tracker('issue-edit-body', '1', '--body-file', join(scratch, 'two.md'));
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /approved .*withdraws the approval/);
  assert.match(fileOf(1), /first text/);
  assert.deepEqual(labelsOf(1), ['relevo:ready']);

  const done = tracker('issue-edit-body', '1', '--body-file', join(scratch, 'two.md'), '--withdraw-approval');
  assert.equal(done.status, 0, done.stderr);
  assert.match(done.stdout, /approval was withdrawn/);
  assert.match(fileOf(1), /second text/);
  assert.deepEqual(labelsOf(1), []);

  // Approving again takes the hash of the new text.
  assert.equal(tracker('state-set', '1', '--add', 'relevo:ready').status, 0);
  const same = tracker('issue-edit-body', '1', '--body-file', join(scratch, 'two.md'), '--withdraw-approval');
  assert.equal(same.status, 0);
  assert.deepEqual(labelsOf(1), ['relevo:ready'], 'the same text withdraws nothing');
});

test('the files backend is not changed: the guard is the tracker verb that skills call', () => {
  const t = filesBackend({ repoRoot: dir });
  assert.equal(typeof t.issueEditBody, 'function');
});

const runIssue = (labels, input, issue = {}) => {
  const tracker = fakeTracker(labels, issue);
  const result = editIssue({ tracker, number: 5, ...input });
  return { result, calls: tracker.calls };
};

test('Scenario: Only the title - the text is not sent', () => {
  const { result, calls } = runIssue([], { title: 'New title' });
  assert.equal(result.titleChanged, true);
  assert.deepEqual(calls, [['edit-both', 5, { title: 'New title' }]]);
});

test('Scenario: Title and text - one write', () => {
  const { calls } = runIssue(['relevo:needs-spec'], { title: 'New title', body: 'new' });
  assert.deepEqual(calls, [['edit-both', 5, { title: 'New title', body: 'new' }]]);
});

test('Scenario: Same title - no title change; the text alone goes through the body edit', () => {
  const same = runIssue([], { title: ' Old title ' });
  assert.equal(same.result.outcome, 'unchanged');
  assert.deepEqual(same.calls, []);
  const bodyOnly = runIssue([], { title: 'Old title', body: 'new' });
  assert.deepEqual(bodyOnly.calls, [['edit', 5, 'new']]);
});

test('Scenario: Approved issue - refused without the option, one withdrawal with it for title and text', () => {
  const refused = runIssue(['relevo:ready'], { title: 'New title', body: 'new' });
  assert.equal(refused.result.ok, false);
  assert.deepEqual(refused.calls, []);
  const done = runIssue(['relevo:ready'], { title: 'New title', body: 'new', withdraw: true });
  assert.equal(done.result.outcome, 'withdrawn');
  assert.deepEqual(done.calls, [['state', 5, { remove: ['relevo:ready'] }], ['edit-both', 5, { title: 'New title', body: 'new' }]]);
});

test('Scenario: A state that does not allow the edit - neither title nor text changes and the label is named', () => {
  ['relevo:building', 'relevo:built', 'relevo:pr-open', 'relevo:go'].forEach((label) => {
    const { result, calls } = runIssue(label === 'relevo:go' ? ['relevo:ready', label] : [label], { title: 'New title', body: 'new', withdraw: true });
    assert.equal(result.ok, false);
    assert.deepEqual(calls, []);
    assert.match(result.message, new RegExp(label));
  });
});

test('Scenario: Issue with a branch - the text is written, the title is kept and the reason is given', () => {
  const { result, calls } = runIssue([], { title: 'New title', body: 'new', hasBranch: () => true });
  assert.equal(result.ok, true);
  assert.equal(result.titleChanged, false);
  assert.deepEqual(calls, [['edit', 5, 'new']]);
  assert.match(result.message, /two branches/);
  const onlyTitle = runIssue([], { title: 'New title', hasBranch: () => true });
  assert.equal(onlyTitle.result.ok, false);
  assert.deepEqual(onlyTitle.calls, []);
});

test('Scenario: Branch cannot be read - the title is kept, the text is written, and no approval is withdrawn for a title alone', () => {
  const hasBranch = () => { throw new Error('network down'); };
  const both = runIssue([], { title: 'New title', body: 'new', hasBranch });
  assert.deepEqual(both.calls, [['edit', 5, 'new']]);
  assert.match(both.result.message, /could not be read.*network down/);
  const onlyTitle = runIssue(['relevo:ready'], { title: 'New title', withdraw: true, hasBranch });
  assert.equal(onlyTitle.result.ok, false);
  assert.deepEqual(onlyTitle.calls, [], 'ready stays when nothing is written');
});

test('issue-edit in a files project: title only, text kept, branch keeps the title, approved issue needs the option', () => {
  writeFileSync(join(scratch, 'a.md'), 'body of three\n');
  assert.equal(tracker('issue-create', '--title', 'Three', '--body-file', join(scratch, 'a.md')).status, 0);
  const n = JSON.parse(tracker('issue-list', '--fields', 'number,title').stdout).find((i) => i.title === 'Three').number;
  const done = tracker('issue-edit', String(n), '--title', 'Three renamed');
  assert.equal(done.status, 0, done.stderr);
  assert.match(done.stdout, /title was written/);
  assert.match(fileOf(n), /^# Three renamed\n\nbody of three\n$/);

  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x'], { cwd: dir, env });
  execFileSync('git', ['branch', `feature/${n}-three-renamed`], { cwd: dir, env });
  const kept = tracker('issue-edit', String(n), '--title', 'Another');
  assert.equal(kept.status, 1);
  assert.match(kept.stderr, /two branches/);
  assert.match(fileOf(n), /^# Three renamed/);

  assert.equal(tracker('issue-edit', String(n)).status, 2);
});
