import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkCheckout, EXIT, issueOfChange, occupation, openReviewsOf, parseStatus } from '../scripts/lib/checkout-check.mjs';

const SCRIPT = new URL('../scripts/checkout-check.mjs', import.meta.url).pathname;
const M = (path) => ({ code: ' M', path });
const U = (path) => ({ code: '??', path });
const base = { issue: '42', current: 'dev', entries: [], platformPaths: ['app'], state: null };

test('parseStatus reads the entries of -z output and skips the origin of a rename', () => {
  assert.deepEqual(parseStatus(' M a.txt\0?? b.txt\0R  new.txt\0old.txt\0A  c.txt\0'), [
    { code: ' M', path: 'a.txt' }, { code: '??', path: 'b.txt' }, { code: 'R ', path: 'new.txt' }, { code: 'A ', path: 'c.txt' },
  ]);
  assert.equal(issueOfChange('42-add-cart'), '42');
  assert.equal(issueOfChange('add-cart'), null);
});

test('Scenario: Uncommitted changes on another branch - the checkout is occupied and the files are listed', () => {
  const r = occupation({ ...base, entries: [M('app/lib/cart.dart')] });
  assert.equal(r.occupied, true);
  assert.match(r.reasons[0], /1 tracked file has uncommitted changes: app\/lib\/cart.dart/);
});

test('Scenario: Changes on the branch of the issue - not occupied for that issue', () => {
  assert.equal(occupation({ ...base, current: 'feature/42-add-cart', entries: [M('app/lib/cart.dart'), U('app/new.dart')] }).occupied, false);
  assert.equal(occupation({ ...base, current: 'feature/421-other', entries: [M('a')] }).occupied, true, '421 is not 42');
  assert.equal(occupation({ ...base, current: '', entries: [M('a')] }).occupied, true, 'a detached HEAD is not the branch');
});

test('Scenario: Only the configuration changed - not occupied', () => {
  assert.equal(occupation({ ...base, entries: [M('relevo.yml'), U('relevo.yml')] }).occupied, false);
  assert.equal(occupation({ ...base, entries: [M('relevo.yml'), M('a.txt')] }).occupied, true);
});

test('Scenario: New file of the project - inside a platform folder or openspec/', () => {
  assert.equal(occupation({ ...base, entries: [U('app/lib/new.dart')] }).occupied, true);
  assert.equal(occupation({ ...base, entries: [U('openspec/changes/x/notes.md')] }).occupied, true);
  assert.equal(occupation({ ...base, entries: [U('application/x.dart')] }).occupied, false, 'a folder that only starts with the same letters');
});

test('Scenario: Stray file - anywhere else is not occupied', () => {
  assert.equal(occupation({ ...base, entries: [U('notes.md'), U('docs/idea.md')] }).occupied, false);
});

test('Scenario: Platform at the root - every untracked file occupies the checkout', () => {
  assert.equal(occupation({ ...base, platformPaths: ['.'], entries: [U('notes.md')] }).occupied, true);
  assert.equal(occupation({ ...base, platformPaths: ['.'], entries: [U('relevo.yml')] }).occupied, false);
});

