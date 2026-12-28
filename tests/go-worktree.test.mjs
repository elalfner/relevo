import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../scripts/lib/config.mjs';
import { planLocalRun } from '../scripts/lib/go-local.mjs';
import { createWorktree, EXIT, removeWorktree } from '../scripts/lib/go-worktree.mjs';
import { worktreePath } from '../scripts/lib/worktree-path.mjs';

const root = new URL('../', import.meta.url).pathname;
const { config } = loadConfig(readFileSync(`${root}templates/relevo.yml`, 'utf8'));
const REPO = '/home/me/code/shop';
const WORKTREE = '/home/me/code/.relevo-worktrees/shop-42';

// The folder of the git files of a worktree names the worktree it was made for.
const GIT_DIR = mkdtempSync(join(tmpdir(), 'relevo-gw-git-'));
test.after(() => rmSync(GIT_DIR, { recursive: true, force: true }));
const gitDirOf = (worktree) => {
  writeFileSync(join(GIT_DIR, 'gitdir'), `${worktree}/.git\n`);
  return GIT_DIR;
};

/** A fake runner: records every call; `linked` makes the git dir differ from the common one; `fail` maps "cmd arg0 arg1" to an error. */
function fakeRunner({ linked = false, fail = {} } = {}) {
  const calls = [];
  return {
    calls,
    capture(cmd, args, options) {
      calls.push({ cmd, args, cwd: options.cwd });
      const key = `${cmd} ${args.slice(0, 2).join(' ')}`;
      if (key in fail) throw Object.assign(new Error(fail[key].message ?? 'failed'), fail[key]);
      // Asked inside the worktree, git answers for it.
      if (cmd === 'git' && args.includes('--show-toplevel') && options.cwd === WORKTREE) return `${WORKTREE}\n${gitDirOf(WORKTREE)}\n${REPO}/.git\n`;
      if (cmd === 'git' && args.includes('--show-toplevel')) return `${REPO}\n`;
      if (cmd === 'git' && args[0] === 'for-each-ref') return 'refs/heads/dev\n';
      if (cmd === 'git' && args.includes('--git-common-dir') && !args.includes('--git-dir')) return `${REPO}/.git\n`;
      if (cmd === 'git' && args.includes('--git-dir')) {
        return linked ? `${REPO}/.git/worktrees/shop-42\n${REPO}/.git\n` : `${REPO}/.git\n${REPO}/.git\n`;
      }
      return '';
    },
  };
}
const gitCalls = (runner) => runner.calls.filter((c) => c.cmd === 'git').map((c) => c.args.join(' '));

test('Scenario: Two issues at once - each issue gets its own worktree from the base branch', () => {
  const one = createWorktree({ issue: '1', config, runner: fakeRunner() });
  const two = createWorktree({ issue: '2', config, runner: fakeRunner() });
  assert.equal(one.status, EXIT.ok);
  assert.equal(two.status, EXIT.ok);
  assert.equal(one.worktree, '/home/me/code/.relevo-worktrees/shop-1');
  assert.equal(two.worktree, '/home/me/code/.relevo-worktrees/shop-2');
  assert.notEqual(one.worktree, two.worktree);
});

test('create fetches the base branch and adds a detached worktree outside the repository', () => {
  const runner = fakeRunner();
  const r = createWorktree({ issue: '42', config, runner });
  assert.equal(r.status, EXIT.ok);
  assert.equal(r.worktree, WORKTREE);
  assert.equal(r.base, 'dev');
  assert.ok(!r.worktree.startsWith(`${REPO}/`));
  const git = gitCalls(runner);
  assert.ok(git.includes('fetch origin dev'));
  assert.ok(git.includes(`worktree add --detach ${WORKTREE} origin/dev`));
  assert.ok(git.indexOf('fetch origin dev') < git.indexOf(`worktree add --detach ${WORKTREE} origin/dev`));
});

test('Scenario: Uncommitted changes in the main working tree - create does not look at them', () => {
  const runner = fakeRunner();
  createWorktree({ issue: '42', config, runner });
  assert.ok(!gitCalls(runner).some((a) => a.startsWith('status') || a.startsWith('stash') || a.startsWith('switch') || a.startsWith('checkout')));
});

test('Scenario: The same issue twice - it stops before any change, names the worktree and the command that removes it', () => {
  const runner = fakeRunner();
  const r = createWorktree({ issue: '42', config, runner, exists: (p) => p === WORKTREE });
  assert.equal(r.status, EXIT.exists);
  assert.equal(r.worktree, WORKTREE);
  assert.ok(r.messages[0].includes(WORKTREE));
  assert.ok(r.messages[0].includes(`git worktree remove --force "${WORKTREE}"`));
  assert.ok(!gitCalls(runner).some((a) => a.startsWith('fetch') || a.startsWith('worktree add') || a.startsWith('worktree prune')));
});

