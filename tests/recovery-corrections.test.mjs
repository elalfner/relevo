// The corrections of the recovery after QA: what the comments and the retry show and delete, one test per scenario.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadConfig } from '../scripts/lib/config.mjs';
import { issueHash } from '../scripts/lib/issue-hash.mjs';
import { renderMessage } from '../scripts/lib/messages.mjs';
import { planGo } from '../scripts/lib/plan.mjs';
import { planFiles } from '../scripts/lib/plan-files.mjs';
import { decideRecovery } from '../scripts/lib/recovery.mjs';
import { resumeState } from '../scripts/lib/resume-check.mjs';
import { deleteBranch, retryableBranches, webRetry } from '../scripts/lib/retry-branch.mjs';
import { worktreePath } from '../scripts/lib/worktree-path.mjs';

const BODY = '## Summary\n\nA counter.\n\n## Scenarios\n\n- **WHEN** the user taps\n- **THEN** the counter goes up\n\n## Edge cases\n\n- at 99: shows 100\n\n## Out of scope\n\n- saving it\n';
const { config } = loadConfig('limits:\n  run_max_cost: 5\nteam:\n  spec_writer: persona-a\n  members: [persona-a]\n');
const failed = (over = {}) => ({ number: 42, title: 'Summary screen', body: BODY, state: 'open', labels: ['relevo:build-failed'], assignees: ['persona-a'], milestone: null, ready_at: '2026-10-15T10:00:00Z', ready_by: 'persona-a', has_branch: true, resume_check: { state: 'existing', reason: 'x' }, ...over });
const facts = (subjects, over = {}) => ({ issue: 42, state: 'build-failed', base: 'dev', branch: 'feature/42-x', commits: subjects.map((subject) => ({ subject })), resume: { state: 'resume', reason: null }, ...over });
const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

