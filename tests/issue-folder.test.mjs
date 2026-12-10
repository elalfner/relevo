import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../scripts/lib/config.mjs';
import { createIssueFolder, EXIT, resolveFolder } from '../scripts/lib/issue-folder.mjs';
import { clearMarker, listMarkers, readMarker, writeMarker } from '../scripts/lib/worktree-marker.mjs';

const { config } = loadConfig('limits:\n  run_max_cost: 5\n');
const MAIN = '/home/me/code/shop';
const OTHER = '/home/me/code/.relevo-worktrees/shop-42';
const BRANCH = 'feature/42-add-cart';

const porcelain = (list) => list.map(({ path, branch }) => `worktree ${path}\nHEAD abc\n${branch ? `branch refs/heads/${branch}` : 'detached'}\n`).join('\n');

/** Fake git: `here` is the folder of the session, `worktrees` the list, `status` the output of `git status`, `failOn` maps a command prefix to an error. */
function fakeDeps({ here = MAIN, worktrees = [{ path: MAIN, branch: 'dev' }], status = '', current = 'dev', states = {}, failOn = {}, localBranch = true } = {}) {
  const calls = [];
  return {
    calls,
    git(args) {
      const line = args.join(' ');
      calls.push(line);
      const bad = Object.keys(failOn).find((k) => line.startsWith(k));
      if (bad) throw Object.assign(new Error('x'), { stderr: failOn[bad] });
      if (line === 'rev-parse --show-toplevel') return `${here}\n`;
      if (line === 'worktree list --porcelain') return porcelain(worktrees);
      if (line === 'branch --show-current') return `${current}\n`;
      if (line.startsWith('status')) return status;
      if (line.startsWith('show-ref') && !localBranch) throw new Error('no ref');
      return '';
    },
    stateAt: (folder) => states[folder] ?? null,
    hasServers: () => false,
    images: () => [],
    exists: () => false,
  };
}
const resolve = (deps, extra = {}) => resolveFolder({ issue: 42, branch: BRANCH, platformPaths: ['.'], deps, ...extra });

test('Scenario: The issue is already in a folder - the worktree that holds the branch', () => {
  const r = resolve(fakeDeps({ worktrees: [{ path: MAIN, branch: 'dev' }, { path: OTHER, branch: BRANCH }] }));
  assert.equal(r.how, 'holder');
  assert.equal(r.folder, OTHER);
});

test('Scenario: The issue is already in a folder - the checkout that holds the branch is the current one', () => {
  const r = resolve(fakeDeps({ current: BRANCH, worktrees: [{ path: MAIN, branch: BRANCH }] }));
  assert.equal(r.how, 'current');
  assert.equal(r.folder, MAIN);
});

test('Scenario: The issue is already in a folder - another folder holds its open review', () => {
  const states = { [OTHER]: { state: { change: '42-add-cart' }, mtime: 'x' } };
  const r = resolve(fakeDeps({ worktrees: [{ path: MAIN, branch: 'dev' }, { path: OTHER, branch: null }], states }));
  assert.equal(r.how, 'holder');
  assert.equal(r.folder, OTHER);
});

test('Scenario: Free checkout - the current checkout, as today', () => {
  const r = resolve(fakeDeps());
  assert.equal(r.how, 'current');
  assert.equal(r.folder, MAIN);
});

test('Scenario: Occupied checkout - a worktree is to be made, with the reasons', () => {
  const r = resolve(fakeDeps({ status: ' M src/cart.ts\0' }));
  assert.equal(r.how, 'create');
  assert.equal(r.folder, OTHER);
  assert.match(r.reasons[0], /src\/cart\.ts/);
});

test('resolve changes nothing and rejects a bad issue', () => {
  const deps = fakeDeps({ status: ' M src/cart.ts\0' });
  resolve(deps);
  assert.ok(deps.calls.every((c) => /^(rev-parse|worktree list|branch|status)/.test(c)));
  assert.equal(resolve(deps, { issue: 'x' }).status, EXIT.usage);
});

function createDeps(over = {}) {
  const deps = fakeDeps(over.git);
  const marks = [];
  return Object.assign(deps, {
    marks,
    dependencies: () => ({ status: 'installed', messages: ['installed the dependencies'] }),
    setup: () => ({ status: 'none', messages: [] }),
    mark: (m) => marks.push(m),
  }, over.deps);
}