test('Scenario: Open review of another issue - occupied whatever the branch, with the issue and the time', () => {
  const state = { change: '17-add-login', openedAt: '2026-12-07T21:00:00.000Z' };
  for (const current of ['dev', 'feature/42-add-cart']) {
    const r = occupation({ ...base, current, state });
    assert.equal(r.occupied, true);
    assert.match(r.reasons[0], /open review of issue #17, started 2026-12-07T21:00:00.000Z; `\/relevo:review 17 --close` closes it/);
    assert.equal(r.openReview.issue, '17');
  }
});

test('Scenario: Left overnight - an old open review is still open; one with no start uses the file time', () => {
  assert.equal(occupation({ ...base, state: { change: '17-x', openedAt: '2020-01-01T00:00:00Z' } }).occupied, true);
  assert.match(occupation({ ...base, state: { change: '17-x' }, mtime: '2026-12-01T00:00:00Z' }).reasons[0], /started 2026-12-01/);
});

test('Scenario: the open review is of this very issue - not occupied', () => {
  assert.equal(occupation({ ...base, state: { change: '42-add-cart' } }).occupied, false);
});

test('Scenario: Open review that records no issue - occupied off the branch of the issue only', () => {
  assert.match(occupation({ ...base, state: { items: [] } }).reasons[0], /records no issue/);
  assert.equal(occupation({ ...base, current: 'feature/42-add-cart', state: { items: [] } }).occupied, false);
});

test('Scenario: A review that ended no longer occupies the checkout', () => {
  assert.equal(occupation({ ...base, state: { change: '17-x', ended: { how: 'closed' } } }).occupied, false);
  assert.equal(occupation({ ...base, state: { change: '17-x', ended: { how: 'passed' } }, images: ['evidence/a.png'] }).occupied, false, 'a files project has no pull request to attach to');
});

test('Scenario: Images still to attach - the pull request is open and its images wait', () => {
  const r = occupation({ ...base, state: { change: '17-x', ended: { how: 'pr' } }, images: ['evidence/01_initial.png'] });
  assert.equal(r.occupied, true);
  assert.match(r.reasons[0], /pull request of issue #17 is open and 1 image is still in evidence\/ to attach \(evidence\/01_initial.png\)/);
  assert.equal(occupation({ ...base, state: { change: '17-x', ended: { how: 'pr' } }, images: [] }).occupied, false);
  assert.equal(occupation({ ...base, state: { change: '42-x', ended: { how: 'pr' } }, images: ['evidence/a.png'] }).occupied, false, 'the same issue');
});

// ---------- the whole check, with a fake git

function deps({ here = '/work/shop', current = 'dev', status = '', worktrees = '', state = null, images = [] } = {}) {
  return {
    git: (a) => (a[0] === 'rev-parse' ? `${here}\n` : a[0] === 'branch' ? `${current}\n` : a[0] === 'status' ? status : worktrees),
    readState: () => state,
    images: () => images,
  };
}

test('Scenario: the answer gives the git worktree add command', () => {
  const r = checkCheckout({ issue: '42', branch: 'feature/42-add-cart', platformPaths: ['.'], deps: deps({ status: ' M a.txt\0' }) });
  assert.equal(r.status, EXIT.occupied);
  assert.equal(r.command, 'git worktree add "/work/shop-42" feature/42-add-cart');
  assert.match(r.messages.join('\n'), /did not start and nothing was changed/);
});

test('Scenario: The branch is already in another folder - that folder is named instead', () => {
  const worktrees = 'worktree /work/shop\nHEAD abc\nbranch refs/heads/dev\n\nworktree /work/shop-42\nHEAD abc\nbranch refs/heads/feature/42-add-cart\n';
  const r = checkCheckout({ issue: '42', branch: 'feature/42-add-cart', platformPaths: ['.'], deps: deps({ status: ' M a.txt\0', worktrees }) });
  assert.equal(r.holder, '/work/shop-42');
  assert.equal(r.command, null);
  assert.match(r.messages.at(-1), /already checked out in \/work\/shop-42: review there/);
});

test('Scenario: Checkout that is not occupied - free, nothing printed', () => {
  const r = checkCheckout({ issue: '42', branch: 'feature/42-add-cart', platformPaths: ['.'], deps: deps() });
  assert.deepEqual([r.status, r.messages], [EXIT.free, []]);
  assert.equal(checkCheckout({ issue: 'x', branch: 'b', platformPaths: [], deps: deps() }).status, EXIT.usage);
});

test('openReviewsOf lists the open reviews of the issue in every worktree, and no other', () => {
  const worktrees = 'worktree /a\nHEAD x\nbranch refs/heads/dev\n\nworktree /b\nHEAD x\nbranch refs/heads/feature/42-x\n\nworktree /c\nHEAD x\ndetached\n';
  const states = { '/a': { state: { change: '17-x' } }, '/b': { state: { change: '42-add-cart', openedAt: 'T', started_stack: true } }, '/c': { state: { change: '42-add-cart', ended: { how: 'closed' } } } };
  const found = openReviewsOf({ issue: '42', deps: { worktrees: () => worktrees, stateAt: (p) => states[p] ?? null, hasServers: (p) => p === '/b' } });
  assert.deepEqual(found, [{ path: '/b', change: '42-add-cart', since: 'T', startedStack: true, servers: true }]);
  assert.deepEqual(openReviewsOf({ issue: '99', deps: { worktrees: () => worktrees, stateAt: (p) => states[p] ?? null, hasServers: () => false } }), []);
});

// ---------- the script on a real repository with two worktrees

function repo() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'relevo-checkout-')));
  const main = join(dir, 'shop');
  const git = (...a) => spawnSync('git', ['-C', main, ...a], { encoding: 'utf8' });
  mkdirSync(join(main, 'openspec'), { recursive: true });
  spawnSync('git', ['init', '-q', '-b', 'dev', main]);
  git('config', 'user.email', 'a@b.c');
  git('config', 'user.name', 'n');
  writeFileSync(join(main, 'a.txt'), 'one');
  writeFileSync(join(main, 'openspec', '.gitkeep'), '');
  writeFileSync(join(main, '.gitignore'), 'evidence/\n');
  git('add', '.');
  git('commit', '-qm', 'first');
  git('branch', 'feature/42-add-cart');
  const run = (...a) => spawnSync('node', [SCRIPT, ...a], { cwd: main, encoding: 'utf8' });
  return { dir, main, git, run };
}

