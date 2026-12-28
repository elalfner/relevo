// What `go` does with the recovery of a failed build (the planner, the flags and the deletion of a branch on a retry).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../scripts/lib/config.mjs';
import { planGo } from '../scripts/lib/plan.mjs';
import { deleteBranch, issueBranches, webRetry } from '../scripts/lib/retry-branch.mjs';

const BODY = '## Summary\n\nA counter.\n\n## Scenarios\n\n- **WHEN** the user taps\n- **THEN** the counter goes up\n\n## Edge cases\n\n- at 99: shows 100\n\n## Out of scope\n\n- saving it\n';
const { config } = loadConfig('limits:\n  run_max_cost: 5\nteam:\n  spec_writer: persona-a\n  members: [persona-a]\n');

const failed = (over = {}) => ({ number: 42, title: 'Summary screen', body: BODY, state: 'open', labels: ['relevo:build-failed'], assignees: ['persona-a'], milestone: null, ready_at: '2026-10-15T10:00:00Z', ready_by: 'persona-a', has_branch: true, resume_check: { state: 'resume', reason: null }, ...over });
const rec = (kind, command = null) => ({ issue: 42, kind, command, line: `line of ${kind}` });
const local = (issue, over) => planGo({ config, issues: [issue], permissions: { 'persona-a': 'write' }, place: 'local', person: 'persona-a', only: 42, ...over }).decisions[0];

test('Scenario: Unjudged work is resumed without a flag', () => {
  const d = local(failed(), { recovery: rec('resume', '/relevo:go 42') });
  assert.equal(d.action, 'start');
  assert.equal(d.resume, true);
});

test('Scenario: No branch is built from the beginning without a flag', () => {
  const d = local(failed({ has_branch: false, resume_check: null }), { recovery: rec('rebuild', '/relevo:go 42') });
  assert.equal(d.action, 'start');
  assert.equal(d.resume, undefined);
});

test('Scenario: Fix on a resume, or go on a fix - go changes nothing and says the line of the recovery once', () => {
  for (const [kind, label] of [['fix', 'relevo:build-failed'], ['retry', 'relevo:build-failed'], ['undecided', 'relevo:build-failed'], ['raise-limit', 'relevo:build-failed'], ['fix', 'relevo:changes-requested']]) {
    const d = local(failed({ labels: [label] }), { recovery: rec(kind) });
    assert.deepEqual([d.action, d.reason, d.labels, d.comment], ['report', `line of ${kind}`, { add: [], remove: [] }, null], kind);
  }
});

test('Scenario: Resume forced on judged work - it gives the fix command', () => {
  const d = local(failed(), { resume: { issue: 42, by: 'persona-a' }, recovery: rec('fix', '/relevo:fix 42') });
  assert.deepEqual([d.action, d.reason, d.command], ['report', 'line of fix', '/relevo:fix 42']);
});

test('Scenario: A contradiction is a defect', () => {
  const issue = failed({ resume_check: { state: 'existing', reason: 'boom' } });
  for (const over of [{}, { resume: { issue: 42, by: 'persona-a' } }]) {
    const d = local(issue, { ...over, recovery: rec('resume', '/relevo:go 42') });
    assert.match(d.reason, /defect of Relevo/);
    assert.doesNotMatch(d.reason, /\/relevo:/);
  }
});

test('the cloud takes the same recovery: judged work is not resumed, and the comment carries its line', () => {
  const issue = failed({ labels: ['relevo:build-failed', 'relevo:go'], go_by: 'persona-a' });
  const d = planGo({ config, issues: [issue], permissions: { 'persona-a': 'write' }, recovery: rec('fix', '/relevo:fix 42') }).decisions[0];
  assert.equal(d.action, 'refuse');
  assert.equal(d.comment.data.line, 'line of fix');
  assert.equal(planGo({ config, issues: [issue], permissions: { 'persona-a': 'write' }, recovery: rec('resume', '/relevo:go 42') }).decisions[0].action, 'start');
});