// The flags that skills/go gives the run that follows the approval of an edited text, when the recovery chose to resume.
const resumeAfterApproval = () => {
  const bullet = read('skills/go/SKILL.md').split('\n').find((l) => l.trim().startsWith('- On a `build-failed` issue'));
  const found = /`([^`]+)` for a resume/.exec(bullet);
  assert.ok(found, 'skills/go gives no command for a resume after the approval');
  return found[1].split(' ');
};

const SPEC = 'docs: specification for #42';
const CASES = {
  fix: facts(['wip: rejected by QA (#42)', SPEC]),
  retry: facts([SPEC]),
  undecided: facts(['hand edit', SPEC]),
  'raise-limit': facts(['wip: stopped by limit (#42)', SPEC], { stalled: { raise: ['run_max_minutes'] } }),
};

test('Scenario: The cloud comment of a go label shows the recovery', () => {
  for (const language of ['en', 'es']) {
    for (const [kind, given] of Object.entries(CASES)) {
      const recovery = { issue: 42, ...decideRecovery(given, { language }) };
      assert.equal(recovery.kind, kind);
      const issue = failed({ labels: ['relevo:build-failed', 'relevo:go'], go_by: 'persona-a' });
      const { comment } = planGo({ config, issues: [issue], permissions: { 'persona-a': 'write' }, recovery }).decisions[0];
      const text = renderMessage(comment.kind, comment.data, language);
      assert.ok(text.includes(recovery.line), `${kind}/${language}:\n${text}`);
      assert.deepEqual(text.match(/\/relevo:\w+ \d+( --retry)?/g) ?? [], recovery.command ? [recovery.command] : [], `${kind}/${language}:\n${text}`);
      assert.doesNotMatch(text, /delete the remote branch|borra la rama remota|git push/);
    }
  }
});

// --- a files project: no remote, no gh, a real git ---
const S = (name) => fileURLToPath(new URL(`../scripts/${name}`, import.meta.url));
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'relevo-recovery-fix-')));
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
const run = (cmd, args, options = {}) => spawnSync(cmd, args, { cwd: dir, encoding: 'utf8', env, ...options });
const node = (script, args, options) => run('node', [S(script), ...args], options);
const git = (...a) => { const r = run('git', a); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
const tracker = (...a) => { const r = node('tracker.mjs', a); assert.equal(r.status, 0, r.stderr); return r.stdout; };
const plan = (flags, options) => node('go-plan.mjs', ['--place', 'local', '--only', '1', ...flags], options);
const decisionOf = (r) => { assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout).decisions[0]; };
const labelsOf = () => JSON.parse(tracker('issue-get', '1', '--fields', 'labels')).labels.map((l) => l.name).sort();
const branchList = () => git('branch', '--list', 'feature/1-*', '--format=%(refname:short)');
const BRANCH = 'feature/1-counter';
let ready = false;

// One project for the whole file: an issue that was approved, claimed and failed.
function project() {
  if (ready) return;
  writeFileSync(join(scratch, 'answers.json'), JSON.stringify({ platforms: { web: { stack: 'vue', path: '.', targets: ['web'] } }, cost: 5, language: 'en' }));
  assert.equal(node('init-local.mjs', ['apply', '--answers', join(scratch, 'answers.json')]).status, 0);
  writeFileSync(join(scratch, 'body.md'), BODY);
  tracker('issue-create', '--title', 'Counter', '--body-file', join(scratch, 'body.md'));
  git('add', '-f', '.relevo/issues/1.md');
  git('commit', '-q', '-m', 'issue #1: Counter', '--', '.relevo/issues/1.md');
  tracker('state-set', '1', '--add', 'relevo:ready');
  tracker('state-set', '1', '--add', 'relevo:building,relevo:local', '--remove', 'relevo:ready');
  tracker('state-set', '1', '--add', 'relevo:build-failed', '--remove', 'relevo:building,relevo:local');
  ready = true;
}

// The branch of the issue with these commits over the base, newest last.
function branchWith(subjects) {
  if (branchList()) git('branch', '-q', '-D', BRANCH);
  git('switch', '-q', '-c', BRANCH);
  const { title, body } = JSON.parse(tracker('issue-get', '1', '--fields', 'title,body'));
  for (const subject of subjects) git('commit', '-q', '--allow-empty', '-m', subject, '-m', `Issue-hash: ${issueHash({ title, body })}`);
  git('switch', '-q', 'main');
}

const comment = (data) => {
  const r = node('render-message.mjs', ['build_failed', '--read-recovery'], { input: JSON.stringify({ local: true, issue: 1, title: 'Counter', finding: 'f', branch: BRANCH, ...data }) });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};

test('Scenario: The failure comment of a build shows the recovery\'s command', () => {
  project();
  const spec = 'docs: specification for #1';
  const checkpoint = 'wip: checkpoint 1/2 (#1)';
  const limit = 'wip: stopped by limit (#1)';
  const rejected = 'wip: rejected by QA (#1)';
  const shapes = [
    [[spec, checkpoint], '/relevo:go 1'],
    [[spec, limit], '/relevo:go 1'],
    [[spec, rejected], '/relevo:fix 1'],
    [[spec], '/relevo:go 1 --retry'],
  ];
  // What the skill may say about the branch, right or wrong for it: the command is the one of the branch as it is.
  const said = [
    { branch_state: 'pushed' },
    { branch_state: 'kept' },
    { branch_state: 'kept', reason: 'run limit reached' },
    { branch_state: 'existing' },
    { branch_state: 'unsafe', pushed_groups: '1', refused_group: 2 },
    { branch_state: 'pushed', recovery: 'delete-branch' },
    { branch_state: 'pushed', recovery: 'fix', command: '/relevo:fix 1' },
  ];
  for (const [subjects, command] of shapes) {
    branchWith(subjects);
    assert.equal(JSON.parse(node('recovery.mjs', ['--issue', '1']).stdout).command, command);
    for (const data of said) {
      const text = comment(data);
      const next = text.split('\n').find((l) => l.startsWith('Your next step:'));
      assert.equal(next?.match(/\/relevo:\w+ 1( --retry)?/)?.[0], command, `${subjects.at(-1)} ${JSON.stringify(data)}:\n${text}`);
      assert.doesNotMatch(text, /git push|git branch -D|delete the remote branch/);
    }
  }
  // What a person does first keeps its explanation, with the command of the recovery in it.
  branchWith([spec]);
  assert.match(comment({ branch_state: 'not_pushed', recovery: 'restricted', reason: 'restricted file in the diff' }), /rotate any secret in it.*run \/relevo:go 1 --retry on your machine/);
  // A person's commit on the branch: the comment says that it cannot decide and names no command.
  branchWith([spec, 'hand edit']);
  const text = comment({ branch_state: 'existing' });
  assert.match(text, /cannot decide how #1 continues/);
  assert.doesNotMatch(text, /\/relevo:/);
});

test('Scenario: The text changed after the approval', () => {
  const edited = { 42: { ok: true, at: '2026-10-16T10:00:00Z' } };
  const input = { config, issues: [failed()], permissions: { 'persona-a': 'write' }, place: 'local', person: 'persona-a', only: 42, retry: { issue: 42, by: 'persona-a' }, edits: edited };
  for (const [canAsk, report] of [[true, 'approve_edited'], [false, 'retry_edited']]) {
    const d = planGo({ ...input, canAsk }).decisions[0];
    assert.deepEqual([d.action, d.report, d.labels, d.comment], ['report', report, { add: [], remove: [] }, null]);
  }

  // A files project: the hash stored by the approval survives the claim, and the retry compares the text with it.
  project();
  branchWith(['docs: specification for #1']);
  // Edited by hand: the tracker refuses to edit an issue that already has a branch.
  const file = join(dir, '.relevo/issues/1.md');
  writeFileSync(file, readFileSync(file, 'utf8').replace('A counter.', 'A faster counter.'));
  git('commit', '-q', '-m', 'issue #1: a faster counter', '--', '.relevo/issues/1.md');
  const asked = decisionOf(plan(['--can-ask', '--retry', '--claim']));
  assert.deepEqual([asked.action, asked.report], ['report', 'approve_edited']);
  for (const flags of [['--can-ask', '--retry', '--confirm-delete', BRANCH, '--claim'], ['--can-ask', '--retry', '--apply', '--claim']]) assert.equal(decisionOf(plan(flags)).report, 'approve_edited');
  assert.equal(branchList(), BRANCH);
  assert.deepEqual(labelsOf(), ['relevo:build-failed']);

  // Approved again: the retry goes on to ask about the branch.
  tracker('state-set', '1', '--add', 'relevo:ready');
  assert.equal(decisionOf(plan(['--can-ask', '--retry'])).report, 'confirm_delete');
  tracker('state-set', '1', '--remove', 'relevo:ready');
});

test('Scenario: Retry from a local build or a worktree of the person', () => {
  project();
  branchWith(['docs: specification for #1']);
  const worktree = join(scratch, 'mine');
  git('worktree', 'add', '-q', '--detach', worktree, 'main');
  assert.equal(decisionOf(plan(['--can-ask', '--retry'], { cwd: worktree })).report, 'confirm_delete');
  git('worktree', 'remove', '--force', worktree);
  for (const unwatched of [{ RELEVO_UNATTENDED: '1' }, { GITHUB_ACTIONS: 'true' }]) {
    const r = plan(['--can-ask', '--retry', '--confirm-delete', BRANCH, '--claim'], { env: { ...env, ...unwatched } });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /nothing is deleted in a run nobody watches/);
  }
  assert.equal(branchList(), BRANCH);

  const skill = read('skills/go/SKILL.md');
  assert.match(skill, /add `--can-ask` to its commands also with `--local` and also when the worktree step exited 4/);
  assert.match(skill, /run the command without `--apply --claim` and with `--can-ask`/);
});

test('Scenario: The local branch goes too', () => {
  // A remote and a clone that holds the branch of an earlier build.
  const origin = join(scratch, 'origin');
  const clone = join(scratch, 'clone');
  mkdirSync(origin);
  const at = (cwd) => (args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  at(origin)(['init', '-q', '-b', 'dev']);
  at(origin)(['commit', '-q', '--allow-empty', '-m', 'init']);
  at(origin)(['branch', 'feature/4-a']);
  at(scratch)(['clone', '-q', origin, clone]);
  const here = at(clone);
  here(['branch', 'feature/4-a', 'origin/feature/4-a']);
  here(['branch', 'feature/4-only-here']);
  const worktree = join(scratch, 'holder');
  here(['worktree', 'add', '-q', worktree, 'feature/4-a']);

  assert.deepEqual(retryableBranches({ issue: 4, git: here }), ['feature/4-a', 'feature/4-only-here']);
  assert.throws(() => deleteBranch({ issue: 4, branch: 'feature/4-a', git: here }), (e) => e.message.includes(worktree) && /nothing was deleted/.test(e.message));
  assert.deepEqual(retryableBranches({ issue: 4, git: here }), ['feature/4-a', 'feature/4-only-here']);
  assert.match(here(['ls-remote', '--heads', 'origin']), /feature\/4-a/);

  here(['worktree', 'remove', worktree]);
  deleteBranch({ issue: 4, branch: 'feature/4-a', git: here });
  deleteBranch({ issue: 4, branch: 'feature/4-only-here', git: here });
  assert.deepEqual(retryableBranches({ issue: 4, git: here }), []);

  // The planner stops before it asks, and names the folder.
  project();
  branchWith(['docs: specification for #1']);
  const held = join(scratch, 'held');
  git('worktree', 'add', '-q', held, BRANCH);
  const r = plan(['--can-ask', '--retry', '--confirm-delete', BRANCH, '--claim']);
  assert.equal(r.status, 2);
  assert.ok(r.stderr.includes(held), r.stderr);
  assert.equal(branchList(), BRANCH);
  assert.deepEqual(labelsOf(), ['relevo:build-failed']);
  git('worktree', 'remove', held);
});

test('Scenario: A files project listed without an issue number', () => {
  const list = [{ number: 7, title: 't', body: BODY, state: 'OPEN', labels: [{ name: 'relevo:build-failed' }] }];
  const [d] = planFiles({ config, tracker: { issueList: () => list } }).decisions;
  assert.deepEqual([d.action, d.reason], ['skip', 'the last build failed: /relevo:go 7 chooses what follows']);
});

test('Scenario: Retry and resume are never given together', () => {
  assert.match(read('skills/go/SKILL.md'), /`kind` is `resume` and `\$ARGUMENTS` has neither `--retry` nor `--resume`, pass `--resume`/);
  assert.doesNotMatch(read('skills/go/SKILL.md'), /only when there is no branch|--retry` when nothing was pushed/);
});

