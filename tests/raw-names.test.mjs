// git quotes a name with unusual characters and reports only the new side of a rename: no check may miss a file for that.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { restrictedInDiff } from '../scripts/lib/restricted-paths.mjs';
import { resolveSkill } from '../scripts/lib/role-skills.mjs';
import { scanWithExceptions } from '../scripts/lib/scan-exceptions.mjs';

// A spawned script never reads or writes the ledger of the run that runs these tests.
process.env.RELEVO_PROGRESS_DIR = '';

const S = (name) => fileURLToPath(new URL(`../scripts/${name}`, import.meta.url));
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'relevo-names-')));
test.after(() => rmSync(scratch, { recursive: true, force: true }));
const env = {
  ...process.env, HOME: scratch, RELEVO_PROGRESS_DIR: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null',
};
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const node = (cwd, script, ...args) => spawnSync('node', [S(script), ...args], { cwd, env, encoding: 'utf8' });
const put = (dir, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
};
let count = 0;
function repo(files = {}) {
  const dir = join(scratch, `r${(count += 1)}`);
  put(dir, { 'README.md': 'base\n', ...files });
  git(dir, 'init', '-q', '-b', 'dev');
  git(dir, 'add', '.');
  git(dir, 'commit', '-qm', 'base');
  return dir;
}
const head = (dir) => git(dir, 'rev-parse', 'HEAD');
const commit = (dir, args, paths) => node(dir, 'commit-change.mjs', '--message', 'm', ...args, '--', ...paths);
/** Text of lines enough for git to see a rename. */
const LINES = 'a line of the file\n'.repeat(20);

test('Scenario: Safe commit - a restricted file in a named folder with an accent is found', () => {
  const dir = repo();
  put(dir, { 'señal/.env': 'X=1\n', 'señal/package.json': '{}\n' });
  const before = head(dir);
  const r = commit(dir, [], ['señal']);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /señal\/\.env {2}restricted file in the diff/);
  assert.equal(head(dir), before);
});

test('Scenario: Safe commit - a protected file with an accent under a named folder is found', () => {
  const dir = repo();
  put(dir, { '.github/workflows/año.yml': 'on: push\n' });
  const before = head(dir);
  const r = commit(dir, [], ['.github']);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /\.github\/workflows\/año\.yml/);
  assert.equal(head(dir), before);
});

test('Scenario: Safe commit - an accented file inside the platform is not taken for one outside it', () => {
  const dir = repo();
  put(dir, { 'apps/señal/año.js': 'export {};\n' });
  const r = commit(dir, ['--within', 'apps'], ['apps/señal/año.js']);
  assert.equal(r.status, 0, r.stderr);
});

test('Scenario: Safe commit - a staged rename is judged by its old name too', () => {
  for (const [from, to, args, why] of [['other/x.txt', 'app/x.txt', ['--within', 'app'], /other\/x\.txt {2}outside the platform/], ['package.json', 'package.old.txt', [], /package\.json/]]) {
    const dir = repo({ [from]: LINES });
    mkdirSync(join(dir, dirname(to)), { recursive: true });
    git(dir, 'mv', from, to);
    const before = head(dir);
    const r = commit(dir, args, [to, from]);
    assert.equal(r.status, 1, `${from}: ${r.stdout}`);
    assert.match(r.stderr, why);
    assert.equal(head(dir), before, from);
  }
});

test('Scenario: Scan exceptions - an accented file is read under its real name', () => {
  const dir = repo();
  const secret = ['ghp', '_abcdefghijklmnopqrstuvwxyz0123456789'].join('');
  put(dir, { 'señal.js': `const t = "${secret}";\n` });
  git(dir, 'add', '.');
  const diff = git(dir, 'diff', '--cached', '-U0');
  assert.equal(scanWithExceptions(diff, null).findings[0].file, 'señal.js');
  const list = JSON.stringify({ exceptions: [{ path: 'señal.js', pattern: secret, reason: 'a test value' }] });
  assert.deepEqual(scanWithExceptions(diff, list).findings, []);
});

test('Scenario: A restricted file in the diff - also as the old name of a rename', () => {
  for (const name of ['.env', 'clé.pem']) {
    const dir = repo({ [name]: LINES });
    git(dir, 'mv', name, 'config.txt');
    assert.deepEqual(restrictedInDiff(git(dir, 'diff', '--cached', '-M')).map((v) => v.path), [name]);
  }
});

test('Scenario: A restricted file versioned - the gate finds it under a folder with an accent', () => {
  const dir = repo({
    'relevo.yml': 'limits:\n  run_max_cost: 5\nplatforms:\n  app:\n    path: .\n    stack: flutter\n    targets: [android]\n    checks:\n      analyze: "true"\n      test: "true"\n',
    'señal/.env': 'X=1\n',
  });
  const r = node(dir, 'validation-gate.mjs', '--base', 'dev');
  assert.equal(r.status, 1, r.stdout + r.stderr);
});

test('Scenario: Conflicts handed to the developer - a restricted file under a folder with an accent is not', () => {
  const dir = repo({ 'apps/señal/.env': 'X=1\n' });
  git(dir, 'switch', '-q', '-c', 'side');
  put(dir, { 'apps/señal/.env': 'X=2\n' });
  git(dir, 'commit', '-qam', 'side');
  git(dir, 'switch', '-q', 'dev');
  put(dir, { 'apps/señal/.env': 'X=3\n' });
  git(dir, 'commit', '-qam', 'dev');
  assert.throws(() => git(dir, 'merge', '-q', 'side'));
  const r = node(dir, 'conflict-scope.mjs', '--handoff', '--within', 'apps', '--change', '1-x');
  assert.deepEqual(JSON.parse(r.stdout).outside.map((o) => o.path), ['apps/señal/.env'], r.stderr);
  assert.equal(r.status, 1);
});

