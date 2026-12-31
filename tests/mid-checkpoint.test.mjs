import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hooksManifest } from '../scripts/lib/adapters/antigravity.mjs';
import { LOCK_FILE, LOCK_STALE_MS, MAX_AGE_MS, SAVE_EVERY_MS, STATE_FILE } from '../scripts/lib/mid-checkpoint.mjs';

const script = (name) => fileURLToPath(new URL(`../scripts/${name}`, import.meta.url));
const MARKER = ['NO', 'COMMIT'].join(''); // built here so that this file does not trip the scan it tests
const HASH = 'd'.repeat(64);
const BRANCH = 'feature/7-x';
const TASKS = 'openspec/changes/7-x/tasks.md';
const DECISION = { issue: 7, branch: BRANCH, base: 'dev', change_id: '7-x', path: '.', allow_paths: [], issue_hash: HASH };
const b64 = (d) => Buffer.from(JSON.stringify(d)).toString('base64');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const put = (dir, path, text) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};
/** tasks.md with two sections of two tasks; the numbers given are marked. */
const tasksText = (...done) => [['1', ['1.1', '1.2']], ['2', ['2.1', '2.2']]]
  .map(([n, ids]) => [`## ${n}. Section ${n}`, '', ...ids.map((id) => `- [${done.includes(id) ? 'x' : ' '}] ${id} task`), ''].join('\n'))
  .join('\n');
const mark = (f, ...done) => put(f.work, TASKS, tasksText(...done));

function run(f, args, input) {
  const r = spawnSync(process.execPath, args, { cwd: f.work, encoding: 'utf8', input, env: { ...process.env, RELEVO_PROGRESS_DIR: f.dir } });
  return { code: r.status, out: r.stdout.trim(), err: r.stderr };
}
const groups = (f) => run(f, [script('task-groups.mjs'), TASKS]);
const begin = (f, decision = DECISION) => JSON.parse(run(f, [script('mid-checkpoint.mjs'), 'begin', '--decision', b64(decision)]).out);
/** The hook after a tool call of the developer: it never fails. Returns what it tells the developer, or null. */
function hook(f, extra = {}) {
  const call = { cwd: f.work, agent_id: 'a1', agent_type: 'relevo:dev', hook_event_name: 'PostToolUse', tool_name: 'Edit', ...extra };
  const r = run(f, [script('mid-checkpoint.mjs'), 'hook'], JSON.stringify(call));
  assert.equal(r.code, 0, r.err);
  if (!r.out) return null;
  const out = JSON.parse(r.out);
  assert.deepEqual(Object.keys(out), ['hookSpecificOutput'], 'no decision about the call');
  assert.equal(out.hookSpecificOutput.hookEventName, call.hook_event_name);
  return out.hookSpecificOutput.additionalContext;
}
const state = (f) => JSON.parse(readFileSync(join(f.dir, STATE_FILE), 'utf8'));
/** As if the last checkpoint, or the start of the launch, was long enough ago. */
const fiveMinutesPass = (f) => writeFileSync(join(f.dir, STATE_FILE), JSON.stringify({ ...state(f), since: state(f).since - SAVE_EVERY_MS }));
const progress = (f) => JSON.parse(readFileSync(join(f.dir, 'groups.json'), 'utf8'));
// The checkpoints on the remote, newest first.
const subjects = (f) => git(f.origin, 'log', '--format=%s', `dev..${BRANCH}`).split('\n').filter((s) => s.startsWith('wip: '));
const lastBody = (f) => git(f.origin, 'log', '-1', '--format=%B', BRANCH);
const onRemote = (f, path) => git(f.origin, 'show', `${BRANCH}:${path}`);

