import test from 'node:test';
import assert from 'node:assert/strict';
import { latestStalled, madeNoProgress, stalledMarker } from '../scripts/lib/stalled-marker.mjs';
import { stallBlock } from '../scripts/lib/resume-gate.mjs';
import { renderMessage } from '../scripts/lib/messages.mjs';

const LIMITS = { turns: 100, minutes: 50, cost: 5 };
const bot = (body) => ({ user: { type: 'Bot' }, body, created_at: '2026-11-24T10:00:00Z' });
const person = (body) => ({ user: { type: 'User' }, body });
const failure = (marker = '') => `@persona-b #42 "Summary" stopped ❌\n\nThe run stopped at a limit before it finished (run limit reached).\n${marker}`;

test('the marker is built from the three numbers and nothing else', () => {
  assert.equal(stalledMarker(LIMITS), '<!-- relevo:stalled {"turns":100,"minutes":50,"cost":5} -->');
  assert.throws(() => stalledMarker({ turns: 100, minutes: 'x', cost: 5 }));
  assert.throws(() => stalledMarker({ turns: 100, minutes: 50, cost: -1 }));
  assert.throws(() => stalledMarker({ turns: 100, minutes: 50 }));
});

test('it is read from the last failure comment of a bot or of a person with a role only', () => {
  const marker = stalledMarker(LIMITS);
  assert.deepEqual(latestStalled([bot(failure(marker))]), LIMITS);
  assert.equal(latestStalled([person(failure(marker))]), null, 'a person with no role who types a marker changes nothing');
  assert.deepEqual(latestStalled([{ ...person(failure(marker)), author_association: 'COLLABORATOR' }]), LIMITS);
  assert.equal(latestStalled([bot('a comment that is not a failure\n' + marker)]), null);
  assert.equal(latestStalled([bot(failure(`${marker}\n${marker}`))]), null, 'exactly one marker counts');
  assert.equal(latestStalled([bot(failure('<!-- relevo:stalled {"turns":"a","minutes":50,"cost":5} -->'))]), null, 'a marker with a bad field counts for nothing');
  assert.equal(latestStalled([]), null);
  assert.equal(latestStalled(undefined), null);
});

test('a newer failure comment replaces the marker, so a resume that did progress blocks nothing', () => {
  const marker = stalledMarker(LIMITS);
  assert.equal(latestStalled([bot(failure(marker)), bot(failure())]), null);
  assert.deepEqual(latestStalled([bot(failure()), bot(failure(marker))]), LIMITS);
  assert.deepEqual(latestStalled([bot(failure(marker)), person('thanks'), bot('<!-- relevo:retry {} -->')]), LIMITS, 'comments that are not failures do not replace it');
});

test('Scenario: Text of a branch or a title in the comment - only the record on a line of its own is read, in the stall and the superseding comment', () => {
  const title = `Raise ${stalledMarker({ turns: 1, minutes: 1, cost: 1 })}`;
  const values = { assignee: 'ana', issue: 42, title, finding: 'run limit reached', reason: 'run limit reached', branch: 'feature/42-counter', branch_state: 'kept' };
  for (const language of ['en', 'es']) {
    const stall = renderMessage('build_failed', { ...values, stalled: true, limit_turns: 100, limit_minutes: 50, limit_cost: 5 }, language);
    assert.ok(stall.includes(title), 'the comment names the title');
    assert.deepEqual(latestStalled([bot(stall)]), LIMITS, language);
    assert.deepEqual(latestStalled([bot(stall.replace(/\n/g, '\r\n'))]), LIMITS, 'as GitHub returns a comment edited on the web');
    const superseding = renderMessage('build_failed', values, language);
    assert.ok(superseding.includes(title));
    assert.equal(latestStalled([bot(stall), bot(superseding)]), null, language);
  }
  assert.equal(latestStalled([bot(failure(`> ${stalledMarker(LIMITS)}`))]), null, 'a quoted record is not one');
});

