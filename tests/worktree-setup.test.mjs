import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../scripts/lib/config.mjs';
import { createWorktree, EXIT } from '../scripts/lib/go-worktree.mjs';
import { missingFiles, readSetupCommand, setupWorktree } from '../scripts/lib/worktree-setup.mjs';

const { config } = loadConfig('limits:\n  run_max_cost: 5\n');
const MAIN = '/home/me/code/shop';
const WT = '/home/me/code/.relevo-worktrees/shop-42';
const BASE_YML = (setup) => `limits:\n  run_max_cost: 5\n${setup ? `worktree:\n  setup: ${setup}\n` : ''}`;

/** A fake runner: `show` is the relevo.yml of the base branch, `ignored` the ignored files of the main checkout, `setupFails` makes `sh -c` fail. */
function runner({ show = BASE_YML(), ignored = '', setupFails = false } = {}) {
  const calls = [];
  return {
    calls,
    capture(cmd, args, options = {}) {
      calls.push({ cmd, args, cwd: options.cwd });
      if (cmd === 'git' && args[0] === 'show') {
        if (show === null) throw new Error('fatal: path not in origin/dev');
        return show;
      }
      if (cmd === 'git' && args[0] === 'ls-files') return ignored;
      if (cmd === 'sh' && setupFails) throw Object.assign(new Error('x'), { stderr: 'port 5432 is taken' });
      return '';
    },
  };
}

test('Scenario: Setup command declared - it is read from the base branch and runs in the new worktree', () => {
  const r = runner({ show: BASE_YML('./prepare.sh') });
  assert.equal(readSetupCommand({ config, runner: r, mainPath: MAIN }), './prepare.sh');
  const done = setupWorktree({ config, worktree: WT, mainPath: MAIN, runner: r, exists: () => false });
  assert.equal(done.status, 'ok');
  const show = r.calls.find((c) => c.args[0] === 'show');
  assert.deepEqual(show.args, ['show', 'origin/dev:relevo.yml']);
  const run = r.calls.find((c) => c.cmd === 'sh');
  assert.deepEqual(run.args, ['-c', './prepare.sh']);
  assert.equal(run.cwd, WT);
});

test('Scenario: The command is only in the branch - the branch is never read, so it does not run', () => {
  const r = runner({ show: BASE_YML() });
  const done = setupWorktree({ config, worktree: WT, mainPath: MAIN, runner: r, exists: () => false });
  assert.equal(done.status, 'none');
  assert.ok(!r.calls.some((c) => c.cmd === 'sh'));
  assert.ok(r.calls.every((c) => !c.args.some((a) => /feature\//.test(a))));
});

test('Scenario: No setup command - the names of the missing files, none is read', () => {
  const r = runner({ ignored: '.env.local\nbuild/\nnode_modules/\n' });
  const done = setupWorktree({ config, worktree: WT, mainPath: MAIN, runner: r, exists: (p) => p.endsWith('node_modules/') });
  assert.equal(done.status, 'none');
  assert.match(done.messages[0], /\.env\.local, build\//);
  assert.doesNotMatch(done.messages[0], /node_modules/);
  assert.ok(r.calls.every((c) => c.cmd === 'git'));
});

test('a base branch without a readable relevo.yml has no setup command', () => {
  assert.equal(readSetupCommand({ config, runner: runner({ show: null }), mainPath: MAIN }), null);
  assert.deepEqual(missingFiles({ mainPath: MAIN, worktree: WT, runner: runner({ ignored: '' }), exists: () => false }), []);
});

test('Scenario: The setup command fails - the worktree is removed and the output is shown', () => {
  const r = runner({ show: BASE_YML('./prepare.sh'), setupFails: true });
  const git = [];
  const wrapped = { capture: (cmd, args, o) => { if (cmd === 'git') git.push(args.join(' ')); if (cmd === 'git' && args[0] === 'rev-parse') return args.includes('--git-dir') ? '.git\n.git\n' : `${MAIN}\n`; return r.capture(cmd, args, o); } };
  const out = createWorktree({ issue: '42', config, runner: wrapped, setup: ({ worktree, mainPath }) => setupWorktree({ config, worktree, mainPath, runner: wrapped, exists: () => false }) });
  assert.equal(out.status, EXIT.setup);
  assert.equal(out.worktree, null);
  assert.match(out.messages[0], /port 5432 is taken/);
  assert.ok(git.includes(`worktree remove --force ${WT}`));
});