/** A repository with a bare origin, on the branch of the issue with its specification committed, and a launch armed. */
function fixture({ record = true, arm = true, tasks = tasksText() } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'relevo-mid-'));
  const f = { origin: join(root, 'origin.git'), work: join(root, 'work'), dir: join(root, 'state') };
  git(root, 'init', '-q', '--bare', '-b', 'dev', f.origin);
  mkdirSync(f.work);
  mkdirSync(f.dir);
  git(f.work, 'init', '-q', '-b', 'dev');
  git(f.work, 'config', 'user.email', 'a@b');
  git(f.work, 'config', 'user.name', 't');
  put(f.work, 'README.md', 'base\n');
  git(f.work, 'add', '.');
  git(f.work, 'commit', '-qm', 'base');
  git(f.work, 'remote', 'add', 'origin', f.origin);
  git(f.work, 'push', '-q', 'origin', 'dev');
  git(f.work, 'checkout', '-q', '-b', BRANCH);
  put(f.work, TASKS, tasks);
  git(f.work, 'add', '.');
  git(f.work, 'commit', '-qm', 'docs: specification for #7');
  git(f.work, 'push', '-q', '-u', 'origin', BRANCH);
  if (record) groups(f);
  if (arm) assert.deepEqual(begin(f), { armed: true });
  return f;
}

test('Scenario: A section is finished - its tasks are named by a checkpoint that is pushed, and the launch goes on', () => {
  const f = fixture();
  put(f.work, 'src/a.js', 'one\n');
  mark(f, '1.1');
  assert.equal(hook(f), null);
  assert.deepEqual(subjects(f), [], 'a section with an unmarked task is not saved yet');
  mark(f, '1.1', '1.2');
  assert.equal(hook(f), null, 'nothing is said to the developer');
  assert.deepEqual(subjects(f), ['wip: checkpoint 1/2 (#7)']);
  assert.match(lastBody(f), new RegExp(`Issue-hash: ${HASH}`));
  assert.match(lastBody(f), /^Relevo-Tasks: 1\.1, 1\.2$/m);
  assert.equal(onRemote(f, 'src/a.js'), 'one\n');
  assert.deepEqual(progress(f), { of: 2, done: 1 });
  put(f.work, 'src/b.js', 'two\n');
  hook(f);
  assert.equal(subjects(f).length, 1, 'the section is saved once');
});

test('Scenario: Several sections are finished at once - one checkpoint names every complete section', () => {
  const f = fixture();
  mark(f, '1.1', '1.2', '2.1', '2.2');
  hook(f);
  assert.deepEqual(subjects(f), ['wip: checkpoint 1/2 (#7)']);
  assert.match(lastBody(f), /^Relevo-Tasks: 1\.1, 1\.2, 2\.1, 2\.2$/m);
  assert.deepEqual(progress(f), { of: 2, done: 2 });
  const other = fixture();
  mark(other, '2.1', '2.2');
  hook(other);
  assert.deepEqual(subjects(other), ['wip: checkpoint 2/2 (#7)'], 'a later section first: the number of its group');
  assert.match(lastBody(other), /^Relevo-Tasks: 2\.1, 2\.2$/m);
  assert.deepEqual(progress(other), { of: 2, done: 1 });
});

test('Scenario: Five minutes without a checkpoint - the changes are saved with no task named', () => {
  const f = fixture();
  put(f.work, 'src/a.js', 'one\n');
  hook(f);
  assert.deepEqual(subjects(f), [], 'not yet');
  fiveMinutesPass(f);
  assert.equal(hook(f, { hook_event_name: 'PostToolUseFailure' }), null);
  assert.deepEqual(subjects(f), ['wip: checkpoint 1/2 (#7)']);
  assert.doesNotMatch(lastBody(f), /Relevo-Tasks/);
  assert.match(lastBody(f), new RegExp(`Issue-hash: ${HASH}`));
  put(f.work, 'src/a.js', 'two\n');
  hook(f);
  assert.equal(subjects(f).length, 1, 'the clock started again at the checkpoint');
  git(f.work, 'checkout', '-q', '--', 'src/a.js');
  fiveMinutesPass(f);
  const before = state(f).since;
  hook(f);
  assert.equal(subjects(f).length, 1, 'no change, no checkpoint');
  assert.equal(state(f).since, before, 'and the clock is not reset');
});