test('Scenario: No worktree where one exists - in a linked worktree create answers "linked" and changes nothing', () => {
  const runner = fakeRunner({ linked: true });
  const r = createWorktree({ issue: '42', config, runner });
  assert.equal(r.status, EXIT.linked);
  assert.equal(r.worktree, null);
  assert.ok(!gitCalls(runner).some((a) => a.startsWith('fetch') || a.startsWith('worktree add')));
});

test('a base branch that is not on the remote is a failure that names the cause', () => {
  const runner = fakeRunner({ fail: { 'git fetch origin': { stderr: "fatal: couldn't find remote ref dev\nmore" } } });
  const r = createWorktree({ issue: '42', config, runner });
  assert.equal(r.status, EXIT.failed);
  assert.ok(r.messages[0].startsWith('could not prepare the worktree: fatal: couldn\'t find remote ref dev'));
  assert.ok(!r.messages[0].includes('more'));
});

test('the cause of a failed worktree add is the fatal line, not the progress line git prints first', () => {
  const stderr = "Preparing worktree (detached HEAD 62aa60a)\nfatal: '/x/.relevo-worktrees/shop-42' is a missing but already registered worktree;\nuse 'add -f' to override";
  const runner = fakeRunner({ fail: { 'git worktree add': { stderr } } });
  const r = createWorktree({ issue: '42', config, runner });
  assert.equal(r.status, EXIT.failed);
  assert.ok(r.messages[0].includes('is a missing but already registered worktree'));
  assert.ok(!r.messages[0].includes('Preparing worktree'));
});

test('a worktree deleted by hand is pruned before the add, so the issue can be built again', () => {
  const runner = fakeRunner();
  createWorktree({ issue: '42', config, runner });
  const git = gitCalls(runner);
  assert.ok(git.indexOf('worktree prune') !== -1 && git.indexOf('worktree prune') < git.indexOf(`worktree add --detach ${WORKTREE} origin/dev`));
});

test('remove of a folder that is gone prunes the stale registration', () => {
  const runner = fakeRunner();
  const r = removeWorktree({ issue: '42', runner, exists: () => false });
  assert.equal(r.status, EXIT.ok);
  assert.ok(gitCalls(runner).includes('worktree prune'));
});

test('a bad issue number and a folder that is not a repository are usage errors', () => {
  assert.equal(createWorktree({ issue: 'abc', config, runner: fakeRunner() }).status, EXIT.usage);
  assert.equal(createWorktree({ issue: undefined, config, runner: fakeRunner() }).status, EXIT.usage);
  const notRepo = fakeRunner({ fail: { 'git rev-parse --show-toplevel': { message: 'not a repo' } } });
  const r = createWorktree({ issue: '42', config, runner: notRepo });
  assert.equal(r.status, EXIT.usage);
  assert.equal(r.messages[0], 'not inside a git repository (or git is older than 2.31)');
});

test('Scenario: Clean end - remove runs git worktree remove from the main working tree', () => {
  const runner = fakeRunner();
  const r = removeWorktree({ issue: '42', runner });
  assert.equal(r.status, EXIT.ok);
  assert.deepEqual(gitCalls(runner).filter((a) => a.startsWith('worktree')), [`worktree remove --force ${WORKTREE}`]);
});

test('remove of a worktree that is not there removes nothing and says so', () => {
  const runner = fakeRunner();
  const r = removeWorktree({ issue: '42', runner, exists: () => false });
  assert.equal(r.status, EXIT.ok);
  assert.ok(r.messages[0].includes('nothing to remove'));
  assert.ok(!gitCalls(runner).some((a) => a.startsWith('worktree remove')));
});

test('remove from inside a linked worktree is refused, so the folder in use is never deleted', () => {
  const runner = fakeRunner({ linked: true });
  const r = removeWorktree({ issue: '42', runner });
  assert.equal(r.status, EXIT.linked);
  assert.ok(!gitCalls(runner).some((a) => a.startsWith('worktree remove')));
});

test('a worktree that cannot be removed is reported with the command to do it by hand', () => {
  const runner = fakeRunner({ fail: { 'git worktree remove': { stderr: 'fatal: locked' } } });
  const r = removeWorktree({ issue: '42', runner });
  assert.equal(r.status, EXIT.failed);
  assert.ok(r.messages[0].includes(`git worktree remove --force "${WORKTREE}"`));
});