test('Scenario: fix asks the recovery before anything else', () => {
  const body = read('skills/fix/SKILL.md');
  const asked = body.indexOf('scripts/recovery.mjs --issue <issue>');
  assert.ok(asked > body.indexOf('scripts/fix-state.mjs') && asked > 0, 'right after the state check');
  for (const later of ['git branch -r --list', 'issue-folder.mjs resolve', '`git switch <branch>`']) {
    assert.ok(asked < body.indexOf(later), later);
  }
});

// --- only the approved text is built: a rebuild and a resume are held to it as a retry is ---
const edit = (from) => {
  const file = join(dir, '.relevo/issues/1.md');
  const text = readFileSync(file, 'utf8');
  writeFileSync(file, text.replace('## Summary\n', `## Summary\n\n${from}\n`));
  git('commit', '-q', '-m', `issue #1: ${from}`, '--', '.relevo/issues/1.md');
};
const reportOf = (flags, options) => { const d = decisionOf(plan(flags, options)); return [d.action, d.report ?? null]; };
const unattended = { env: { ...env, RELEVO_UNATTENDED: '1' } };

test('Scenario: The text changed before a rebuild or a resume - a files project with no flag', () => {
  project();
  if (branchList()) git('branch', '-q', '-D', BRANCH);
  edit('Edited before a rebuild.');
  for (const [flags, options] of [[['--claim', '--apply']], [['--can-ask', '--claim', '--apply'], unattended]]) {
    assert.deepEqual(reportOf(flags, options), ['skip', null]);
  }
  assert.deepEqual(reportOf(['--can-ask', '--claim', '--apply']), ['report', 'approve_edited']);
  assert.deepEqual(labelsOf(), ['relevo:build-failed']);

  // Approved: the run with the same flags builds, from a `build-failed` issue that is `ready` again.
  tracker('state-set', '1', '--add', 'relevo:ready');
  assert.deepEqual(reportOf(['--can-ask']), ['start', null]);
});

