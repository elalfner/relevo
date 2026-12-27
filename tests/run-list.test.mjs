// The restricted list a run was started with (restricted.json, in the state folder) holds in every script that judges a path.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRunList, saveRunList } from '../scripts/lib/run-list.mjs';
import { assessKept } from '../scripts/lib/stranded-run.mjs';
import { fingerprints, saveBaseline } from '../scripts/lib/tree-baseline.mjs';
import { stateDir, worktreePath } from '../scripts/lib/worktree-path.mjs';

const S = (name) => fileURLToPath(new URL(`../scripts/${name}`, import.meta.url));
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'relevo-run-list-')));
test.after(() => rmSync(scratch, { recursive: true, force: true }));
const env = {
  ...process.env, HOME: scratch, RELEVO_PROGRESS_DIR: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null',
};
const CONFIG = 'limits:\n  run_max_cost: 5\nplatforms:\n  app:\n    path: .\n    stack: flutter\n    targets: [android]\n    checks:\n      analyze: "true"\n      test: "true"\n';
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const put = (dir, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
};
let count = 0;
/** A repository whose `relevo.yml` does not restrict `vault.txt`. */
function repo(files = {}) {
  const dir = join(scratch, `r${(count += 1)}`);
  put(dir, { 'relevo.yml': CONFIG, ...files });
  git(dir, 'init', '-q', '-b', 'dev');
  git(dir, 'add', '.');
  git(dir, 'commit', '-qm', 'base');
  return dir;
}
/** The state folder of a run, with `record` as the text of its restricted.json. */
function state(record) {
  const dir = join(scratch, `s${(count += 1)}`);
  put(dir, record === null ? { keep: '' } : { 'restricted.json': record });
  return dir;
}
const node = (cwd, dir, script, ...args) => spawnSync('node', [S(script), ...args], { cwd, env: { ...env, RELEVO_PROGRESS_DIR: dir }, encoding: 'utf8' });

const conflicted = () => {
  const dir = repo({ 'apps/vault.txt': '1\n' });
  git(dir, 'switch', '-q', '-c', 'side');
  put(dir, { 'apps/vault.txt': '2\n' });
  git(dir, 'commit', '-qam', 'side');
  git(dir, 'switch', '-q', 'dev');
  put(dir, { 'apps/vault.txt': '3\n' });
  git(dir, 'commit', '-qam', 'dev');
  assert.throws(() => git(dir, 'merge', '-q', 'side'));
  return dir;
};
const ISSUE = { 'issue.md': '## Summary\n\nx\n' };

/** Each script, what it works on, the file the record restricts there, and what it answers because of the record. */
const SCRIPTS = [
  ['validation-gate.mjs', () => repo({ 'vault.txt': 'x\n' }), ['--base', 'dev'], 'vault.txt', (r, dir) => {
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const receipt = JSON.parse(readFileSync(join(dir, '.relevo-receipt', 'receipt.json'), 'utf8'));
    assert.match(JSON.stringify(receipt.scans.find((s) => s.name === 'restricted files versioned')), /vault\.txt/);
  }],
  ['validation-gate.mjs', () => { const dir = repo(); put(dir, { 'vault.txt': 'x\n' }); return dir; }, ['--base', 'dev', '--files', 'vault.txt'], 'vault.txt', (r, dir) => {
    assert.doesNotMatch(git(dir, 'status', '--porcelain'), /^ A vault\.txt$/m, 'not marked for the diff');
  }],
  ['restricted-check.mjs', () => repo({ 'vault.txt': 'x\n' }), [], 'vault.txt', (r) => {
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /vault\.txt {2}restricted file/);
  }],
  ['conflict-scope.mjs', conflicted, ['--handoff', '--within', 'apps', '--change', '1-x'], 'apps/vault.txt', (r) => {
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.deepEqual(JSON.parse(r.stdout).outside.map((o) => o.path), ['apps/vault.txt']);
  }],
  ['intent-to-add.mjs', () => { const dir = repo(); put(dir, { 'vault.txt': 'x\n' }); return dir; }, ['vault.txt'], 'vault.txt', (r, dir) => {
    assert.match(r.stdout, /marked 0 file\(s\)[\s\S]*restricted/, r.stderr);
    assert.equal(git(dir, 'status', '--porcelain'), '?? vault.txt\n');
  }],
  ['preflight.mjs', () => { const dir = repo(); put(dir, { 'vault.txt': 'x\n' }); return dir; }, ['--checks', 'clean-tree'], 'vault.txt', (r) => {
    assert.equal(r.status, 1, r.stdout + r.stderr);
  }, (dir, stateDir) => saveBaseline(stateDir, Object.fromEntries(fingerprints((args) => git(dir, ...args), ['vault.txt'])))],
  ['preflight.mjs', () => { const dir = repo(); git(dir, 'rm', '-q', 'relevo.yml'); git(dir, 'commit', '-qm', 'none'); put(dir, { 'vault.txt': 'x\n' }); return dir; }, ['--checks', 'clean-tree'], 'vault.txt', (r) => {
    assert.equal(r.status, 1, `without a relevo.yml: ${r.stdout}${r.stderr}`);
  }, (dir, stateDir) => saveBaseline(stateDir, Object.fromEntries(fingerprints((args) => git(dir, ...args), ['vault.txt'])))],
  ['design-fetch.mjs', () => repo({ 'vault.txt': 'x\n', 'issue.md': '## Summary\n\nx\n\n## Design reference\n\n- `vault.txt`: the colours\n' }), ['--body-file', 'issue.md'], 'vault.txt', (r, dir) => {
    const manifest = JSON.parse(readFileSync(join(dir, '.relevo-design', 'manifest.json'), 'utf8'));
    assert.match(JSON.stringify(manifest.refused), /restricted file/, r.stdout + r.stderr);
  }],
  ['design-tokens.mjs', () => repo({ 'vault.txt': ':root { --a: #fff; }\n' }), ['--paths', 'vault.txt'], 'vault.txt', (r) => {
    assert.match(r.stdout, /skipped a restricted file: vault\.txt/, r.stderr);
  }],
  ['build-preflight.mjs', () => repo({ ...ISSUE, 'change/tasks.md': '## 1. Work\n\n- [ ] 1.1 Change conf/vault.json to hold the new key\n' }), ['--stage', 'spec', '--issue-file', 'issue.md', '--change-dir', 'change'], 'conf/vault.json', (r) => {
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /conf\/vault\.json/);
    assert.equal(JSON.parse(r.stdout).decision, 'needs-spec');
  }],
];