test('go-local and go-worktree name the worktree the same way', () => {
  assert.equal(planLocalRun({ issue: '42', repoRoot: REPO, config }).worktree, worktreePath(REPO, '42'));
  assert.equal(createWorktree({ issue: '42', config, runner: fakeRunner() }).worktree, worktreePath(REPO, '42'));
});

// ---------- restricted files stay out of the tree that is built


test('Scenario: A restricted file is not in the tree - an ignored .env in the main folder is not in the worktree, and nothing copies or links it', () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'relevo-wt-restricted-')));
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const origin = join(base, 'origin.git');
  const main = join(base, 'shop');
  git(base, 'init', '-q', '--bare', '-b', 'dev', origin);
  git(base, 'clone', '-q', origin, main);
  git(main, 'config', 'user.email', 'a@b');
  git(main, 'config', 'user.name', 't');
  git(main, 'checkout', '-q', '-b', 'dev');
  writeFileSync(join(main, '.gitignore'), '.env\nsecrets/\n*.pem\n');
  writeFileSync(join(main, '.env.example'), 'API_KEY=\n');
  writeFileSync(join(main, 'README.md'), 'x\n');
  git(main, 'add', '.');
  git(main, 'commit', '-qm', 'base');
  git(main, 'push', '-q', 'origin', 'dev');
  // The files that the person keeps beside the code, ignored by git.
  writeFileSync(join(main, '.env'), 'APP_NAME=shop\n');
  writeFileSync(join(main, 'server.pem'), 'canary\n');
  mkdirSync(join(main, 'secrets'));
  writeFileSync(join(main, 'secrets', 'k.txt'), 'canary\n');
  // A `.worktreeinclude` is how Claude Code copies ignored files into a worktree: Relevo's own worktree never reads it.
  writeFileSync(join(main, '.worktreeinclude'), '.env\n');

  const runner = { capture: (cmd, args, options) => execFileSync(cmd, args, { cwd: options.cwd ?? main, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
  const r = createWorktree({ issue: '7', config, runner: { capture: (cmd, args, options) => runner.capture(cmd, args, { cwd: options.cwd ?? main }) } });
  assert.equal(r.status, EXIT.ok, r.messages.join('\n'));
  assert.ok(existsSync(join(r.worktree, 'README.md')), 'the versioned files are there');
  assert.ok(existsSync(join(r.worktree, '.env.example')), 'the example file is versioned, so it is there');
  ['.env', 'server.pem', 'secrets', 'secrets/k.txt', '.worktreeinclude'].forEach((path) => assert.ok(!existsSync(join(r.worktree, path)), `${path} is not in the worktree`));
  assert.ok(r.worktree.startsWith(base) && !r.worktree.startsWith(`${main}/`), 'the worktree is outside the main folder, so no link back is needed');
  // The module that makes the worktree has no way to copy or link a file: it only runs git.
  const source = readFileSync(`${root}scripts/lib/go-worktree.mjs`, 'utf8');
  assert.doesNotMatch(source, /copyFile|cpSync|symlink|linkSync|renameSync|worktreeinclude/i);
});

test('no script of Relevo copies, links or moves a file into a tree', () => {
  const scripts = new URL('../scripts/', import.meta.url).pathname;
  const files = execFileSync('git', ['ls-files', '--', 'scripts'], { cwd: root, encoding: 'utf8' }).split('\n').filter((f) => f.endsWith('.mjs'));
  // The one script that copies (the plugin's own folders into a tool's folder) filters by the restricted list.
  const offenders = files.filter((f) => { const text = readFileSync(`${root}${f}`, 'utf8'); return /\b(copyFileSync|cpSync|symlinkSync|linkSync|copyFile)\b/.test(text) && !/isRestricted/.test(text); });
  assert.deepEqual(offenders, [], `${offenders.join(', ')} copies or links files without the restricted list: a restricted file must never be one of them`);
  assert.ok(scripts.endsWith('/scripts/'));
});

test('Scenario: the state folder of the build is emptied and created beside the worktrees, and is kept when the worktree goes', () => {
  const prepared = [];
  const r = createWorktree({ issue: '42', config, runner: fakeRunner(), prepareState: (d) => { prepared.push(d); return true; } });
  assert.equal(r.state, '/home/me/code/.relevo-worktrees/.state/shop-42');
  assert.deepEqual(prepared, [r.state]);
  assert.ok(!r.state.startsWith(`${REPO}/`) && !r.state.startsWith(`${WORKTREE}/`));
  const runner = fakeRunner();
  removeWorktree({ issue: '42', runner });
  assert.ok(!gitCalls(runner).some((a) => a.includes('.state')));
  const none = createWorktree({ issue: '42', config, runner: fakeRunner(), prepareState: () => false });
  assert.equal(none.status, EXIT.ok);
  assert.equal(none.state, null);
});

test('the state folder is not made when the worktree is refused', () => {
  const prepared = [];
  createWorktree({ issue: '42', config, runner: fakeRunner(), exists: (p) => p === WORKTREE, prepareState: (d) => prepared.push(d) });
  assert.deepEqual(prepared, []);
});

// ---------- local-tracker: a files project

test('Scenario: Files project - the worktree is made from the local base and nothing is fetched', () => {
  const filesConfig = loadConfig('limits:\n  run_max_cost: 5\ntracker: files\ngit_provider: local\nbranches:\n  base: main\n').config;
  const runner = fakeRunner();
  const r = createWorktree({ issue: '5', config: filesConfig, runner });
  assert.equal(r.status, EXIT.ok);
  const git = runner.calls.map((c) => c.args.join(' '));
  assert.ok(git.some((a) => /^worktree add --detach .+ main$/.test(a)), git.join('\n'));
  assert.ok(!git.some((a) => /fetch|origin/.test(a)));
});

// The dependencies of the platform are installed after the worktree exists and before the build goes on.
const stopWith = (messages) => () => ({ status: 'stop', messages });

test('Scenario: A path of the platform is missing - the install step runs once the worktree is there, and its messages are returned', () => {
  const runner = fakeRunner();
  const seen = [];
  const r = createWorktree({
    issue: '42', config, runner,
    dependencies: (args) => {
      seen.push({ ...args, added: gitCalls(runner).some((a) => a.startsWith('worktree add')) });
      return { status: 'installed', messages: ['installing the dependencies'] };
    },
  });
  assert.equal(r.status, EXIT.ok);
  assert.deepEqual(seen, [{ issue: '42', worktree: WORKTREE, added: true }]);
  assert.deepEqual(r.messages, ['installing the dependencies']);
});

test('Scenario: The dependencies are already there - nothing changes in the result', () => {
  const r = createWorktree({ issue: '42', config, runner: fakeRunner(), dependencies: () => ({ status: 'none', messages: [] }) });
  assert.equal(r.status, EXIT.ok);
  assert.deepEqual(r.messages, []);
  assert.equal(r.worktree, WORKTREE);
});

test('Scenario: The installation fails - exit install, the worktree is removed and the state folder is not made', () => {
  const runner = fakeRunner();
  let prepared = false;
  const r = createWorktree({ issue: '42', config, runner, prepareState: () => { prepared = true; return true; }, dependencies: stopWith(['`npm ci` failed: 404']) });
  assert.equal(r.status, EXIT.install);
  assert.equal(EXIT.install, 5);
  assert.equal(r.worktree, null);
  assert.deepEqual(r.messages, ['`npm ci` failed: 404']);
  assert.ok(gitCalls(runner).includes(`worktree remove --force ${WORKTREE}`));
  assert.equal(prepared, false);
});

test('a stop whose worktree cannot be removed says how to remove it', () => {
  const runner = fakeRunner({ fail: { 'git worktree remove': { stderr: 'fatal: busy' } } });
  const r = createWorktree({ issue: '42', config, runner, dependencies: stopWith(['no lock file']) });
  assert.equal(r.status, EXIT.install);
  assert.equal(r.worktree, WORKTREE);
  assert.match(r.messages.at(-1), /git worktree remove --force/);
});

test('no install step runs when the session is already in a linked worktree or the worktree exists', () => {
  let ran = false;
  const dependencies = () => { ran = true; return { status: 'none', messages: [] }; };
  assert.equal(createWorktree({ issue: '42', config, runner: fakeRunner({ linked: true }), dependencies }).status, EXIT.linked);
  assert.equal(createWorktree({ issue: '42', config, runner: fakeRunner(), exists: () => true, dependencies }).status, EXIT.exists);
  assert.equal(ran, false);
});

test('Scenario: --resume reuses the kept worktree with stranded work - nothing is made, installed or emptied', () => {
  const runner = fakeRunner();
  const prepared = [];
  const r = createWorktree({ issue: '42', config, runner, exists: (p) => p === WORKTREE, claim: () => true, stranded: ({ worktree }) => worktree === WORKTREE, prepareState: (d) => prepared.push(d),
    dependencies: () => { throw new Error('no install in a kept worktree'); } });
  assert.equal(r.status, EXIT.ok);
  assert.equal(r.worktree, WORKTREE);
  assert.equal(r.reused, true);
  assert.deepEqual(prepared, [], 'the state folder keeps the baseline of the install');
  assert.ok(!gitCalls(runner).some((a) => a.startsWith('fetch') || a.startsWith('worktree add') || a.startsWith('worktree prune')));
});

test('a kept worktree that holds no stranded work still answers "exists"', () => {
  assert.equal(createWorktree({ issue: '42', config, runner: fakeRunner(), exists: (p) => p === WORKTREE, claim: () => false, stranded: () => true }).status, EXIT.exists);
});

test('Scenario: The install rewrote a lock file - the baseline is recorded in the state folder, after it is prepared', () => {
  const order = [];
  const r = createWorktree({
    issue: '42', config, runner: fakeRunner(),
    dependencies: () => ({ status: 'installed', messages: [] }),
    prepareState: (dir) => { order.push(`prepare ${dir}`); return true; },
    baseline: ({ worktree, dir }) => order.push(`baseline ${worktree} ${dir}`),
  });
  assert.equal(r.status, EXIT.ok);
  assert.deepEqual(order, [`prepare ${r.state}`, `baseline ${WORKTREE} ${r.state}`]);
});

test('Scenario: The setup command wrote a file - the baseline is recorded with nothing to install', () => {
  const calls = [];
  createWorktree({ issue: '42', config, runner: fakeRunner(), setup: () => ({ status: 'ok', messages: [] }), baseline: (a) => calls.push(a) });
  assert.equal(calls.length, 1);
});

test('Scenario: Nothing was installed or the state folder is missing - no baseline, and a failing one does not stop the build', () => {
  const calls = [];
  createWorktree({ issue: '42', config, runner: fakeRunner(), dependencies: () => ({ status: 'none', messages: [] }), baseline: (a) => calls.push(a) });
  createWorktree({ issue: '42', config, runner: fakeRunner(), dependencies: () => ({ status: 'installed', messages: [] }), prepareState: () => false, baseline: (a) => calls.push(a) });
  assert.deepEqual(calls, []);
  const r = createWorktree({ issue: '42', config, runner: fakeRunner(), dependencies: () => ({ status: 'installed', messages: [] }), baseline: () => { throw new Error('boom'); } });
  assert.equal(r.status, EXIT.ok);
});

test('create makes and enters no worktree for an issue that does not exist, and says the line of the recovery', () => {
  const labelsOf = () => { throw new Error('issue 42 not found'); };
  const recovery = () => ({ kind: 'none', line: '#42: there is no such issue' });
  for (const kept of [false, true]) {
    const runner = fakeRunner();
    const r = createWorktree({ issue: '42', config, runner, labelsOf, recovery, exists: () => kept, claim: () => assert.fail('nothing is claimed') });
    assert.deepEqual([r.status, r.worktree, r.messages], [kept ? EXIT.exists : EXIT.usage, kept ? WORKTREE : null, ['#42: there is no such issue']], String(kept));
    assert.ok(!gitCalls(runner).some((a) => a.startsWith('fetch') || /^worktree (add|prune|remove)/.test(a)));
  }
  // A read that fails for another reason stops nothing.
  assert.equal(createWorktree({ issue: '42', config, runner: fakeRunner(), labelsOf, recovery: () => ({ kind: 'undecided', line: 'cannot decide' }) }).status, EXIT.ok);
});

test('the command makes no worktree for an issue a files project has not', (t) => {
  const scratch = mkdtempSync(join(tmpdir(), 'relevo-gw-absent-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const dir = join(scratch, 'project');
  mkdirSync(dir);
  writeFileSync(join(dir, 'relevo.yml'), 'tracker: files\ngit_provider: local\nbranches:\n  base: main\nlimits:\n  run_max_cost: 5\n');
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  for (const args of [['init', '-q', '-b', 'main'], ['add', 'relevo.yml'], ['commit', '-q', '-m', 'init']]) execFileSync('git', args, { cwd: dir, env });
  const r = spawnSync(process.execPath, [`${root}scripts/go-worktree.mjs`, 'create', '99'], { cwd: dir, env, encoding: 'utf8' });
  assert.deepEqual([r.status, r.stdout, r.stderr.trim()], [EXIT.usage, '', '#99: there is no such issue (no .relevo/issues/99.md)']);
  assert.ok(!existsSync(join(scratch, '.relevo-worktrees')), 'no worktree is made');
});
