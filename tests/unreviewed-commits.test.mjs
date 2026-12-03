import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unreviewedCommits } from '../scripts/lib/unreviewed-commits.mjs';

const CLI = new URL('../scripts/unreviewed-commits.mjs', import.meta.url).pathname;

function repo() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'relevo-unrev-')));
  const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const put = (f, t, m) => { writeFileSync(join(dir, f), t); git('add', '.'); git('commit', '-q', '-m', m); return git('rev-parse', 'HEAD'); };
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@t');
  git('config', 'user.name', 't');
  put('a.txt', 'a\n', 'init');
  git('switch', '-q', '-c', 'feature');
  const run = (...a) => { const r = spawnSync('git', a, { cwd: dir, encoding: 'utf8' }); return r; };
  const check = (approved, generated = []) => unreviewedCommits({ run, base: 'main', approved, generated });
  return { dir, git, put, check, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test('Scenario: A commit made by hand - it runs the gate and the lenses, whatever its content', () => {
  const r = repo();
  try {
    const approved = r.put('f.txt', 'f\n', 'feat');
    assert.deepEqual(r.check(approved), { run: false, reason: 'none', commits: [] });
    const hand = r.put('README.md', 'docs\n', 'docs: by hand');
    assert.deepEqual(r.check(approved), { run: true, reason: 'unreviewed', commits: [hand] });
  } finally { r.done(); }
});

test('Scenario: Only clean merges follow the record - no lens runs', () => {
  const r = repo();
  try {
    const approved = r.put('f.txt', 'f\n', 'feat');
    r.git('switch', '-q', 'main');
    r.put('other.txt', 'other\n', 'base moves');
    r.git('switch', '-q', 'feature');
    r.git('merge', '-q', '--no-edit', 'main');
    assert.deepEqual(r.check(approved), { run: false, reason: 'none', commits: [] });
  } finally { r.done(); }
});

test('Scenario: A base merge resolved by hand - it counts as unreviewed', () => {
  const r = repo();
  try {
    const approved = r.put('f.txt', 'one\n', 'feat');
    r.git('switch', '-q', 'main');
    r.put('f.txt', 'two\n', 'base edits the same file');
    r.git('switch', '-q', 'feature');
    r.put('f.txt', 'three\n', 'feature edits it too');
    const approved2 = r.git('rev-parse', 'HEAD');
    assert.equal(spawnSync('git', ['merge', '--no-edit', 'main'], { cwd: r.dir }).status, 1);
    writeFileSync(join(r.dir, 'f.txt'), 'resolved by hand\n');
    r.git('add', '.');
    r.git('commit', '-q', '--no-edit');
    const merge = r.git('rev-parse', 'HEAD');
    assert.deepEqual(r.check(approved2), { run: true, reason: 'unreviewed', commits: [merge] });
    assert.equal(r.check(approved).run, true);
  } finally { r.done(); }
});

test('Scenario: A merge that only rebuilds generated files - no lens runs', () => {
  const r = repo();
  try {
    r.git('switch', '-q', 'main');
    r.put('lock.json', 'base\n', 'lock on base');
    r.git('switch', '-q', 'feature');
    r.git('merge', '-q', '--no-edit', 'main');
    r.put('lock.json', 'feature\n', 'feature lock');
    const approved = r.git('rev-parse', 'HEAD');
    r.git('switch', '-q', 'main');
    r.put('lock.json', 'base2\n', 'base lock again');
    r.git('switch', '-q', 'feature');
    assert.equal(spawnSync('git', ['merge', '--no-edit', 'main'], { cwd: r.dir }).status, 1);
    writeFileSync(join(r.dir, 'lock.json'), 'regenerated\n');
    r.git('add', '.');
    r.git('commit', '-q', '--no-edit');
    assert.equal(r.check(approved, ['lock.json']).run, false);
    assert.equal(r.check(approved, []).run, true);
  } finally { r.done(); }
});

test('Scenario: No usable record - the gate and the lenses run once', () => {
  const r = repo();
  try {
    r.put('f.txt', 'f\n', 'feat');
    for (const approved of [null, undefined, 'zz', 'a'.repeat(40)]) assert.deepEqual(r.check(approved), { run: true, reason: 'no-record', commits: [] });
    // a commit that is no longer in the history of the branch
    r.git('switch', '-q', 'main');
    const other = r.put('x.txt', 'x\n', 'only on main');
    r.git('switch', '-q', 'feature');
    assert.equal(r.check(other).reason, 'no-record');
  } finally { r.done(); }
});

test('the script reads the record from --commit, from comments and from a missing file', () => {
  const r = repo();
  try {
    writeFileSync(join(r.dir, 'relevo.yml'), 'limits:\n  run_max_cost: 5\nbranches:\n  base: main\n');
    r.git('add', '.');
    r.git('commit', '-q', '-m', 'config');
    const approved = r.git('rev-parse', 'HEAD');
    const run = (...a) => JSON.parse(spawnSync(process.execPath, [CLI, '--base', 'main', ...a], { cwd: r.dir, encoding: 'utf8' }).stdout);
    // origin/main does not exist here: the merge check is unsure, and nothing counts as clean
    r.put('g.txt', 'g\n', 'by hand');
    assert.equal(run('--commit', approved).run, true);
    const file = join(r.dir, 'comments.json');
    writeFileSync(file, JSON.stringify([{ user: { type: 'Bot' }, created_at: '2026-01-01T00:00:00Z', body: `<!-- relevo:qa-commit {"v":1,"commit":"${approved}"} -->` }]));
    assert.deepEqual(run('--comments', file).reason, 'unreviewed');
    assert.deepEqual(run('--comments', join(r.dir, 'missing.json')).reason, 'no-record');
  } finally { r.done(); }
});