test('Scenario: Declining after approving again - the approval stays and a later edit is asked about', () => {
  project();
  branchWith(['docs: specification for #1']);
  edit('Approved, then declined.');
  tracker('state-set', '1', '--add', 'relevo:ready');
  assert.deepEqual(reportOf(['--can-ask', '--retry']), ['report', 'confirm_delete']);
  tracker('state-set', '1', '--remove', 'relevo:ready');
  assert.deepEqual(reportOf(['--can-ask', '--retry']), ['report', 'confirm_delete']);
  edit('Edited after the decline.');
  assert.deepEqual(reportOf(['--can-ask', '--retry']), ['report', 'approve_edited']);

  // A failed build with no stored approval (a record of an earlier version) has nothing to show: it is asked about.
  const record = join(dir, '.git/relevo/issues/1.json');
  writeFileSync(record, JSON.stringify({ ...JSON.parse(readFileSync(record, 'utf8')), hash: null }));
  assert.deepEqual(reportOf(['--can-ask', '--retry']), ['report', 'approve_edited']);
  git('branch', '-q', '-D', BRANCH);
  assert.deepEqual(reportOf(['--claim'], unattended), ['skip', null]);
  assert.deepEqual(labelsOf(), ['relevo:build-failed']);
});

test('Scenario: The text changed before a resume of stranded work - a files project', () => {
  project();
  branchWith(['docs: specification for #1']);
  tracker('state-set', '1', '--add', 'relevo:ready');
  tracker('state-set', '1', '--remove', 'relevo:ready');
  edit('Edited while the work is stranded.');
  const kept = worktreePath(dir, 1);
  git('worktree', 'add', '-q', kept, BRANCH);
  writeFileSync(join(kept, 'counter.txt'), 'counter\n');
  try {
    for (const flags of [['--claim'], ['--resume', '--claim']]) assert.deepEqual(reportOf(flags), ['skip', null], flags.join(' '));
    for (const flags of [['--can-ask'], ['--can-ask', '--resume']]) assert.deepEqual(reportOf(flags), ['report', 'approve_edited'], flags.join(' '));
    assert.deepEqual(labelsOf(), ['relevo:build-failed']);
  } finally {
    git('worktree', 'remove', '--force', kept);
  }
});

