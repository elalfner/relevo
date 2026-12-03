import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadConfig } from '../scripts/lib/config.mjs';
import { abandonedBuild, QUIET_MINUTES } from '../scripts/lib/build-state.mjs';
import { isSaved, localDecision } from '../scripts/lib/local-rescue.mjs';
import { issueHash } from '../scripts/lib/issue-hash.mjs';

const root = new URL('../', import.meta.url).pathname;
const { config } = loadConfig(readFileSync(`${root}templates/relevo.yml`, 'utf8'));
const NOW = 10_000_000_000;
const ago = (minutes) => NOW - minutes * 60000;

test('Scenario: Resume accepts a local build that was abandoned - 14, 15 and 16 minutes without ended.json', () => {
  assert.equal(QUIET_MINUTES, 15);
  assert.equal(abandonedBuild({ ended: null, lastChange: ago(14), now: NOW }).abandoned, false);
  assert.equal(abandonedBuild({ ended: null, lastChange: ago(15), now: NOW }).abandoned, false, 'exactly 15 minutes is still running');
  const sixteen = abandonedBuild({ ended: null, lastChange: ago(16), now: NOW });
  assert.equal(sixteen.abandoned, true);
  assert.equal(sixteen.minutes, 16);
});

test('Scenario: the build ended - ended.json decides, however recent the last change', () => {
  assert.equal(abandonedBuild({ ended: { status: 1, at: ago(1) }, lastChange: ago(1), now: NOW }).abandoned, true);
});

test('with no state the age cannot be told: not abandoned and not known', () => {
  assert.deepEqual(abandonedBuild({ ended: null, lastChange: null, now: NOW }), { abandoned: false, minutes: null, known: false });
});

test('localDecision - the branch of the worktree, the hash of the text and the Allow-paths of the issue', () => {
  const body = '## Summary\nx\n\nAllow-paths: package.json\n';
  const { decision, planner } = localDecision({ issue: 42, title: 'Add total', body, config, current: 'feature/42-add-total' });
  assert.equal(decision.branch, 'feature/42-add-total');
  assert.equal(decision.base, config.branches.base);
  assert.equal(decision.change, '42-add-total');
  assert.deepEqual(decision.allow, ['package.json']);
  assert.equal(decision.issueHash, issueHash({ title: 'Add total', body }));
  assert.deepEqual(planner.allow_paths, ['package.json']);
  assert.equal(planner.change_id, '42-add-total');
});

test('localDecision - a worktree that is not on the branch of the issue gets the branch the issue would have', () => {
  const { decision } = localDecision({ issue: 42, title: 'Add total', body: '', config, current: 'HEAD' });
  assert.equal(decision.branch, 'feature/42-add-total');
});

test('isSaved - pushed or nothing to keep is saved; a refusal, a remote ahead or a failed push is not', () => {
  assert.equal(isSaved({ state: 'kept' }), true);
  assert.equal(isSaved({ state: 'nothing' }), true);
  for (const state of ['unsafe', 'existing', 'not_pushed', 'refused']) assert.equal(isSaved({ state, commit: 'abc' }), false);
  assert.equal(isSaved(null), false);
});

test('isSaved - a files project has no remote: a commit made here is saved', () => {
  assert.equal(isSaved({ state: 'not_pushed', commit: 'abc' }, { files: true }), true);
  assert.equal(isSaved({ state: 'not_pushed', commit: null }, { files: true }), false);
});

// ---------- the script, with real git: a files project keeps its issues in the main checkout, not in the worktree

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { loadTracker } from '../scripts/lib/tracker/load.mjs';

test('rescue-local.mjs in a files project finds the issue from the worktree and keeps the work as a limit commit', () => {
  const sh = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const dir = mkdtempSync(join(tmpdir(), 'relevo-rescue-local-'));
  const main = join(dir, 'main');
  mkdirSync(main);
  sh(main, 'init', '-q', '-b', 'main');
  sh(main, 'config', 'user.email', 'a@b');
  sh(main, 'config', 'user.name', 't');
  writeFileSync(join(main, 'relevo.yml'), 'limits:\n  run_max_cost: 5\ntracker: files\ngit_provider: local\nbranches:\n  base: main\n');
  writeFileSync(join(main, '.gitignore'), '.relevo/\n');
  sh(main, 'add', '.');
  sh(main, 'commit', '-qm', 'base');
  const here = process.cwd();
  process.chdir(main);
  try {
    loadTracker({ configPath: 'relevo.yml' }).tracker.issueCreate({ title: 'Add total', body: '## Summary\nx\n' });
  } finally {
    process.chdir(here);
  }
  const wt = join(dir, 'wt');
  sh(main, 'worktree', 'add', '-q', '-b', 'feature/1-add-total', wt, 'main');
  mkdirSync(join(wt, 'openspec/changes/1-add-total'), { recursive: true });
  writeFileSync(join(wt, 'openspec/changes/1-add-total/tasks.md'), '- [ ] 1.1 a\n');
  sh(wt, 'add', '.');
  sh(wt, 'commit', '-qm', 'docs: specification for #1');
  writeFileSync(join(wt, 'openspec/changes/1-add-total/tasks.md'), '- [x] 1.1 a\n');
  writeFileSync(join(wt, 'notes.txt'), 'work\n');

  const out = execFileSync('node', [join(root, 'scripts/rescue-local.mjs'), '1', '--config', join(main, 'relevo.yml')], { cwd: wt, encoding: 'utf8' });
  const result = JSON.parse(out);
  assert.equal(result.branch, 'feature/1-add-total');
  assert.equal(isSaved(result, { files: true }), true, out);
  assert.match(sh(wt, 'log', '-1', '--format=%B'), /^wip: stopped by limit \(#1\)\n\nIssue-hash: [0-9a-f]{64}/);
  assert.equal(sh(wt, 'status', '--porcelain').trim(), '');
});