test('Scenario: A refused path - the developer is told the file and why, once, and the build stops if it stays', () => {
  const f = fixture({ arm: false });
  const decision = { ...DECISION, path: 'app' };
  begin(f, decision);
  put(f.work, '.github/workflows/x.yml', 'name: x\n');
  put(f.work, 'other/b.js', 'b\n');
  fiveMinutesPass(f);
  assert.match(hook(f), /\.github\/workflows\/x\.yml {2}protected path/);
  assert.deepEqual(subjects(f), []);
  fiveMinutesPass(f);
  assert.equal(hook(f), null, 'the same files are not told twice');
  // The safe commit names a protected path before it looks further: the rest is told when that one is put right.
  rmSync(join(f.work, '.github'), { recursive: true });
  fiveMinutesPass(f);
  assert.match(hook(f), /other\/b\.js {2}outside the platform/);
  assert.deepEqual(subjects(f), []);
  const final = run(f, [script('checkpoint.mjs'), '--decision', b64(decision), '--k', '1', '--of', '2']);
  assert.equal(final.code, 1);
  rmSync(join(f.work, 'other'), { recursive: true });
  put(f.work, 'app/a.js', 'a\n');
  fiveMinutesPass(f);
  assert.equal(hook(f), null);
  assert.deepEqual(subjects(f), ['wip: checkpoint 1/2 (#7)'], 'once put right, a later checkpoint saves the work');
});

test('Scenario: A possible credential - nothing is said, nothing is saved, and the end of the launch refuses it', () => {
  const f = fixture();
  put(f.work, 'src/a.js', `export const key = '${['AK', 'IA'].join('')}ABCDEFGHIJKLMNOP';\n`);
  put(f.work, 'src/b.js', `// ${MARKER}\n`);
  mark(f, '1.1', '1.2');
  assert.equal(hook(f), null);
  fiveMinutesPass(f);
  assert.equal(hook(f), null);
  assert.deepEqual(subjects(f), []);
  assert.equal(run(f, [script('checkpoint.mjs'), '--decision', b64(DECISION), '--k', '1', '--of', '2']).code, 1);
});

test('Scenario: The script or the push fails - the tool call does not fail and a later checkpoint tries again', () => {
  const f = fixture();
  const refuse = join(f.origin, 'hooks', 'pre-receive');
  writeFileSync(refuse, '#!/bin/sh\nexit 1\n');
  chmodSync(refuse, 0o755);
  mark(f, '1.1', '1.2');
  assert.equal(hook(f), null);
  assert.deepEqual(subjects(f), [], 'the push did not go out');
  rmSync(refuse);
  fiveMinutesPass(f);
  hook(f);
  assert.deepEqual(subjects(f), ['wip: checkpoint 1/2 (#7)'], 'the commit kept here is pushed, with no new change');

  git(f.work, 'remote', 'set-url', 'origin', join(f.dir, 'nowhere.git'));
  put(f.work, 'src/a.js', 'one\n');
  fiveMinutesPass(f);
  assert.equal(hook(f), null, 'the remote cannot be asked');
  git(f.work, 'remote', 'set-url', 'origin', f.origin);
  fiveMinutesPass(f);
  hook(f);
  assert.equal(onRemote(f, 'src/a.js'), 'one\n');

  writeFileSync(join(f.dir, STATE_FILE), '{ broken');
  assert.equal(hook(f), null);
  const garbage = run(f, [script('mid-checkpoint.mjs'), 'hook'], 'not json');
  assert.deepEqual([garbage.code, garbage.out], [0, '']);
});