test('Scenario: Approving keeps what the recovery chose - a files project', () => {
  project();
  branchWith(['docs: specification for #1']);
  tracker('state-set', '1', '--add', 'relevo:ready');
  tracker('state-set', '1', '--remove', 'relevo:ready');
  edit('Edited, then approved, while the work is stranded.');
  const kept = worktreePath(dir, 1);
  git('worktree', 'add', '-q', kept, BRANCH);
  writeFileSync(join(kept, 'counter.txt'), 'counter\n');
  const recovery = () => JSON.parse(node('recovery.mjs', ['--issue', '1']).stdout).kind;
  try {
    assert.equal(recovery(), 'resume');
    assert.deepEqual(reportOf(['--can-ask', '--claim', '--apply']), ['report', 'approve_edited']);

    // Approved. With `ready` on the issue the recovery reads nothing, so the run has to keep what was chosen before the question.
    tracker('state-set', '1', '--add', 'relevo:ready');
    assert.equal(recovery(), 'none');
    const d = decisionOf(plan([...resumeAfterApproval(), '--claim']));
    assert.equal(d.action, 'start');
    assert.deepEqual(d.stranded, { worktree: kept, files: 1 });
  } finally {
    git('worktree', 'remove', '--force', kept);
    tracker('state-set', '1', '--add', 'relevo:build-failed', '--remove', 'relevo:building,relevo:local');
  }
});

