import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, existsSync, writeFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../scripts/lib/config.mjs';
import { cleanupWorktrees, formatSize } from '../scripts/lib/worktree-cleanup.mjs';

const { config } = loadConfig('limits:\n  run_max_cost: 5\ntracker: files\ngit_provider: local\n');

function fake({ markers, states = {}, removable = {}, exists = () => true, sizes = {} }) {
  const forgotten = [];
  return {
    forgotten,
    markers: () => markers,
    issueState: (n) => { const s = states[n]; if (s instanceof Error) throw s; return s ?? 'OPEN'; },
    exists, sizeOf: (p) => sizes[p] ?? 0,
    forget: (m) => forgotten.push(m.issue),
    removal: (m) => ({
      git: (args) => {
        if (args.join(' ') === 'worktree list --porcelain') return `worktree /r/shop\nbranch refs/heads/dev\n\nworktree ${m.worktree}\nbranch refs/heads/${m.branch}\n`;
        if (args[0] === 'worktree' && args[1] === 'remove') { if (removable[m.issue] === 'git-fails') throw Object.assign(new Error('x'), { stderr: 'fatal: busy' }); return ''; }
        if (args.includes('status')) return removable[m.issue] === 'dirty' ? ' M a\n' : '';
        return '';
      },
      marker: () => m, restricted: () => [], evidence: () => ({ images: [], openReview: false }), mergedHeads: () => [], clearMarker: () => {},
    }),
  };
}
const m = (issue) => ({ issue, branch: `feature/${issue}-x`, worktree: `/r/.relevo-worktrees/shop-${issue}` });
const run = (deps) => cleanupWorktrees({ config, session: '/r/shop', deps });

test('Scenario: Closed issue - the worktree is removed and one line says how much space was freed', () => {
  const r = run(fake({ markers: [m(1), m(2)], states: { 1: 'CLOSED' }, sizes: { '/r/.relevo-worktrees/shop-1': 3.5 * 1024 ** 3 } }));
  assert.deepEqual(r.removed.map((x) => x.issue), [1]);
  assert.equal(r.messages.length, 1);
  assert.match(r.messages[0], /removed 1 worktree of closed issues \(#1\), freed about 3\.5 GB/);
});

test('Scenario: No network - the state cannot be read, so the worktree is kept and the command goes on', () => {
  const r = run(fake({ markers: [m(1), m(2)], states: { 1: new Error('offline'), 2: 'CLOSED' } }));
  assert.deepEqual(r.removed.map((x) => x.issue), [2]);
  assert.deepEqual(r.messages.filter((x) => x.startsWith('kept')), []);
});

test('Scenario: Removal fails or something would be lost - the command goes on and says which worktree and why', () => {
  const r = run(fake({ markers: [m(1), m(2), m(3)], states: { 1: 'CLOSED', 2: 'CLOSED', 3: 'CLOSED' }, removable: { 1: 'dirty', 2: 'git-fails' } }));
  assert.deepEqual(r.removed.map((x) => x.issue), [3]);
  assert.match(r.messages.find((x) => x.includes('shop-1')), /closed issue #1: 1 uncommitted change/);
  assert.match(r.messages.find((x) => x.includes('shop-2')), /closed issue #2: git could not remove it: busy/);
});

test('an open issue is left alone and a vanished folder only loses its note', () => {
  const deps = fake({ markers: [m(1), m(2)], states: { 1: 'OPEN', 2: 'CLOSED' }, exists: (p) => !p.endsWith('shop-2') });
  const r = run(deps);
  assert.deepEqual(r.removed, []);
  assert.deepEqual(deps.forgotten, [2]);
  assert.deepEqual(r.messages, []);
});

test('formatSize', () => {
  assert.equal(formatSize(512), 'about 512 B');
  assert.equal(formatSize(1536 * 1024), 'about 1.5 MB');
  assert.equal(formatSize(40 * 1024 ** 3), 'about 40 GB');
});

// A real repository with two worktrees made by Relevo, one of a closed issue and one of an open one, in a files project.
test('Scenario: Closed issue - a temporary repository with two worktrees keeps the open one and the one with unsaved work', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'relevo-cleanup-')));
  const repo = join(root, 'shop');
  const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'dev');
  git(repo, 'config', 'user.email', 'a@b.c');
  git(repo, 'config', 'user.name', 'a');
  writeFileSync(join(repo, 'relevo.yml'), 'limits:\n  run_max_cost: 5\ntracker: files\ngit_provider: local\n');
  mkdirSync(join(repo, '.relevo', 'issues'), { recursive: true });
  for (const n of [1, 2, 3]) writeFileSync(join(repo, '.relevo', 'issues', `${n}.md`), `# Issue ${n}\n\nBody\n`);
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'init');
  mkdirSync(join(repo, '.git', 'relevo', 'issues'), { recursive: true });
  writeFileSync(join(repo, '.git', 'relevo', 'issues', '1.json'), JSON.stringify({ labels: [], closed: true }));
  writeFileSync(join(repo, '.git', 'relevo', 'issues', '3.json'), JSON.stringify({ labels: [], closed: true }));
  const markers = join(root, '.relevo-worktrees', '.created');
  mkdirSync(markers, { recursive: true });
  for (const n of [1, 2, 3]) {
    const wt = join(root, '.relevo-worktrees', `shop-${n}`);
    git(repo, 'worktree', 'add', '-q', '-b', `feature/${n}-x`, wt);
    writeFileSync(join(markers, `shop-${n}.json`), JSON.stringify({ issue: n, branch: `feature/${n}-x`, worktree: wt }));
  }
  writeFileSync(join(root, '.relevo-worktrees', 'shop-3', 'unsaved.txt'), 'work');
  const out = execFileSync('node', [join(import.meta.dirname, '..', 'scripts', 'worktree-cleanup.mjs'), '--config', join(repo, 'relevo.yml')], { cwd: repo, encoding: 'utf8' });
  assert.match(out, /removed 1 worktree of closed issues \(#1\)/);
  assert.match(out, /kept .*shop-3, the worktree of closed issue #3: 1 uncommitted change or untracked file/);
  assert.ok(!existsSync(join(root, '.relevo-worktrees', 'shop-1')));
  assert.ok(existsSync(join(root, '.relevo-worktrees', 'shop-2')));
  assert.ok(existsSync(join(root, '.relevo-worktrees', 'shop-3', 'unsaved.txt')));
  assert.ok(!existsSync(join(markers, 'shop-1.json')));
});
