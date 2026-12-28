import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadConfig } from '../scripts/lib/config.mjs';
import { issueHash } from '../scripts/lib/issue-hash.mjs';
import { decideRecovery } from '../scripts/lib/recovery.mjs';
import { keptRecovery, recoveryOf } from '../scripts/lib/recovery-facts.mjs';
import { STALE_TEXT } from '../scripts/lib/resume-check.mjs';

const CLI = fileURLToPath(new URL('../scripts/recovery.mjs', import.meta.url));
const SPEC = 'docs: specification for #7';
const CHECKPOINT = 'wip: checkpoint 1/2 (#7)';
const LIMIT = 'wip: stopped by limit (#7)';
const REJECTED = 'wip: rejected by QA (#7)';
const FINISHED = 'feat: add the total (#7)';

// The facts of a failed build whose branch holds `subjects`, newest first.
const failed = (subjects, extra = {}) => ({
  issue: 7,
  state: 'build-failed',
  base: 'dev',
  branch: subjects ? 'feature/7-x' : null,
  commits: subjects ? subjects.map((subject) => ({ subject })) : null,
  resume: subjects ? { state: 'resume', reason: null } : null,
  ...extra,
});
const given = (facts, options) => {
  const { kind, command } = decideRecovery(facts, options);
  return [kind, command];
};
const unresumable = (reason) => ({ resume: { state: 'existing', reason } });

test('Scenario: Unjudged work is resumed without a flag', () => {
  assert.deepEqual(given(failed([CHECKPOINT, SPEC])), ['resume', '/relevo:go 7']);
  assert.deepEqual(given(failed([LIMIT, CHECKPOINT, SPEC])), ['resume', '/relevo:go 7']);
  assert.equal(decideRecovery(failed([LIMIT, SPEC])).line, 'Your next step: /relevo:go 7 (the assignee): it continues the build from where it stopped and builds only the pending tasks (in the cloud, apply relevo:go).');
  assert.match(decideRecovery(failed([LIMIT, SPEC]), { language: 'es' }).line, /^Tu siguiente paso: \/relevo:go 7 .*continúa el build/);
});

test('Scenario: No branch is built from the beginning without a flag', () => {
  assert.deepEqual(given(failed(null)), ['rebuild', '/relevo:go 7']);
});

test('Scenario: A branch with no commit of its own does not stop the next build - built again with no flag, not a retry', () => {
  const empty = failed([], { resume: { state: 'empty', reason: 'the branch has no commit over the base' } });
  assert.deepEqual(given(empty), ['rebuild', '/relevo:go 7']);
  assert.doesNotMatch(decideRecovery(empty).line, /--retry|there is no branch/);
});