test('Scenario: Occupied checkout - the worktree is made on the branch, prepared, marked and announced in one line', () => {
  const deps = createDeps();
  const r = createIssueFolder({ issue: 42, branch: BRANCH, config, deps });
  assert.equal(r.status, EXIT.ok);
  assert.equal(r.worktree, OTHER);
  assert.ok(deps.calls.includes(`worktree add ${OTHER} ${BRANCH}`));
  assert.equal(deps.marks.length, 1);
  assert.match(r.messages[0], /#42 lives in a new worktree, \/home\/me\/code\/\.relevo-worktrees\/shop-42/);
});

test('a branch that is only on the remote is checked out as a tracking branch', () => {
  const deps = createDeps({ git: { localBranch: false } });
  createIssueFolder({ issue: 42, branch: BRANCH, config, deps });
  assert.ok(deps.calls.includes(`worktree add --track -b ${BRANCH} ${OTHER} origin/${BRANCH}`));
});

test('Scenario: Dependencies cannot be installed - the worktree is removed and nothing is marked', () => {
  const deps = createDeps({ deps: { dependencies: () => ({ status: 'stop', messages: ['`npm ci` failed: 404'] }) } });
  const r = createIssueFolder({ issue: 42, branch: BRANCH, config, deps });
  assert.equal(r.status, EXIT.install);
  assert.equal(r.worktree, null);
  assert.ok(deps.calls.includes(`worktree remove --force ${OTHER}`));
  assert.equal(deps.marks.length, 0);
});

test('Scenario: The setup command fails - the worktree is removed and nothing is marked', () => {
  const deps = createDeps({ deps: { setup: () => ({ status: 'stop', messages: ['the setup command failed'] }) } });
  const r = createIssueFolder({ issue: 42, branch: BRANCH, config, deps });
  assert.equal(r.status, EXIT.setup);
  assert.ok(deps.calls.includes(`worktree remove --force ${OTHER}`));
  assert.equal(deps.marks.length, 0);
});

test('a stop whose worktree cannot be removed says how to remove it', () => {
  const deps = createDeps({ git: { failOn: { 'worktree remove': 'busy' } }, deps: { setup: () => ({ status: 'stop', messages: ['failed'] }) } });
  const r = createIssueFolder({ issue: 42, branch: BRANCH, config, deps });
  assert.equal(r.status, EXIT.setup);
  assert.match(r.messages.at(-1), /git worktree remove --force/);
});

test('a folder at the path that does not hold the branch is not used or removed', () => {
  const deps = createDeps({ deps: { exists: (p) => p === OTHER } });
  const r = createIssueFolder({ issue: 42, branch: BRANCH, config, deps });
  assert.equal(r.status, EXIT.exists);
  assert.ok(!deps.calls.some((c) => c.startsWith('worktree add') || c.startsWith('worktree remove')));
});

test('the marker of a created worktree is written, read, listed and cleared', () => {
  const parent = mkdtempSync(join(tmpdir(), 'relevo-marker-'));
  const repoRoot = join(parent, 'shop');
  writeMarker({ repoRoot, issue: 42, branch: BRANCH, worktree: join(parent, '.relevo-worktrees', 'shop-42') });
  assert.equal(readMarker({ repoRoot, issue: 42 }).branch, BRANCH);
  assert.equal(listMarkers({ repoRoot }).length, 1);
  assert.equal(listMarkers({ repoRoot: join(parent, 'shop-web') }).length, 0);
  assert.equal(readMarker({ repoRoot, issue: 43 }), null);
  clearMarker({ repoRoot, issue: 42 });
  assert.equal(readMarker({ repoRoot, issue: 42 }), null);
  assert.ok(!existsSync(join(parent, '.relevo-worktrees', '.created', 'shop-42.json')));
});

// The scripts on a real repository: a files project (no remote) whose checkout is occupied by changes of another branch.
test('Scenario: Occupied checkout - resolve, create and remove on a real repository', async () => {
  const { execFileSync } = await import('node:child_process');
  const { mkdirSync, mkdtempSync, writeFileSync, realpathSync } = await import('node:fs');
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'relevo-folder-')));
  const repo = join(root, 'shop');
  const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const script = (...a) => execFileSync('node', [join(import.meta.dirname, '..', 'scripts', 'issue-folder.mjs'), ...a, '--config', join(repo, 'relevo.yml')], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  mkdirSync(repo);
  git('init', '-q', '-b', 'dev');
  git('config', 'user.email', 'a@b.c');
  git('config', 'user.name', 'a');
  writeFileSync(join(repo, 'relevo.yml'), 'limits:\n  run_max_cost: 5\ntracker: files\ngit_provider: local\n');
  writeFileSync(join(repo, 'app.txt'), 'one\n');
  git('add', '.');
  git('commit', '-q', '-m', 'init');
  git('branch', 'feature/7-cart');

  const free = JSON.parse(script('resolve', '--issue', '7', '--branch', 'feature/7-cart', '--json'));
  assert.equal(free.how, 'current');

  writeFileSync(join(repo, 'app.txt'), 'edited\n'); // an uncommitted change on another branch occupies the checkout
  const busy = JSON.parse(script('resolve', '--issue', '7', '--branch', 'feature/7-cart', '--json'));
  assert.equal(busy.how, 'create');
  const made = JSON.parse(script('create', '--issue', '7', '--branch', 'feature/7-cart'));
  assert.equal(made.worktree, join(root, '.relevo-worktrees', 'shop-7'));
  assert.equal(git('-C', made.worktree, 'branch', '--show-current').trim(), 'feature/7-cart');
  assert.equal(git('diff', '--name-only').trim(), 'app.txt'); // the main checkout is untouched

  const again = JSON.parse(script('resolve', '--issue', '7', '--branch', 'feature/7-cart', '--json'));
  assert.deepEqual([again.how, again.folder], ['holder', made.worktree]);

  const kept = JSON.parse(script('remove', '--issue', '7', '--branch', 'feature/7-cart'));
  assert.equal(kept.removed, true); // the new worktree is clean and the project has no remote
  assert.ok(!existsSync(made.worktree));
});