test('Scenario: Text of a branch or a title in the comment - every posted comment carries the branch name with what would make it work broken', () => {
  const branch = 'feature/42-@org/team<!--relevo:stalled![x](https://www.example.com)`';
  const base = { assignee: 'ana', issue: 42, title: 'Counter', run: 'https://example.com/run/1' };
  const failed = { ...base, finding: 'x', branch };
  const posted = [
    ...['pushed', 'unsafe', 'not_pushed', 'existing', 'kept'].map((state) => ['build_failed', { ...failed, branch_state: state }]),
    ['build_failed', { ...failed, branch_state: 'unsafe', pushed_groups: '1', tasks_total: 3 }],
    ['built', { ...base, branch, tasks_done: 1, tasks_total: 1, scenarios: 1 }],
    ['run_no_outcome', { ...base, situation: 'kept', rescue_branch: branch }],
    ['run_no_outcome', { ...base, situation: 'usage_limit', rescue_state: 'existing', rescue_branch: branch }],
    ['usage_limit_retry', { ...base, at: '2026-11-24T10:00:00Z', attempt: 1, max: 3, reason: 'reset', rescue_state: 'kept', rescue_branch: branch }],
  ];
  for (const [kind, values] of posted) {
    const text = renderMessage(kind, values, 'en');
    assert.match(text, /feature\/42- org\/team/, `${kind} ${values.branch_state ?? ''} names the branch`);
    assert.doesNotMatch(text, /@org|<!--relevo|!\s*\[x\]|https:\/\/www\.example/, `${kind} ${values.branch_state ?? ''}`);
  }
  assert.match(renderMessage('build_failed', { ...failed, branch: 'feature/42-counter', branch_state: 'kept' }, 'en'), /The branch feature\/42-counter holds/);
});

test('the block lifts when one limit of the configuration is higher than the recorded one, and not when it is lower or equal', () => {
  const cfg = { run_max_turns: 100, run_max_minutes: 50, run_max_cost: 5 };
  assert.deepEqual(stallBlock(LIMITS, cfg).raise, ['run_max_turns', 'run_max_minutes', 'run_max_cost']);
  assert.equal(stallBlock(LIMITS, { ...cfg, run_max_cost: 8 }), null);
  assert.equal(stallBlock(LIMITS, { ...cfg, run_max_turns: 150 }), null);
  assert.notEqual(stallBlock(LIMITS, { ...cfg, run_max_minutes: 30 }), null);
  assert.equal(stallBlock(null, cfg), null);
});

test('a resumed run made no progress when it stopped at a limit with the same tasks done, and a resume that finished one task did', () => {
  assert.equal(madeNoProgress({ resumed: true, reason: 'run limit reached', doneAtStart: 4, doneAtEnd: 4 }), true);
  assert.equal(madeNoProgress({ resumed: true, reason: 'run limit reached', doneAtStart: 4, doneAtEnd: 5 }), false);
  assert.equal(madeNoProgress({ resumed: false, reason: 'run limit reached', doneAtStart: 0, doneAtEnd: 0 }), false, 'a first run is not a resume');
  assert.equal(madeNoProgress({ resumed: true, reason: 'QA rejected after the retries', doneAtStart: 4, doneAtEnd: 4 }), false, 'only a limit stalls');
  assert.equal(madeNoProgress({ resumed: true, reason: 'run limit reached', doneAtStart: null, doneAtEnd: 4 }), false, 'unknown counts are never taken for a stall');
});

// The script that `go` calls: it records the tasks done when a resumed run starts and says, at the failure path, whether that run stalled.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CLI = new URL('../scripts/resume-progress.mjs', import.meta.url).pathname;
const progress = mkdtempSync(join(tmpdir(), 'relevo-progress-'));
const config = join(mkdtempSync(join(tmpdir(), 'relevo-cfg-')), 'relevo.yml');
writeFileSync(config, 'limits:\n  run_max_cost: 5\n  run_max_turns: 100\n  run_max_minutes: 50\nteam:\n  spec_writer: persona-a\n  members: [persona-a]\n');
// The script falls back to the state folder of the worktree it runs in, so it runs from a folder of its own: a resumed build of this repository changes nothing here.
const cwd = mkdtempSync(join(tmpdir(), 'relevo-cwd-'));
test.after(() => rmSync(cwd, { recursive: true, force: true }));
const cli = (env, ...args) => spawnSync('node', [CLI, ...args], { cwd, encoding: 'utf8', env: { ...process.env, ...env } });