test('Scenario: An empty branch in a session on the web - it does not ask the person to delete that branch', () => {
  const found = decideRecovery(failed([], { web: true, repo: 'o/r' }));
  assert.deepEqual([found.kind, found.command], ['retry', null]);
  assert.match(found.line, /apply ready again on #7 .*\/relevo:go 7 without --retry/);
  assert.doesNotMatch(found.line, /delete|feature\/7-x/);
});

test('stranded work in the kept worktree is resumed, with a branch or without one, but not over rejected work', () => {
  assert.deepEqual(given(failed(null, { stranded: true })), ['resume', '/relevo:go 7']);
  assert.deepEqual(given(failed([SPEC], { stranded: true, ...unresumable('the tip of the branch is not a checkpoint') })), ['resume', '/relevo:go 7']);
  assert.deepEqual(given(failed([REJECTED, SPEC], { stranded: true })), ['fix', '/relevo:fix 7']);
});

test('judged work is a fix: rejected by QA, finished, or changes requested by a reviewer', () => {
  assert.deepEqual(given(failed([REJECTED, CHECKPOINT, SPEC], unresumable('a commit'))), ['fix', '/relevo:fix 7']);
  assert.deepEqual(given(failed([FINISHED, CHECKPOINT, SPEC], unresumable('a commit'))), ['fix', '/relevo:fix 7']);
  assert.deepEqual(given(failed(["Merge remote-tracking branch 'origin/dev' into feature/7-x", 'fix: round the total (#7)', FINISHED, SPEC], unresumable('a commit'))), ['fix', '/relevo:fix 7']);
  assert.deepEqual(given({ issue: 7, state: 'changes-requested' }), ['fix', '/relevo:fix 7']);
  assert.deepEqual(decideRecovery({ issue: 7, state: 'changes-requested' }).facts, ['the issue is changes-requested']);
});

test('a branch with only the specification, or built for an older text of the issue, is a retry', () => {
  assert.deepEqual(given(failed([SPEC], unresumable('the tip of the branch is not a checkpoint'))), ['retry', '/relevo:go 7 --retry']);
  assert.deepEqual(given(failed([CHECKPOINT, SPEC], unresumable(STALE_TEXT.changed))), ['retry', '/relevo:go 7 --retry']);
  assert.deepEqual(given(failed([LIMIT, SPEC], unresumable(STALE_TEXT.noHash))), ['retry', '/relevo:go 7 --retry']);
});

test('Scenario: The last resume finished no task - raise a limit or split the issue, and no command to run again', () => {
  const found = decideRecovery(failed([LIMIT, SPEC], { stalled: { raise: ['run_max_minutes'] } }));
  assert.deepEqual([found.kind, found.command], ['raise-limit', null]);
  assert.match(found.line, /raise limits\.run_max_minutes in relevo\.yml, or split the issue/);
  assert.doesNotMatch(found.line, /\/relevo:/);
});

test('Scenario: A stalled resume that left work - raise a limit until one is higher, with a branch or without one', () => {
  for (const over of [{}, { branch: null, commits: null }]) {
    const found = decideRecovery(failed([LIMIT, SPEC], { ...over, stranded: true, stalled: { raise: ['run_max_minutes'] } }));
    assert.deepEqual([found.kind, found.command], ['raise-limit', null]);
    assert.equal(decideRecovery(failed([LIMIT, SPEC], { ...over, stranded: true })).kind, 'resume');
  }
});

test('a merge of the base branch is nobody\'s work, and a merge of another branch is a person\'s', () => {
  assert.equal(decideRecovery(failed(["Merge branch 'dev' into feature/7-x", FINISHED])).kind, 'fix');
  assert.equal(decideRecovery(failed(["Merge branch 'other' into feature/7-x", FINISHED])).kind, 'undecided');
});

test('Scenario: Foreign commits or unreadable facts - says so once, lists the facts, asks one question and names no command', () => {
  const foreign = decideRecovery(failed([CHECKPOINT, 'fix typo by hand {n} $&', SPEC]));
  assert.deepEqual([foreign.kind, foreign.command], ['undecided', null]);
  assert.equal(foreign.line, 'Your next step (the assignee): Relevo cannot decide how #7 continues; it saw: the issue is build-failed; the branch is feature/7-x; its last commit is "wip: checkpoint 1/2 (#7)"; it has a commit that is not Relevo\'s: "fix typo by hand {n} $&". Do you want to keep what is there, or start over?');
  const unreadable = decideRecovery(failed([CHECKPOINT], { commits: null, unreadable: ['commits'] }));
  assert.deepEqual([unreadable.kind, unreadable.command], ['undecided', null]);
  assert.match(unreadable.line, /the commits of the branch could not be read/);
  const noLabels = decideRecovery({ issue: 7, unreadable: ['labels'] }, { language: 'es' });
  assert.equal(noLabels.kind, 'undecided');
  assert.match(noLabels.line, /no se pudo leer las etiquetas del issue/);
  assert.equal(noLabels.line.match(/\?/g).length, 1);
  assert.doesNotMatch(noLabels.line, /\/relevo:/);
});

test('an issue with no failed build has no recovery', () => {
  assert.deepEqual(decideRecovery({ issue: 7, state: 'built' }), { kind: 'none', command: null, line: null, facts: ['the issue is built'], branch: null });
});

// ---------- the facts, with an injected gh (a github project)

const YML = 'limits:\n  run_max_cost: 5\n  run_max_minutes: 50\nlanguage: en\n';
const config = loadConfig(YML).config;
const TEXT = { title: 'Add the total', body: 'As a buyer' };
const HASH = issueHash(TEXT);

function github({ label = 'relevo:build-failed', commits = null, comments = [], broken = null } = {}) {
  return (args) => {
    const path = args[0] === 'api' ? args[1] : args.join(' ');
    if (broken && path.includes(broken)) throw new Error('HTTP 502');
    if (path.startsWith('issue view 7 ')) return JSON.stringify({ number: 7, ...TEXT, state: 'OPEN', labels: [{ name: label }] });
    if (path.includes('/matching-refs/')) return JSON.stringify(commits ? [{ ref: 'refs/heads/feature/7-x' }] : []);
    if (path.includes('/git/ref/heads/')) return '{}';
    if (path.includes('/compare/')) return JSON.stringify({ total_commits: commits.length, commits: [...commits].reverse().map((message, i) => ({ sha: `${i}`.repeat(40), commit: { message } })) });
    if (path.includes('/comments')) return JSON.stringify([comments]);
    throw new Error(`unexpected call: ${path}`);
  };
}
const ask = (options, extra = {}) => recoveryOf({ issue: 7, config, gh: github(options), repo: 'o/r', git: () => assert.fail('a github project reads the remote'), env: {}, stranded: () => false, ...extra });
const comment = (body) => ({ user: { type: 'Bot' }, body: `#7 "Add the total" stopped ❌\n\n${body}` });
const hashed = (subject, hash = HASH) => `${subject}\n\nIssue-hash: ${hash}`;

test('Scenario: The comment and the branch disagree - the labels and the branch decide, not what the comment says to do', () => {
  const found = ask({ commits: [hashed(LIMIT), SPEC], comments: [comment('Your next step: /relevo:fix 7')] });
  assert.deepEqual([found.kind, found.command, found.branch], ['resume', '/relevo:go 7', 'feature/7-x']);
});

test('Scenario: The failure comment is missing or cannot be read - the labels and the branch alone decide', () => {
  assert.equal(ask({ commits: [hashed(CHECKPOINT), SPEC] }).kind, 'resume');
  assert.equal(ask({ commits: [hashed(CHECKPOINT), SPEC], broken: '/comments' }).kind, 'resume');
});

test('the facts of a github project: no branch, another text, the recorded limits and what cannot be read', () => {
  assert.equal(ask({}).kind, 'rebuild');
  assert.equal(ask({ commits: [hashed(CHECKPOINT, 'b'.repeat(64)), SPEC] }).kind, 'retry');
  const stalled = comment('<!-- relevo:stalled {"turns":100,"minutes":50,"cost":5} -->');
  assert.equal(ask({ commits: [hashed(LIMIT), SPEC], comments: [stalled] }).kind, 'raise-limit');
  assert.equal(ask({ commits: [hashed(LIMIT), SPEC], comments: [comment('<!-- relevo:stalled {"turns":100,"minutes":20,"cost":5} -->')] }).kind, 'resume');
  for (const broken of ['issue view', '/matching-refs/', '/compare/']) {
    assert.equal(ask({ commits: [hashed(LIMIT), SPEC], broken }).kind, 'undecided', broken);
  }
  assert.equal(ask({}, { stranded: () => true }).kind, 'resume');
  assert.equal(ask({ label: 'relevo:built' }, {}).kind, 'none');
});

// ---------- a files project, read with git from its local branches, through the command line

const put = (dir, path, text) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};