test('a finished section whose save did not go through is named by the retry', () => {
  const away = fixture();
  git(away.work, 'remote', 'set-url', 'origin', join(away.dir, 'nowhere.git'));
  mark(away, '1.1', '1.2');
  hook(away);
  git(away.work, 'remote', 'set-url', 'origin', away.origin);
  fiveMinutesPass(away);
  hook(away);
  assert.match(lastBody(away), /^Relevo-Tasks: 1\.1, 1\.2$/m);
  const refused = fixture();
  put(refused.work, '.github/workflows/x.yml', 'name: x\n');
  mark(refused, '1.1', '1.2');
  hook(refused);
  assert.deepEqual(subjects(refused), []);
  rmSync(join(refused.work, '.github'), { recursive: true });
  fiveMinutesPass(refused);
  hook(refused);
  assert.match(lastBody(refused), /^Relevo-Tasks: 1\.1, 1\.2$/m);
});

test('a launch left armed by another session, or too old, is removed: no commit, no push, no output', () => {
  for (const leave of [
    (f) => hook(f, { session_id: 's1', agent_id: undefined, agent_type: undefined, tool_input: { command: 'node "x/mid-checkpoint.mjs" begin --decision e30=' } }),
    (f) => writeFileSync(join(f.dir, STATE_FILE), JSON.stringify({ ...state(f), began: state(f).began - MAX_AGE_MS - 1 })),
  ]) {
    const f = fixture();
    leave(f);
    mark(f, '1.1', '1.2');
    const head = git(f.work, 'rev-parse', 'HEAD');
    assert.equal(hook(f, { session_id: 's2' }), null);
    assert.equal(git(f.work, 'rev-parse', 'HEAD'), head);
    assert.deepEqual(subjects(f), []);
    assert.equal(existsSync(join(f.dir, STATE_FILE)), false);
  }
});

test('Scenario: No build in progress - nothing is done and nothing is printed', () => {
  const f = fixture({ arm: false });
  put(f.work, 'src/a.js', 'one\n');
  mark(f, '1.1', '1.2');
  assert.equal(hook(f), null, 'no launch was begun');
  begin(f);
  assert.equal(hook(f, { agent_id: undefined, agent_type: undefined }), null, 'the main session');
  assert.equal(hook(f, { agent_type: 'relevo:qa-code' }), null, 'another agent');
  assert.equal(run(f, [script('mid-checkpoint.mjs'), 'end']).code, 0);
  assert.equal(existsSync(join(f.dir, STATE_FILE)), false);
  assert.equal(hook(f), null, 'the launch ended');
  assert.deepEqual(subjects(f), []);
});

test('Scenario: A Direct build - its only launch gets the same checkpoints', () => {
  const f = fixture({ record: false });
  mark(f, '1.1', '1.2');
  hook(f);
  assert.deepEqual(subjects(f), ['wip: checkpoint 1/1 (#7)']);
  assert.match(lastBody(f), /^Relevo-Tasks: 1\.1, 1\.2$/m);
});

test('Scenario: A retry after QA - the 5 minute checkpoints apply to a launch with every task already saved', () => {
  const f = fixture({ arm: false });
  mark(f, '1.1', '1.2', '2.1', '2.2');
  run(f, [script('checkpoint.mjs'), '--decision', b64(DECISION), '--k', '2', '--of', '2', '--tasks', '1.1,1.2,2.1,2.2']);
  begin(f);
  put(f.work, 'src/fix.js', 'fixed\n');
  hook(f);
  assert.equal(subjects(f).length, 1, 'the named sections are not saved again');
  fiveMinutesPass(f);
  hook(f);
  assert.deepEqual(subjects(f), ['wip: checkpoint 2/2 (#7)', 'wip: checkpoint 2/2 (#7)']);
  assert.equal(onRemote(f, 'src/fix.js'), 'fixed\n');
});