for (const [script, make, args, restricted, answers, prepare] of SCRIPTS) {
  test(`Scenario: The list of the folder that started the run - ${script} ${args.join(' ')} applies it`, () => {
    const dir = make();
    const run = state(JSON.stringify([restricted]));
    prepare?.(dir, run);
    answers(node(dir, run, script, ...args), dir);
  });

  test(`Scenario: The record of the list cannot be read - ${script} ${args.join(' ')} stops and says so`, () => {
    const dir = make();
    const run = state('["vault.t');
    prepare?.(dir, run);
    const r = node(dir, run, script, ...args);
    // 2 is "could not run", never a finding about the code.
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /recorded restricted paths in .*restricted\.json cannot be read or are damaged/);
  });
}

/** The scripts whose contract is to end with 0: each with arguments that make it read a file through the guard. */
const NEVER_FAIL = [
  ['progress.mjs', 'stop', '--wait', '0'],
  ['run-budget.mjs', 'check', '--config', 'relevo.yml'],
  ['run-cut.mjs', '--file', 'relevo.yml'],
  ['run-output.mjs'],
  ['run-usage.mjs', '--file', 'relevo.yml'],
  ['worktree-cleanup.mjs'],
  ['limit-retry.mjs', '--file', 'relevo.yml'],
  ['model-plan.mjs'],
  ['transcript.mjs', '--file', 'relevo.yml'],
  ['resume-progress.mjs', 'check', '--reason', 'run limit reached', '--done', '0'],
  ['shared-code.mjs', '--base', 'dev'],
  ['unreviewed-commits.mjs', '--base', 'dev', '--commit', 'HEAD'],
  ['tree-baseline.mjs', 'list'],
  ['checkout-check.mjs', '--open', '--issue', '1'],
  ['replica-plan.mjs', 'model', '--target', 'a', '--dev-model', 'sonnet'],
];

/** What each script that documents an answer for a case it cannot decide prints then; the others print nothing. */
const CANNOT_DECIDE = {
  'run-budget.mjs': (a) => a.known === false && a.stop === false && a.notes.length === 1,
  'run-output.mjs': (a) => a.output === false && a.transcript === false,
  'limit-retry.mjs': (a) => a.action === 'stop' && a.reason === 'unreadable',
  'model-plan.mjs': (a) => a.failed === true && /cannot be read/.test(a.reason),
  'resume-progress.mjs': (a) => a.stalled === false,
  'unreviewed-commits.mjs': (a) => a.run === true,
  'replica-plan.mjs': (a) => a.model === 'sonnet' && a.escalate === false,
};

for (const [script, ...args] of NEVER_FAIL) {
  test(`Scenario: The record of the list cannot be read - ${script} says so and ends with 0`, () => {
    const dir = repo({ 'src/a.js': 'a\n' });
    if (script === 'shared-code.mjs') {
      git(dir, 'switch', '-q', '-c', 'work');
      put(dir, { 'src/shared/b.js': 'b\n' });
      git(dir, 'add', '.');
      git(dir, 'commit', '-qm', 'work');
    }
    const run = state('["vault.t');
    // resume-progress.mjs reads relevo.yml only after it finds the record of a start.
    if (script === 'resume-progress.mjs') node(dir, run, script, 'start', '--done', '0');
    // These two read a file only when there is one.
    if (script === 'progress.mjs') put(run, { 'watch.pid': '999999999' });
    if (script === 'checkout-check.mjs') put(dir, { 'evidence/review-state.json': '{}' });
    const r = node(dir, run, script, ...args);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stderr, /recorded restricted paths in .*restricted\.json cannot be read or are damaged/);
    // shared-code.mjs answers only when the record stops it, which is when the branch changed a shared file.
    if (CANNOT_DECIDE[script]) assert.ok(CANNOT_DECIDE[script](JSON.parse(r.stdout)), r.stdout);
    else if (script === 'shared-code.mjs') assert.match(JSON.parse(r.stdout).notes[0], /shared code was not listed/);
  });
}