test('Scenario: The text changed before a rebuild or a resume - a GitHub planner', () => {
  const base = { config, permissions: { 'persona-a': 'write' }, place: 'local', person: 'persona-a', only: 42 };
  const later = { 42: { ok: true, at: '2026-10-16T10:00:00Z' } };
  const web = { 42: { ok: true, at: '2026-10-16T10:00:00Z', any_change: true } };
  const rec = (kind) => ({ issue: 42, kind, command: '/relevo:go 42', line: 'x' });
  const cases = [
    { recovery: rec('rebuild'), issue: failed({ has_branch: false, resume_check: null }) },
    { recovery: rec('resume'), issue: failed({ resume_check: { state: 'resume', reason: null } }) },
    { resume: { issue: 42, by: 'persona-a' }, recovery: rec('resume'), issue: failed({ resume_check: { state: 'resume', reason: null } }) },
  ];
  for (const { issue, ...over } of cases) {
    const d = (canAsk, edits) => planGo({ ...base, ...over, issues: [issue], canAsk, edits }).decisions[0];
    for (const [canAsk, edits, report] of [[true, later, 'approve_edited'], [false, later, 'retry_edited'], [true, web, 'retry_edited']]) {
      const got = d(canAsk, edits);
      assert.deepEqual([got.action, got.report, got.labels, got.comment], ['report', report, { add: [], remove: [] }, null], `${over.recovery.kind} ${report}`);
    }
    assert.doesNotMatch(d(false, later).reason, /--retry/);
  }
});

test('Scenario: The text changed before a rebuild or a resume - go-plan on GitHub, unwatched and on the web', () => {
  // A clone with a kept worktree and a `gh` that answers for one `build-failed` issue, edited after `ready`.
  const root = join(scratch, 'github');
  const stubs = join(scratch, 'github-bin');
  mkdirSync(root);
  mkdirSync(stubs);
  symlinkSync(process.execPath, join(stubs, 'node'));
  const issue = { number: 7, title: 'Counter', body: BODY, state: 'open', labels: [{ name: 'relevo:build-failed' }], assignees: [{ login: 'ana' }], updated_at: '2026-10-16T10:00:00Z' };
  writeFileSync(join(stubs, 'gh'), `#!/usr/bin/env node
const a = process.argv.slice(2);
const issue = ${JSON.stringify(issue)};
if (process.env.LABEL) issue.labels = process.env.LABEL.split(',').map((name) => ({ name }));
const path = a.find((x) => x.startsWith('repos/')) ?? '';
const out = (v) => process.stdout.write(JSON.stringify(v));
if (a[0] === 'issue') out({ ...issue, state: 'OPEN' });
else if (a[1] === 'user') out({ login: 'ana' });
else if (a[1] === 'graphql') out({ data: { repository: { issue: { lastEditedAt: issue.updated_at } } } });
else if (path.endsWith('/permission')) out({ permission: 'write' });
else if (path.includes('/timeline')) out([[{ event: 'labeled', label: { name: 'relevo:ready' }, actor: { login: 'ana' }, created_at: process.env.READY_AT ?? '2026-10-15T10:00:00Z' }]]);
else if (path === 'repos/o/r/issues/7') out(issue);
else if (path.includes('matching-refs')) out([]);
else if (a.includes('--slurp')) out([[]]);
else out([]);
`);
  chmodSync(join(stubs, 'gh'), 0o755);
  const at = (...args) => assert.equal(spawnSync('git', args, { cwd: root, env, encoding: 'utf8' }).status, 0, args.join(' '));
  writeFileSync(join(root, 'relevo.yml'), 'limits:\n  run_max_cost: 5\nteam:\n  spec_writer: ana\n  members: [ana]\n');
  at('init', '-q', '-b', 'dev');
  at('add', 'relevo.yml');
  at('commit', '-q', '-m', 'init');
  at('update-ref', 'refs/remotes/origin/dev', 'HEAD');
  const decide = (flags, extra = {}) => decisionOf(spawnSync('node', [S('go-plan.mjs'), '--repo', 'o/r', '--place', 'local', '--only', '7', ...flags], { cwd: root, encoding: 'utf8', env: { ...env, PATH: `${stubs}:/usr/bin:/bin`, ...extra } }));
  const run = (flags, extra) => {
    const d = decide(flags, extra);
    return [d.action, d.report ?? null];
  };
  assert.deepEqual(run(['--can-ask']), ['report', 'approve_edited']);
  assert.deepEqual(run(['--can-ask'], { RELEVO_UNATTENDED: '1' }), ['report', 'retry_edited']);
  assert.deepEqual(run([]), ['report', 'retry_edited']);

  // `--resume` on an issue that did not fail has no branch check: on the web the last change is read, as for any approved issue.
  assert.deepEqual(run(['--resume'], { CLAUDE_CODE_REMOTE: 'true', LABEL: 'relevo:ready' }), ['unapproved', null]);

  // Stranded work has no hash on a branch, so on the web too the last change is read.
  const kept = worktreePath(root, 7);
  at('worktree', 'add', '-q', '-b', 'feature/7-counter', kept, 'dev');
  writeFileSync(join(kept, 'counter.txt'), 'counter\n');
  try {
    assert.deepEqual(run(['--resume'], { CLAUDE_CODE_REMOTE: 'true' }), ['report', 'retry_edited']);

    // Approved again: the run keeps the resume, so the kept work is assessed and no ordinary build is planned over it.
    const approved = decide(resumeAfterApproval(), { LABEL: 'relevo:build-failed,relevo:ready', READY_AT: '2026-10-17T10:00:00Z' });
    assert.equal(approved.action, 'start', approved.reason);
    assert.deepEqual(approved.stranded, { worktree: kept, files: 1 });
  } finally {
    rmSync(kept, { recursive: true, force: true });
  }
});