test('Scenario: The machine dies in the middle of a launch - the last checkpoint is on the branch', () => {
  const f = fixture();
  put(f.work, 'src/a.js', 'one\n');
  mark(f, '1.1', '1.2');
  hook(f, { cwd: join(f.work, 'src') });
  rmSync(f.work, { recursive: true });
  const clone = join(dirname(f.origin), 'clone');
  git(dirname(f.origin), 'clone', '-q', '-b', BRANCH, f.origin, clone);
  assert.equal(readFileSync(join(clone, 'src/a.js'), 'utf8'), 'one\n');
  const pending = JSON.parse(spawnSync(process.execPath, [script('task-groups.mjs'), TASKS], { cwd: clone, encoding: 'utf8' }).stdout);
  assert.deepEqual(pending.groups.flatMap((g) => g.tasks), ['2.1', '2.2']);
});

test('Scenario: A section already saved when the launch ends - the final checkpoint commits nothing', () => {
  const f = fixture();
  put(f.work, 'src/a.js', 'one\n');
  mark(f, '1.1', '1.2');
  hook(f);
  run(f, [script('mid-checkpoint.mjs'), 'end']);
  const final = run(f, [script('checkpoint.mjs'), '--decision', b64(DECISION), '--k', '1', '--of', '2', '--tasks', '1.1,1.2']);
  assert.equal(final.code, 0);
  assert.equal(subjects(f).length, 1);
});

test('Scenario: Replicas and Antigravity - a change with a replica task is not saved in the middle of a launch', () => {
  const f = fixture({ arm: false, tasks: '## 1. A\n\n- [x] 1.1 a\n\n## 2. B\n\n- [ ] 2.1 [replica] b\n' });
  put(f.work, 'src/a.js', 'one\n');
  assert.equal(begin(f).armed, false);
  assert.equal(hook(f), null);
  assert.deepEqual(subjects(f), []);
});

test('two calls at once: the one that finds the lock does nothing, and a stale lock is taken over', () => {
  const f = fixture();
  mark(f, '1.1', '1.2');
  const lock = join(f.dir, LOCK_FILE);
  writeFileSync(lock, '1');
  hook(f);
  assert.deepEqual(subjects(f), []);
  const old = new Date(Date.now() - LOCK_STALE_MS - 1000);
  utimesSync(lock, old, old);
  hook(f);
  assert.equal(subjects(f).length, 1);
  assert.equal(existsSync(lock), false);
});

test('on another branch nothing is committed and the branch is not changed', () => {
  const f = fixture();
  git(f.work, 'checkout', '-q', '-b', 'elsewhere');
  mark(f, '1.1', '1.2');
  fiveMinutesPass(f);
  hook(f);
  assert.equal(git(f.work, 'rev-parse', '--abbrev-ref', 'HEAD').trim(), 'elsewhere');
  assert.equal(git(f.work, 'log', '-1', '--format=%s').trim(), 'docs: specification for #7');
});

test('begin and end ask for their arguments, and begin never fails a build', () => {
  const f = fixture({ arm: false });
  assert.equal(run(f, [script('mid-checkpoint.mjs'), 'begin']).code, 2);
  assert.equal(run(f, [script('mid-checkpoint.mjs'), 'what']).code, 2);
  const bad = run(f, [script('mid-checkpoint.mjs'), 'begin', '--decision', 'garbage']);
  assert.equal(bad.code, 0);
  assert.equal(JSON.parse(bad.out).armed, false);
});

test('the plugin runs the hook after each tool call, also a failed one, and the Antigravity hooks do not change', () => {
  const { hooks } = JSON.parse(readFileSync(new URL('../hooks/hooks.json', import.meta.url), 'utf8'));
  for (const event of ['PostToolUse', 'PostToolUseFailure']) {
    assert.deepEqual(hooks[event], [{ matcher: '*', hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/mid-checkpoint.mjs" hook', timeout: 90 }] }], event);
  }
  assert.doesNotMatch(JSON.stringify(hooksManifest('/plugin')), /PostToolUse|mid-checkpoint/);
});