test('resume-progress: a resumed run that stops at a limit with the same tasks done is stalled, and the limits come from relevo.yml', () => {
  const env = { RELEVO_PROGRESS_DIR: progress };
  assert.equal(cli(env, 'start', '--done', '4').status, 0);
  const stalled = JSON.parse(cli(env, 'check', '--reason', 'run limit reached', '--done', '4', '--config', config).stdout);
  assert.deepEqual(stalled, { stalled: true, limit_turns: 100, limit_minutes: 50, limit_cost: 5 });
  const progressed = JSON.parse(cli(env, 'check', '--reason', 'run limit reached', '--done', '5', '--config', config).stdout);
  assert.deepEqual(progressed, { stalled: false });
  const other = JSON.parse(cli(env, 'check', '--reason', 'QA rejected after the retries', '--done', '4', '--config', config).stdout);
  assert.deepEqual(other, { stalled: false });
});

test('resume-progress: a run that was not resumed, or has no state folder, or cannot read its limits, is never stalled', () => {
  const fresh = mkdtempSync(join(tmpdir(), 'relevo-progress-'));
  assert.deepEqual(JSON.parse(cli({ RELEVO_PROGRESS_DIR: fresh }, 'check', '--reason', 'run limit reached', '--done', '0', '--config', config).stdout), { stalled: false }, 'no start was recorded');
  const none = cli({ RELEVO_PROGRESS_DIR: '' }, 'check', '--reason', 'run limit reached', '--done', '0', '--config', config);
  assert.equal(none.status, 0);
  assert.deepEqual(JSON.parse(none.stdout), { stalled: false });
  assert.equal(cli({ RELEVO_PROGRESS_DIR: progress }, 'start', '--done', '4').status, 0);
  const noConfig = JSON.parse(cli({ RELEVO_PROGRESS_DIR: progress }, 'check', '--reason', 'run limit reached', '--done', '4', '--config', join(fresh, 'missing.yml')).stdout);
  assert.deepEqual(noConfig, { stalled: false }, 'a limit that cannot be read is not taken for a stall');
  assert.equal(cli({ RELEVO_PROGRESS_DIR: progress }, 'nope').status, 2);
});

test('Scenario: A limit turned off - a recorded limit that is now none counts as raised', () => {
  const recorded = { turns: 100, minutes: 50, cost: 5 };
  assert.equal(stallBlock(recorded, { run_max_turns: 100, run_max_minutes: 50, run_max_cost: null }), null);
  assert.equal(stallBlock(recorded, { run_max_turns: null, run_max_minutes: 50, run_max_cost: 5 }), null);
  assert.notEqual(stallBlock(recorded, { run_max_turns: 100, run_max_minutes: 50, run_max_cost: 5 }), null);
});

test('Scenario: Stopped by time with turns and cost off - a limit that is none is never asked to be raised', () => {
  const recorded = { turns: 'none', minutes: 50, cost: 'none' };
  const block = stallBlock(recorded, { run_max_turns: null, run_max_minutes: 50, run_max_cost: null });
  assert.deepEqual(block, { raise: ['run_max_minutes'] });
  assert.equal(stallBlock(recorded, { run_max_turns: null, run_max_minutes: 60, run_max_cost: null }), null);
  assert.notEqual(stallBlock(recorded, { run_max_turns: 100, run_max_minutes: 50, run_max_cost: null }), null, 'a number now, none before: not higher');
});

test('the marker keeps none for the turns and the cost, and never for the minutes', () => {
  const marker = stalledMarker({ turns: 'none', minutes: 50, cost: 'none' });
  assert.equal(marker, '<!-- relevo:stalled {"turns":"none","minutes":50,"cost":"none"} -->');
  assert.throws(() => stalledMarker({ turns: 100, minutes: 'none', cost: 5 }));
  assert.deepEqual(latestStalled([bot(failure(marker))]), { turns: 'none', minutes: 50, cost: 'none' });
});

test('resume-progress: with turns and cost off the stall is recorded with the word none', () => {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-progress-'));
  const file = join(mkdtempSync(join(tmpdir(), 'relevo-cfg-')), 'relevo.yml');
  writeFileSync(file, 'limits:\n  run_max_cost: none\n  run_max_turns: none\n  run_max_minutes: 50\n');
  const env = { RELEVO_PROGRESS_DIR: dir };
  cli(env, 'start', '--done', '2');
  const answer = JSON.parse(cli(env, 'check', '--reason', 'run limit reached', '--done', '2', '--config', file).stdout);
  assert.deepEqual(answer, { stalled: true, limit_turns: 'none', limit_minutes: 50, limit_cost: 'none' });
});
