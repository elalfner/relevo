import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CLI = new URL('../scripts/check-scope.mjs', import.meta.url).pathname;

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-check-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'dev');
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  return { dir, git };
}
const run = (dir, ...extra) => spawnSync('node', [CLI, '--cwd', dir, '--base', 'dev', ...extra], { encoding: 'utf8' });

test('Scenario: The branch is the base - it says so and nothing differs', () => {
  const { dir } = repo();
  const r = run(dir);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.onBase, true);
  assert.equal(out.empty, true);
  assert.equal(out.baseRef, 'dev', 'with no remote the local base is used');
});

test('Scenario: A direct fix - the changed paths of the branch and of the work tree are listed', () => {
  const { dir, git } = repo();
  git('switch', '-q', '-c', 'fix/x');
  writeFileSync(join(dir, 'a.txt'), 'two\n');
  git('commit', '-q', '-am', 'fix');
  mkdirSync(join(dir, 'sub'));
  writeFileSync(join(dir, 'sub', 'b.txt'), 'x\n');
  git('add', 'sub/b.txt');
  writeFileSync(join(dir, 'a.txt'), 'three\n');
  const out = JSON.parse(run(dir).stdout);
  assert.equal(out.branch, 'fix/x');
  assert.equal(out.onBase, false);
  assert.equal(out.empty, false);
  assert.deepEqual(out.changed.sort(), ['a.txt', 'sub/b.txt']);
  assert.deepEqual(out.untracked, []);
});

test('files git does not track yet are listed, and files it ignores are not', () => {
  const { dir, git } = repo();
  git('switch', '-q', '-c', 'fix/y');
  writeFileSync(join(dir, '.gitignore'), 'out/\n');
  git('add', '.gitignore');
  mkdirSync(join(dir, 'out'));
  writeFileSync(join(dir, 'out', 'junk'), 'x');
  writeFileSync(join(dir, 'new.txt'), 'x\n');
  const out = JSON.parse(run(dir).stdout);
  assert.deepEqual(out.untracked, ['new.txt']);
  assert.equal(out.empty, false);
});

test('Scenario: It never changes anything - the index and the tree are the same after', () => {
  const { dir, git } = repo();
  git('switch', '-q', '-c', 'fix/z');
  writeFileSync(join(dir, 'new.txt'), 'x\n');
  writeFileSync(join(dir, 'a.txt'), 'edited\n');
  const before = git('status', '--porcelain=v2') + git('diff-index', '--cached', 'HEAD');
  run(dir);
  assert.equal(git('status', '--porcelain=v2') + git('diff-index', '--cached', 'HEAD'), before);
});

test('an unknown base fails with exit 2 and a message', () => {
  const { dir } = repo();
  const r = spawnSync('node', [CLI, '--cwd', dir, '--base', 'nope'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /base branch nope was not found/);
});

test('outside a git repository it fails with exit 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-nogit-'));
  assert.equal(spawnSync('node', [CLI, '--cwd', dir, '--base', 'dev'], { encoding: 'utf8' }).status, 2);
});