function filesProject(t) {
  const root = mkdtempSync(join(tmpdir(), 'relevo-recovery-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'app');
  mkdirSync(dir);
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'dev');
  git('config', 'user.email', 'a@b');
  git('config', 'user.name', 't');
  put(dir, 'relevo.yml', `${YML}tracker: files\ngit_provider: local\n`);
  put(dir, '.relevo/issues/7.md', `# ${TEXT.title}\n\n${TEXT.body}\n`);
  put(dir, '.git/relevo/issues/7.json', JSON.stringify({ labels: ['relevo:build-failed'] }));
  git('add', '.');
  git('commit', '-qm', 'base');
  return { dir, git };
}
const run = (cwd, ...args) => spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });

test('the command prints the recovery of a files project from its local branch', (t) => {
  const { dir, git } = filesProject(t);
  const read = () => {
    const r = run(dir, '--issue', '7');
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  assert.deepEqual([read().kind, read().command], ['rebuild', '/relevo:go 7']);
  git('checkout', '-q', '-b', 'feature/7-x');
  git('commit', '-qm', SPEC, '--allow-empty');
  assert.equal(read().kind, 'retry');
  git('commit', '-qm', 'a change by hand', '--allow-empty');
  const found = read();
  assert.equal(found.kind, 'undecided');
  assert.match(found.line, /a change by hand/);
});

test('Scenario: An issue that does not exist - a files project says there is none; one that cannot be read is undecided', (t) => {
  const { dir } = filesProject(t);
  for (const [args, line] of [[[], '#99: there is no such issue (no .relevo/issues/99.md)'], [['--language', 'es'], '#99: no existe ese issue (no hay .relevo/issues/99.md)']]) {
    const r = run(dir, '--issue', '99', ...args);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), { kind: 'none', command: null, line, facts: [], branch: null });
  }
  // The file is there and cannot be read: a folder in its place.
  mkdirSync(join(dir, '.relevo/issues/8.md'));
  assert.equal(JSON.parse(run(dir, '--issue', '8').stdout).kind, 'undecided');
});