test('Scenario: Text from a branch in a posted line', () => {
  const branch = 'feature/42-@acme/all`<!--x-->';
  const subject = "Merge branch 'dev' into feature/42-a @acme/all <!-- x --> `y`";
  const found = decideRecovery(facts([subject, SPEC], { branch }));
  // A merge of the base is one only into a plain branch name: with more after it, it is somebody's commit.
  assert.equal(found.kind, 'undecided');
  const stale = decideRecovery(facts([SPEC, 'wip: checkpoint 1/2 (#42)'], { branch, resume: { state: 'existing', reason: `a commit: "${subject}"` } }));
  for (const text of [found.line, ...found.facts, stale.line, ...stale.facts]) assert.doesNotMatch(text, /@acme\/all `|@|<!--|-->|`y`|all`/, text);

  const log = ['a', `wip: checkpoint 1/1 (#42) ${subject}`, ''].join('\x1f') + '\x1e';
  const { reason } = resumeState({ git: (args) => (args[0] === 'log' ? log : ''), base: 'dev', branch: 'feature/42-x', issue: 42, issueHash: 'h' });
  assert.match(reason, /not one of Relevo's/);
  assert.doesNotMatch(reason, /@|<|`/);
  assert.doesNotMatch(webRetry({ issue: 42, branch, repo: 'o/r' }), /@|<|`/);
});

test('Scenario: No page or script sends the person to delete a branch by hand', () => {
  const manual = /delete the remote branch (and|then)|borra la rama remota|--resume` continues from it|--resume` continúa desde ahí|only when no branch was left|solo cuando no quedó rama|--resume again|add --retry when/;
  for (const page of ['docs/guide.md', 'docs/guide.es.md', 'docs/execution.md', 'docs/execution.es.md', 'docs/configuration.md', 'docs/configuration.es.md',
    'scripts/branch-work.mjs', 'scripts/lib/branch-worktree.mjs', 'scripts/lib/install-deps.mjs', 'scripts/lib/stranded-work.mjs']) {
    assert.doesNotMatch(read(page), manual, page);
  }
  const skill = read('skills/go/SKILL.md');
  assert.match(skill, /On a `build-failed` issue \(`--retry`, or no flag when the recovery resumes or rebuilds\)/);
  assert.match(skill, /`--can-ask` alone for a rebuild, which gets neither `--resume` nor `--retry`/);
  assert.match(skill, /With `--local` and no `--retry`, check it here first/);
});