test('a retry in a session on the web has its own wording: the branches page and a new ready', () => {
  const text = webRetry({ issue: 42, branch: 'feature/42-x', repo: 'acme/app' });
  assert.match(text, /https:\/\/github\.com\/acme\/app\/branches/);
  assert.match(text, /apply ready again on #42/);
  assert.doesNotMatch(text, /git push|go 42 --retry/);
});

test('deleteBranch removes only the named branch of that issue on the remote', (t) => {
  const origin = mkdtempSync(join(tmpdir(), 'relevo-del-'));
  t.after(() => rmSync(origin, { recursive: true, force: true }));
  const run = (cwd) => (args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  run(origin)(['init', '-q', '-b', 'dev']);
  run(origin)(['commit', '-q', '--allow-empty', '-m', 'init']);
  for (const b of ['feature/4-a', 'feature/42-b']) run(origin)(['branch', b]);
  const clone = mkdtempSync(join(tmpdir(), 'relevo-del-clone-'));
  t.after(() => rmSync(clone, { recursive: true, force: true }));
  execFileSync('git', ['clone', '-q', origin, clone]);
  const git = run(clone);
  for (const branch of ['feature/42-b', 'dev', 'feature/4-missing']) assert.throws(() => deleteBranch({ issue: 4, branch, git }), /nothing was deleted/);
  assert.deepEqual(issueBranches({ issue: 4, git }), ['feature/4-a']);
  deleteBranch({ issue: 4, branch: 'feature/4-a', git });
  assert.deepEqual(issueBranches({ issue: 4, git }), []);
  assert.deepEqual(issueBranches({ issue: 42, git }), ['feature/42-b']);
});

// --- end to end on a files project (no remote, no gh) ---
const S = (name) => new URL(`../scripts/${name}`, import.meta.url).pathname;
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'relevo-recovery-go-')));
test.after(() => rmSync(scratch, { recursive: true, force: true }));
const bin = join(scratch, 'bin');
mkdirSync(bin);
symlinkSync(process.execPath, join(bin, 'node'));
writeFileSync(join(bin, 'gh'), '#!/bin/sh\nexit 1\n');
chmodSync(join(bin, 'gh'), 0o755);
const dir = join(scratch, 'project');
mkdirSync(dir);
const env = {
  ...process.env, PATH: `${bin}:/usr/bin:/bin`, HOME: scratch, GITHUB_REPOSITORY: '', GH_TOKEN: '', GITHUB_ACTIONS: '', RELEVO_UNATTENDED: '', CLAUDE_CODE_REMOTE: '',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null',
};
const run = (cmd, args) => spawnSync(cmd, args, { cwd: dir, encoding: 'utf8', env });
const node = (script, ...args) => run('node', [S(script), ...args]);
const git = (...a) => { const r = run('git', a); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
const plan = (...flags) => node('go-plan.mjs', '--place', 'local', '--only', '1', ...flags);
const decisionOf = (r) => { assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout).decisions[0]; };
const labelsOf = () => JSON.parse(node('tracker.mjs', 'issue-get', '1', '--fields', 'labels').stdout).labels.map((l) => l.name).sort();
let branch;

test('Scenario: Retry with a branch - one question names it; no changes nothing, yes deletes it and claims the issue', () => {
  writeFileSync(join(scratch, 'answers.json'), JSON.stringify({ platforms: { web: { stack: 'vue', path: '.', targets: ['web'] } }, cost: 5, language: 'en' }));
  assert.equal(node('init-local.mjs', 'apply', '--answers', join(scratch, 'answers.json')).status, 0);
  writeFileSync(join(scratch, 'body.md'), BODY);
  node('tracker.mjs', 'issue-create', '--title', 'Counter', '--body-file', join(scratch, 'body.md'));
  git('add', '-f', '.relevo/issues/1.md');
  git('commit', '-q', '-m', 'issue #1: Counter', '--', '.relevo/issues/1.md');
  node('tracker.mjs', 'state-set', '1', '--add', 'relevo:ready');
  branch = decisionOf(plan()).branch;
  git('branch', branch);
  git('branch', 'feature/10-other');
  node('tracker.mjs', 'state-set', '1', '--add', 'relevo:build-failed', '--remove', 'relevo:ready');

  const asked = decisionOf(plan('--can-ask', '--retry', '--apply', '--claim'));
  assert.deepEqual([asked.action, asked.report, asked.branch], ['report', 'confirm_delete', branch]);
  assert.deepEqual(labelsOf(), ['relevo:build-failed']);

  const wrong = plan('--can-ask', '--retry', '--confirm-delete', 'feature/10-other', '--claim');
  assert.equal(wrong.status, 2);
  assert.match(wrong.stderr, /nothing was deleted/);
  assert.notEqual(git('branch', '--list', 'feature/10-other'), '');
});

test('Scenario: Retry in a run nobody watches', () => {
  for (const flags of [['--retry', '--claim'], ['--retry', '--confirm-delete', branch, '--claim']]) {
    const r = plan(...flags);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /a person runs \/relevo:go 1 --retry on a machine/);
  }
  assert.notEqual(git('branch', '--list', branch), '');
});

test('Scenario: The given command is accepted - and the yes deletes only the branch of the issue', () => {
  const d = decisionOf(plan('--can-ask', '--retry', '--confirm-delete', branch, '--claim'));
  assert.equal(d.action, 'start');
  assert.equal(git('branch', '--list', branch), '');
  assert.notEqual(git('branch', '--list', 'feature/10-other'), '');
  assert.deepEqual(labelsOf(), ['relevo:building', 'relevo:local']);

  // With no branch, `go` with no flag builds it from the beginning.
  node('tracker.mjs', 'state-set', '1', '--add', 'relevo:build-failed', '--remove', 'relevo:building,relevo:local');
  assert.equal(decisionOf(plan('--claim')).action, 'start');
});

test('go on a files project: judged work is not built, and --resume says the fix command', () => {
  node('tracker.mjs', 'state-set', '1', '--add', 'relevo:build-failed', '--remove', 'relevo:building,relevo:local');
  git('switch', '-q', '-c', branch);
  git('commit', '-q', '--allow-empty', '-m', 'wip: rejected by QA (#1)');
  git('switch', '-q', 'main');
  for (const flags of [['--claim'], ['--resume', '--claim']]) {
    const d = decisionOf(plan(...flags));
    assert.equal(d.action, 'skip');
    assert.match(d.reason, /\/relevo:fix 1/);
  }
  assert.deepEqual(labelsOf(), ['relevo:build-failed']);
});
