import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../scripts/lib/config.mjs';
import { inspectRemoval, removeIfSafe } from '../scripts/lib/worktree-removal.mjs';

const MAIN = '/home/me/code/shop';
const WT = '/home/me/code/.relevo-worktrees/shop-42';
const BRANCH = 'feature/42-add-cart';
const { config } = loadConfig('limits:\n  run_max_cost: 5\n');
const { config: files } = loadConfig('limits:\n  run_max_cost: 5\ntracker: files\ngit_provider: local\n');

/** A removable worktree unless `over` says otherwise. `git` maps a command prefix to its output or an Error. */
function setup(over = {}) {
  const calls = [];
  const out = { 'status': '', 'rev-parse HEAD': 'abc123\n', 'rev-list': '', ...(over.git ?? {}) };
  const locked = over.locked ? 'locked\n' : '';
  const deps = {
    calls,
    git(args) {
      const line = args.join(' ');
      calls.push(line);
      if (line === 'worktree list --porcelain') return `worktree ${MAIN}\nbranch refs/heads/dev\n\nworktree ${WT}\nbranch refs/heads/${BRANCH}\n${locked}`;
      const key = Object.keys(out).find((k) => line.includes(k));
      if (key !== undefined) {
        if (out[key] instanceof Error) throw out[key];
        return out[key];
      }
      return '';
    },
    marker: () => (over.marker === null ? null : { worktree: WT }),
    restricted: (folder) => (folder === WT ? over.wtRestricted ?? [] : over.mainRestricted ?? []),
    evidence: () => over.evidence ?? { images: [], openReview: false },
    mergedHeads: () => over.merged ?? [],
    clearMarker: () => calls.push('clear-marker'),
  };
  return deps;
}
const inspect = (deps, extra = {}) => inspectRemoval({ path: WT, branch: BRANCH, config, session: MAIN, deps, ...extra });

test('a clean worktree of Relevo whose commits are on the remote can be removed', () => {
  assert.deepEqual(inspect(setup()), { removable: true, reasons: [] });
});

test('Scenario: Not created by Relevo - never removed', () => {
  const r = inspect(setup({ marker: null }));
  assert.equal(r.removable, false);
  assert.match(r.reasons[0], /did not create/);
});

test('Scenario: Locked, the main tree or the one the session is in - never removed', () => {
  assert.match(inspect(setup({ locked: true })).reasons.join(), /locked/);
  assert.match(inspect(setup(), { session: `${WT}/src` }).reasons.join(), /session is in it/);
  assert.match(inspectRemoval({ path: MAIN, branch: 'dev', config, session: WT, deps: { ...setup(), marker: () => ({ worktree: MAIN }) } }).reasons.join(), /main working tree/);
});

test('Scenario: Unsaved work - an uncommitted change or an untracked file', () => {
  const r = inspect(setup({ git: { status: ' M a.ts\n?? b.ts\n' } }));
  assert.match(r.reasons[0], /2 uncommitted changes or untracked files/);
});

test('Scenario: Unsaved work - a commit that is not on the remote', () => {
  const r = inspect(setup({ git: { 'rev-list': 'c1\nc2\n', 'merge-base': new Error('not ancestor') } }));
  assert.match(r.reasons[0], /2 commits that are not on origin\/feature\/42-add-cart/);
});

test('commits that are in a merged pull request, or in the base branch, count as kept', () => {
  assert.equal(inspect(setup({ git: { 'rev-list': 'c1\n', 'merge-base': new Error('x') }, merged: ['abc123'] })).removable, true);
  assert.equal(inspect(setup({ git: { 'rev-list': 'c1\n' } })).removable, true);
  assert.equal(inspect(setup({ git: { 'rev-list': new Error('no remote branch'), 'merge-base': new Error('x') }, merged: ['abc123'] })).removable, true);
  assert.match(inspect(setup({ git: { 'rev-list': new Error('gone'), 'merge-base': new Error('x') } })).reasons[0], /not on the remote/);
});

test('without network the pull request cannot be read: the worktree is kept and says why', () => {
  const deps = setup({ git: { 'rev-list': 'c1\n', 'merge-base': new Error('x') } });
  deps.mergedHeads = () => { throw new Error('offline'); };
  const r = inspect(deps);
  assert.equal(r.removable, false);
  assert.match(r.reasons[0], /no network/);
});

test('Scenario: In a project with no remote the commits stay in the local branch', () => {
  const deps = setup({ git: { 'rev-list': new Error('no origin') } });
  assert.equal(inspectRemoval({ path: WT, branch: BRANCH, config: files, session: MAIN, deps }).removable, true);
  assert.ok(!deps.calls.some((c) => c.includes('rev-list')));
});

test('Scenario: Evidence waiting - an open review or images to attach', () => {
  assert.match(inspect(setup({ evidence: { images: ['evidence/01.png'], openReview: false } })).reasons[0], /1 image is still in evidence/);
  assert.match(inspect(setup({ evidence: { images: [], openReview: true } })).reasons[0], /open review/);
});

test('Scenario: Restricted file - kept when the main checkout does not have it, by name only', () => {
  const lacking = inspect(setup({ wtRestricted: ['.env.local', 'api/.env'], mainRestricted: ['api/.env'] }));
  assert.equal(lacking.removable, false);
  assert.match(lacking.reasons[0], /\.env\.local/);
  assert.doesNotMatch(lacking.reasons[0], /api\/\.env\b.*api\/\.env/);
  assert.equal(inspect(setup({ wtRestricted: ['api/.env'], mainRestricted: ['api/.env'] })).removable, true);
});

test('removal runs without --force and forgets the marker; a worktree with something of its own is left alone', () => {
  const deps = setup();
  assert.deepEqual(removeIfSafe({ path: WT, branch: BRANCH, config, session: MAIN, deps }), { removed: true, reasons: [] });
  assert.ok(deps.calls.includes(`worktree remove ${WT}`));
  assert.ok(!deps.calls.some((c) => c.includes('--force')));
  assert.ok(deps.calls.includes('clear-marker'));
  const dirty = setup({ git: { status: ' M a.ts\n' } });
  assert.equal(removeIfSafe({ path: WT, branch: BRANCH, config, session: MAIN, deps: dirty }).removed, false);
  assert.ok(!dirty.calls.some((c) => c.startsWith('worktree remove')));
});

test('a refusal of git is reported, not thrown', () => {
  const deps = setup({ git: { 'worktree remove': Object.assign(new Error('x'), { stderr: 'fatal: contains modified or untracked files' }) } });
  const r = removeIfSafe({ path: WT, branch: BRANCH, config, session: MAIN, deps });
  assert.equal(r.removed, false);
  assert.match(r.reasons[0], /contains modified or untracked files/);
});
