import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatHandOff, handOffTimes, waitBeforeCurrentRun } from '../scripts/lib/hand-off.mjs';
import { renderMessage } from '../scripts/lib/messages.mjs';

const SCRIPT = fileURLToPath(new URL('../scripts/hand-off.mjs', import.meta.url));
const HOUR = 3600000;
const T0 = Date.parse('2026-12-01T00:00:00Z');
const at = (hours) => T0 + hours * HOUR;
const iso = (hours) => new Date(at(hours)).toISOString();
const label = (key, hours) => ({ event: 'labeled', label: { name: `relevo:${key}` }, created_at: iso(hours) });
const fixComment = (startHours, endHours, user = { login: 'relevo[bot]', type: 'Bot' }) => ({
  user,
  created_at: iso(endHours),
  body: `Fixed.\n\n<!-- relevo:fix-run {"started_at":${at(startHours)}} -->`,
});

// A failed build, a resume that fails too, a fix (which applies no `building`), a review and the pull request.
const HISTORY = [
  label('ready', 0),
  label('building', 1),
  { event: 'labeled', label: { name: 'relevo:local' }, created_at: iso(1) },
  label('build-failed', 3),
  label('building', 12),
  label('build-failed', 13),
  label('built', 34),
  label('in-review', 40),
  label('pr-open', 41),
];
const FIX = fixComment(33, 34.5);

const waits = (entries) => entries.filter((e) => e.type === 'wait').map((e) => [e.from, e.to, e.ms === null ? null : e.ms / HOUR]);
const runs = (entries) => entries.filter((e) => e.type === 'run').map((e) => [e.kind, e.ms === null ? null : e.ms / HOUR]);

test('a fix or a resume after a failure: the time until it is hand-off time, apart from the work', () => {
  const entries = handOffTimes({ events: HISTORY, comments: [FIX] });
  assert.deepEqual(waits(entries).slice(0, 2), [['build-failed', 'build', 9], ['build-failed', 'fix', 20]]);
  assert.deepEqual(runs(entries), [['build', 2], ['build', 1], ['fix', 1.5]]);
});

test('the start of a review: the time from built to it is hand-off time, counted from the end of a fix', () => {
  const entries = handOffTimes({ events: HISTORY, comments: [FIX] });
  assert.deepEqual(waits(entries).at(-1), ['built', 'review', 5.5]);
});

