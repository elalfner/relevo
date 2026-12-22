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
import { gatherFacts } from '../scripts/lib/recovery-facts.mjs';
import { resumeState } from '../scripts/lib/resume-check.mjs';
import { deleteBranch, retryableBranches, webRetry } from '../scripts/lib/retry-branch.mjs';
import { stateDir, worktreePath } from '../scripts/lib/worktree-path.mjs';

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
else if (a.includes('--slurp') && process.env.STALL) out([[{ user: { type: 'Bot' }, body: process.env.STALL }]]);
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

    // A resume that finished no task stops the kept work too, approved again or not.
    const STALL = renderMessage('build_failed', { assignee: 'ana', issue: 7, title: 'Counter', finding: 'f', branch: 'feature/7-counter', reason: 'run limit reached', branch_state: 'kept', stalled: true, limit_turns: 100, limit_minutes: 50, limit_cost: 5 });
    for (const [labels, READY_AT] of [['relevo:build-failed', '2026-10-17T10:00:00Z'], ['relevo:build-failed,relevo:ready', '2026-10-17T10:00:00Z']]) {
      const stalled = spawnSync('node', [S('go-plan.mjs'), '--repo', 'o/r', '--place', 'local', '--only', '7', ...resumeAfterApproval()], { cwd: root, encoding: 'utf8', env: { ...env, PATH: `${stubs}:/usr/bin:/bin`, LABEL: labels, READY_AT, STALL } });
      const said = stalled.status === 0 ? JSON.parse(stalled.stdout).decisions[0] : { action: 'refused', reason: stalled.stderr };
      assert.notEqual(said.action, 'start', labels);
      assert.match(said.reason, /limits\.run_max_/, labels);
    }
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

// A github project on a session on the web: `gh issue view` is refused there, and only `gh api` answers. `TIP` is the subject of the only
// commit of the branch of the issue on the remote; without it there is no branch.
function webProject(name) {
  const root = join(scratch, name);
  const stubs = join(scratch, `${name}-bin`);
  mkdirSync(root);
  mkdirSync(stubs);
  symlinkSync(process.execPath, join(stubs, 'node'));
  const issue = { number: 7, title: 'Counter', body: BODY, state: 'open', labels: [{ name: 'relevo:build-failed' }], assignees: [{ login: 'ana' }], updated_at: '2026-10-16T10:00:00Z' };
  writeFileSync(join(stubs, 'gh'), `#!/usr/bin/env node
const a = process.argv.slice(2);
const issue = ${JSON.stringify(issue)};
const tip = process.env.TIP;
if (process.env.LABEL) issue.labels = process.env.LABEL.split(',').map((name) => ({ name }));
const path = a.find((x) => x.startsWith('repos/')) ?? '';
const out = (v) => process.stdout.write(JSON.stringify(v));
if (a[0] === 'issue' && !process.env.CLAUDE_CODE_REMOTE) out({ ...issue, state: 'OPEN' });
else if (a[0] !== 'api') { process.stderr.write('GraphQL: refused in this session'); process.exit(1); }
else if (a[1] === 'user') out({ login: 'ana' });
else if (a[1] === 'graphql') out({ data: { repository: { issue: { lastEditedAt: null } } } });
else if (path.endsWith('/permission')) out({ permission: 'write' });
else if (path.includes('/timeline')) out([[{ event: 'labeled', label: { name: 'relevo:ready' }, actor: { login: 'ana' }, created_at: '2026-10-15T10:00:00Z' }]]);
else if (path === 'repos/o/r/issues/7') out(issue);
else if (path.includes('matching-refs')) out(tip ? [{ ref: 'refs/heads/feature/7-counter' }] : []);
else if (path.includes('/git/ref/')) out({});
else if (path.includes('/compare/')) out({ total_commits: 1, commits: [{ sha: 'a'.repeat(40), commit: { message: tip } }] });
else if (path.includes('labels=relevo%3Abuild-failed')) out([[issue]]);
else if (a.includes('--slurp')) out([[]]);
else out([]);
`);
  chmodSync(join(stubs, 'gh'), 0o755);
  const at = (...args) => assert.equal(spawnSync('git', args, { cwd: root, env, encoding: 'utf8' }).status, 0, args.join(' '));
  writeFileSync(join(root, 'relevo.yml'), 'limits:\n  run_max_cost: 5\nteam:\n  spec_writer: ana\n  members: [ana]\n');
  at('init', '-q', '-b', 'dev');
  at('add', 'relevo.yml');
  at('commit', '-q', '-m', 'init');
  const exec = (script, args, extra = {}) => spawnSync('node', [S(script), ...args], { cwd: root, encoding: 'utf8', env: { ...env, PATH: `${stubs}:/usr/bin:/bin`, ...extra } });
  return { root, at, exec };
}

