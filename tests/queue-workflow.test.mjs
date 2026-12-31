import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const queue = readFileSync(new URL('../templates/workflows/relevo-queue.yml', import.meta.url), 'utf8');
// The text of one job: from its name to the next job or the end.
const job = (name) => {
  const m = new RegExp(`^  ${name}:\\n([\\s\\S]*?)(?=^  [a-z-]+:\\n|(?![\\s\\S]))`, 'm').exec(queue);
  assert.ok(m, `the job ${name} exists`);
  return m[1];
};

test('Scenario: An approved issue is edited - the workflow listens to the edit of an issue', () => {
  assert.match(queue, /types: \[closed, labeled, unlabeled, edited\]/);
  assert.match(job('withdraw'), /github\.event\.action == 'edited'/);
  assert.match(job('withdraw'), /withdraw-on-edit\.mjs --repo "\$GITHUB_REPOSITORY" --event "\$GITHUB_EVENT_PATH"/);
});

test('Scenario: The cloud is paused - the edit job is not paused by RELEVO_CLOUD_GO', () => {
  const conditions = job('withdraw').split('\n').filter((l) => /^\s+if:/.test(l));
  assert.ok(conditions.length > 0);
  conditions.forEach((l) => assert.doesNotMatch(l, /RELEVO_CLOUD_GO|vars\./));
  assert.match(job('requeue'), /vars\.RELEVO_CLOUD_GO != 'off'/);
});

test('an edit does not re-evaluate the queue', () => {
  assert.match(job('requeue'), /github\.event\.action != 'edited'/);
});

test('Scenario: the schedule fires at minute 41 of every second hour', () => {
  assert.match(queue, /cron: '41 \*\/2 \* \* \*'/);
});

// Evaluates the job condition for an event, the way GitHub would, on the default label names.
const runs = ({ name = 'issues', action, label, paused = false }) => {
  const cond = /if: >-\n([\s\S]*?)\n    runs-on/.exec(job('requeue'))[1].replace(/\s+/g, ' ');
  const github = { event_name: name, event: { action, label: { name: label } } };
  const vars = { RELEVO_CLOUD_GO: paused ? 'off' : 'on' };
  return new Function('github', 'vars', `return ${cond.replaceAll('github.event.action', 'github.event.action')};`)(github, vars);
};

test('Scenario: only the events that can free a slot run the requeue job', () => {
  assert.equal(runs({ action: 'labeled', label: 'relevo:building' }), false);
  assert.equal(runs({ action: 'labeled', label: 'relevo:local' }), false);
  assert.equal(runs({ action: 'unlabeled', label: 'relevo:ready' }), false);
  assert.equal(runs({ action: 'labeled', label: 'bug' }), false);
  assert.equal(runs({ action: 'unlabeled', label: 'bug' }), false);
  assert.equal(runs({ action: 'unlabeled', label: 'relevo:building' }), true);
  assert.equal(runs({ action: 'unlabeled', label: 'relevo:built' }), true);
  assert.equal(runs({ action: 'labeled', label: 'relevo:urgent' }), true);
  assert.equal(runs({ action: 'closed' }), true);
  assert.equal(runs({ name: 'schedule' }), true);
  assert.equal(runs({ name: 'workflow_dispatch' }), true);
});

test('Scenario: RELEVO_CLOUD_GO off skips the job for every event', () => {
  assert.equal(runs({ action: 'closed', paused: true }), false);
  assert.equal(runs({ name: 'schedule', paused: true }), false);
});

test('C2: the edit job uses only the token of its run and reads no secret', () => {
  const withdraw = job('withdraw');
  assert.doesNotMatch(withdraw, /secrets\./);
  assert.match(withdraw, /GH_TOKEN: \$\{\{ github\.token \}\}/);
  assert.match(queue, /^permissions:\n  contents: read\n  issues: write/m);
});

test('a pending queue run cannot replace a pending withdrawal: the groups are per job and per issue', () => {
  assert.doesNotMatch(queue, /^concurrency:/m, 'no group for the whole workflow');
  assert.match(job('requeue'), /group: relevo-queue\n\s+cancel-in-progress: false/);
  assert.match(job('withdraw'), /group: relevo-withdraw-\$\{\{ github\.event\.issue\.number \}\}\n\s+cancel-in-progress: false/);
});

test('the install step stops the run when the package lacks the script of the job', () => {
  assert.match(job('withdraw'), /for f in scripts\/withdraw-on-edit\.mjs/);
  assert.match(job('requeue'), /for f in scripts\/requeue\.mjs/);
});

test('every job uses the runner of the template, which init switches by runs-on', () => {
  assert.equal((queue.match(/^    runs-on: ubuntu-latest$/gm) ?? []).length, 3);
});

test('the record job runs on the ready label only and passes the event to the script', () => {
  const record = job('record');
  const cond = /^    if: >-\n([\s\S]*?)\n    runs-on/m.exec(record)[1];
  const fires = (action, label) => new Function('github', `return ${cond};`)({ event_name: 'issues', event: { action, label: { name: label } } });
  assert.equal(fires('labeled', 'relevo:ready'), true);
  assert.equal(fires('labeled', 'relevo:go'), false);
  assert.equal(fires('unlabeled', 'relevo:ready'), false);
  assert.match(record, /record-approval\.mjs --repo "\$GITHUB_REPOSITORY" --event "\$GITHUB_EVENT_PATH"/);
});

test('the record job is not paused, uses only the token of its run and reads no secret', () => {
  const record = job('record');
  assert.doesNotMatch(record, /vars\.|secrets\./);
  assert.match(record, /GH_TOKEN: \$\{\{ github\.token \}\}/);
});

test('the script of the record job is checked at install and is part of the published package', () => {
  assert.match(job('record'), /for f in scripts\/record-approval\.mjs/);
  const root = new URL('../', import.meta.url);
  assert.ok(JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).files.includes('scripts'));
  assert.ok(existsSync(new URL('scripts/record-approval.mjs', root)));
});