test('reading the runs of an issue: a fix with no recorded start is not recorded, never zero', () => {
  const entries = handOffTimes({ events: HISTORY });
  assert.deepEqual(runs(entries), [['build', 2], ['build', 1], ['fix', null]]);
  assert.deepEqual(waits(entries), [['build-failed', 'build', 9], ['build-failed', 'fix', null], ['built', 'review', 6]]);
  const report = formatHandOff(entries, { issue: 300, language: 'en' });
  assert.match(report, /^Issue #300: work time and hand-off time$/m);
  assert.match(report, /^Work \(build\), from 2026-12-01 01:00 UTC: 2 h, ended in relevo:build-failed$/m);
  assert.match(report, /^Hand-off time after relevo:build-failed, until the next build: 9 h$/m);
  assert.match(report, /^Work \(fix\), ended 2026-12-02 10:00 UTC: not recorded$/m);
  assert.doesNotMatch(report, /: 0 /);
});

test('changes requested that end with no recorded fix are not recorded and claim no fix run', () => {
  const entries = handOffTimes({ events: [label('changes-requested', 0), label('pr-open', 2)] });
  assert.deepEqual(waits(entries), [['changes-requested', null, null]]);
  assert.deepEqual(runs(entries), []);
});

test('a fix that changes no label splits the hand-off around it', () => {
  const events = [label('building', 0), label('built', 1), label('in-review', 10)];
  const entries = handOffTimes({ events, comments: [fixComment(4, 5)] });
  assert.deepEqual(waits(entries), [['built', 'fix', 3], ['built', 'review', 5]]);
  assert.deepEqual(runs(entries), [['build', 1], ['fix', 1]]);
});

test('a fix marker of a stranger is not read, and one of the login gh posts as is', () => {
  const comments = [fixComment(33, 34.5, { login: 'someone', type: 'User' })];
  assert.equal(runs(handOffTimes({ events: HISTORY, comments, viewer: 'maria' })).at(-1)[1], null);
  assert.equal(runs(handOffTimes({ events: HISTORY, comments, viewer: 'someone' })).at(-1)[1], 1.5);
});

test('the configured label names are the ones read and printed', () => {
  const labels = { building: 'wip', 'needs-spec': 'spec?' };
  const events = [label('building', 0), label('needs-spec', 1), label('building', 3)]
    .map((e) => ({ ...e, label: { name: { 'relevo:building': 'wip', 'relevo:needs-spec': 'spec?' }[e.label.name] } }));
  const report = formatHandOff(handOffTimes({ events, labels }), { issue: 7, language: 'es-MX', labels });
  assert.match(report, /^Tiempo de relevo tras spec\?, hasta el siguiente build: 2 h$/m);
  assert.match(report, /^Trabajo \(build\), desde 2026-12-01 03:00 UTC: no registrado$/m);
});

test('the wait before the current build adds its hand-offs, before and after the built label', () => {
  const running = [label('building', 0), label('build-failed', 1), label('building', 3)];
  assert.equal(waitBeforeCurrentRun({ events: running }), 2 * HOUR);
  assert.equal(waitBeforeCurrentRun({ events: [...running, label('built', 4)] }), 2 * HOUR);
});

test('the wait before the current build is null when there is none or it cannot be read', () => {
  assert.equal(waitBeforeCurrentRun({ events: [label('building', 0)] }), null);
  assert.equal(waitBeforeCurrentRun({ events: [...HISTORY, label('building', 50)] }), null);
  assert.equal(waitBeforeCurrentRun({ events: [label('building', 0), label('build-failed', 1)] }), null);
});

// A `gh` on the PATH that answers the three reads of the script, or fails when `data` is null.
function run(data, args = ['--issue', '300', '--repo', 'acme/app'], prepare = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), 'hand-off-'));
  try {
    writeFileSync(join(dir, 'gh'), `#!/usr/bin/env node
const data = ${JSON.stringify(data)};
const path = process.argv.find((a) => a.startsWith('repos/')) ?? '';
if (data === null) process.exit(1);
if (path.startsWith('repos/acme/app/issues/300/timeline')) console.log(JSON.stringify([data.events]));
else if (path.startsWith('repos/acme/app/issues/300/comments')) console.log(JSON.stringify([data.comments]));
else if (process.argv[3] === 'user') console.log('maria');
else process.exit(1);
`);
    chmodSync(join(dir, 'gh'), 0o755);
    prepare(dir);
    const env = { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}`, GH_TOKEN: '', GITHUB_REPOSITORY: '' };
    delete env.RELEVO_PROGRESS_DIR;
    return spawnSync(process.execPath, [SCRIPT, ...args], { cwd: dir, encoding: 'utf8', env });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('hand-off.mjs reads the timeline and the comments with gh and prints work apart from hand-off', () => {
  const comments = [fixComment(33, 34.5, { login: 'maria', type: 'User' })];
  const result = run({ events: HISTORY, comments });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /^Work \(fix\), from 2026-12-02 09:00 UTC: 90 min$/m);
  assert.match(result.stdout, /^Hand-off time after relevo:build-failed, until the fix: 20 h$/m);
});

test('hand-off.mjs says the times cannot be read and exits 0 when gh fails', () => {
  const result = run(null);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, 'The times of issue #300 cannot be read.\n');
  assert.match(result.stderr, /^hand-off: Command failed: gh api /m);
});

test('hand-off.mjs says why an invalid relevo.yml cannot be used, and never that there is no run', () => {
  const result = run({ events: [], comments: [] }, undefined, (dir) => writeFileSync(join(dir, 'relevo.yml'), 'labels:\n  building: wip\n'));
  assert.equal(result.status, 0);
  assert.equal(result.stdout, 'The times of issue #300 cannot be read.\n');
  assert.match(result.stderr, /^hand-off: relevo\.yml cannot be used: .*limits/m);
});

test('hand-off.mjs says why a relevo.yml that cannot be read cannot be used, and never that there is no run', () => {
  const result = run({ events: [], comments: [] }, undefined, (dir) => mkdirSync(join(dir, 'relevo.yml')));
  assert.equal(result.status, 0);
  assert.equal(result.stdout, 'The times of issue #300 cannot be read.\n');
  assert.match(result.stderr, /^hand-off: relevo\.yml cannot be used: EISDIR/m);
});

test('hand-off.mjs refuses an issue that is not a number', () => {
  assert.equal(run(null, ['--issue', '3/../4', '--repo', 'acme/app']).status, 2);
});

test('an abandoned local build: neither its work nor the hand-off after it is recorded', () => {
  const label = (name, created_at) => ({ event: 'labeled', label: { name: `relevo:${name}` }, created_at });
  const events = [label('building', '2026-12-01T18:00:00Z'), label('build-failed', '2026-12-02T09:00:00Z'), label('building', '2026-12-02T09:00:00Z'), label('built', '2026-12-02T10:00:00Z')];
  const comments = [{ body: 'x\n<!-- relevo:run-abandoned -->', created_at: '2026-12-02T09:00:00Z', user: { login: 'me', type: 'User' } }];
  const figures = (entries) => entries.map((e) => [e.type, e.ms]);
  assert.deepEqual(figures(handOffTimes({ events, comments, viewer: 'me' })), [['run', null], ['wait', null], ['run', 3600000]]);
  assert.equal(waitBeforeCurrentRun({ events, comments, viewer: 'me' }), null);
  // The hand-off is still open when the comment is read.
  assert.deepEqual(figures(handOffTimes({ events: events.slice(0, 2), comments, viewer: 'me' })), [['run', null]]);
  // A stranger's comment changes nothing.
  assert.equal(handOffTimes({ events, comments, viewer: 'other' })[0].ms, 15 * 3600000);
});

test('a fix that stops and then goes on is one run, ended by its last comment', () => {
  const mark = (created_at) => ({ body: `<!-- relevo:fix-run {"started_at":${Date.parse('2026-12-01T12:00:00Z')}} -->`, created_at, user: { type: 'Bot' } });
  const events = [{ event: 'labeled', label: { name: 'relevo:built' }, created_at: '2026-12-01T10:00:00Z' }, { event: 'labeled', label: { name: 'relevo:in-review' }, created_at: '2026-12-01T17:00:00Z' }];
  const entries = handOffTimes({ events, comments: [mark('2026-12-01T13:00:00Z'), mark('2026-12-01T15:00:00Z')] });
  assert.deepEqual(entries.map((e) => [e.type, e.ms / 3600000]), [['wait', 2], ['run', 3], ['wait', 2]]);
});

test('the comment of a fix that stopped never advises a commit by hand', () => {
  const data = { issue: 1, iteration: 2, run_started_at: 1000 };
  assert.match(renderMessage('fix_stopped', data, 'en'), /`git stash -u` first, and never commit by hand what was refused/);
  assert.match(renderMessage('fix_stopped', data, 'es'), /`git stash -u`, y nunca hagas commit a mano de lo que se rechazó/);
});