test('Scenario: Every command shows the recovery - go-plan and recovery.mjs agree in a session on the web', () => {
  const { exec } = webProject('web');
  for (const [tip, what] of [['', 'no branch'], ['docs: specification for #7', 'only the specification']]) {
    const web = { CLAUDE_CODE_REMOTE: 'true', TIP: tip };
    const shown = exec('recovery.mjs', ['--issue', '7', '--repo', 'o/r'], web);
    assert.equal(shown.status, 0, shown.stderr);
    const { kind, command, line } = JSON.parse(shown.stdout);
    assert.deepEqual([kind, command], ['retry', null], what);
    assert.match(line, /apply ready again on #7/, what);
    const planned = decisionOf(exec('go-plan.mjs', ['--repo', 'o/r', '--place', 'local', '--only', '7'], web));
    assert.deepEqual([planned.action, planned.recovery, planned.command, planned.reason], ['report', kind, command, line], what);
    const forced = exec('go-plan.mjs', ['--repo', 'o/r', '--place', 'local', '--only', '7', '--retry'], web);
    assert.equal(forced.status, 2, what);
    assert.match(forced.stderr, /--retry is not available in a session on the web/, what);
  }
});

test('Scenario: The given command is accepted - in a session on the web the issue is read over REST', () => {
  const { exec } = webProject('web-resume');
  const web = { CLAUDE_CODE_REMOTE: 'true', TIP: `wip: stopped by limit (#7)\n\nIssue-hash: ${issueHash({ title: 'Counter', body: BODY })}` };
  assert.equal(JSON.parse(exec('recovery.mjs', ['--issue', '7', '--repo', 'o/r'], web).stdout).kind, 'resume');
  for (const flags of [['--resume'], []]) {
    const d = decisionOf(exec('go-plan.mjs', ['--repo', 'o/r', '--place', 'local', '--only', '7', ...flags], web));
    assert.equal(d.action, 'start', d.reason);
  }
});

const INJECTED = '$(touch${IFS}X)';

test('Scenario: Retry with a branch - a name that Relevo never gives is not handed back, in a files project', () => {
  project();
  if (branchList()) git('branch', '-q', '-D', ...branchList().split('\n'));
  const name = `feature/1-x${INJECTED}`;
  git('branch', name);
  try {
    for (const flags of [['--retry', '--can-ask'], ['--retry', '--can-ask', '--claim', '--confirm-delete', name], ['--retry']]) {
      const r = plan(flags);
      assert.equal(r.status, 2, flags.join(' '));
      assert.match(r.stderr, /is not a branch Relevo made.*nothing was deleted/);
      assert.equal(r.stdout, '');
    }
    assert.equal(branchList(), name);
    assert.deepEqual(labelsOf(), ['relevo:build-failed']);
  } finally {
    git('branch', '-q', '-D', name);
  }
});

test('Scenario: Retry with a branch - a name that Relevo never gives is not handed back, from the remote', () => {
  const { root, at, exec } = webProject('injected');
  const origin = join(scratch, 'injected.git');
  at('init', '-q', '--bare', origin);
  at('remote', 'add', 'origin', origin);
  const name = `feature/7-x${INJECTED}`;
  at('push', '-q', 'origin', `dev:refs/heads/${name}`);
  const r = exec('go-plan.mjs', ['--repo', 'o/r', '--place', 'local', '--only', '7', '--retry', '--can-ask']);
  assert.equal(r.status, 2, r.stdout);
  assert.match(r.stderr, /is not a branch Relevo made.*nothing was deleted/);
  assert.equal(r.stdout, '');
  const left = spawnSync('git', ['ls-remote', '--heads', 'origin'], { cwd: root, env, encoding: 'utf8' }).stdout;
  assert.ok(left.includes(name), left);
});

test('Scenario: Text from a branch in a posted line - no link, image or address survives in a comment', () => {
  const subject = 'see [a](http://e.vil) ![i](https://e.vil/p.png) www.e.vil (#7) 1/3';
  const found = decideRecovery(facts([subject, SPEC]));
  assert.equal(found.kind, 'undecided');
  const comments = [
    renderMessage('go_use_fix', { issue: 42, line: found.line }),
    renderMessage('build_failed', { local: true, issue: 42, title: 'Counter', finding: 'f', branch: 'feature/42-x', decided: found }),
  ];
  for (const text of comments) {
    assert.match(text, /\(#7\) 1\/3/);
    assert.doesNotMatch(text, /\]\(|!\[|\[a\]|:\/\/|www\./);
  }
});

test('Scenario: The last resume finished no task - the comment counts its own stall, not the one of an older comment', () => {
  project();
  branchWith(['docs: specification for #1', 'wip: checkpoint 1/3 (#1)']);
  const { limits } = loadConfig(readFileSync(join(dir, 'relevo.yml'), 'utf8')).config;
  const stalled = { reason: 'run limit reached', branch_state: 'kept', stalled: true, limit_turns: limits.run_max_turns ?? 'none', limit_minutes: limits.run_max_minutes, limit_cost: limits.run_max_cost ?? 'none' };
  writeFileSync(join(scratch, 'old.md'), comment(stalled));
  const comments = join(dir, '.relevo/issues/1.md');
  const before = readFileSync(comments, 'utf8');
  tracker('comment-add', '1', '--body-file', join(scratch, 'old.md'));
  try {
    assert.equal(JSON.parse(node('recovery.mjs', ['--issue', '1']).stdout).kind, 'raise-limit');
    const progressed = comment({ reason: 'run limit reached', branch_state: 'kept' });
    assert.match(progressed, /\/relevo:go 1\b/);
    assert.doesNotMatch(progressed, /raise/i);
    assert.match(comment(stalled), /raise /);
  } finally {
    writeFileSync(comments, before);
  }
});

test("Scenario: A stalled resume on a person's machine - the comment being posted replaces the older record, wherever it is posted from", () => {
  const marker = '#42 "t" stopped ❌\n<!-- relevo:stalled {"turns":"none","minutes":50,"cost":5} -->';
  const gh = (args) => {
    const path = args[1];
    if (args[0] === 'issue') return JSON.stringify({ number: 42, title: 't', body: 'b', state: 'OPEN', labels: [{ name: 'relevo:build-failed' }] });
    if (path.includes('matching-refs')) return JSON.stringify([{ ref: 'refs/heads/feature/42-x' }]);
    if (path.includes('/compare/')) return JSON.stringify({ total_commits: 1, commits: [{ sha: 'a'.repeat(40), commit: { message: 'wip: checkpoint 1/2 (#42)' } }] });
    if (path.includes('/comments')) return JSON.stringify([[{ user: { type: 'User' }, author_association: 'MEMBER', body: marker }]]);
    return '{}';
  };
  const stalledWith = (env, posting) => gatherFacts({ issue: 42, config, gh, repo: 'o/r', git: () => '', env, posting, stranded: () => false }).stalled;
  for (const env of [{ GITHUB_ACTIONS: 'true' }, {}]) {
    assert.notEqual(stalledWith(env, undefined), null);
    assert.equal(stalledWith(env, null), null);
  }
});

test('Scenario: Fix on a resume, or go on a fix - an interactive go stops with the line before it makes a worktree', () => {
  const rule = read('skills/go/SKILL.md').split('\n').find((l) => l.startsWith('**The recovery of a failed build.**'));
  assert.match(rule, /kind` is `fix`, `retry`, `raise-limit` or `undecided` and `\$ARGUMENTS` has neither `--retry` nor `--resume`/);
  assert.match(rule, /show its `line` once and stop, before any worktree is made/);
});

test('Scenario: Retry from a local build or a worktree of the person - a confirmed retry takes the worktree of an ended run off the branch', () => {
  project();
  if (branchList()) git('branch', '-q', '-D', BRANCH);
  branchWith(['docs: specification for #1']);
  const kept = worktreePath(dir, 1);
  git('worktree', 'add', '-q', kept, BRANCH);
  tracker('state-set', '1', '--add', 'relevo:ready');
  tracker('state-set', '1', '--remove', 'relevo:ready');
  const retry = ['--can-ask', '--retry', '--confirm-delete', BRANCH];
  try {
    // With no recorded end a run may be at work there.
    const held = plan(retry);
    assert.ok(held.status === 2 && held.stderr.includes(kept), held.stderr);
    assert.equal(branchList(), BRANCH);
    mkdirSync(stateDir(dir, 1), { recursive: true });
    writeFileSync(join(stateDir(dir, 1), 'ended.json'), '{"status":1}');
    assert.equal(decisionOf(plan(['--can-ask', '--retry'])).report, 'confirm_delete');
    assert.equal(decisionOf(plan(retry)).action, 'start');
    assert.equal(branchList(), '');
    const at = (...args) => run('git', args, { cwd: kept }).stdout.trim();
    assert.equal(at('rev-parse', 'HEAD'), git('rev-parse', 'main'), 'it can be entered again');
  } finally {
    git('worktree', 'remove', '--force', kept);
    rmSync(stateDir(dir, 1), { recursive: true, force: true });
  }
});

test("Scenario: A stalled resume on a person's machine - the comment a person posts records it, and the recovery read afterwards agrees", () => {
  const root = join(scratch, 'person');
  const stubs = join(scratch, 'person-bin');
  mkdirSync(root);
  mkdirSync(stubs);
  symlinkSync(process.execPath, join(stubs, 'node'));
  const posted = join(root, 'comments.json');
  writeFileSync(posted, '[]');
  writeFileSync(join(stubs, 'gh'), `#!/usr/bin/env node
const a = process.argv.slice(2);
const issue = { number: 7, title: 'Counter', body: ${JSON.stringify(BODY)}, state: 'open', labels: [{ name: 'relevo:build-failed' }] };
const path = a.find((x) => x.startsWith('repos/')) ?? '';
const out = (v) => process.stdout.write(JSON.stringify(v));
if (a[0] === 'issue') out({ ...issue, state: 'OPEN' });
else if (path.includes('matching-refs')) out([{ ref: 'refs/heads/feature/7-x' }]);
else if (path.includes('/compare/')) out({ total_commits: 1, commits: [{ sha: 'abc1234', commit: { message: 'wip: stopped by limit (#7)\\n\\nIssue-hash: ${issueHash({ title: 'Counter', body: BODY })}' } }] });
else if (path.includes('/comments')) out([require('fs').readFileSync(${JSON.stringify(posted)}, 'utf8')].map(JSON.parse));
else out({});
`);
  chmodSync(join(stubs, 'gh'), 0o755);
  writeFileSync(join(root, 'relevo.yml'), 'limits:\n  run_max_cost: 5\n');
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: root, env }).status, 0);
  const options = { cwd: root, env: { ...env, PATH: `${stubs}:/usr/bin:/bin`, GITHUB_REPOSITORY: 'o/r' } };
  const data = { assignee: 'ana', issue: 7, title: 'Counter', finding: 'f', branch: 'feature/7-x', branch_state: 'kept', reason: 'run limit reached', stalled: true, limit_turns: 100, limit_minutes: 90, limit_cost: 5 };
  const comment = () => node('render-message.mjs', ['build_failed', '--read-recovery'], { ...options, input: JSON.stringify(data) });
  const recovery = () => JSON.parse(node('recovery.mjs', ['--issue', '7'], options).stdout);
  const person = (body, author_association) => ({ user: { type: 'User' }, author_association, body });
  const post = (...comments) => writeFileSync(posted, JSON.stringify(comments));
  const first = comment();
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /resuming again will not help/);
  assert.match(first.stdout, /<!-- relevo:stalled \{"turns":100,"minutes":90,"cost":5\} -->/);
  for (const role of ['OWNER', 'MEMBER', 'COLLABORATOR']) {
    post(person(first.stdout, role));
    const now = recovery();
    assert.equal(now.kind, 'raise-limit', role);
    assert.ok(first.stdout.includes(now.line.replace(/ \([^()]*\)\.$/, '')), `${now.line}\n${first.stdout}`);
  }
  // Anyone else's record changes nothing: it neither blocks nor lifts the block of a trusted one.
  for (const role of ['CONTRIBUTOR', 'NONE', undefined]) {
    post(person(first.stdout, role));
    assert.equal(recovery().kind, 'resume', String(role));
  }
  post(person(first.stdout, 'OWNER'), person('#7 "Counter" stopped ❌', 'NONE'));
  assert.equal(recovery().kind, 'raise-limit');
});

test('Scenario: Unjudged work is resumed without a flag - a build that left tasks unfinished keeps its work as unjudged', () => {
  const failure = read('skills/go/SKILL.md').split('## Failure path')[1].split('## Steps')[0];
  assert.match(failure, /For the reasons `run limit reached` and `tasks left unfinished`[^.]*the message is `wip: stopped by limit \(#<issue>\)`[^.]*`Issue-hash: <issue_hash>`/);
  for (const [language, unjudged] of [['en', /holds the work done before the stop/], ['es', /tiene el trabajo hecho antes de detenerse/]]) {
    const text = renderMessage('build_failed', { local: true, issue: 42, title: 't', finding: 'f', branch: 'feature/42-x', branch_state: 'kept', reason: 'tasks left unfinished' }, language);
    assert.match(text, unjudged);
    assert.match(text, /(next step|siguiente paso): \/relevo:go 42 /);
  }
  const log = `a\x1fwip: stopped by limit (#42)\x1fIssue-hash: ${'b'.repeat(64)}\x1e`;
  assert.equal(resumeState({ git: (args) => (args[0] === 'log' ? log : ''), base: 'dev', branch: 'feature/42-x', issue: 42, issueHash: 'b'.repeat(64) }).state, 'resume');
  for (const guide of ['docs/guide.md', 'docs/guide.es.md']) assert.match(read(guide), /`wip: stopped by limit`[^.]*(left tasks unfinished|dejó tareas sin terminar)/, guide);
});

test('Scenario: Retry with a branch - on GitHub, confirm_delete keeps the branch and the yes removes it from the remote and here', () => {
  const { at, root, exec } = webProject('retry-github');
  const origin = join(scratch, 'retry-github.git');
  at('init', '-q', '--bare', origin);
  at('remote', 'add', 'origin', origin);
  at('push', '-q', 'origin', 'dev');
  const branch = 'feature/7-counter';
  at('branch', branch);
  at('push', '-q', 'origin', branch);
  const branches = () => ['for-each-ref', 'ls-remote'].map((cmd) => spawnSync('git', cmd === 'ls-remote' ? [cmd, '--heads', 'origin', branch] : [cmd, `refs/heads/${branch}`], { cwd: root, env, encoding: 'utf8' }).stdout !== '');
  const plan = (...flags) => exec('go-plan.mjs', ['--repo', 'o/r', '--place', 'local', '--only', '7', '--can-ask', '--retry', ...flags]);

  const asked = decisionOf(plan());
  assert.deepEqual([asked.action, asked.report, asked.branch], ['report', 'confirm_delete', branch]);
  assert.deepEqual(branches(), [true, true]);

  // An issue that did not fail keeps its branch: nothing is asked, with the yes or without anybody to ask.
  for (const flags of [[], ['--confirm-delete', branch]]) {
    for (const extra of [['--can-ask'], []]) {
      const d = decisionOf(exec('go-plan.mjs', ['--repo', 'o/r', '--place', 'local', '--only', '7', '--retry', ...extra, ...flags], { LABEL: 'relevo:ready' }));
      assert.deepEqual([d.action, d.reason], ['skip', 'only an open issue labelled build-failed can be retried']);
    }
  }
  assert.deepEqual(branches(), [true, true]);

  assert.equal(decisionOf(plan('--confirm-delete', branch)).action, 'start');
  assert.deepEqual(branches(), [false, false]);
});

test('Scenario: Retry of an issue that has not failed - a files project asks nothing and deletes nothing', () => {
  project();
  if (branchList()) git('branch', '-q', '-D', BRANCH);
  git('branch', BRANCH);
  tracker('state-set', '1', '--add', 'relevo:ready', '--remove', 'relevo:build-failed');
  try {
    for (const flags of [['--can-ask', '--retry'], ['--retry'], ['--can-ask', '--retry', '--claim', '--confirm-delete', BRANCH]]) {
      const d = decisionOf(plan(flags));
      assert.deepEqual([d.action, d.reason], ['skip', 'only an open issue labelled build-failed can be retried'], flags.join(' '));
    }
    assert.equal(branchList(), BRANCH);
    assert.deepEqual(labelsOf(), ['relevo:ready']);
  } finally {
    tracker('state-set', '1', '--add', 'relevo:build-failed', '--remove', 'relevo:ready');
  }
});

test('Scenario: Every command shows the recovery - status reads it, in a files project and on GitHub', () => {
  project();
  branchWith(['wip: rejected by QA (#1)']);
  const files = node('status.mjs', []);
  assert.equal(files.status, 0, files.stderr);
  assert.match(files.stdout, /#1 Counter \[build failed\] -> \/relevo:fix 1$/m);

  const { exec } = webProject('status-github');
  const github = exec('status.mjs', ['--repo', 'o/r', '--json'], { TIP: 'wip: rejected by QA (#7)' });
  assert.equal(github.status, 0, github.stderr);
  assert.match(github.stdout, /\/relevo:fix 7/);
  assert.doesNotMatch(github.stdout, /\/relevo:go 7/);
});