test('Scenario: An issue that does not exist - a 404 or an unresolved number on GitHub says so; any other failure is undecided', () => {
  const answering = (stderr, extra = {}) => recoveryOf({ issue: 7, config, gh: () => { throw Object.assign(new Error('Command failed'), { stderr }); }, repo: 'o/r', git: () => '', env: {}, stranded: () => false, ...extra });
  // A session on the web (gh-web.mjs), then the two wordings of `gh`.
  for (const stderr of ['HTTP 404: Not Found\n', 'GraphQL: Could not resolve to an issue or pull request with the number of 7. (repository.issue)\n', 'GraphQL: Could not resolve to an Issue with the number of 7.\n']) {
    // Also when the caller knows the state, as the failure comment does.
    for (const extra of [{}, { state: 'build-failed' }]) {
      const found = answering(stderr, extra);
      assert.deepEqual([found.kind, found.command, found.line], ['none', null, '#7: there is no such issue, or this session cannot see it'], stderr);
    }
  }
  assert.equal(answering('HTTP 404: Not Found\n', { language: 'es' }).line, '#7: no existe ese issue, o esta sesión no puede verlo');
  // Over REST a deleted issue answers 410; a repository with issues disabled answers 410 too, and that is not a missing issue.
  assert.equal(answering('HTTP 410: This issue was deleted\n').kind, 'none');
  for (const stderr of ['HTTP 410: Issues are disabled for this repo\n', 'HTTP 410: Issues has been disabled in this repository.\n']) {
    assert.equal(answering(stderr).kind, 'undecided', stderr);
  }
  for (const stderr of ['HTTP 401: Bad credentials\n', 'HTTP 502: Bad Gateway\n', 'error connecting to api.github.com\n', "GraphQL: Could not resolve to a Repository with the name 'o/r'. (repository)\n", 'HTTP 404: Not Found (https://ghe.example/api/graphql)\n']) {
    assert.equal(answering(stderr).kind, 'undecided', stderr);
  }
});

test('the command refuses bad arguments and a folder with no relevo.yml', (t) => {
  const { dir } = filesProject(t);
  const bad = run(dir, '--issue', 'x');
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /usage: recovery\.mjs/);
  const none = run(dirname(dir), '--issue', '7');
  assert.equal(none.status, 2);
  assert.match(none.stderr, /relevo\.yml not found/);
});

test('Scenario: A session on the web gets one answer - in Spanish, with a branch and without one', () => {
  const at = (subjects) => decideRecovery(failed(subjects, { web: true, repo: 'o/r' }), { language: 'es' });
  const branch = at([SPEC]);
  assert.deepEqual([branch.kind, branch.command], ['retry', null]);
  assert.equal(branch.line, '#7: una sesión en la web no puede borrar la rama feature/7-x, así que bórrala en https://github.com/o/r/branches, luego pon ready otra vez en #7 (quítala primero si está puesta) y ejecuta /relevo:go 7 sin --retry');
  const none = at(null);
  assert.deepEqual([none.kind, none.command], ['retry', null]);
  assert.equal(none.line, '#7: una sesión en la web no puede construirlo de nuevo con la aprobación anterior, así que pon ready otra vez en #7 (quítala primero si está puesta) y ejecuta /relevo:go 7 sin --retry');
});

test('a recovery that cannot be read puts no raw error into a comment that is posted; the terminal keeps it', () => {
  for (const [language, fixed] of [['en', 'The recovery of #0 could not be read.'], ['es', 'No se pudo leer la recuperación de #0.']]) {
    // The number 0 is no issue: the reading throws.
    const asked = { issue: 0, config: { tracker: 'files', language }, configPath: join(tmpdir(), 'relevo.yml') };
    assert.equal(keptRecovery({ ...asked, posting: null }).line, fixed);
    assert.match(keptRecovery(asked).line, /needs the number of an issue/);
  }
});