test('Scenario: A script that promises an answer meets a damaged record - an escalation is not made and unknown usage is said', () => {
  const run = state('["vault.t');
  const step = node(repo(), run, 'model-plan.mjs', 'escalate', '--from', 'sonnet', '--attempt', '2', '--reason', 'gate-red');
  assert.equal(step.status, 0, step.stderr);
  assert.deepEqual({ ...JSON.parse(step.stdout), why: '' }, { model: 'sonnet', escalated: false, why: '' });
  const usage = node(repo(), run, 'run-usage.mjs', '--file', 'relevo.yml', '--unknown-run', 'http://run');
  assert.equal(usage.status, 0, usage.stderr);
  assert.match(usage.stdout, /usage of this run is unknown.*http:\/\/run/);
});

const DIFF = 'diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n';
for (const [name, script, args, status] of [
  ['the scan of a diff', 'scan-diff.mjs', [], 2],
  ['the design tokens', 'design-tokens.mjs', [], 2],
  ['the versioned files, with no relevo.yml', 'restricted-check.mjs', ['--config', 'none.yml'], 2],
  ['a commit, with no relevo.yml', 'commit-change.mjs', ['--message', 'x', '--', 'src/a.js'], 2],
  ['a long command, where 2 is still running', 'long-run.mjs', ['wait', '--id', 't'], 3],
]) {
  test(`Scenario: A check meets a damaged record - ${name}`, () => {
    const dir = repo({ 'src/a.js': 'a\n' });
    if (name.includes('no relevo.yml')) rmSync(join(dir, 'relevo.yml'));
    if (script === 'long-run.mjs') assert.equal(node(dir, state(null), script, 'start', '--id', 't', '--', 'true').status, 0);
    const r = spawnSync('node', [S(script), ...args], { cwd: dir, env: { ...env, RELEVO_PROGRESS_DIR: state('["vault.t') }, encoding: 'utf8', input: DIFF });
    assert.equal(r.status, status, r.stdout + r.stderr);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /^error: the recorded restricted paths in .*restricted\.json cannot be read or are damaged[^\n]*\n$/);
  });
}

test('Scenario: A check meets a damaged record - stranded work in the kept worktree is refused with the file named', () => {
  const root = join(scratch, `k${(count += 1)}`, 'shop');
  const worktree = worktreePath(root, 1);
  put(worktree, { keep: '' });
  put(stateDir(root, 1), { 'restricted.json': '["vault.t' });
  const answer = assessKept({ issue: 1, config: { branches: { base: 'dev' } }, found: { worktree, root }, decision: null, configPath: join(root, 'relevo.yml') });
  assert.equal(answer.state, 'refuse');
  assert.match(answer.message, /^#1 cannot be resumed: the recorded restricted paths in .*restricted\.json/);
});

test('a script that must end with 0 still ends with 2 on a restricted file', () => {
  const r = node(repo({ '.env': 'x\n' }), '', 'run-cut.mjs', '--file', '.env');
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /\.env is a restricted file/);
});

for (const [script, ...args] of [['rescue-local.mjs', '1'], ['rescue-work.mjs', '--decision', 'eA==']]) {
  test(`Scenario: The record of the list cannot be read - ${script} answers that the work was not pushed`, () => {
    const r = node(repo(), state('["vault.t'), script, ...args);
    assert.equal(r.status, 0, r.stderr);
    const answer = JSON.parse(r.stdout);
    assert.equal(answer.state, 'not_pushed');
    assert.match(answer.detail, /recorded restricted paths in .*restricted\.json cannot be read or are damaged/);
  });
}

test('Scenario: The record of the list cannot be read - no record is none, another shape is damaged and is not overwritten', () => {
  assert.deepEqual(loadRunList(state(null)), []);
  assert.deepEqual(loadRunList(join(state(null), 'keep')), [], 'the folder is a file: nothing was ever recorded');
  for (const record of ['', '{}', '"vault.txt"', '[1]', '[""]']) {
    const dir = state(record);
    assert.throws(() => loadRunList(dir), /are damaged/, record);
    assert.equal(saveRunList(dir, ['a']), false, record);
    assert.equal(readFileSync(join(dir, 'restricted.json'), 'utf8'), record);
  }
});

test('Scenario: A later run keeps the earlier restrictions - a record only grows until the folder is emptied', () => {
  const dir = state(null);
  assert.equal(saveRunList(dir, ['vault.txt', '.env']), true);
  assert.equal(saveRunList(dir, ['.env', 'b']), true);
  assert.deepEqual(loadRunList(dir), ['vault.txt', '.env', 'b']);
});
