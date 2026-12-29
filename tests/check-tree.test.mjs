import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A spawned script never reads or writes the ledger of the run that runs these tests.
process.env.RELEVO_PROGRESS_DIR = '';

const SCOPE = new URL('../scripts/check-scope.mjs', import.meta.url).pathname;
const GATE = new URL('../scripts/validation-gate.mjs', import.meta.url).pathname;
const RECEIPT = new URL('../scripts/receipt-check.mjs', import.meta.url).pathname;
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

// A repository on a branch ahead of its base, with a platform whose checks are shell commands the test writes.
function repo({ analyze = 'true', test: testCmd = 'true' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-tree-'));
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 'a@b');
  git(dir, 'config', 'user.name', 't');
  const checks = `    checks:\n      analyze: ${JSON.stringify(analyze)}\n      test: ${JSON.stringify(testCmd)}\n`;
  writeFileSync(join(dir, 'relevo.yml'), `limits:\n  run_max_cost: 5\nplatforms:\n  app:\n    path: .\n    stack: flutter\n    targets: [android]\n${checks}`);
  mkdirSync(join(dir, '.relevo/stacks'), { recursive: true });
  writeFileSync(join(dir, 'a.txt'), 'base\n');
  writeFileSync(join(dir, 'analysis_options.yaml'), 'old\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-qm', 'base');
  git(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(dir, 'switch', '-q', '-c', 'fix/x');
  writeFileSync(join(dir, 'a.txt'), 'fixed\n');
  return dir;
}
const scope = (dir, ...a) => spawnSync('node', [SCOPE, '--cwd', dir, ...a], { encoding: 'utf8' });
const gate = (dir) => spawnSync('node', [GATE, '--base', 'origin/main', '--config', join(dir, 'relevo.yml')], { cwd: dir, encoding: 'utf8' });

test('Scenario: Nothing changed - the tree is as the snapshot recorded', () => {
  const dir = repo();
  writeFileSync(join(dir, 'new.txt'), 'x\n');
  const snap = join(mkdtempSync(join(tmpdir(), 'relevo-snap-')), 's.json');
  assert.equal(scope(dir, '--snapshot', snap).status, 0);
  const r = scope(dir, '--against', snap);
  assert.equal(r.status, 0, r.stdout);
  assert.deepEqual(JSON.parse(r.stdout), { same: true, changed: [], indexChanged: false });
});

test('a file edited, created, deleted or staged after the snapshot is named, and the index change is flagged', () => {
  const dir = repo();
  const snap = join(mkdtempSync(join(tmpdir(), 'relevo-snap-')), 's.json');
  scope(dir, '--snapshot', snap);
  writeFileSync(join(dir, 'analysis_options.yaml'), 'upgraded\n');
  writeFileSync(join(dir, 'created.txt'), 'x\n');
  rmSync(join(dir, 'a.txt'));
  git(dir, 'add', 'created.txt');
  const r = scope(dir, '--against', snap);
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.same, false);
  assert.deepEqual(out.changed, ['a.txt', 'analysis_options.yaml', 'created.txt']);
  assert.equal(out.indexChanged, true);
});

test('Scenario: A gate whose check does not touch the project leaves the tree and the index as they were', () => {
  const dir = repo({ analyze: 'echo ok', test: 'echo ok' });
  const snap = join(mkdtempSync(join(tmpdir(), 'relevo-snap-')), 's.json');
  scope(dir, '--snapshot', snap);
  const g = gate(dir);
  assert.match(g.stdout, /^green/, g.stdout + g.stderr);
  assert.equal(scope(dir, '--against', snap).status, 0, 'the gate and its receipt change nothing that git sees');
  assert.equal(spawnSync('node', [RECEIPT, '--root', dir], { encoding: 'utf8' }).status, 0);
});

test('Scenario: An analyze that rewrites a file of the project - check names it, and no lens would start on that receipt', () => {
  // The flutter tool upgrades analysis_options.yaml on a project written for an older version: the same thing, made by hand.
  const dir = repo({ analyze: 'echo upgraded > analysis_options.yaml', test: 'true' });
  const snap = join(mkdtempSync(join(tmpdir(), 'relevo-snap-')), 's.json');
  scope(dir, '--snapshot', snap);
  assert.match(gate(dir).stdout, /^green/);
  const after = scope(dir, '--against', snap);
  assert.equal(after.status, 1, 'the check changed a file and it is reported');
  assert.deepEqual(JSON.parse(after.stdout).changed, ['analysis_options.yaml']);
  // The receipt was made on the diff before the check ran, so the next step refuses to start the lenses on it.
  assert.equal(spawnSync('node', [RECEIPT, '--root', dir], { encoding: 'utf8' }).status, 1);
});

test('a missing or unreadable snapshot fails with exit 2, and outside a repository too', () => {
  const dir = repo();
  assert.equal(scope(dir, '--against', join(dir, 'nope.json')).status, 2);
  assert.equal(scope(mkdtempSync(join(tmpdir(), 'relevo-nogit-')), '--snapshot', join(tmpdir(), 'x.json')).status, 2);
});