test('the script: free, then occupied by a changed file, with the command to review elsewhere', () => {
  const r = repo();
  assert.equal(r.run('--issue', '42', '--branch', 'feature/42-add-cart').status, 0);
  writeFileSync(join(r.main, 'a.txt'), 'two');
  const occupied = r.run('--issue', '42', '--branch', 'feature/42-add-cart');
  assert.equal(occupied.status, 1);
  assert.match(occupied.stderr, /a\.txt/);
  assert.match(occupied.stderr, new RegExp(`git worktree add "${r.main}-42" feature/42-add-cart`));
  assert.equal(r.git('diff', '--stat').stdout.includes('a.txt'), true, 'the change is still there');
});

test('the script: an open review of another issue occupies it, a closed one does not, and --open finds it', () => {
  const r = repo();
  mkdirSync(join(r.main, 'evidence'));
  const file = join(r.main, 'evidence', 'review-state.json');
  writeFileSync(file, JSON.stringify({ change: '17-add-login', openedAt: '2026-12-07T21:00:00.000Z', items: [] }));
  const blocked = r.run('--issue', '42', '--branch', 'feature/42-add-cart', '--json');
  assert.equal(blocked.status, 1);
  assert.equal(JSON.parse(blocked.stdout).openReview.issue, '17');
  assert.equal(JSON.parse(r.run('--open', '--issue', '17', '--json').stdout)[0].change, '17-add-login');
  assert.deepEqual(JSON.parse(r.run('--open', '--issue', '42', '--json').stdout), []);
  writeFileSync(file, JSON.stringify({ change: '17-add-login', ended: { how: 'closed' }, items: [] }));
  assert.equal(r.run('--issue', '42', '--branch', 'feature/42-add-cart').status, 0);
  assert.deepEqual(JSON.parse(r.run('--open', '--issue', '17', '--json').stdout), []);
});

test('the script: --open finds the review that is in another worktree, and the branch held there is named', () => {
  const r = repo();
  const other = `${r.main}-42`;
  assert.equal(r.git('worktree', 'add', '-q', other, 'feature/42-add-cart').status, 0);
  mkdirSync(join(other, 'evidence'));
  writeFileSync(join(other, 'evidence', 'review-state.json'), JSON.stringify({ change: '42-add-cart', items: [] }));
  const found = JSON.parse(r.run('--open', '--issue', '42', '--json').stdout);
  assert.deepEqual(found.map((f) => f.path), [other]);
  writeFileSync(join(r.main, 'a.txt'), 'two');
  const occupied = r.run('--issue', '42', '--branch', 'feature/42-add-cart');
  assert.match(occupied.stderr, new RegExp(`already checked out in ${other}: review there`));
});