test('Scenario: Specification first - a file moved into the change folder was edited outside it', () => {
  const change = 'openspec/changes/1-x';
  const dir = repo({ 'notes.md': LINES, [`${change}/tasks.md`]: '## 1. Work\n' });
  git(dir, 'mv', 'notes.md', `${change}/notes.md`);
  const r = node(dir, 'fix-guard.mjs', change);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /edited before the specification was ready: notes\.md/);
});

test('Scenario: Check compares the tree - a rewritten file with an accent is seen, and a rename gives both names', () => {
  const dir = repo({ 'old.txt': LINES });
  put(dir, { 'año.txt': 'one\n' });
  const file = join(scratch, 'snapshot.json');
  assert.equal(node(dir, 'check-scope.mjs', '--snapshot', file).status, 0);
  put(dir, { 'año.txt': 'two\n' });
  const r = node(dir, 'check-scope.mjs', '--against', file);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).changed, ['año.txt']);
  git(dir, 'mv', 'old.txt', 'new.txt');
  const scope = JSON.parse(node(dir, 'check-scope.mjs', '--base', 'dev').stdout);
  assert.deepEqual([scope.changed, scope.untracked], [['new.txt', 'old.txt'], ['año.txt']]);
});

test('Scenario: Skill with scripts - a script with an accent is one', () => {
  const dir = repo({ '.agents/skills/s/SKILL.md': '---\nname: s\ndescription: d\n---\n', '.agents/skills/s/año.sh': 'echo\n' });
  const found = resolveSkill({ name: 's', git: (args) => git(dir, ...args), baseRef: 'dev' });
  assert.deepEqual(found, { name: 's', left_out: true, reason: 'has scripts and is not allowed' });
});

test('Scenario: A clean tree - an uncommitted file named like a member of every object counts', () => {
  const dir = repo();
  put(dir, { constructor: 'work\n' });
  const r = node(dir, 'preflight.mjs', '--checks', 'clean-tree');
  assert.equal(r.status, 1, r.stdout + r.stderr);
});

test('Scenario: A line break in a folder name - the safe commit and the gate find the file', () => {
  for (const [name, why] of [['src/a\nb/.env', /restricted file in the diff/], ['.github/workflows/a\nb/x.yml', /workflows/]]) {
    const dir = repo();
    put(dir, { [name]: 'X=1\n' });
    const before = head(dir);
    const r = commit(dir, [], [name.split('/')[0]]);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, why);
    assert.equal(head(dir), before);
  }
  const dir = repo({
    'relevo.yml': 'limits:\n  run_max_cost: 5\nplatforms:\n  app:\n    path: .\n    stack: flutter\n    targets: [android]\n    checks:\n      analyze: "true"\n      test: "true"\n',
    'x\ny/.env': 'X=1\n',
  });
  const r = node(dir, 'validation-gate.mjs', '--base', 'dev');
  assert.equal(r.status, 1, r.stdout + r.stderr);
});

test('Scenario: Safe commit - a name with pattern characters is that file only', () => {
  const dir = repo({ 'app/[id].js': 'one\n', 'app/i.js': 'one\n' });
  put(dir, { 'app/i.js': 'two\n', 'app/z.js': 'z\n' });
  git(dir, 'rm', '-q', ':(literal)app/[id].js');
  const r = commit(dir, [], ['app/[id].js', 'app/z.js']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(git(dir, 'show', '--name-only', '--format=', 'HEAD').trim().split('\n'), ['app/[id].js', 'app/z.js']);
  put(dir, { 'app/*.js': 'star\n' });
  assert.equal(commit(dir, [], ['app/*.js']).status, 0);
  assert.equal(git(dir, 'status', '--porcelain'), ' M app/i.js\n');
});

test('Scenario: Safe commit - an added line that starts like a header is scanned', () => {
  const dir = repo();
  const secret = ['ghp', '_abcdefghijklmnopqrstuvwxyz0123456789'].join('');
  put(dir, { 'notes.txt': `++ ${secret}\n`, 'other.txt': 'x\n' });
  git(dir, 'add', '.');
  assert.deepEqual(scanWithExceptions(git(dir, 'diff', '--cached', '-U0'), null).findings.map((f) => [f.file, f.line]), [['notes.txt', 1]]);
});

test('Scenario: A specification file renamed during a fix - the old name is not read', () => {
  const change = 'openspec/changes/1-x';
  const dir = repo({ [`${change}/tasks.md`]: '## 1. Work\n', [`${change}/specs/old/spec.md`]: LINES });
  mkdirSync(join(dir, `${change}/specs/new`), { recursive: true });
  git(dir, 'mv', `${change}/specs/old/spec.md`, `${change}/specs/new/spec.md`);
  put(dir, { [`${change}/specs/new/spec.md`]: `${LINES}#### Scenario: moved\n`, [`${change}/tasks.md`]: '## 1. Work\n- [ ] 1.1 fix\n' });
  const r = node(dir, 'fix-guard.mjs', change);
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
