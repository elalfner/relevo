// The worktree that a failed build keeps is entered again and never removed, and the branch that this machine already has is not discarded.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { claimEndedRun, liveMinutes, realState, reopenRun, runId, runIsOver, writeBuildStart } from '../scripts/lib/build-state.mjs';
import { deleteBranch } from '../scripts/lib/retry-branch.mjs';
import { putBack, setAside } from '../scripts/lib/set-aside.mjs';
import { writeMarker } from '../scripts/lib/worktree-marker.mjs';
import { loadConfig } from '../scripts/lib/config.mjs';
import { NO_STATE, runLocal } from '../scripts/lib/go-local.mjs';
import { abandonWorktree, createWorktree, EXIT, leftAsItIs, startOver, toBase } from '../scripts/lib/go-worktree.mjs';
import { assessKept, findStranded } from '../scripts/lib/stranded-run.mjs';
import { issueHash } from '../scripts/lib/issue-hash.mjs';
import { recordTreeBaseline } from '../scripts/lib/tree-baseline.mjs';
import { setupWorktree } from '../scripts/lib/worktree-setup.mjs';
import { DEFAULT_CHECKS } from '../scripts/lib/preflight.mjs';
import { progressDir, stateDir, worktreePath, writePlace } from '../scripts/lib/worktree-path.mjs';

// A spawned script never reads or writes the ledger of the run that runs these tests.
process.env.RELEVO_PROGRESS_DIR = '';

const { config } = loadConfig('limits:\n  run_max_cost: 5\n');
const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const S = (name) => fileURLToPath(new URL(`../scripts/${name}`, import.meta.url));
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'relevo-kept-')));
test.after(() => rmSync(scratch, { recursive: true, force: true }));
// `gh` answers for an issue (`LABELS`, or a failed build) and for a remote with no branch of it, and `npm` installs nothing.
const ghBin = join(scratch, 'gh-bin');
mkdirSync(ghBin);
writeFileSync(join(ghBin, 'npm'), '#!/bin/sh\n');
chmodSync(join(ghBin, 'npm'), 0o755);
// `flutter pub get` rewrites two tracked files and installs the package config.
writeFileSync(join(ghBin, 'flutter'), '#!/bin/sh\necho "# installed" >> pubspec.lock\necho "# installed" >> registrant.txt\nmkdir -p .dart_tool\necho "{}" > .dart_tool/package_config.json\n');
chmodSync(join(ghBin, 'flutter'), 0o755);
// `claude` leaves `ran.local` where it ran and does `WORK`; with `CUT` it claims the issue, as `go` does, and ends with an error.
writeFileSync(join(ghBin, 'claude'), `#!/bin/sh\necho ran > ran.local\n[ -n "$WORK" ] && { eval "$WORK" || exit 9; }\n[ -z "$CUT" ] && exit 0\nnode "${fileURLToPath(new URL('../scripts/tracker.mjs', import.meta.url))}" state-set 1 --add relevo:building,relevo:local --remove relevo:build-failed >/dev/null\nexit 1\n`);
chmodSync(join(ghBin, 'claude'), 0o755);
writeFileSync(join(ghBin, 'gh'), `#!/bin/sh
case "$1 $2" in
  "repo view") echo '{"nameWithOwner":"a/b"}' ;;
  "api repos/a/b/git/matching-refs/heads/feature/1-") echo '[]' ;;
  "issue view") [ "$5" = body ] && exit 1; printf '{"labels":[{"name":"%s"}]}' "\${LABELS:-relevo:build-failed}" ;;
  *) exit 1 ;;
esac
`);
chmodSync(join(ghBin, 'gh'), 0o755);
const env = {
  ...process.env, PATH: `${ghBin}:${process.env.PATH}`, HOME: scratch, GITHUB_REPOSITORY: '', GH_TOKEN: '', GITHUB_ACTIONS: '', RELEVO_UNATTENDED: '', RELEVO_PROGRESS_DIR: '', CLAUDE_CODE_REMOTE: '',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null',
};
const run = (cwd, cmd, args) => spawnSync(cmd, args, { cwd, env, encoding: 'utf8' });
const git = (cwd, ...args) => {
  const r = run(cwd, 'git', args);
  assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};
const succeeds = (cwd, ...args) => run(cwd, 'git', args).status === 0;
const BRANCH = 'feature/1-counter';
/** Gives issue 1 of a files project that label. */
function label(root, name = 'relevo:build-failed') {
  mkdirSync(join(root, '.relevo', 'issues'), { recursive: true });
  if (!existsSync(join(root, '.relevo', 'issues', '1.md'))) writeFileSync(join(root, '.relevo', 'issues', '1.md'), '# Counter\n');
  mkdirSync(join(root, '.git', 'relevo', 'issues'), { recursive: true });
  writeFileSync(join(root, '.git', 'relevo', 'issues', '1.json'), JSON.stringify({ labels: [name], closed: false, hash: null }));
}
const commit = (cwd, subject) => git(cwd, 'commit', '-q', '--allow-empty', '-m', subject);

/** A repository on `main` with `relevo.yml`; with `remote`, a bare `origin` too. */
function repository(name, { files = false, remote = !files } = {}) {
  const root = join(scratch, name);
  mkdirSync(root);
  writeFileSync(join(root, 'relevo.yml'), `${files ? 'tracker: files\ngit_provider: local\nplatforms:\n  app:\n    stack: node\n    path: .\n' : ''}branches:\n  base: main\nlimits:\n  run_max_cost: 5\n`);
  writeFileSync(join(root, '.gitignore'), 'evidence/\n*.local\n.dart_tool/\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'init');
  if (remote) {
    git(root, 'init', '-q', '--bare', `${root}.git`);
    git(root, 'remote', 'add', 'origin', `${root}.git`);
    git(root, 'push', '-q', 'origin', 'main');
  }
  return root;
}

test('Scenario: The worktree of a failed build - that worktree is entered, nothing in it is removed, and a live run keeps it to itself', () => {
  const root = repository('kept', { files: true });
  label(root);
  const kept = worktreePath(root, 1);
  const create = (...flags) => run(root, 'node', [S('go-worktree.mjs'), 'create', '1', ...flags]);
  const fail = () => assert.equal(run(kept, 'node', [S('progress.mjs'), 'class', 'limit']).status, 0);
  assert.equal(create().status, 0);
  git(kept, 'switch', '-q', '-c', BRANCH);
  commit(kept, 'wip: checkpoint 1/3 (#1)');
  const tip = git(kept, 'rev-parse', 'HEAD');
  mkdirSync(join(kept, 'evidence'));
  writeFileSync(join(kept, 'evidence', 'review.json'), '{}');
  writeFileSync(join(kept, 'settings.local'), 'mine\n');
  // A run that has not recorded how it ended may be live.
  assert.equal(create().status, 3);
  assert.equal(create('--resume').status, 3);

  fail();
  const again = create();
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual([JSON.parse(again.stdout).reused, JSON.parse(again.stdout).worktree], [true, kept]);
  assert.ok(existsSync(join(kept, 'evidence', 'review.json')));
  assert.ok(existsSync(join(kept, 'settings.local')));
  assert.equal(git(kept, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'main'), 'at the base, as a new one starts');
  assert.equal(succeeds(kept, 'symbolic-ref', '-q', 'HEAD'), false, 'the branch is left, so a retry can delete it');
  assert.equal(git(root, 'rev-parse', BRANCH), tip);
  assert.equal(create().status, 3, 'the run that entered it is live');

  git(kept, 'switch', '-q', BRANCH);
  writeFileSync(join(kept, 'unsaved.txt'), 'work\n');
  assert.equal(create('--resume').status, 3, 'stranded work of a live run is not taken');
  fail();
  const stranded = create('--resume');
  assert.equal(JSON.parse(stranded.stdout).reused, true, stranded.stderr);
  assert.ok(existsSync(join(kept, 'unsaved.txt')));
  assert.equal(git(kept, 'symbolic-ref', '--short', 'HEAD'), BRANCH, 'stranded work is adopted on its branch');
});

const fakeRunner = (calls) => ({
  capture(cmd, args) {
    calls.push(args.join(' '));
    if (args.includes('--show-toplevel')) return '/home/me/code/shop\n';
    if (args.includes('--git-dir')) return '/home/me/code/shop/.git\n/home/me/code/shop/.git\n';
    return '';
  },
});

test('Scenario: The same issue twice - a second run that starts during the install or the setup of the first stops', () => {
  for (const slow of ['dependencies', 'setup']) {
    const state = join(scratch, `state-${slow}`);
    mkdirSync(state);
    // What an earlier run of the issue left in the state folder.
    writeFileSync(join(state, 'class'), 'limit');
    writeFileSync(join(state, 'ended.json'), '{"status":1}');
    const calls = [];
    let second = null;
    const create = (extra = {}) => createWorktree({
      issue: '42', config, runner: fakeRunner(calls), exists: () => calls.some((c) => c.startsWith('worktree add')),
      claim: () => claimEndedRun(state, { issue: 42 }), reopen: () => reopenRun(state), ...extra,
    });
    const first = create({ [slow]: () => { second = create(); return { status: 'none', messages: [] }; } });
    assert.equal(first.status, EXIT.ok, slow);
    assert.equal(second.status, EXIT.exists, slow);
    assert.equal(calls.filter((c) => c.startsWith('worktree add')).length, 1, slow);
  }
});

test('Scenario: The worktree of a failed build - the state of an ended run is handed over once, with the baseline of its install', () => {
  const state = join(scratch, 'claimed');
  assert.equal(claimEndedRun(state, { issue: 1 }), false, 'no state folder: nothing says that the run ended');
  mkdirSync(state);
  assert.equal(claimEndedRun(state, { issue: 1 }), false);
  writeFileSync(join(state, 'class'), 'limit');
  assert.equal(claimEndedRun(state, { issue: 1 }), false, 'without its build.json it may be a run whose process goes on');
  writeBuildStart(state, { issue: 1 });
  writeFileSync(join(state, 'class'), 'not a class');
  assert.equal(claimEndedRun(state, { issue: 1 }), false, 'a mark that cannot be read is no end');
  for (const [name, text] of [['class', 'limit'], ['budget.jsonl', '{}'], ['limits.json', '{}'], ['tree-baseline.json', '{"a":"b"}']]) writeFileSync(join(state, name), text);
  mkdirSync(join(state, 'claim.lock'));
  assert.equal(claimEndedRun(state, { issue: 1 }), false, 'another run is taking it');
  rmSync(join(state, 'claim.lock'), { recursive: true });
  assert.equal(claimEndedRun(state, { issue: 1 }), true);
  assert.deepEqual(['class', 'budget.jsonl', 'limits.json', 'claim.lock'].filter((n) => existsSync(join(state, n))), [], 'a stale limit would cut the new run');
  assert.equal(readFileSync(join(state, 'tree-baseline.json'), 'utf8'), '{"a":"b"}');
  assert.equal(claimEndedRun(state, { issue: 1 }), false);
});

test('Scenario: The same issue twice - a local build has ended when its process has, not when its agent records the class', () => {
  const state = join(scratch, 'local');
  mkdirSync(state);
  writeBuildStart(state, { issue: 1, process: true });
  writeFileSync(join(state, 'class'), 'limit');
  assert.equal(runIsOver(state), false);
  writeFileSync(join(state, 'ended.json'), '{"status":0}');
  assert.equal(runIsOver(state), true);
});

test('Scenario: The same issue twice - go-local forgets the earlier end before it makes the worktree, and records its own after the rescue', async () => {
  const order = [];
  const runner = {
    capture: (cmd, args) => {
      if (args.includes('--show-toplevel')) return '/home/me/code/shop\n';
      if (args[0] === 'worktree' && args[1] !== 'list') order.push(args[1]);
      return '';
    },
    run: async () => ({ status: 1, stdout: '' }),
  };
  await runLocal({
    issue: '42', config, runner, sleep: async () => {},
    rescue: () => { order.push('rescue'); return { state: 'kept' }; },
    state: { ...NO_STATE, reopen: () => order.push('reopen'), start: (dir, info) => order.push(`start:${info.process}`), end: () => order.push('end') },
  });
  assert.deepEqual(order, ['reopen', 'add', 'start:true', 'rescue', 'end']);
});

/** The folder of the git files of a fake worktree, which names the worktree it was made for. */
function gitDirOf(worktree) {
  const dir = join(scratch, 'fake-git-dir');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'gitdir'), `${worktree}/.git\n`);
  return dir;
}

test('Scenario: The same issue twice - go-local records its end only once it is done with the worktree, on every path', async () => {
  for (const [dirt, removal, expected] of [['', 'ok', ['remove', 'end']], ['', 'fails', ['remove', 'end']], [' M a', 'ok', ['end']]]) {
    const order = [];
    const runner = {
      capture: (cmd, args, options) => {
        const top = '/home/me/code/shop';
        if (args[0] === 'rev-parse' && args.includes('--git-common-dir')) return args.includes('--show-toplevel') ? `${options.cwd}\n${gitDirOf(options.cwd)}\n${top}/.git\n` : `${top}/.git\n`;
        if (args.includes('--show-toplevel')) return `${top}\n`;
        if (args[0] === 'for-each-ref') return 'refs/heads/main\n';
        if (args[0] === 'status') return dirt;
        if (args[1] === 'remove') {
          order.push('remove');
          if (removal === 'fails') throw new Error('busy');
        }
        return '';
      },
      run: async () => ({ status: 0, stdout: '' }),
    };
    await runLocal({ issue: '42', config, runner, sleep: async () => {}, state: { ...NO_STATE, end: () => order.push('end') } });
    assert.deepEqual(order, expected, `${dirt} ${removal}`);
  }
});

// --- the branch that this machine already has ---
const startBranch = (cwd) => run(cwd, 'node', [S('start-branch.mjs'), 'main', BRANCH]);
/** A repository whose `origin` holds the branch at one commit over main, with no local branch of it. */
function pushed(name) {
  const root = repository(name);
  git(root, 'switch', '-q', '-c', BRANCH);
  commit(root, 'wip: checkpoint 1/3 (#1)');
  git(root, 'push', '-q', 'origin', BRANCH);
  git(root, 'switch', '-q', 'main');
  git(root, 'branch', '-q', '-D', BRANCH);
  return root;
}

test('Scenario: The local branch is already there - it is fast-forwarded to the remote branch, from a detached folder or from itself', () => {
  for (const from of ['--detach', BRANCH]) {
    const root = pushed(from === '--detach' ? 'behind-detached' : 'behind-on');
    git(root, 'branch', '-q', BRANCH, 'main');
    git(root, 'switch', '-q', ...(from === '--detach' ? ['--detach'] : [from]));
    const r = startBranch(root);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(git(root, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
    assert.equal(git(root, 'log', '-1', '--format=%s'), 'wip: checkpoint 1/3 (#1)');
  }
  const fresh = pushed('fresh');
  assert.equal(startBranch(fresh).status, 0);
  assert.equal(git(fresh, 'rev-parse', 'HEAD'), git(fresh, 'rev-parse', `origin/${BRANCH}`));
});

test('Scenario: The local branch is already there - commits that the remote lacks stop the run', () => {
  const root = pushed('ahead');
  git(root, 'switch', '-q', '-c', BRANCH, `origin/${BRANCH}`);
  commit(root, 'not pushed');
  const tip = git(root, 'rev-parse', 'HEAD');
  git(root, 'switch', '-q', 'main');
  const r = startBranch(root);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /has commits that origin\/feature\/1-counter does not have.*Nothing was discarded/);
  assert.equal(git(root, 'rev-parse', BRANCH), tip);
  assert.equal(git(root, 'symbolic-ref', '--short', 'HEAD'), 'main');
});

test('Scenario: The local branch is already there - a build from the beginning renames it aside and names the new name', () => {
  const root = repository('aside');
  const tips = [];
  for (const [subject, aside] of [['first', `relevo-backup/${BRANCH}`], ['second', `relevo-backup/${BRANCH}-2`]]) {
    if (tips.length === 0) git(root, 'switch', '-q', '-c', BRANCH);
    commit(root, subject);
    tips.push(git(root, 'rev-parse', 'HEAD'));
    const r = startBranch(root);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.includes(`it is now ${aside},`), r.stdout);
    assert.equal(git(root, 'rev-parse', aside), tips.at(-1));
    assert.equal(git(root, 'rev-parse', BRANCH), git(root, 'rev-parse', 'origin/main'));
  }
  assert.equal(git(root, 'branch', '--list', 'feature/1-*', '--format=%(refname:short)'), BRANCH, 'the lookup of the issue finds no backup');
});

test('Scenario: The local branch is already there - another worktree, a remote that cannot be read and commits on no branch all stop the run', () => {
  const root = repository('stops');
  git(root, 'switch', '-q', '-c', BRANCH);
  commit(root, 'mine');
  const tip = git(root, 'rev-parse', 'HEAD');
  git(root, 'switch', '-q', 'main');
  const other = join(scratch, 'stops-other');
  git(root, 'worktree', 'add', '-q', other, BRANCH);
  const held = startBranch(root);
  assert.equal(held.status, 1);
  assert.ok(held.stderr.includes(other), held.stderr);
  assert.equal(git(other, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
  git(root, 'worktree', 'remove', other);

  git(root, 'remote', 'set-url', 'origin', join(scratch, 'nowhere.git'));
  const unread = startBranch(root);
  assert.equal(unread.status, 1, 'a remote that cannot be read is not a remote without the branch');
  assert.equal(git(root, 'rev-parse', BRANCH), tip);
  assert.equal(git(root, 'branch', '--list', 'relevo-backup/*'), '');

  git(root, 'remote', 'set-url', 'origin', `${root}.git`);
  git(root, 'switch', '-q', '--detach');
  commit(root, 'only here');
  const only = git(root, 'rev-parse', 'HEAD');
  const detached = startBranch(root);
  assert.equal(detached.status, 1);
  assert.match(detached.stderr, /no branch holds/);
  assert.equal(git(root, 'rev-parse', 'HEAD'), only);
});

test('Scenario: The local branch is already there - a files project switches to it, and creates it when it is not there', () => {
  const root = repository('files', { files: true });
  assert.equal(startBranch(root).status, 0);
  assert.equal(git(root, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
  commit(root, 'kept');
  git(root, 'switch', '-q', '--detach', 'main');
  assert.equal(startBranch(root).status, 0);
  assert.equal(git(root, 'log', '-1', '--format=%s'), 'kept');
});

test('Scenario: A branch with no commit of its own does not stop the next build - a files project starts it from the current base', () => {
  const root = repository('empty-files', { files: true });
  assert.equal(startBranch(root).status, 0);
  git(root, 'switch', '-q', 'main');
  commit(root, 'the base moved on');
  const check = run(root, 'node', [S('resume-check.mjs'), 'main', BRANCH, '1', 'a'.repeat(64)]);
  assert.equal(JSON.parse(check.stdout).state, 'empty', check.stderr);
  const r = startBranch(root);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(git(root, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
  assert.equal(git(root, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'main'));
  assert.equal(git(root, 'branch', '--list', 'relevo-backup/*'), '');
});

test('Scenario: A branch with no commit of its own does not stop the next build - with a remote, wherever the empty branch is', () => {
  for (const [name, here, there] of [['empty-here', true, false], ['empty-there', false, true], ['empty-both', true, true]]) {
    const root = repository(name);
    if (there) git(root, 'push', '-q', 'origin', `main:refs/heads/${BRANCH}`);
    if (here) git(root, 'branch', '-q', BRANCH, 'main');
    commit(root, 'the base moved on');
    git(root, 'push', '-q', 'origin', 'main');
    const r = startBranch(root);
    assert.equal(r.status, 0, `${name}: ${r.stderr}`);
    assert.equal(git(root, 'symbolic-ref', '--short', 'HEAD'), BRANCH, name);
    assert.equal(git(root, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'origin/main'), name);
    assert.equal(git(root, 'branch', '--list', 'relevo-backup/*'), '', name);
    // The push of the run is a fast-forward of whatever was there.
    commit(root, 'docs: specification for #1');
    git(root, 'push', '-q', 'origin', BRANCH);
  }
});

test('Scenario: An empty remote branch beside local commits - they are kept under relevo-backup/ and the run starts from the base', () => {
  const root = repository('empty-there-work-here');
  git(root, 'push', '-q', 'origin', `main:refs/heads/${BRANCH}`);
  git(root, 'switch', '-q', '-c', BRANCH);
  commit(root, 'mine');
  const tip = git(root, 'rev-parse', 'HEAD');
  git(root, 'switch', '-q', 'main');
  commit(root, 'the base moved on');
  git(root, 'push', '-q', 'origin', 'main');
  const r = startBranch(root);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`is now relevo-backup/${BRANCH},`), r.stdout);
  assert.equal(git(root, 'rev-parse', `relevo-backup/${BRANCH}`), tip);
  assert.equal(git(root, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
  assert.equal(git(root, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'origin/main'));
  // The push of the run is a fast-forward of the empty branch.
  commit(root, 'docs: specification for #1');
  git(root, 'push', '-q', 'origin', BRANCH);
});

test('Scenario: Moving an empty branch destroys no file - the old commit is never checked out', () => {
  const root = repository('empty-ignored', { files: true });
  writeFileSync(join(root, 'config.txt'), 'committed\n');
  git(root, 'add', 'config.txt');
  git(root, 'commit', '-q', '-m', 'track it');
  git(root, 'branch', '-q', BRANCH);
  git(root, 'rm', '-q', '--cached', 'config.txt');
  appendFileSync(join(root, '.gitignore'), 'config.txt\n');
  git(root, 'commit', '-q', '-am', 'ignore it');
  writeFileSync(join(root, 'config.txt'), 'mine\n');
  const r = startBranch(root);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(join(root, 'config.txt'), 'utf8'), 'mine\n');
  assert.equal(git(root, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
  assert.equal(git(root, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'main'));
});

/** Writes each file, with its folders. */
function put(root, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}
/** Commits those files, ignored ones too. */
function tracked(root, files) {
  put(root, files);
  git(root, 'add', '-f', ...Object.keys(files));
  git(root, 'commit', '-q', '-m', 'wip: checkpoint 1/3 (#1)');
}
const textsOf = (root, ...paths) => paths.map((path) => readFileSync(join(root, path), 'utf8'));
/** The backup folders of the run, oldest first. */
const backupsOf = (root) => {
  const folder = join(root, '.git', 'relevo', 'set-aside');
  return existsSync(folder) ? readdirSync(folder).sort().map((name) => join(folder, name)) : [];
};

test('Scenario: An ignored file in the way of the branch is set aside - a branch created from the remote one and one fast-forwarded to it', () => {
  const root = repository('tracks-ignored');
  git(root, 'switch', '-q', '-c', BRANCH);
  tracked(root, { 'settings.local': 'theirs\n' });
  git(root, 'push', '-q', 'origin', BRANCH);
  git(root, 'switch', '-q', 'main');
  git(root, 'branch', '-q', '-D', BRANCH);
  for (const [here, mine] of [[false, 'mine\n'], [true, 'mine again\n']]) {
    if (here) {
      git(root, 'switch', '-q', 'main');
      git(root, 'branch', '-q', '-f', BRANCH, 'main');
    }
    writeFileSync(join(root, 'settings.local'), mine);
    const before = backupsOf(root);
    const r = startBranch(root);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(textsOf(root, 'settings.local'), ['theirs\n']);
    const [backup] = backupsOf(root).filter((folder) => !before.includes(folder));
    assert.deepEqual(textsOf(backup, 'settings.local'), [mine]);
    assert.ok(r.stdout.includes('settings.local') && r.stdout.includes(backup), r.stdout);
  }
  assert.deepEqual(backupsOf(root).map((folder) => textsOf(folder, 'settings.local')[0]).sort(), ['mine\n', 'mine again\n'].sort(), 'no backup is overwritten');
});

test('Scenario: An ignored file in the way of the branch is set aside - files, folders and links, and no link is followed', () => {
  const root = repository('in-the-way', { files: true });
  tracked(root, { 'mix/kept': 'main\n' });
  git(root, 'switch', '-q', '-c', BRANCH);
  git(root, 'rm', '-q', '-r', 'mix');
  const theirs = { 'file.local': 'branch\n', 'folder.local': 'branch\n', 'parent.local/inner': 'branch\n', 'link.local': 'branch\n', 'linked.local/inner': 'branch\n', mix: 'branch\n' };
  tracked(root, theirs);
  git(root, 'switch', '-q', 'main');
  const outside = join(scratch, 'outside');
  put(outside, { target: 'outside\n' });
  put(root, { 'file.local': 'file\n', 'folder.local/deep/x': 'deep\n', 'parent.local': 'parent\n', 'mix/own.local': 'own\n' });
  symlinkSync(join(outside, 'target'), join(root, 'link.local'));
  symlinkSync(outside, join(root, 'linked.local'));

  const r = startBranch(root);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(textsOf(root, ...Object.keys(theirs)), Object.values(theirs));
  const [backup] = backupsOf(root);
  assert.deepEqual(textsOf(backup, 'file.local', 'folder.local/deep/x', 'parent.local', 'mix/own.local'), ['file\n', 'deep\n', 'parent\n', 'own\n']);
  assert.deepEqual(['link.local', 'linked.local'].map((path) => readlinkSync(join(backup, path))), [join(outside, 'target'), outside]);
  assert.deepEqual(readdirSync(outside), ['target']);
  assert.deepEqual(textsOf(outside, 'target'), ['outside\n']);
});

test('Scenario: An ignored file in the way of the branch is set aside - an empty branch moved to the base, and one renamed aside', () => {
  const moved = repository('room-empty', { files: true });
  git(moved, 'branch', '-q', BRANCH);
  tracked(moved, { 'settings.local': 'base\n' });
  git(moved, 'switch', '-q', '--detach', 'HEAD~1');
  const renamed = repository('room-renamed');
  git(renamed, 'branch', '-q', BRANCH);
  tracked(renamed, { 'settings.local': 'base\n' });
  git(renamed, 'push', '-q', 'origin', 'main');
  git(renamed, 'switch', '-q', BRANCH);
  commit(renamed, 'mine');
  for (const root of [moved, renamed]) {
    writeFileSync(join(root, 'settings.local'), 'mine\n');
    const r = startBranch(root);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(textsOf(root, 'settings.local'), ['base\n']);
    assert.deepEqual(textsOf(backupsOf(root)[0], 'settings.local'), ['mine\n']);
  }
  assert.equal(git(renamed, 'log', '-1', '--format=%s', `relevo-backup/${BRANCH}`), 'mine');
});

test('Scenario: A switch that is refused names the files - and what was set aside is back in its place', () => {
  const root = repository('refused', { files: true });
  tracked(root, { notes: 'main\n' });
  git(root, 'switch', '-q', '-c', BRANCH);
  tracked(root, { notes: 'branch\n', plain: 'branch\n', 'settings.local': 'branch\n' });
  git(root, 'switch', '-q', 'main');
  for (const [files, listed] of [[{ notes: 'edited\n' }, /overwritten by checkout: notes\./], [{ notes: 'main\n', plain: 'untracked\n' }, /overwritten by checkout: plain\./]]) {
    put(root, { ...files, 'settings.local': 'mine\n' });
    const r = startBranch(root);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, listed);
    assert.doesNotMatch(r.stderr, /Not put back/);
    assert.deepEqual(textsOf(root, 'settings.local', ...Object.keys(files)), ['mine\n', ...Object.values(files)]);
  }
  const renamed = repository('refused-renamed');
  tracked(renamed, { notes: 'main\n' });
  git(renamed, 'branch', '-q', BRANCH);
  tracked(renamed, { notes: 'base\n', 'settings.local': 'base\n' });
  git(renamed, 'push', '-q', 'origin', 'main');
  git(renamed, 'switch', '-q', BRANCH);
  commit(renamed, 'mine');
  put(renamed, { notes: 'edited\n', 'settings.local': 'mine\n' });
  const r = startBranch(renamed);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /overwritten by checkout: notes\./);
  assert.deepEqual(textsOf(renamed, 'settings.local', 'notes'), ['mine\n', 'edited\n']);
  assert.equal(git(renamed, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
  assert.equal(git(renamed, 'branch', '--list', 'relevo-backup/*'), '');
});

test('Scenario: An ignored file in the way of the branch is set aside - after a switch that fails late, nothing is put back over a file or through a link', () => {
  const root = repository('late-failure');
  const outside = join(scratch, 'late-outside');
  mkdirSync(outside);
  git(root, 'switch', '-q', '-c', BRANCH);
  symlinkSync(outside, join(root, 'link.local'));
  git(root, 'add', '-f', 'link.local');
  tracked(root, { 'held.local': 'branch\n' });
  git(root, 'push', '-q', 'origin', BRANCH);
  git(root, 'switch', '-q', 'main');
  put(root, { 'held.local': 'held\n', 'link.local/inner': 'inner\n' });
  // git checks the branch out and then answers with an error.
  writeFileSync(join(root, '.git', 'hooks', 'post-checkout'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });

  const r = startBranch(root);
  assert.equal(r.status, 1, r.stdout);
  assert.deepEqual(textsOf(root, 'held.local'), ['branch\n']);
  assert.deepEqual(readdirSync(outside), []);
  const [backup] = backupsOf(root);
  assert.deepEqual(textsOf(backup, 'held.local', 'link.local/inner'), ['held\n', 'inner\n']);
  const said = r.stderr.slice(r.stderr.indexOf('Not put back'));
  assert.ok(['held.local', 'link.local/inner', backup].every((part) => said.includes(part)), r.stderr);
});

test('Scenario: The local branch is already there - one behind the remote goes to its tip without checking out the old commit', () => {
  const root = repository('behind');
  git(root, 'switch', '-q', '-c', BRANCH);
  tracked(root, { 'stale.local': 'old\n' });
  const old = git(root, 'rev-parse', 'HEAD');
  git(root, 'rm', '-q', 'stale.local');
  git(root, 'commit', '-q', '-m', 'wip: checkpoint 2/3 (#1)');
  git(root, 'push', '-q', 'origin', BRANCH);
  git(root, 'reset', '-q', '--hard', old);
  git(root, 'switch', '-q', 'main');
  put(root, { 'stale.local': 'mine\n' });

  const r = startBranch(root);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(git(root, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
  assert.equal(git(root, 'rev-parse', 'HEAD'), git(root, 'rev-parse', `origin/${BRANCH}`));
  assert.deepEqual(textsOf(root, 'stale.local'), ['mine\n']);
  assert.deepEqual(backupsOf(root), []);
});

test('Scenario: A restricted file is not set aside - nothing is moved and the run stops naming it', () => {
  const root = repository('held-restricted');
  appendFileSync(join(root, 'relevo.yml'), 'restricted_paths:\n  - private/token.local\n');
  git(root, 'commit', '-q', '-am', 'restrict');
  git(root, 'push', '-q', 'origin', 'main');
  git(root, 'switch', '-q', '-c', BRANCH);
  tracked(root, { 'private/token.local': 'branch\n', 'plain.local': 'branch\n' });
  git(root, 'push', '-q', 'origin', BRANCH);
  git(root, 'switch', '-q', 'main');
  const mine = { 'private/token.local': 'secret\n', 'plain.local': 'mine\n' };
  put(root, mine);
  const stopped = (path) => {
    const r = startBranch(root);
    assert.equal(r.status, 1, r.stdout);
    assert.ok(r.stderr.includes(path) && r.stderr.includes('restricted'), r.stderr);
    assert.equal(git(root, 'symbolic-ref', '--short', 'HEAD'), 'main');
    assert.deepEqual(backupsOf(root), []);
  };
  stopped('private/token.local');
  assert.deepEqual(textsOf(root, ...Object.keys(mine)), Object.values(mine));

  // A folder that moves whole, a repository nested in the way, with a restricted file inside.
  rmSync(join(root, 'private'), { recursive: true });
  rmSync(join(root, 'plain.local'));
  put(root, { 'plain.local/.env': 'KEY=1\n' });
  git(join(root, 'plain.local'), 'init', '-q');
  stopped('plain.local/.env');
  assert.deepEqual(textsOf(root, 'plain.local/.env'), ['KEY=1\n']);
});

test('Scenario: An ignored file in the way of the branch is set aside - from a linked worktree the backup is in the common git folder', () => {
  const root = repository('linked');
  tracked(root, { 'settings.local': 'base\n' });
  const linked = join(scratch, 'linked-worktree');
  git(root, 'worktree', 'add', '-q', '--detach', linked, 'HEAD~1');
  git(root, 'push', '-q', 'origin', 'main');
  put(linked, { 'settings.local': 'mine\n' });
  const r = startBranch(linked);
  assert.equal(r.status, 0, r.stderr);
  const [backup] = backupsOf(root);
  assert.deepEqual(textsOf(backup, 'settings.local'), ['mine\n']);
  assert.ok(r.stdout.includes(backup), r.stdout);
});

test('Scenario: An ignored file in the way of the branch is set aside - a backup on another file system is copied, with its mode and its links', () => {
  const root = repository('other-device');
  tracked(root, { 'run.local': 'base\n', 'link.local': 'base\n', 'nested.local': 'base\n' });
  const base = git(root, 'rev-parse', 'HEAD');
  git(root, 'switch', '-q', '--detach', 'HEAD~1');
  // A repository nested in the way moves as one folder.
  put(root, { 'run.local': 'mine\n', 'nested.local/deep/x': 'deep\n' });
  git(join(root, 'nested.local'), 'init', '-q');
  chmodSync(join(root, 'run.local'), 0o751);
  symlinkSync('nowhere/target', join(root, 'link.local'));
  const crossing = () => {
    throw Object.assign(new Error('cross-device link'), { code: 'EXDEV' });
  };
  const kept = (folder) => {
    assert.equal(lstatSync(join(folder, 'run.local')).mode & 0o777, 0o751);
    assert.deepEqual(textsOf(folder, 'run.local'), ['mine\n']);
    assert.equal(readlinkSync(join(folder, 'link.local')), 'nowhere/target');
    assert.deepEqual(textsOf(folder, 'nested.local/deep/x'), ['deep\n']);
    assert.ok(existsSync(join(folder, 'nested.local/.git/HEAD')));
  };
  const moved = [];
  setAside({ git: (args) => execFileSync('git', args, { cwd: root, env, encoding: 'utf8' }), ref: base, moved, rename: crossing });
  assert.deepEqual(['run.local', 'link.local', 'nested.local'].map((path) => lstatSync(join(root, path), { throwIfNoEntry: false })), [undefined, undefined, undefined]);
  const [backup] = backupsOf(root);
  kept(backup);
  assert.deepEqual(putBack(moved, crossing), []);
  kept(root);
  assert.deepEqual(readdirSync(backup), []);
});

test('Scenario: The local branch is already there - step 2 of go creates the branch only through the script, and keeps a re-entered worktree', () => {
  const skill = read('skills/go/SKILL.md');
  const step2 = skill.slice(skill.indexOf('### 2. Branch'), skill.indexOf('### 3. Specification'));
  for (const state of ['absent', 'empty', 'resume']) {
    const bullet = step2.split('\n').find((l) => l.startsWith(`- **\`${state}\`**`));
    assert.match(bullet, /scripts\/start-branch\.mjs <base> <branch>/, state);
  }
  assert.match(skill, /Never remove one that `create` answered with `"reused": true`: say its path, and after `built` run `git switch --detach`/);
  assert.match(skill, /record `progress\.mjs class other` in it if the run recorded no class/);
});

// --- the chain of a confirmed retry, and what a re-entered worktree reads ---
const createIn = (root) => run(root, 'node', [S('go-worktree.mjs'), 'create', '1']);
const endRun = (kept) => assert.equal(run(kept, 'node', [S('progress.mjs'), 'class', 'limit']).status, 0);
const gitIn = (cwd) => (args) => git(cwd, ...args);
/** The kept worktree of a failed build: on the branch, with one checkpoint pushed when there is a remote. */
function failedBuild(root, { push = true } = {}) {
  if (!push) {
    label(root);
    git(root, 'add', '.relevo');
    git(root, 'commit', '-q', '--allow-empty', '-m', 'issue #1');
  }
  assert.equal(createIn(root).status, 0);
  const kept = worktreePath(root, 1);
  git(kept, 'switch', '-q', '-c', BRANCH);
  commit(kept, 'wip: checkpoint 1/3 (#1)');
  if (push) git(kept, 'push', '-q', 'origin', BRANCH);
  endRun(kept);
  return kept;
}

test('Scenario: The local branch is already there - after a confirmed retry in a re-entered worktree the run and the next one go on', () => {
  const root = repository('chain');
  const kept = failedBuild(root);
  assert.equal(createIn(root).status, 0);
  deleteBranch({ issue: 1, branch: BRANCH, git: gitIn(kept) });
  for (const again of [false, true]) {
    if (again) {
      endRun(kept);
      const r = createIn(root);
      assert.equal(r.status, 0, r.stderr);
    }
    const r = startBranch(kept);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(git(kept, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
    commit(kept, 'wip: checkpoint 1/3 (#1)');
    git(kept, 'push', '-q', 'origin', BRANCH);
  }
});

test('Scenario: The worktree of a failed build - a raised limit and an edited text on the base are what the run reads', () => {
  const root = repository('newer', { files: true });
  const kept = failedBuild(root, { push: false });
  const raised = readFileSync(join(root, 'relevo.yml'), 'utf8').replace('run_max_cost: 5', 'run_max_cost: 9');
  writeFileSync(join(root, 'relevo.yml'), raised);
  mkdirSync(join(root, '.relevo', 'issues'), { recursive: true });
  writeFileSync(join(root, '.relevo', 'issues', '1.md'), 'edited\n');
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'raise');
  // The project is installed there, so a moved worktree with no newer lock file installs nothing.
  mkdirSync(join(kept, '.dart_tool'));
  writeFileSync(join(kept, '.dart_tool', 'package_config.json'), '{}');
  const moved = createIn(root);
  assert.equal(moved.status, 0, moved.stderr);
  assert.equal(readFileSync(join(kept, 'relevo.yml'), 'utf8'), raised);
  assert.equal(readFileSync(join(kept, '.relevo', 'issues', '1.md'), 'utf8'), 'edited\n');
  assert.equal(startBranch(kept).status, 0);
  assert.equal(git(kept, 'log', '-1', '--format=%s'), 'wip: checkpoint 1/3 (#1)');
});

test('Scenario: The worktree of a failed build - what cannot go to the base is left as it is, with the reason, and the next run is not locked out', () => {
  const root = repository('blocked', { files: true });
  const kept = failedBuild(root, { push: false });
  writeFileSync(join(kept, 'settings.local'), 'mine\n');
  writeFileSync(join(root, 'settings.local'), 'theirs\n');
  git(root, 'add', '-f', 'settings.local');
  git(root, 'commit', '-q', '-m', 'tracks an ignored name');
  for (let n = 0; n < 2; n += 1) {
    const r = createIn(root);
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, /was left as it is[\s\S]*settings\.local/);
    assert.equal(readFileSync(join(kept, 'settings.local'), 'utf8'), 'mine\n');
  }
  rmSync(join(kept, 'settings.local'));
  git(kept, 'switch', '-q', '--detach');
  commit(kept, 'on no branch');
  const r = createIn(root);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /no branch holds/);
  assert.equal(git(kept, 'log', '-1', '--format=%s'), 'on no branch');
});

test('Scenario: The worktree of a failed build - stranded work passes the preflight that skills/go gives and stays uncommitted', () => {
  const root = repository('stranded', { files: true });
  const kept = failedBuild(root, { push: false });
  writeFileSync(join(kept, 'unsaved.txt'), 'work\n');
  const r = createIn(root);
  assert.equal(JSON.parse(r.stdout).stranded, true, r.stderr);
  const step0 = read('skills/go/SKILL.md').split('### 0. Preflight')[1].split('### 1.')[0];
  const given = /answered `"stranded": true`[^\n]*?`--checks ([a-z,-]+)`/.exec(step0)?.[1];
  assert.ok(given, 'skills/go gives no preflight for stranded work');
  assert.deepEqual(given.split(','), DEFAULT_CHECKS.filter((c) => c !== 'clean-tree'));
  assert.equal(run(kept, 'node', [S('preflight.mjs'), '--checks', 'config']).status, 0);
  assert.equal(run(kept, 'node', [S('preflight.mjs'), '--checks', 'clean-tree']).status, 1);
  assert.ok(existsSync(join(kept, 'unsaved.txt')));
});

// --- go-local ---
const localRun = (root, extra) => runLocal({
  issue: '1', config: loadConfig(readFileSync(join(root, 'relevo.yml'), 'utf8')).config, exists: existsSync, state: realState, sleep: async () => {},
  rescue: () => ({ state: 'nothing' }), ...extra,
  runner: {
    capture: (cmd, args, { cwd }) => (cmd === 'git' ? execFileSync(cmd, args, { cwd: cwd ?? root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) : 'Counter'),
    run: async () => { extra.ran?.(); return { status: extra.status ?? 1, stdout: '' }; },
  },
});

test('Scenario: The worktree of a failed build - go-local enters it again for a retry and a rebuild, at the base', async () => {
  for (const retry of [true, false]) {
    const root = repository(`local-${retry}`, { files: true });
    const kept = failedBuild(root, { push: false });
    if (retry) {
      git(kept, 'switch', '-q', '--detach', 'main');
      deleteBranch({ issue: 1, branch: BRANCH, local: true, git: gitIn(root) });
    }
    writeFileSync(join(kept, 'settings.local'), 'mine\n');
    let at = null;
    const r = await localRun(root, { retry, ran: () => { at = git(kept, 'rev-parse', 'HEAD'); } });
    assert.equal(at, git(root, 'rev-parse', 'main'), r.messages.join('\n'));
    assert.ok(existsSync(join(kept, 'settings.local')));
    assert.equal(runIsOver(stateDir(root, 1)), true);
  }
});

test('Scenario: The same issue twice - go-local --resume leaves the worktree of a run that is at work, and takes one quiet for 15 minutes', async () => {
  const root = repository('claimed-resume', { files: true });
  const kept = failedBuild(root, { push: false });
  assert.equal(createIn(root).status, 0);
  const refused = await localRun(root, { resume: true });
  assert.equal(refused.status, 2);
  assert.ok(existsSync(kept), refused.messages.join('\n'));
  assert.equal(git(kept, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'main'));
  const later = Date.now() + 16 * 60000;
  assert.equal(liveMinutes(stateDir(root, 1), later), null, 'it died without a mark');
  let ran = false;
  await localRun(root, { resume: true, now: () => later, ran: () => { ran = true; } });
  assert.equal(ran, true);
});

// --- a kept worktree that moves to a newer base ---

/** A repository with a failed build of #1 whose worktree is behind `main`, which has a newer lock file and `setup`. */
function behind(name, setup) {
  const root = repository(name, { files: true });
  writeFileSync(join(root, 'relevo.yml'), `tracker: files\ngit_provider: local\nbranches:\n  base: main\nplatforms:\n  app:\n    stack: vue\n    path: .\nlimits:\n  run_max_cost: 5\nworktree:\n  setup: ${setup}\n`);
  writeFileSync(join(root, '.gitignore'), 'evidence/\n*.local\nnode_modules\n.relevo/\n');
  writeFileSync(join(root, 'package-lock.json'), '{"v":1}\n');
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'project');
  const kept = worktreePath(root, 1);
  git(root, 'worktree', 'add', '-q', '--detach', kept, 'main');
  mkdirSync(stateDir(root, 1), { recursive: true });
  writeBuildStart(stateDir(root, 1), { issue: 1 });
  writeFileSync(join(stateDir(root, 1), 'class'), 'limit');
  writeFileSync(join(kept, 'settings.local'), 'mine\n');
  const old = git(kept, 'rev-parse', 'HEAD');
  writeFileSync(join(root, 'package-lock.json'), '{"v":2}\n');
  git(root, 'commit', '-q', '-am', 'newer lock');
  return { root, kept, old };
}

test('Scenario: A worktree moved to a newer base - go prepares it again, and keeps it enterable when that fails', () => {
  const { root, kept, old } = behind('moved', 'test ! -e broken.local && echo ran >> setup.local');
  const stubs = join(scratch, 'moved-bin');
  mkdirSync(stubs);
  // A stand-in for npm: it records each install, and fails while `broken` is there.
  const installs = join(stubs, 'installs');
  writeFileSync(join(stubs, 'npm'), `#!/bin/sh\n[ -e "${stubs}/broken" ] && { echo "404" >&2; exit 1; }\nmkdir -p node_modules\necho "$@" >> "${installs}"\n`);
  chmodSync(join(stubs, 'npm'), 0o755);
  label(root);
  writeFileSync(join(root, '.relevo', 'issues', '1.md'), '# Counter\n\nPlatform: app\n');
  mkdirSync(join(kept, 'node_modules'));
  const create = () => spawnSync('node', [S('go-worktree.mjs'), 'create', '1'], { cwd: root, encoding: 'utf8', env: { ...env, PATH: `${stubs}:${env.PATH}` } });
  const stoppedAt = (status, reason) => {
    const r = create();
    assert.equal(r.status, status, r.stderr);
    assert.match(r.stderr, reason);
    assert.equal(git(kept, 'rev-parse', 'HEAD'), old, 'it goes back, so the next entry prepares it again');
    assert.ok(existsSync(join(kept, 'settings.local')) && existsSync(join(kept, 'node_modules')));
  };

  writeFileSync(join(stubs, 'broken'), '');
  stoppedAt(EXIT.install, /404/);
  rmSync(join(stubs, 'broken'));
  writeFileSync(join(kept, 'broken.local'), '');
  stoppedAt(EXIT.setup, /setup command failed/);
  rmSync(join(kept, 'broken.local'));
  const done = create();
  assert.equal(done.status, 0, done.stderr);
  assert.equal(JSON.parse(done.stdout).reused, true);
  assert.equal(git(kept, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'main'));
  assert.match(readFileSync(installs, 'utf8'), /^ci --ignore-scripts$/m, 'installed although node_modules was there');
  assert.equal(readFileSync(join(kept, 'setup.local'), 'utf8'), 'ran\n');
});

test('Scenario: A worktree moved to a newer base - go-local prepares a moved worktree only, and removes nothing when that fails', async () => {
  const { root, kept, old } = behind('moved-local', 'true');
  const calls = [];
  const runner = {
    capture: (cmd, args, options) => (cmd === 'git' ? execFileSync(cmd, args, { cwd: options.cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) : ''),
    run: async () => ({ status: 1, stdout: '' }),
  };
  const go = (stops) => runLocal({
    issue: '1', config: loadConfig('tracker: files\ngit_provider: local\nbranches:\n  base: main\nlimits:\n  run_max_cost: 5\n').config,
    runner: { ...runner, capture: (cmd, args, options = {}) => runner.capture(cmd, args, { cwd: root, ...options }) },
    exists: existsSync, sleep: async () => {}, state: realState, rescue: () => ({ state: 'clean' }),
    dependencies: ({ since }) => { calls.push(['deps', since]); return { status: stops === 'deps' ? 'stop' : 'none', messages: [] }; },
    setup: () => { calls.push(['setup']); return { status: stops === 'setup' ? 'stop' : 'none', messages: [] }; },
  });
  for (const stops of ['deps', 'setup']) {
    const r = await go(stops);
    assert.deepEqual([r.status, r.removed], [1, false], r.messages.join('\n'));
    assert.equal(git(kept, 'rev-parse', 'HEAD'), old);
    assert.ok(existsSync(join(kept, 'settings.local')));
  }
  assert.deepEqual(calls, [['deps', old], ['deps', old], ['setup']]);
  calls.length = 0;
  writeFileSync(join(stateDir(root, 1), 'ended.json'), '{"status":1}');
  await go(null);
  assert.deepEqual(calls, [['deps', old], ['setup']]);
  assert.equal(git(kept, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'main'));
});

// --- what a re-entered worktree keeps to itself ---

/** A `behind` worktree on the branch of a `build-failed` issue, and the confirmed retry of it as `go` runs it. */
function retried(name) {
  const project = behind(name, 'echo ran >> setup.local');
  const { root, kept } = project;
  const body = join(scratch, `${name}.md`);
  writeFileSync(body, '## Summary\n\nA counter.\n\n## Scenarios\n\n- **WHEN** the user taps\n- **THEN** the counter goes up\n\n## Edge cases\n\n- at 99: shows 100\n\n## Out of scope\n\n- saving it\n\nPlatform: app\n');
  const tracker = (...args) => assert.equal(run(root, 'node', [S('tracker.mjs'), ...args]).status, 0);
  tracker('issue-create', '--title', 'Counter', '--body-file', body);
  git(root, 'add', '-f', '.relevo/issues/1.md');
  git(root, 'commit', '-q', '-m', 'issue #1: Counter');
  tracker('state-set', '1', '--add', 'relevo:ready');
  tracker('state-set', '1', '--add', 'relevo:build-failed', '--remove', 'relevo:ready');
  git(kept, 'switch', '-q', '-c', BRANCH);
  commit(kept, 'docs: specification for #1');
  mkdirSync(join(kept, 'node_modules'));
  const left = git(kept, 'rev-parse', 'HEAD');
  const confirm = () => run(root, 'node', [S('go-plan.mjs'), '--place', 'local', '--only', '1', '--can-ask', '--retry', '--confirm-delete', BRANCH]);
  return { ...project, left, confirm };
}

test('Scenario: A confirmed retry moves the kept worktree - the run of go that builds in it installs and runs the setup command', () => {
  const { root, kept, confirm } = retried('retry-go');
  const stubs = join(scratch, 'retry-bin');
  mkdirSync(stubs);
  writeFileSync(join(stubs, 'npm'), '#!/bin/sh\necho "$@" >> installs.local\n');
  chmodSync(join(stubs, 'npm'), 0o755);
  const moved = confirm();
  assert.equal(moved.status, 0, moved.stderr);
  assert.equal(git(kept, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'main'));
  assert.equal(git(root, 'branch', '--list', BRANCH), '');
  assert.equal(existsSync(join(kept, 'setup.local')), false);
  const create = () => spawnSync('node', [S('go-worktree.mjs'), 'create', '1'], { cwd: root, encoding: 'utf8', env: { ...env, PATH: `${stubs}:${env.PATH}` } });
  const r = create();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(join(kept, 'installs.local'), 'utf8'), 'ci --ignore-scripts\n');
  assert.equal(readFileSync(join(kept, 'setup.local'), 'utf8'), 'ran\n');
  // Prepared once: the entry after it has nothing to prepare.
  endRun(kept);
  assert.equal(create().status, 0);
  assert.equal(readFileSync(join(kept, 'setup.local'), 'utf8'), 'ran\n');
});

test('Scenario: A confirmed retry moves the kept worktree - go-local prepares it too, also when the deletion failed after the move', async () => {
  const { root, kept, left, confirm } = retried('retry-local');
  const lock = join(root, '.git', 'refs', 'heads', `${BRANCH}.lock`);
  writeFileSync(lock, '');
  const refused = confirm();
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /could not be deleted/);
  assert.equal(git(kept, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'main'), 'it had moved');
  rmSync(lock);
  // With the branch still there go-local moves and prepares nothing.
  const recovery = () => ({ kind: 'rebuild', line: 'as read', command: null });
  assert.equal((await localRun(root, { retry: true, recovery })).status, 2);
  assert.equal(confirm().status, 0);
  const calls = [];
  const ran = (name, since) => { calls.push([name, since]); return { status: 'none', messages: [] }; };
  await localRun(root, { retry: true, dependencies: ({ since }) => ran('deps', since), setup: () => ran('setup') });
  assert.deepEqual(calls, [['deps', left], ['setup', undefined]], 'the lock file is compared with the commit it left');
});

test('Scenario: A run in a re-entered worktree ends - without an error too, go-local keeps it with its ignored files and says where it is', async () => {
  const root = repository('clean-end', { files: true });
  const kept = failedBuild(root, { push: false });
  writeFileSync(join(kept, 'settings.local'), 'mine\n');
  let ran = false;
  const r = await localRun(root, { status: 0, ran: () => { ran = true; } });
  assert.equal(ran, true, r.messages.join('\n'));
  assert.deepEqual([r.status, r.removed], [0, false]);
  assert.equal(readFileSync(join(kept, 'settings.local'), 'utf8'), 'mine\n');
  assert.ok(r.messages.some((m) => m.includes('entered it again') && m.includes(kept)), r.messages.join('\n'));
});

/** A failed build behind `main`, on its branch, whose setup writes a file that git does not ignore and fails while `broken.local` is there. */
function writing(name) {
  const project = behind(name, 'echo made > made.txt && test ! -e broken.local');
  label(project.root);
  git(project.kept, 'switch', '-q', '-c', BRANCH);
  writeFileSync(join(project.kept, 'broken.local'), '');
  return project;
}
const stranded = (root) => findStranded({ issue: 1, cwd: root, configPath: join(root, 'relevo.yml') });
const clean = (kept) => run(kept, 'node', [S('preflight.mjs'), '--checks', 'clean-tree']).status;

test('Scenario: The preparation writes files or fails - go counts none of it as work, and goes back to the branch', () => {
  const { root, kept, old } = writing('writes');
  const failed = createIn(root);
  assert.equal(failed.status, EXIT.setup, failed.stderr);
  assert.equal(git(kept, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
  assert.equal(git(kept, 'rev-parse', 'HEAD'), old);
  assert.ok(existsSync(join(kept, 'made.txt')));
  assert.deepEqual([stranded(root), clean(kept)], [null, 0]);
  rmSync(join(kept, 'broken.local'));
  const done = createIn(root);
  assert.equal(done.status, 0, done.stderr);
  assert.equal(JSON.parse(done.stdout).stranded, undefined);
  assert.deepEqual([stranded(root), clean(kept)], [null, 0]);
  // What the person writes afterwards still counts, in the file of the setup too.
  writeFileSync(join(kept, 'made.txt'), 'mine\n');
  assert.deepEqual([stranded(root)?.worktree, clean(kept)], [kept, 1]);
});

test('Scenario: The preparation writes files or fails - go-local does the same when only the setup ran', async () => {
  const { root, kept, old } = writing('writes-local');
  const projectConfig = loadConfig(readFileSync(join(root, 'relevo.yml'), 'utf8')).config;
  const prepare = () => localRun(root, {
    baseline: recordTreeBaseline, stranded: () => stranded(root) !== null,
    setup: ({ worktree, mainPath }) => setupWorktree({
      config: projectConfig, worktree, mainPath, exists: existsSync,
      runner: { capture: (cmd, args, { cwd }) => execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) },
    }),
  });
  const failed = await prepare();
  assert.deepEqual([failed.status, failed.removed], [1, false], failed.messages.join('\n'));
  assert.equal(git(kept, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
  assert.equal(git(kept, 'rev-parse', 'HEAD'), old);
  assert.equal(stranded(root), null);
  rmSync(join(kept, 'broken.local'));
  writeFileSync(join(stateDir(root, 1), 'ended.json'), '{"status":1}');
  await prepare();
  assert.equal(git(kept, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'main'));
  assert.ok(existsSync(join(kept, 'made.txt')));
  assert.equal(stranded(root), null);
});

/** A project whose setup writes `conf/made.txt`, a file in a new folder that git does not ignore, and installs nothing. */
function setupWrites(name) {
  const root = repository(name, { files: true });
  writeFileSync(join(root, 'relevo.yml'), `${readFileSync(join(root, 'relevo.yml'), 'utf8')}worktree:\n  setup: "mkdir -p conf && echo made > conf/made.txt"\n`);
  git(root, 'commit', '-q', '-a', '-m', 'setup');
  label(root);
  return root;
}

test('Scenario: The setup command wrote a file - in a new worktree of go and of go-local it is not uncommitted work until it is edited', async () => {
  const modes = {
    go: (root) => assert.equal(createIn(root).status, 0),
    local: async (root) => {
      const projectConfig = loadConfig(readFileSync(join(root, 'relevo.yml'), 'utf8')).config;
      let ran = false;
      const r = await localRun(root, {
        baseline: recordTreeBaseline, ran: () => { ran = true; },
        setup: ({ worktree, mainPath }) => setupWorktree({
          config: projectConfig, worktree, mainPath, exists: existsSync,
          runner: { capture: (cmd, args, { cwd }) => execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) },
        }),
      });
      assert.equal(ran, true, r.messages.join('\n'));
    },
  };
  for (const [mode, build] of Object.entries(modes)) {
    const root = setupWrites(`setup-writes-${mode}`);
    await build(root);
    const kept = worktreePath(root, 1);
    assert.ok(existsSync(join(kept, 'conf/made.txt')), mode);
    assert.deepEqual([stranded(root), clean(kept)], [null, 0], mode);
    writeFileSync(join(kept, 'conf/made.txt'), 'mine\n');
    assert.deepEqual([stranded(root)?.worktree, clean(kept)], [kept, 1], mode);
  }
});

// --- a resume enters the kept worktree, and only one that is its to take ---
const goLocal = (root, flags, extra = {}) => spawnSync('node', [S('go-local.mjs'), '1', ...flags], { cwd: root, encoding: 'utf8', env: { ...env, ...extra } });

/** Gives the checkpoint the hash of the text of the issue, so that the recovery is to resume. */
function hashed(root, kept) {
  const issue = JSON.parse(run(root, 'node', [S('tracker.mjs'), 'issue-get', '1', '--fields', 'title,body']).stdout);
  git(kept, 'commit', '-q', '--allow-empty', '--amend', '-m', `wip: checkpoint 1/3 (#1)\n\nIssue-hash: ${issueHash(issue)}`);
}

test('Scenario: The old worktree has work - go-local --resume saves it and enters that worktree, ignored files and all, clean or not', () => {
  for (const work of [true, false]) {
    const root = repository(`resume-${work}`, { files: true });
    const kept = failedBuild(root, { push: false });
    hashed(root, kept);
    writeFileSync(join(kept, 'settings.local'), 'mine\n');
    if (work) writeFileSync(join(kept, 'unsaved.txt'), 'work\n');
    const r = goLocal(root, ['--resume']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(readFileSync(join(kept, 'settings.local'), 'utf8'), 'mine\n');
    assert.ok(existsSync(join(kept, 'ran.local')), 'the run is in that same worktree');
    assert.match(r.stdout, /kept because this run entered it again/);
    assert.equal(git(root, 'log', '-1', '--format=%s', BRANCH), work ? 'wip: stopped by limit (#1)' : 'wip: checkpoint 1/3 (#1)');
    if (work) assert.equal(git(root, 'show', `${BRANCH}:unsaved.txt`), 'work');
  }
});

test('Scenario: The message after a local rescue - go-local names the command of the recovery for what the branch then holds', () => {
  const root = repository('cut', { files: true });
  hashed(root, failedBuild(root, { push: false }));
  const r = goLocal(root, ['--resume'], { CUT: '1' });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /The issue is build-failed\.\nYour next step: \/relevo:go 1 \(the assignee\): it continues the build/);
  assert.doesNotMatch(r.stdout, /--local/);
});

/** A failed build of a files project whose kept worktree `extra` made something else of; what of it must not move. */
function taken(name, extra) {
  const root = repository(name, { files: true });
  const kept = failedBuild(root, { push: false });
  extra(root, kept);
  const state = () => [git(kept, 'rev-parse', '--abbrev-ref', 'HEAD'), git(kept, 'status', '--porcelain'), git(root, 'rev-parse', BRANCH)];
  return { root, kept, state };
}

test('Scenario: A worktree that review or fix is using - go leaves it on its branch, clean, and stops as before', () => {
  const cases = [
    ['marked', (root, kept) => writeMarker({ repoRoot: root, issue: 1, branch: BRANCH, worktree: kept })],
    ...['built', 'in-review', 'changes-requested', 'pr-open'].map((state) => [state, (root) => label(root, `relevo:${state}`)]),
  ];
  for (const [name, extra] of cases) {
    const { root, kept, state } = taken(`taken-${name}`, extra);
    const before = state();
    for (const flags of [[], ['--resume']]) {
      const r = createIn(root);
      assert.equal(r.status, EXIT.exists, `${name}: ${r.stderr}`);
      const local = goLocal(root, flags);
      assert.equal(local.status, 2, `${name} ${flags}: ${local.stdout}`);
    }
    assert.deepEqual(state(), before, name);
    assert.equal(existsSync(join(kept, 'ran.local')), false, name);
  }
  // A confirmed retry does not move that worktree either, so the branch it holds stays.
  const held = taken('taken-retry', (r, kept) => {
    writeMarker({ repoRoot: r, issue: 1, branch: BRANCH, worktree: kept });
    writeFileSync(join(r, '.relevo', 'issues', '1.md'), '# Counter\n\n## Summary\n\nA counter.\n\n## Scenarios\n\n- **WHEN** a tap\n- **THEN** one more\n\n## Edge cases\n\n- zero\n\n## Out of scope\n\n- saving it\n');
    // Approved, then failed: the hash of the approved text is on record.
    for (const [add, remove] of [['ready', 'build-failed'], ['build-failed', 'ready']]) run(r, 'node', [S('tracker.mjs'), 'state-set', '1', '--add', `relevo:${add}`, '--remove', `relevo:${remove}`]);
  });
  const untouched = held.state();
  const retried = run(held.root, 'node', [S('go-plan.mjs'), '--place', 'local', '--only', '1', '--can-ask', '--retry', '--claim', '--confirm-delete', BRANCH]);
  assert.equal(retried.status, 2, retried.stdout);
  assert.ok(retried.stderr.includes(held.kept), retried.stderr);
  assert.deepEqual(held.state(), untouched);
  // Uncommitted work in a worktree of `fix` is not committed by a resume.
  const { root, state } = taken('taken-dirty', (r, kept) => {
    writeMarker({ repoRoot: r, issue: 1, branch: BRANCH, worktree: kept });
    writeFileSync(join(kept, 'half.txt'), 'half\n');
  });
  const before = state();
  const r = goLocal(root, ['--resume']);
  assert.equal(r.status, 2, r.stdout);
  assert.match(r.stdout, /was left as it is: review or fix made it/);
  assert.deepEqual(state(), before);
});

test('Scenario: The worktree of a failed build - ready again, or queued, it is entered; unreadable, it is not', () => {
  for (const [name, status] of [['ready', 0], ['queued', 0], ['build-failed', 0], ['building', EXIT.exists]]) {
    const { root } = taken(`again-${name}`, (r) => label(r, `relevo:${name}`));
    assert.equal(createIn(root).status, status, name);
  }
  const { root } = taken('unread', (r) => rmSync(join(r, '.relevo', 'issues', '1.md')));
  assert.equal(createIn(root).status, EXIT.exists);
});

test('a new worktree of go forgets the marker of an earlier one at that path', () => {
  const root = repository('stale-marker', { files: true });
  writeMarker({ repoRoot: root, issue: 1, branch: BRANCH, worktree: worktreePath(root, 1) });
  const kept = failedBuild(root, { push: false });
  assert.equal(createIn(root).status, 0, kept);
});

test('a commit that only the ref of a moved worktree holds is held by no branch', () => {
  const root = repository('moved-ref', { files: true });
  const kept = failedBuild(root, { push: false });
  git(kept, 'switch', '-q', '--detach');
  commit(kept, 'on no branch');
  git(kept, 'update-ref', 'refs/worktree/relevo-moved', 'HEAD');
  const r = createIn(root);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /no branch holds/);
  // The same of the step that switches to the branch of the issue.
  const switched = run(kept, 'node', [S('start-branch.mjs'), 'dev', BRANCH]);
  assert.equal(switched.status, 1, switched.stdout);
  assert.match(switched.stdout + switched.stderr, /no branch holds/);
  assert.equal(git(kept, 'log', '-1', '--format=%s'), 'on no branch');
});

test('Scenario: A specification that was never committed - nothing says to resume it, and nothing is removed or committed', () => {
  const root = repository('draft', { files: true });
  label(root);
  git(root, 'add', '.relevo');
  git(root, 'commit', '-q', '-m', 'issue #1');
  assert.equal(createIn(root).status, 0);
  const kept = worktreePath(root, 1);
  endRun(kept);
  const spec = join(kept, 'openspec', 'changes', '1-counter', 'proposal.md');
  mkdirSync(join(spec, '..'), { recursive: true });
  writeFileSync(spec, 'half\n');
  for (const branch of [false, true]) {
    if (branch) git(kept, 'switch', '-q', '-c', BRANCH);
    const shown = JSON.parse(run(root, 'node', [S('recovery.mjs'), '--issue', '1']).stdout);
    assert.deepEqual([shown.kind, shown.command], ['undecided', null], `branch ${branch}`);
    assert.match(shown.line, /the specification was not finished.*\.relevo-worktrees\/draft-1\./);
    assert.doesNotMatch(shown.line, /\/relevo:/);
    for (const flags of [[], ['--resume']]) {
      const planned = run(root, 'node', [S('go-plan.mjs'), '--place', 'local', '--only', '1', '--claim', ...flags]);
      const [d] = JSON.parse(planned.stdout).decisions;
      assert.deepEqual([d.action, d.reason], ['skip', shown.line], planned.stderr);
    }
    for (const flags of [[], ['--resume']]) {
      const local = goLocal(root, flags);
      assert.equal(local.status, 2, local.stdout);
      assert.ok(local.stdout.includes(shown.line), `${flags}: ${local.stdout}`);
    }
    assert.equal(readFileSync(spec, 'utf8'), 'half\n');
    assert.equal(existsSync(join(kept, 'ran.local')), false);
  }
  assert.equal(git(root, 'log', '-1', '--format=%s', BRANCH), 'issue #1');
  // With code beside it, or with the specification committed, it is work.
  writeFileSync(join(kept, 'code.js'), '1\n');
  assert.equal(stranded(root).draft, false);
  rmSync(join(kept, 'code.js'));
  commit(kept, 'docs: specification for #1');
  assert.equal(stranded(root).draft, false);
});

// --- a kept worktree is saved, moved or built in only when the recovery says so ---
/** A failed build of #1, approved; `extra(kept)` makes its branch or worktree. Returns what must not change and the recovery. */
function failed(name, extra) {
  const root = repository(name, { files: true });
  const kept = failedBuild(root, { push: false });
  writeFileSync(join(root, '.relevo', 'issues', '1.md'), '# Counter\n\n## Summary\n\nA counter.\n\n## Scenarios\n\n- **WHEN** a tap\n- **THEN** one more\n\n## Edge cases\n\n- zero\n\n## Out of scope\n\n- saving it\n');
  for (const [add, remove] of [['ready', 'build-failed'], ['build-failed', 'ready']]) run(root, 'node', [S('tracker.mjs'), 'state-set', '1', '--add', `relevo:${add}`, '--remove', `relevo:${remove}`]);
  extra(kept, root);
  const state = () => [git(kept, 'rev-parse', '--abbrev-ref', 'HEAD'), git(kept, 'status', '--porcelain'), git(root, 'rev-parse', BRANCH), existsSync(join(kept, 'ran.local'))];
  return { root, kept, state, shown: JSON.parse(run(root, 'node', [S('recovery.mjs'), '--issue', '1']).stdout) };
}
const stalledWithWork = (kept, root) => {
  const body = join(root, '.git', 'body.md');
  writeFileSync(body, '@a #1 "Counter" stopped ❌\n\n<!-- relevo:stalled {"turns":"none","minutes":999,"cost":5} -->\n');
  assert.equal(run(root, 'node', [S('tracker.mjs'), 'comment-add', '1', '--body-file', body]).status, 0);
  writeFileSync(join(kept, 'unsaved.txt'), 'work\n');
};

const plan = (root, ...flags) => run(root, 'node', [S('go-plan.mjs'), '--place', 'local', '--only', '1', ...flags]);
const retry = (root, ...flags) => plan(root, '--can-ask', '--retry', ...flags);
const unchanged = (kept) => git(kept, 'status', '--porcelain') === '';

for (const [name, kind, extra] of [
  ['fix', 'fix', (kept) => commit(kept, 'feat: a counter (#1)')],
  ['stalled', 'raise-limit', stalledWithWork],
  ['foreign', 'undecided', (kept) => commit(kept, 'mine')],
]) {
  test(`Scenario: The recovery is not to resume - a kept worktree whose recovery is ${kind} is left as it is by go-local and go`, () => {
    const { root, kept, state, shown } = failed(`stays-${name}`, extra);
    assert.equal(shown.kind, kind, shown.line);
    const before = state();
    for (const flags of [[], ['--resume']]) {
      const r = goLocal(root, flags);
      assert.equal(r.status, 2, `${flags}: ${r.stdout}${r.stderr}`);
      assert.ok(r.stdout.includes(shown.line), `${flags}: ${r.stdout}`);
      assert.ok(!r.stdout.includes('git worktree remove'), r.stdout);
    }
    const created = createIn(root);
    assert.equal(created.status, EXIT.exists, created.stderr);
    assert.ok(created.stderr.includes(shown.line), created.stderr);
    assert.ok(created.stderr.includes(`git worktree remove "${kept}"`), 'a --retry that ends here says how to free the worktree');
    // Nobody can confirm a deletion in go-local.
    const local = goLocal(root, ['--retry']);
    assert.equal(local.status, 2, local.stdout + local.stderr);
    if (unchanged(kept)) assert.match(local.stdout, /a person runs \/relevo:go 1 --retry/);
    else assert.ok(local.stdout.includes(shown.line) && local.stdout.includes(`git worktree remove "${kept}"`), local.stdout);
    assert.deepEqual(state(), before);
  });

  test(`Scenario: A retry with the kept worktree of a failed build - recovery ${kind}: asked first, nothing on a no, entered on a yes`, () => {
    const { root, kept, state } = failed(`retry-${name}`, extra);
    const before = state();
    const asked = retry(root, '--apply', '--claim');
    // A no is the end: the question itself changed nothing.
    assert.deepEqual(state(), before);
    if (!unchanged(kept)) {
      // Uncommitted work still stops it, and the message says how to free the worktree.
      assert.equal(asked.status, 2, asked.stdout);
      assert.match(asked.stderr, /holds the branch.*Switch that folder to another branch or remove it/);
      return;
    }
    assert.equal(JSON.parse(asked.stdout).decisions[0].report, 'confirm_delete', asked.stderr);
    const yes = retry(root, '--confirm-delete', BRANCH);
    assert.equal(yes.status, 0, yes.stderr);
    assert.equal(git(root, 'branch', '--list', BRANCH), '');
    const created = createIn(root);
    assert.equal(created.status, 0, created.stderr);
    assert.deepEqual([JSON.parse(created.stdout).reused, JSON.parse(created.stdout).worktree], [true, kept]);
    const [d] = JSON.parse(retry(root, '--apply', '--claim').stdout).decisions;
    assert.equal(d.action, 'start', d.reason);
  });
}

test('Scenario: A retry with the kept worktree of a failed build - a run that has not ended and a worktree of review or fix still stop it', () => {
  for (const [name, extra] of [
    ['live', (kept, root) => rmSync(join(stateDir(root, 1), 'class'))],
    ['marked', (kept, root) => writeMarker({ repoRoot: root, issue: 1, branch: BRANCH, worktree: kept })],
  ]) {
    const { root, state } = failed(`retry-${name}`, extra);
    const before = state();
    for (const flags of [[], ['--confirm-delete', BRANCH]]) assert.match(retry(root, ...flags).stderr, /holds the branch/, name);
    assert.deepEqual(state(), before, name);
  }
});

test('Scenario: A retry with the kept worktree of a failed build - skills/go confirms before it makes or enters the worktree', () => {
  const skill = read('skills/go/SKILL.md');
  const where = skill.split('## Where it runs')[1].split('## OpenSpec commands')[0];
  assert.ok(where.indexOf('With `--retry`, first confirm') < where.indexOf('go-worktree.mjs create <issue>'));
  assert.match(skill, /With `--local --retry`\*\*, or `--retry` alone, confirm here first, before `go-local\.mjs` or the worktree/);
  assert.match(skill, /on `confirm_delete` ask the question \(on no, stop\)/);
});

test('Scenario: The recovery is not to resume - to retry, go-local says so until --retry is given', () => {
  const { root, state, shown } = failed('stays-retry', () => {});
  assert.equal(shown.kind, 'retry', shown.line);
  const before = state();
  for (const flags of [[], ['--resume']]) {
    const r = goLocal(root, flags);
    assert.equal(r.status, 2, `${flags}: ${r.stdout}`);
    assert.ok(r.stdout.includes(shown.line), r.stdout);
  }
  const unconfirmed = goLocal(root, ['--retry']);
  assert.equal(unconfirmed.status, 2, unconfirmed.stdout);
  assert.match(unconfirmed.stdout, /a person runs \/relevo:go 1 --retry/);
  assert.deepEqual(state(), before);
  assert.equal(retry(root, '--confirm-delete', BRANCH).status, 0);
  const r = goLocal(root, ['--retry']);
  assert.equal(r.status, 0, r.stdout);
});

/** #1 claimed by a local build whose process went quiet 20 minutes ago and recorded no end. */
function abandon(root) {
  run(root, 'node', [S('tracker.mjs'), 'state-set', '1', '--add', 'relevo:building,relevo:local', '--remove', 'relevo:build-failed']);
  const dir = stateDir(root, 1);
  rmSync(join(dir, 'class'), { force: true });
  writeBuildStart(dir, { issue: 1, process: true });
  const past = new Date(Date.now() - 20 * 60000);
  for (const name of readdirSync(dir)) utimesSync(join(dir, name), past, past);
}
const labelsIn = (root) => readFileSync(join(root, '.git', 'relevo', 'issues', '1.json'), 'utf8');

test('Scenario: An abandoned local build with only an unfinished specification - go-local says the recovery with any flag or none', () => {
  const root = repository('abandoned-draft', { files: true });
  label(root);
  git(root, 'add', '.relevo');
  git(root, 'commit', '-q', '-m', 'issue #1');
  assert.equal(createIn(root).status, 0);
  const kept = worktreePath(root, 1);
  mkdirSync(join(kept, 'openspec', 'changes', '1-counter'), { recursive: true });
  writeFileSync(join(kept, 'openspec', 'changes', '1-counter', 'proposal.md'), 'half\n');
  abandon(root);
  const lines = [[], ['--resume'], ['--retry']].map((flags) => {
    assert.match(labelsIn(root), /relevo:building/);
    const r = goLocal(root, flags);
    assert.equal(r.status, 2, `${flags}: ${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /cannot decide.*the specification was not finished/, `${flags}`);
    assert.doesNotMatch(r.stdout, /--resume|the issue is build-failed/, `${flags}`);
    return r.stdout.split(' To start over')[0].trim();
  });
  assert.equal(new Set(lines).size, 1, lines.join('\n'));
  assert.equal(existsSync(join(kept, 'ran.local')), false);
  // `--retry` says to free the worktree and retry, so it leaves the issue where a retry is accepted.
  assert.match(labelsIn(root), /relevo:build-failed/);
  rmSync(kept, { recursive: true });
  git(root, 'worktree', 'prune');
  const again = goLocal(root, ['--retry']);
  assert.equal(again.status, 0, again.stdout + again.stderr);
});

test('Scenario: The given command is accepted - an abandoned build that go-local marks failed and refuses has ended', () => {
  for (const flags of [['--resume'], []]) {
    const { root, kept, shown } = failed(`abandoned-end${flags.length}`, () => {});
    assert.equal(shown.kind, 'retry', shown.line);
    abandon(root);
    const r = goLocal(root, flags);
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stdout, /\/relevo:go 1 --retry/);
    assert.match(labelsIn(root), /relevo:build-failed/);
    assert.equal(runIsOver(stateDir(root, 1)), true);
    assert.equal(JSON.parse(retry(root).stdout).decisions[0].report, 'confirm_delete');
    assert.equal(retry(root, '--confirm-delete', BRANCH).status, 0);
    const created = createIn(root);
    assert.equal(created.status, 0, `${kept}: ${created.stderr}`);
  }
});

test('an abandoned local build whose recovery is to fix is left as it is and marked failed, so that the command is accepted', () => {
  const { root, state } = failed('stays-abandoned', (kept, repo) => {
    commit(kept, 'feat: a counter (#1)');
    writeFileSync(join(kept, 'half.txt'), 'half\n');
    run(repo, 'node', [S('tracker.mjs'), 'state-set', '1', '--add', 'relevo:building,relevo:local', '--remove', 'relevo:build-failed']);
    writeFileSync(join(stateDir(repo, 1), 'ended.json'), '{"status":1}');
  });
  const before = state();
  const r = goLocal(root, ['--resume']);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stdout, /\/relevo:fix 1/);
  assert.deepEqual(state(), before);
  assert.match(readFileSync(join(root, '.git', 'relevo', 'issues', '1.json'), 'utf8'), /relevo:build-failed/);
});

// --- what the install rewrote is restored before a kept worktree moves ---
/** A failed build, approved and resumable, whose install rewrote tracked files; then `main` changes one of them. */
function installed(name) {
  const root = repository(name, { files: true });
  writeFileSync(join(root, 'relevo.yml'), readFileSync(join(root, 'relevo.yml'), 'utf8').replace('stack: node', 'stack: flutter'));
  for (const file of ['pubspec.lock', 'registrant.txt']) writeFileSync(join(root, file), 'v1\n');
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'flutter');
  const kept = failedBuild(root, { push: false });
  writeFileSync(join(root, '.relevo', 'issues', '1.md'), '# Counter\n\n## Summary\n\nA counter.\n\n## Scenarios\n\n- **WHEN** a tap\n- **THEN** one more\n\n## Edge cases\n\n- zero\n\n## Out of scope\n\n- saving it\n');
  for (const [add, remove] of [['ready', 'build-failed'], ['build-failed', 'ready']]) run(root, 'node', [S('tracker.mjs'), 'state-set', '1', '--add', `relevo:${add}`, '--remove', `relevo:${remove}`]);
  hashed(root, kept);
  const file = (path, folder = kept) => readFileSync(join(folder, path), 'utf8');
  assert.equal(file('registrant.txt'), 'v1\n# installed\n');
  writeFileSync(join(root, 'registrant.txt'), 'v2\n');
  git(root, 'commit', '-q', '-m', 'newer registrant', 'registrant.txt');
  return { root, kept, file };
}
/** The moved worktree holds the base, with the dependencies installed again over it. */
const reinstalled = (file) => assert.deepEqual([file('registrant.txt'), file('pubspec.lock')], ['v2\n# installed\n', 'v1\n# installed\n']);

test('Scenario: The install left a tracked file modified - go-worktree create restores it, moves and installs again', () => {
  const { root, kept, file } = installed('install-create');
  const r = createIn(root);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(git(kept, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'main'));
  reinstalled(file);
});

test('Scenario: The install left a tracked file modified - go-local --resume restores it, moves and installs again', () => {
  const { root, kept, file } = installed('install-resume');
  const r = goLocal(root, ['--resume']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(existsSync(join(kept, 'ran.local')), r.stdout);
  reinstalled(file);
});

test('Scenario: The install left a tracked file modified - a confirmed retry restores it, and the next entry installs again', () => {
  const { root, kept, file } = installed('install-retry');
  const yes = retry(root, '--confirm-delete', BRANCH);
  assert.equal(yes.status, 0, yes.stderr);
  assert.equal(git(kept, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'main'));
  assert.equal(git(root, 'branch', '--list', BRANCH), '');
  const r = createIn(root);
  assert.equal(r.status, 0, r.stderr);
  reinstalled(file);
});

test('Scenario: The install left a tracked file modified - a file that no longer matches what the install left is not discarded', () => {
  const { root, kept, file } = installed('install-changed');
  writeFileSync(join(kept, 'registrant.txt'), 'mine\n');
  const old = git(kept, 'rev-parse', 'HEAD');
  assert.throws(() => toBase({ config: loadConfig(file('relevo.yml', root)).config, git: (args, cwd) => git(cwd, ...args), repoRoot: root, worktree: kept, issue: '1' }), /registrant\.txt/);
  assert.deepEqual([file('registrant.txt'), git(kept, 'rev-parse', 'HEAD')], ['mine\n', old]);
  const r = createIn(root);
  assert.equal(JSON.parse(r.stdout).stranded, true, r.stderr);
  assert.equal(file('registrant.txt'), 'mine\n');
});

test('Scenario: The install left a tracked file modified - a preparation that fails after the move goes back to the branch', () => {
  for (const [name, start, status] of [['back-create', createIn, EXIT.setup], ['back-local', (root) => goLocal(root, ['--resume']), 1]]) {
    const { root, kept } = installed(name);
    writeFileSync(join(root, 'relevo.yml'), `${readFileSync(join(root, 'relevo.yml'), 'utf8')}worktree:\n  setup: "false"\n`);
    git(root, 'commit', '-q', '-m', 'setup', 'relevo.yml');
    const old = git(kept, 'rev-parse', 'HEAD');
    const r = start(root);
    assert.equal(r.status, status, `${r.stdout}${r.stderr}`);
    assert.match(r.stdout + r.stderr, /is kept, nothing in it was removed/);
    assert.deepEqual([git(kept, 'symbolic-ref', '--short', 'HEAD'), git(kept, 'rev-parse', 'HEAD')], [BRANCH, old]);
  }
});

// --- the switch to the branch of the issue gets past what the install rewrote ---
/**
 * A new worktree whose install rewrote two tracked files, one of which differs on the branch of the issue. `setup` is the
 * `worktree.setup` of the base branch; `change` is what the branch holds; with `remoteOnly`, the branch is on `origin` only;
 * `folder` is the platform folder.
 */
function switching(name, { setup = null, remoteOnly = false, folder = '.', extra = () => {} } = {}) {
  const change = [join(folder, 'registrant.txt')];
  const root = repository(name, { files: !remoteOnly });
  const settings = readFileSync(join(root, 'relevo.yml'), 'utf8');
  const platforms = 'platforms:\n  app:\n    stack: flutter\n    path: .\n';
  const own = remoteOnly ? `${platforms}${settings}` : settings.replace('stack: node', 'stack: flutter');
  writeFileSync(join(root, 'relevo.yml'), `${own.replace('path: .', `path: ${folder}`)}${setup ? `worktree:\n  setup: ${JSON.stringify(setup)}\n` : ''}`);
  mkdirSync(join(root, folder), { recursive: true });
  for (const file of ['pubspec.lock', 'registrant.txt', 'notes.txt', 'generated.txt']) writeFileSync(join(root, folder, file), 'v1\n');
  if (!remoteOnly) label(root);
  extra(root);
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'flutter');
  if (remoteOnly) git(root, 'push', '-q', 'origin', 'main');
  git(root, 'switch', '-q', '-c', BRANCH);
  for (const file of change) writeFileSync(join(root, file), 'v2\n');
  git(root, 'add', '--', ...change);
  git(root, 'commit', '-q', '-m', 'wip: checkpoint 1/3 (#1)', ...change);
  git(root, 'switch', '-q', 'main');
  if (remoteOnly) {
    git(root, 'push', '-q', 'origin', BRANCH);
    git(root, 'branch', '-q', '-D', BRANCH);
  }
  assert.equal(createIn(root).status, 0);
  const kept = worktreePath(root, 1);
  const file = (path) => readFileSync(join(kept, path), 'utf8');
  if (remoteOnly) {
    // The fake `gh` gives no body of an issue, so the new worktree installed nothing: the install is run and recorded here.
    assert.equal(run(kept, 'flutter', ['pub', 'get']).status, 0);
    assert.ok(recordTreeBaseline({ worktree: kept, dir: stateDir(root, 1) }) > 0);
  }
  assert.equal(file(join(folder, 'registrant.txt')), 'v1\n# installed\n');
  return { root, kept, file };
}

/** From here on git cannot write out a file of the `boom` filter: it stops with what came before already written. */
function requiredFilterThatFails(root) {
  for (const [key, value] of [['clean', 'cat'], ['smudge', 'false'], ['required', 'true']]) git(root, 'config', `filter.boom.${key}`, value);
}

test('Scenario: A file the install rewrote differs on the issue branch - the file is restored, the switch goes on and the dependencies are installed again', () => {
  const { kept, file } = switching('switch-install');
  writeFileSync(join(kept, 'notes.txt'), 'mine\n');
  const r = startBranch(kept);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(git(kept, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
  assert.deepEqual([file('registrant.txt'), file('pubspec.lock'), file('notes.txt')], ['v2\n# installed\n', 'v1\n# installed\n', 'mine\n']);
  // What the second install wrote is a leftover too, and what a person wrote is not.
  const left = run(kept, 'node', [S('tree-baseline.mjs'), 'list']);
  assert.deepEqual(left.stdout.trim().split('\n').sort(), ['pubspec.lock', 'registrant.txt'], left.stderr);
});

test('Scenario: An edit that was there before the preparation - the install that follows the switch changes it further, and it is not recorded', () => {
  const { kept, file } = switching('switch-held');
  writeFileSync(join(kept, 'pubspec.lock'), 'v1\nmine\n');
  const r = startBranch(kept);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(file('pubspec.lock'), 'v1\nmine\n# installed\n');
  assert.equal(run(kept, 'node', [S('tree-baseline.mjs'), 'list']).stdout, 'registrant.txt\n');
});

test('Scenario: A file the install rewrote differs on the issue branch - a file that changed after the install is never discarded', () => {
  const { kept, file } = switching('switch-changed');
  writeFileSync(join(kept, 'registrant.txt'), 'mine\n');
  const r = startBranch(kept);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /Nothing was discarded/);
  assert.deepEqual([file('registrant.txt'), file('pubspec.lock')], ['mine\n', 'v1\n# installed\n']);
  assert.equal(succeeds(kept, 'symbolic-ref', '-q', 'HEAD'), false);
});

test('a switch after which the dependencies cannot be installed again says so and ends with its own exit code', () => {
  const { kept } = switching('switch-broken');
  const broken = join(scratch, 'broken-bin');
  mkdirSync(broken);
  writeFileSync(join(broken, 'flutter'), '#!/bin/sh\necho "no network" >&2\nexit 1\n');
  chmodSync(join(broken, 'flutter'), 0o755);
  const r = spawnSync('node', [S('start-branch.mjs'), 'main', BRANCH], { cwd: kept, encoding: 'utf8', env: { ...env, PATH: `${broken}:${env.PATH}` } });
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.match(r.stderr, /no network/);
  assert.equal(git(kept, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
  const skill = read('skills/go/SKILL.md');
  assert.match(skill, /If it exits 3[^\n]*`automated validation could not run`/);
});

test('Scenario: A file the install rewrote differs on the issue branch - the setup command runs again, and only the files that differ are named', () => {
  const { kept, file } = switching('switch-setup', { setup: 'echo "# setup" >> generated.txt' });
  assert.equal(file('generated.txt'), 'v1\n# setup\n');
  const r = startBranch(kept);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual([file('generated.txt'), file('registrant.txt')], ['v1\n# setup\n', 'v2\n# installed\n']);
  assert.match(r.stdout, /^registrant\.txt was as the install left it/m);
  const left = run(kept, 'node', [S('tree-baseline.mjs'), 'list']);
  assert.deepEqual(left.stdout.trim().split('\n').sort(), ['generated.txt', 'pubspec.lock', 'registrant.txt'], left.stderr);
});

test('a switch after which the setup command fails ends with its own exit code', () => {
  const marker = join(scratch, 'setup-ran');
  const { kept } = switching('switch-setup-broken', { setup: `test ! -e '${marker}' || { echo "no database" >&2; exit 1; }; touch '${marker}'` });
  const r = startBranch(kept);
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.match(r.stderr, /setup command failed[\s\S]*no database/);
});

test('Scenario: A file the install rewrote differs on the issue branch - a branch that only the remote has is created from it', () => {
  const { kept, file } = switching('switch-remote', { remoteOnly: true });
  const r = startBranch(kept);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /created feature\/1-counter from origin\/feature\/1-counter/);
  assert.match(r.stdout, /^registrant\.txt was as the install left it/m);
  assert.equal(file('registrant.txt'), 'v2\n# installed\n');
});

/** Exit 1, the files named as committed now, what has to run again, and never that nothing was discarded. */
function restoredAndFailed(r, names) {
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, new RegExp(`the run cannot switch to .*\\. ${names} is as committed now`));
  assert.match(r.stderr, /install the dependencies again and run the setup command \(`worktree\.setup`\) again/);
  assert.doesNotMatch(r.stderr, /Nothing was discarded/);
}

test('Scenario: A switch that fails after files were restored - a branch behind the remote is not moved, and nothing is written back', () => {
  const { root, kept, file } = switching('switch-behind', { remoteOnly: true });
  // The branch on this machine differs from the base, and is one commit behind the remote on a file a person changed.
  git(kept, 'branch', '-q', BRANCH, `origin/${BRANCH}`);
  git(root, 'switch', '-q', BRANCH);
  writeFileSync(join(root, 'notes.txt'), 'v3\n');
  git(root, 'commit', '-q', '-m', 'wip: checkpoint 2/3 (#1)', 'notes.txt');
  git(root, 'push', '-q', 'origin', `HEAD:${BRANCH}`);
  git(root, 'reset', '-q', '--hard', 'HEAD~1');
  git(root, 'switch', '-q', 'main');
  writeFileSync(join(kept, 'notes.txt'), 'mine\n');
  const tip = git(kept, 'rev-parse', BRANCH);
  restoredAndFailed(startBranch(kept), 'pubspec\\.lock, registrant\\.txt');
  // Nothing was checked out: the files are as committed where the folder was, and the branch is where it was.
  assert.deepEqual([file('registrant.txt'), file('pubspec.lock'), file('notes.txt')], ['v1\n', 'v1\n', 'mine\n']);
  assert.equal(git(kept, 'rev-parse', BRANCH), tip);
  assert.equal(succeeds(kept, 'symbolic-ref', '-q', 'HEAD'), false);
});

test('Scenario: A switch that fails after files were restored - a folder that became a symbolic link stops the switch before anything is restored', () => {
  const outside = join(scratch, 'switch-dir-outside');
  mkdirSync(outside);
  writeFileSync(join(outside, 'file.txt'), 'outside\n');
  const { kept, file } = switching('switch-dir', {
    setup: `rm -r dir && ln -s '${outside}' dir`,
    extra: (root) => {
      mkdirSync(join(root, 'dir'));
      writeFileSync(join(root, 'dir', 'file.txt'), 'v1\n');
    },
  });
  const r = startBranch(kept);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /dir\/file\.txt is behind .*Nothing was discarded/);
  assert.ok(lstatSync(join(kept, 'dir')).isSymbolicLink());
  assert.equal(readFileSync(join(outside, 'file.txt'), 'utf8'), 'outside\n');
  assert.equal(file('registrant.txt'), 'v1\n# installed\n');
});

test('Scenario: A switch that fails after files were restored - the restore itself fails partway, and what it left is named', () => {
  const { root, kept, file } = switching('switch-half-restore', {
    setup: 'echo "# setup" >> generated.txt',
    extra: (root) => writeFileSync(join(root, '.gitattributes'), 'pubspec.lock filter=boom\n'),
  });
  requiredFilterThatFails(root);
  const r = startBranch(kept);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /generated\.txt, registrant\.txt is as committed now; pubspec\.lock is missing or behind a link now/);
  assert.doesNotMatch(r.stderr, /Nothing was discarded/);
  assert.deepEqual([file('registrant.txt'), file('generated.txt'), existsSync(join(kept, 'pubspec.lock'))], ['v1\n', 'v1\n', false]);
  assert.equal(succeeds(kept, 'symbolic-ref', '-q', 'HEAD'), false, 'the switch never ran');
});

// --- a symbolic link that the branch brings in: the install and the setup command would write through it ---
/** Commits a symbolic link `path` -> `target` on the branch of the issue, from the main checkout, which goes back to `main`. */
function linkOnBranch(root, path, target) {
  git(root, 'switch', '-q', BRANCH);
  rmSync(join(root, path), { recursive: true, force: true });
  symlinkSync(target, join(root, path));
  git(root, 'add', '-A', '-f', '--', path);
  git(root, 'commit', '-q', '-m', 'wip: checkpoint 2/3 (#1)');
  git(root, 'switch', '-q', 'main');
}

/** `start-branch` with a `flutter` that only says that it ran, so that "neither command ran" can be told. */
function watchedSwitch(name, kept) {
  const bin = join(scratch, `${name}-watched`);
  mkdirSync(bin);
  const log = join(bin, 'ran');
  writeFileSync(join(bin, 'flutter'), `#!/bin/sh\necho flutter >> '${log}'\necho changed >> pubspec.lock\nmkdir -p .dart_tool\necho changed > .dart_tool/package_config.json\n`);
  chmodSync(join(bin, 'flutter'), 0o755);
  const r = spawnSync('node', [S('start-branch.mjs'), 'main', BRANCH], { cwd: kept, encoding: 'utf8', env: { ...env, PATH: `${bin}:${env.PATH}` } });
  return { r, installed: () => existsSync(log) };
}

/** Every file below a folder with its content, to tell that nothing there was written. */
const contents = (folder) => Object.fromEntries(readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)).filter((path) => !path.includes('/.git/')).sort()
  .map((path) => [path.slice(folder.length), readFileSync(path, 'utf8')]));

/** Exit 1, the link named, nothing restored, switched, installed or set up, and the folder the link leads to as it was. */
function refusedLink({ name, kept, file, folder = '.', link, outside, setupLog = null }) {
  const before = contents(outside);
  const head = git(kept, 'rev-parse', 'HEAD');
  const branch = run(kept, 'git', ['symbolic-ref', '-q', 'HEAD']).stdout;
  const setups = setupLog && readFileSync(setupLog, 'utf8');
  const { r, installed } = watchedSwitch(name, kept);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, new RegExp(`symbolic link that \\S+ does not hold with the same target \\(${link}\\)[^\n]*Nothing was discarded`));
  assert.deepEqual(contents(outside), before, 'nothing is written through the link');
  assert.equal(installed(), false, 'the install did not run');
  if (setupLog) assert.equal(readFileSync(setupLog, 'utf8'), setups, 'the setup command did not run');
  assert.deepEqual([git(kept, 'rev-parse', 'HEAD'), run(kept, 'git', ['symbolic-ref', '-q', 'HEAD']).stdout], [head, branch]);
  assert.deepEqual([file(join(folder, 'registrant.txt')), file(join(folder, 'pubspec.lock'))], ['v1\n# installed\n', 'v1\n# installed\n']);
}

function outsideFolder(name) {
  const outside = join(scratch, `${name}-outside`);
  mkdirSync(outside);
  writeFileSync(join(outside, 'package_config.json'), 'outside\n');
  writeFileSync(join(outside, 'out.txt'), 'outside\n');
  return outside;
}

test('Scenario: The issue branch brings a symbolic link - the platform folder linked to the main checkout', () => {
  const { root, kept, file } = switching('link-platform', { folder: 'app' });
  linkOnBranch(root, 'app', join(root, 'app'));
  refusedLink({ name: 'link-platform', kept, file, folder: 'app', link: 'app', outside: join(root, 'app') });
});

test('Scenario: The issue branch brings a symbolic link - a folder the install writes, linked outside', () => {
  const outside = outsideFolder('link-output');
  const { root, kept, file } = switching('link-output');
  linkOnBranch(root, '.dart_tool', outside);
  refusedLink({ name: 'link-output', kept, file, link: '\\.dart_tool', outside });
});

test('Scenario: The issue branch brings a symbolic link - a folder worktree.setup writes, linked outside', () => {
  const outside = outsideFolder('link-setup');
  const setupLog = join(scratch, 'link-setup-ran');
  const { root, kept, file } = switching('link-setup', { setup: `echo ran >> '${setupLog}'; mkdir -p gen && echo "# setup" >> gen/out.txt` });
  linkOnBranch(root, 'gen', outside);
  refusedLink({ name: 'link-setup', kept, file, link: 'gen', outside, setupLog });
});

test('Scenario: The issue branch brings a symbolic link - a tag with the name of the remote branch does not stand for it', () => {
  const outside = outsideFolder('link-tag');
  const { root, kept, file } = switching('link-tag', { remoteOnly: true });
  git(root, 'switch', '-q', '-c', 'other', `origin/${BRANCH}`);
  symlinkSync(outside, join(root, 'gen'));
  git(root, 'add', 'gen');
  git(root, 'commit', '-q', '-m', 'wip: checkpoint 2/3 (#1)');
  git(root, 'push', '-q', 'origin', `other:${BRANCH}`);
  git(root, 'switch', '-q', 'main');
  git(root, 'tag', `origin/${BRANCH}`, 'main');
  refusedLink({ name: 'link-tag', kept, file, link: 'gen', outside });
});

test('Scenario: The issue branch brings a symbolic link - a link that only the remote branch has, and one already checked out', () => {
  for (const checkedOut of [false, true]) {
    const name = `link-remote-${checkedOut}`;
    const outside = outsideFolder(name);
    const { root, kept, file } = switching(name, { remoteOnly: true });
    if (checkedOut) {
      // The worktree is on the branch that holds the link: it differs from the base, and the remote only adds a commit.
      git(root, 'switch', '-q', '-c', 'link', `origin/${BRANCH}`);
      symlinkSync(outside, join(root, 'gen'));
      git(root, 'add', 'gen');
      git(root, 'commit', '-q', '-m', 'wip: checkpoint 2/3 (#1)');
      git(root, 'push', '-q', 'origin', `link:${BRANCH}`);
      git(kept, 'restore', 'pubspec.lock', 'registrant.txt');
      git(kept, 'switch', '-q', '-c', BRANCH, '--no-track', 'link');
      for (const path of ['pubspec.lock', 'registrant.txt']) writeFileSync(join(kept, path), `${file(path)}# installed\n`);
      assert.ok(recordTreeBaseline({ worktree: kept, dir: stateDir(root, 1) }) > 0);
      writeFileSync(join(root, 'registrant.txt'), 'v3\n');
      git(root, 'commit', '-q', '-m', 'wip: checkpoint 3/3 (#1)', 'registrant.txt');
      git(root, 'push', '-q', 'origin', `link:${BRANCH}`);
      const before = contents(outside);
      const { r, installed } = watchedSwitch(name, kept);
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stderr, /does not hold with the same target \(gen\)[^\n]*Nothing was discarded/);
      assert.equal(installed(), false);
      assert.deepEqual(contents(outside), before);
      assert.deepEqual([file('registrant.txt'), file('pubspec.lock')], ['v2\n# installed\n', 'v1\n# installed\n']);
    } else {
      // This machine has the branch without the link: the link is only in the commit the fast-forward would check out.
      git(kept, 'branch', '-q', BRANCH, `origin/${BRANCH}`);
      git(root, 'switch', '-q', '-c', 'other', `origin/${BRANCH}`);
      symlinkSync(outside, join(root, 'gen'));
      git(root, 'add', 'gen');
      git(root, 'commit', '-q', '-m', 'wip: checkpoint 2/3 (#1)');
      git(root, 'push', '-q', 'origin', `HEAD:${BRANCH}`);
      git(root, 'switch', '-q', 'main');
      refusedLink({ name, kept, file, link: 'gen', outside });
    }
  }
});

test('Scenario: The issue branch brings a symbolic link - a link that the base holds with the same target passes, and a changed one does not', () => {
  for (const changed of [false, true]) {
    const name = `link-base-${changed}`;
    const { root, kept, file } = switching(name, { extra: (root) => symlinkSync('generated.txt', join(root, 'alias')) });
    if (changed) linkOnBranch(root, 'alias', 'notes.txt');
    const r = startBranch(kept);
    assert.equal(r.status, changed ? 1 : 0, r.stdout + r.stderr);
    if (changed) assert.match(r.stderr, /does not hold with the same target \(alias\)/);
    else assert.equal(file('registrant.txt'), 'v2\n# installed\n');
  }
});

test('Scenario: A ready issue that resumes from its branch - a files project records the stall of a run with no flag', () => {
  const root = repository('cut-ready', { files: true });
  label(root, 'relevo:ready');
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'issue #1');
  git(root, 'switch', '-q', '-c', BRANCH);
  mkdirSync(join(root, 'openspec', 'changes', '1-counter'), { recursive: true });
  writeFileSync(join(root, 'openspec', 'changes', '1-counter', 'tasks.md'), '## 1. Work\n\n- [x] 1.1 a\n- [ ] 1.2 b\n');
  git(root, 'add', 'openspec');
  const issue = JSON.parse(run(root, 'node', [S('tracker.mjs'), 'issue-get', '1', '--fields', 'title,body']).stdout);
  git(root, 'commit', '-q', '-m', `wip: checkpoint 1/2 (#1)\n\nIssue-hash: ${issueHash(issue)}`);
  git(root, 'switch', '-q', 'main');
  const bin = join(scratch, 'ready-bin');
  mkdirSync(bin);
  const tracker = fileURLToPath(new URL('../scripts/tracker.mjs', import.meta.url));
  writeFileSync(join(bin, 'claude'), `#!/bin/sh\nnode "${tracker}" state-set 1 --add relevo:building,relevo:local --remove relevo:ready >/dev/null\ngit switch -q ${BRANCH}\necho '{"type":"result","subtype":"error_max_turns"}'\nexit 1\n`);
  chmodSync(join(bin, 'claude'), 0o755);
  const cut = goLocal(root, [], { PATH: `${bin}:${env.PATH}` });
  assert.equal(cut.status, 1, cut.stdout + cut.stderr);
  const comments = JSON.parse(run(root, 'node', [S('tracker.mjs'), 'comments-list', '1']).stdout);
  assert.match(comments.at(-1)?.body ?? '', /resuming again will not help[\s\S]*<!-- relevo:stalled /);
  assert.match(cut.stdout, /raise limits\.run_max_/);
});

// --- a local resume cut at a limit records the stall that every command then reads ---
test('Scenario: A resumed run cut at a limit with no task finished - every command then answers to raise a limit until one is higher', () => {
  const root = repository('cut-limit', { files: true });
  const kept = failedBuild(root, { push: false });
  mkdirSync(join(kept, 'openspec', 'changes', '1-counter'), { recursive: true });
  writeFileSync(join(kept, 'openspec', 'changes', '1-counter', 'tasks.md'), '## 1. Work\n\n- [x] 1.1 a\n- [ ] 1.2 b\n');
  git(kept, 'add', 'openspec');
  hashed(root, kept);
  const bin = join(scratch, 'cut-bin');
  mkdirSync(bin);
  const tracker = fileURLToPath(new URL('../scripts/tracker.mjs', import.meta.url));
  writeFileSync(join(bin, 'claude'), `#!/bin/sh\nnode "${tracker}" state-set 1 --add relevo:building,relevo:local --remove relevo:build-failed >/dev/null\ngit switch -q ${BRANCH}\necho '{"type":"result","subtype":"error_max_turns"}'\nexit 1\n`);
  chmodSync(join(bin, 'claude'), 0o755);
  const cut = goLocal(root, ['--resume'], { PATH: `${bin}:${env.PATH}` });
  assert.equal(cut.status, 1, cut.stdout + cut.stderr);
  assert.match(cut.stdout, /The issue is build-failed\.\nYour next step: .*raise limits\.run_max_/);
  const comments = JSON.parse(run(root, 'node', [S('tracker.mjs'), 'comments-list', '1']).stdout);
  assert.match(comments.at(-1).body, /resuming again will not help[\s\S]*<!-- relevo:stalled /);
  const now = () => JSON.parse(run(root, 'node', [S('recovery.mjs'), '--issue', '1']).stdout);
  assert.equal(now().kind, 'raise-limit');
  const again = goLocal(root, ['--resume'], { PATH: `${bin}:${env.PATH}` });
  assert.equal(again.status, 2, again.stdout + again.stderr);
  assert.match(again.stdout, /raise limits\.run_max_/);
  writeFileSync(join(root, 'relevo.yml'), readFileSync(join(root, 'relevo.yml'), 'utf8').replace('run_max_cost: 5', 'run_max_cost: 9'));
  assert.equal(now().kind, 'resume');
});

// --- a refused abandoned build is left where its command is accepted ---
test('Scenario: A refused abandoned build - with uncommitted work it is build-failed and ended, and the retry that follows is accepted', () => {
  const { root, kept, shown } = failed('refused-dirty', (folder, repo) => hashed(repo, folder));
  assert.equal(shown.kind, 'resume', shown.line);
  for (const flags of [['--retry'], []]) {
    writeFileSync(join(kept, 'half.txt'), 'half\n');
    abandon(root);
    const r = goLocal(root, flags);
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stdout, /changes that are not committed/);
    assert.match(labelsIn(root), /relevo:build-failed/, `${flags}`);
    assert.equal(runIsOver(stateDir(root, 1)), true, `${flags}`);
  }
  rmSync(join(kept, 'half.txt'));
  git(root, 'worktree', 'remove', '--force', kept);
  assert.equal(JSON.parse(retry(root).stdout).decisions[0].report, 'confirm_delete');
});

test('Scenario: A refused abandoned build - a clean kept worktree with no branch is not refused as if the issue were building', () => {
  const root = repository('abandoned-clean', { files: true });
  label(root);
  git(root, 'add', '.relevo');
  git(root, 'commit', '-q', '-m', 'issue #1');
  assert.equal(createIn(root).status, 0);
  abandon(root);
  const r = goLocal(root, []);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(labelsIn(root), /relevo:build-failed/);
});

// --- a later local run that makes progress or starts over supersedes the record of a stall ---
const TASKS_PATH = 'openspec/changes/1-counter/tasks.md';
const tasks = (done) => `## 1. Work\n\n${[1, 2, 3].map((n) => `- [${n <= done ? 'x' : ' '}] 1.${n} a`).join('\n')}\n`;

/** A `gh` for one issue of a GitHub project: its labels and comments are in `state.json`, its branches in the bare `origin`. */
function statefulGh(name, origin) {
  const bin = join(scratch, `${name}-gh`);
  mkdirSync(bin);
  const store = join(bin, 'state.json');
  writeFileSync(store, JSON.stringify({ labels: ['relevo:build-failed'], comments: [] }));
  writeFileSync(join(bin, 'gh'), `#!${process.execPath}
const fs = require('fs');
const { execFileSync } = require('child_process');
const a = process.argv.slice(2);
const state = JSON.parse(fs.readFileSync(${JSON.stringify(store)}, 'utf8'));
const save = () => fs.writeFileSync(${JSON.stringify(store)}, JSON.stringify(state));
const git = (...args) => execFileSync('git', ['--git-dir', ${JSON.stringify(origin)}, ...args], { encoding: 'utf8' });
const branches = () => git('for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\\n').filter(Boolean);
const out = (v) => process.stdout.write(JSON.stringify(v));
const all = (flag) => a.filter((x, i) => a[i - 1] === flag);
const path = a.find((x) => x.startsWith('repos/')) ?? '';
const issue = { number: 1, title: 'Counter', body: 'A counter.', state: 'OPEN', labels: state.labels.map((name) => ({ name })) };
if (a[0] === 'auth') process.exit(0);
else if (a[0] === 'repo') out({ nameWithOwner: 'o/r' });
else if (a[0] === 'issue' && a[1] === 'view') process.stdout.write(a.includes('.title') ? issue.title : JSON.stringify(issue));
else if (a[0] === 'issue' && a[1] === 'edit') { state.labels = [...state.labels.filter((l) => !all('--remove-label').includes(l)), ...all('--add-label')]; save(); }
else if (a[0] === 'issue' && a[1] === 'comment') { state.comments.push(fs.readFileSync(0, 'utf8')); save(); }
else if (a[1] === 'user') process.stdout.write('ana');
else if (a.includes('--slurp')) out([state.comments.map((body) => ({ user: { type: 'Bot' }, body }))]);
else if (path.includes('matching-refs')) out(branches().filter((b) => b.startsWith('feature/1-')).map((b) => ({ ref: 'refs/heads/' + b })));
else if (path.includes('/git/ref/heads/')) { if (!branches().includes(path.split('/git/ref/heads/')[1])) { process.stderr.write('HTTP 404: Not Found'); process.exit(1); } out({}); }
else if (path.includes('/compare/')) {
  const [base, branch] = path.split('/compare/')[1].split('?')[0].split('...');
  const commits = git('log', '--reverse', '--format=%H%x1f%B%x1e', base + '..' + branch).split('\\x1e').map((c) => c.trim()).filter(Boolean).map((c) => { const [sha, message] = c.split('\\x1f'); return { sha, commit: { message } }; });
  out({ total_commits: commits.length, commits });
} else if (a.includes('POST')) out({ id: 1 });
else out({});
`);
  chmodSync(join(bin, 'gh'), 0o755);
  return { bin, read: () => JSON.parse(readFileSync(store, 'utf8')), write: (change) => writeFileSync(store, JSON.stringify({ ...JSON.parse(readFileSync(store, 'utf8')), ...change })) };
}

/** #1 with one task of three done on its branch, after a local resume that a limit cut with none finished: the stall is on record. */
function stalledBuild(name, { files }) {
  const root = repository(name, { files });
  if (!files) {
    writeFileSync(join(root, 'relevo.yml'), `platforms:\n  app:\n    stack: node\n    path: .\n${readFileSync(join(root, 'relevo.yml'), 'utf8')}`);
    git(root, 'commit', '-q', '-m', 'platform', 'relevo.yml');
    git(root, 'push', '-q', 'origin', 'main');
  }
  const kept = failedBuild(root, { push: !files });
  mkdirSync(join(kept, 'openspec', 'changes', '1-counter'), { recursive: true });
  writeFileSync(join(kept, TASKS_PATH), tasks(1));
  git(kept, 'add', 'openspec');
  const github = files ? null : statefulGh(name, `${root}.git`);
  const tracker = (...args) => run(root, 'node', [S('tracker.mjs'), ...args]);
  const hash = issueHash(github ? { title: 'Counter', body: 'A counter.' } : JSON.parse(tracker('issue-get', '1', '--fields', 'title,body').stdout));
  git(kept, 'commit', '-q', '--allow-empty', '--amend', '-m', `wip: checkpoint 1/3 (#1)\n\nIssue-hash: ${hash}`);
  if (github) git(kept, 'push', '-q', '-f', 'origin', BRANCH);
  const bin = join(scratch, `${name}-claude`);
  mkdirSync(bin);
  const extra = { PATH: [bin, github?.bin, env.PATH].filter(Boolean).join(':'), ...(github ? { GITHUB_REPOSITORY: 'o/r' } : {}) };
  const claim = github
    ? `gh issue edit 1 --add-label relevo:building --add-label relevo:local --remove-label relevo:build-failed --remove-label relevo:ready`
    : `node "${S('tracker.mjs')}" state-set 1 --add relevo:building,relevo:local --remove relevo:build-failed,relevo:ready >/dev/null`;
  /** A local run that claims the issue, leaves `done` tasks checked (or none touched) and ends with `subtype`. */
  const local = (flags, { done = null, fresh = false, subtype = 'error_max_turns' } = {}) => {
    const work = done === null ? '' : `mkdir -p openspec/changes/1-counter\nprintf '%b' '${tasks(done).replace(/\n/g, '\\n')}' > ${TASKS_PATH}`;
    writeFileSync(join(bin, 'claude'), `#!/bin/sh\n${claim}\ngit switch -q ${fresh ? '-c ' : ''}${BRANCH}\n${work}\necho '{"type":"result","subtype":"${subtype}"}'\nexit 1\n`);
    chmodSync(join(bin, 'claude'), 0o755);
    const r = goLocal(root, flags, extra);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    return r;
  };
  const recovery = () => JSON.parse(spawnSync('node', [S('recovery.mjs'), '--issue', '1'], { cwd: root, encoding: 'utf8', env: { ...env, ...extra } }).stdout);
  const comments = () => (github ? github.read().comments : JSON.parse(tracker('comments-list', '1').stdout).map((c) => c.body)).filter((body) => /^[^\n]*#1 "Counter" (stopped|failed QA) ❌/.test(body));
  const ready = () => (github ? github.write({ labels: ['relevo:ready'] }) : tracker('state-set', '1', '--add', 'relevo:ready', '--remove', 'relevo:build-failed'));
  /** The branch of the issue is deleted, as a confirmed retry does. */
  const deleted = () => {
    git(kept, 'switch', '-q', '--detach', 'main');
    deleteBranch({ issue: 1, branch: BRANCH, local: files, git: gitIn(kept) });
  };
  local(['--resume']);
  assert.equal(recovery().kind, 'raise-limit');
  assert.match(comments().at(-1), /<!-- relevo:stalled /);
  return { local, recovery, comments, ready, deleted };
}

/** The last failure comment holds no record, and the recovery resumes again. */
function superseded({ recovery, comments }, count = 2) {
  assert.equal(comments().length, count);
  assert.doesNotMatch(comments().at(-1), /relevo:stalled|resuming again will not help/);
  assert.equal(recovery().kind, 'resume', recovery().line);
}

for (const files of [true, false]) {
  const project = files ? 'files' : 'github';

  test(`Scenario: A later local run makes progress or starts over - a retry that started over (${project})`, () => {
    for (const done of [1, 0]) {
      const issue = stalledBuild(`over-${project}-${done}`, { files });
      issue.deleted();
      issue.local(['--retry'], { done, fresh: true });
      superseded(issue);
      assert.match(issue.comments().at(-1), /The run stopped at a limit before it finished/);
    }
  });

  test(`Scenario: A later local run makes progress or starts over - a ready issue whose resume finishes a task (${project})`, () => {
    const issue = stalledBuild(`progress-${project}`, { files });
    issue.ready();
    const r = issue.local([], { done: 2, subtype: 'error_during_execution' });
    assert.match(r.stdout, /Your next step: \/relevo:go 1 /);
    superseded(issue);
    assert.match(issue.comments().at(-1), /holds the work done before the stop \(2 of 3 tasks done\)/);
    // With no record in force nothing more is posted.
    issue.ready();
    issue.local([], { done: 3 });
    superseded(issue);
  });

  test(`Scenario: A later local run makes progress or starts over - a resume that finishes no task leaves the record in force (${project})`, () => {
    const issue = stalledBuild(`same-${project}`, { files });
    issue.ready();
    const r = issue.local([], { subtype: 'error_during_execution' });
    assert.match(r.stdout, /raise limits\.run_max_/);
    assert.equal(issue.comments().length, 1);
    assert.equal(issue.recovery().kind, 'raise-limit');
  });
}

test('Scenario: A later local run makes progress or starts over - a branch that the remote no longer has is not resumed', () => {
  const issue = stalledBuild('gone-github', { files: false });
  const root = join(scratch, 'gone-github');
  git(worktreePath(root, 1), 'switch', '-q', '--detach', 'main');
  git(root, 'branch', '-q', '-D', BRANCH);
  // Deleted on the remote itself, so this machine keeps its tracking ref.
  git(`${root}.git`, 'update-ref', '-d', `refs/heads/${BRANCH}`);
  assert.ok(succeeds(root, 'rev-parse', '--verify', '-q', `refs/remotes/origin/${BRANCH}`), 'the tracking ref is stale');
  issue.ready();
  issue.local([], { done: 0, fresh: true });
  superseded(issue);
});

// --- a session that cannot enter the worktree ---
const abandonIn = (root, id = null) => run(root, 'node', [S('go-worktree.mjs'), 'abandon', '1', ...(id ? ['--run', id] : [])]);
/** `create`, which answers with the identifier of its run. */
function created(root) {
  const made = createIn(root);
  assert.equal(made.status, 0, made.stderr);
  return JSON.parse(made.stdout);
}
const ended = (root) => existsSync(join(stateDir(root, 1), 'ended.json'));
/** `abandon` with that identifier marks nothing. */
function refusedFor(root, id, why = '--run does not name the run that holds it') {
  const left = abandonIn(root, id);
  assert.equal(left.status, EXIT.exists, `${id}: ${left.stderr}`);
  assert.ok(left.stderr.includes(`${worktreePath(root, 1)} is left as it is: ${why}`), left.stderr);
  assert.equal(ended(root), false, `${id} marked the run`);
}
const worktrees = (root) => git(root, 'worktree', 'list').split('\n').length;

/** A files project whose issue 1 is ready. */
function unentered(name) {
  const root = repository(name, { files: true });
  label(root, 'relevo:ready');
  return { root, kept: worktreePath(root, 1) };
}

test('Scenario: The session cannot enter a new worktree - it and what it holds stay, and the next go enters it', () => {
  for (const work of [false, true]) {
    const { root, kept } = unentered(`unentered-${work}`);
    const { run: id } = created(root);
    writeFileSync(join(kept, 'settings.local'), 'ignored\n');
    if (work) writeFileSync(join(kept, 'notes.txt'), 'mine\n');
    const left = abandonIn(root, id);
    assert.equal(left.status, 0, left.stderr);
    assert.ok(left.stderr.includes(`${kept} is kept and its run is recorded as ended, so the next go can enter it`), left.stderr);
    assert.equal(worktrees(root), 2);
    assert.ok(runIsOver(stateDir(root, 1)));
    const again = createIn(root);
    assert.equal(again.status, 0, again.stderr);
    assert.deepEqual([JSON.parse(again.stdout).reused, JSON.parse(again.stdout).stranded], [true, work ? true : undefined]);
    assert.equal(readFileSync(join(kept, 'settings.local'), 'utf8'), 'ignored\n');
    if (work) assert.equal(readFileSync(join(kept, 'notes.txt'), 'utf8'), 'mine\n');
  }
});

test('Scenario: The session cannot enter a worktree that was there - it and what it holds stay, and the next go enters it', () => {
  const root = repository('unentered-kept', { files: true });
  const kept = failedBuild(root, { push: false });
  writeFileSync(join(kept, 'settings.local'), 'mine\n');
  writeFileSync(join(kept, 'unsaved.txt'), 'work\n');
  const entered = created(root);
  assert.equal(entered.reused, true);
  assert.equal(createIn(root).status, EXIT.exists, 'entering it cleared the marks that said its run was over');
  const tip = git(kept, 'rev-parse', 'HEAD');
  const left = abandonIn(root, entered.run);
  assert.equal(left.status, 0, left.stderr);
  assert.match(left.stderr, /is kept and its run is recorded as ended, so the next go can enter it/);
  assert.equal(git(kept, 'rev-parse', 'HEAD'), tip);
  assert.equal(readFileSync(join(kept, 'settings.local'), 'utf8'), 'mine\n');
  assert.equal(readFileSync(join(kept, 'unsaved.txt'), 'utf8'), 'work\n');
  const again = createIn(root);
  assert.equal(again.status, 0, again.stderr);
  assert.equal(JSON.parse(again.stdout).reused, true);
});

test('Scenario: The worktree holds commits that no branch holds - they need a branch before the next go can enter it', () => {
  const { root, kept } = unentered('unentered-commits');
  const { run: id } = created(root);
  commit(kept, 'mine');
  const tip = git(kept, 'rev-parse', 'HEAD');
  const left = abandonIn(root, id);
  assert.equal(left.status, 0, left.stderr);
  assert.match(left.stderr, /It has commits that no branch holds: they need a branch before the next go can enter it \(git -C "[^"]+" branch <name>\)/);
  assert.doesNotMatch(left.stderr, /so the next go can enter it/);
  assert.equal(git(kept, 'rev-parse', 'HEAD'), tip);
  const refused = createIn(root);
  assert.equal(refused.status, EXIT.failed, refused.stdout);
  assert.match(refused.stderr, /it has commits that no branch holds: give them a branch first/);
  git(kept, 'branch', 'mine');
  const again = createIn(root);
  assert.equal(again.status, 0, again.stderr);
  assert.equal(JSON.parse(again.stdout).reused, true);
  assert.equal(git(root, 'rev-parse', 'mine'), tip);
});

test('Scenario: The worktree holds commits that no branch holds - when the end cannot be recorded, they get a branch before a removal', () => {
  const { root, kept } = unentered('unentered-unrecorded');
  const { run: id } = created(root);
  commit(kept, 'mine');
  const runner = { capture: (cmd, args, { cwd }) => git(cwd ?? root, ...args) };
  const left = abandonWorktree({ issue: 1, run: id, holderOf: runId, runner, release: () => false });
  assert.equal(left.status, EXIT.failed);
  assert.match(left.messages.join('\n'), /could not be recorded as ended: give its commits a branch \(git -C "[^"]+" branch <name>\), then remove it with git worktree remove/);
  assert.ok(existsSync(kept));
});

test('Scenario: The session cannot enter the worktree - when git cannot read it, the message does not say the next go can enter it', () => {
  const { root } = unentered('unentered-unread');
  const { run: id } = created(root);
  const runner = { capture: (cmd, args, { cwd }) => {
    if (args[0] === 'for-each-ref') throw Object.assign(new Error('x'), { stderr: 'fatal: bad object HEAD\n' });
    return git(cwd ?? root, ...args);
  } };
  const left = abandonWorktree({ issue: 1, run: id, holderOf: runId, runner });
  assert.equal(left.status, 0);
  assert.match(left.messages.join('\n'), /is kept and its run is recorded as ended\. git could not read it: fatal: bad object HEAD$/);
});

test('Scenario: A worktree that another run or a review holds - a run that is only planning is not marked without its identifier', () => {
  const { root, kept } = unentered('unentered-planning');
  const { run: id } = created(root);
  assert.equal(run(kept, 'node', [S('progress.mjs'), 'phase', 'planning']).status, 0);
  for (const other of [null, '00000000-0000-0000-0000-000000000000']) refusedFor(root, other);
  assert.equal(createIn(root).status, EXIT.exists);
  assert.equal(abandonIn(root, id).status, 0, 'its own run can still abandon it');
});

test('Scenario: A worktree that another run or a review holds - a later go takes the identifier of the earlier run away', () => {
  const { root } = unentered('unentered-claimed-again');
  const first = created(root);
  assert.equal(abandonIn(root, first.run).status, 0);
  const second = created(root);
  assert.equal(second.reused, true);
  assert.notEqual(second.run, first.run);
  refusedFor(root, first.run);
  assert.equal(abandonIn(root, second.run).status, 0);
});

test('Scenario: A worktree that another run or a review holds - nor while go-local prepares it, new or entered again', async () => {
  for (const entered of [true, false]) {
    const { root } = unentered(`unentered-local-${entered}`);
    const { run: id } = created(root);
    if (entered) {
      assert.equal(abandonIn(root, id).status, 0);
      commit(root, 'newer base');
    } else git(root, 'worktree', 'remove', '--force', worktreePath(root, 1));
    let prepared = 0;
    const r = await localRun(root, { dependencies: () => {
      prepared += 1;
      for (const other of [id, null]) refusedFor(root, other);
      return { status: 'none', messages: [] };
    } });
    assert.equal(prepared, 1, r.messages.join('\n'));
  }
});

test('Scenario: A worktree that another run or a review holds - one that review or fix made is not marked', () => {
  const { root, kept } = unentered('unentered-reviewed');
  const { run: id } = created(root);
  writeMarker({ repoRoot: root, issue: 1, branch: BRANCH, worktree: kept });
  refusedFor(root, id, 'review or fix made it');
});

test('Scenario: The session cannot enter the worktree - one that is not there leaves no run to end', () => {
  const { root } = unentered('unentered-gone');
  const left = abandonIn(root);
  assert.equal(left.status, 0, left.stderr);
  assert.match(left.stderr, /is not there: there is no run to end/);
  assert.equal(existsSync(stateDir(root, 1)), false);
});

test('Scenario: The session cannot enter a new worktree - go abandons it, claims nothing and records no failure', () => {
  const line = read('skills/go/SKILL.md').split('\n').find((l) => l.startsWith('- Exit 0: it prints'));
  assert.match(line, /When `EnterWorktree` is refused[^\n]*or fails, build nothing, claim nothing, record no failure on the issue/);
  assert.match(line, /scripts\/go-worktree\.mjs abandon <issue> --run <id>` with the `run` that `create` printed, show its message \(the worktree stays[^\n]* and stop\./);
});

test('Scenario: A clean build ends - go-local removes a worktree that holds only what the setup wrote, and keeps an edited one', async () => {
  for (const edited of [false, true]) {
    const root = setupWrites(`setup-end-${edited}`);
    const projectConfig = loadConfig(readFileSync(join(root, 'relevo.yml'), 'utf8')).config;
    const kept = worktreePath(root, 1);
    const r = await localRun(root, {
      status: 0, baseline: recordTreeBaseline, stranded: () => stranded(root),
      ran: () => { if (edited) writeFileSync(join(kept, 'conf/made.txt'), 'mine\n'); },
      setup: ({ worktree, mainPath }) => setupWorktree({
        config: projectConfig, worktree, mainPath, exists: existsSync,
        runner: { capture: (cmd, args, { cwd }) => execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) },
      }),
    });
    assert.deepEqual([r.removed, existsSync(kept)], [!edited, edited], r.messages.join('\n'));
  }
});

test('Scenario: The branch tracks a file the setup writes again - an unchanged one is set aside, an edited one stops the switch', () => {
  const root = repository('setup-switch', { files: true });
  writeFileSync(join(root, 'relevo.yml'), `${readFileSync(join(root, 'relevo.yml'), 'utf8')}worktree:\n  setup: "mkdir -p conf && echo made > conf/made.txt && echo other > conf/other.txt"\n`);
  git(root, 'commit', '-q', '-a', '-m', 'setup');
  label(root);
  const kept = worktreePath(root, 1);
  assert.equal(createIn(root).status, 0);
  git(kept, 'switch', '-q', '-c', BRANCH);
  writeFileSync(join(kept, 'conf/made.txt'), 'agent\n');
  writeFileSync(join(kept, 'conf/other.txt'), 'agent\n');
  git(kept, 'add', 'conf');
  commit(kept, 'wip: stopped by limit (#1)');
  endRun(kept);
  const again = createIn(root);
  assert.equal(again.status, 0, again.stderr);
  assert.equal(readFileSync(join(kept, 'conf/made.txt'), 'utf8'), 'made\n', 'the setup wrote it again');

  writeFileSync(join(kept, 'conf/other.txt'), 'mine\n');
  const refused = startBranch(kept);
  assert.equal(refused.status, 1, refused.stdout);
  assert.match(refused.stderr, /conf\/other\.txt/);
  assert.deepEqual(['made', 'other'].map((n) => readFileSync(join(kept, `conf/${n}.txt`), 'utf8')), ['made\n', 'mine\n'], 'what was moved is back');

  writeFileSync(join(kept, 'conf/other.txt'), 'other\n');
  const switched = startBranch(kept);
  assert.equal(switched.status, 0, switched.stderr);
  assert.deepEqual(['made', 'other'].map((n) => readFileSync(join(kept, `conf/${n}.txt`), 'utf8')), ['agent\n', 'agent\n']);
  const [, backup] = /The backup is in (.+)$/m.exec(switched.stdout);
  assert.equal(readFileSync(join(backup, 'conf/made.txt'), 'utf8'), 'made\n');
  // Tracked now: the content the setup wrote, put there on purpose, is work.
  writeFileSync(join(kept, 'conf/made.txt'), 'made\n');
  assert.deepEqual([stranded(root)?.worktree, clean(kept)], [kept, 1]);
});

test('setAside never moves a restricted file that git does not ignore, and leaves the one with no record', () => {
  const root = repository('aside-untracked', { files: true });
  const before = git(root, 'rev-parse', 'HEAD');
  for (const name of ['.env', 'plain.txt']) writeFileSync(join(root, name), 'tracked\n');
  git(root, 'add', '-f', '.env', 'plain.txt');
  git(root, 'commit', '-q', '-m', 'tracks');
  const ref = git(root, 'rev-parse', 'HEAD');
  git(root, 'checkout', '-q', '--detach', before);
  for (const name of ['.env', 'plain.txt']) writeFileSync(join(root, name), 'here\n');
  const moved = [];
  const read = (args) => execFileSync('git', args, { cwd: root, env, encoding: 'utf8' });
  setAside({ git: read, ref, moved, baseline: { '.env': read(['hash-object', '--', 'plain.txt']).trim() } });
  assert.deepEqual(moved, []);
  assert.ok(existsSync(join(root, '.env')) && existsSync(join(root, 'plain.txt')));
});

// --- the folder that is looked at is the one that was built in, however the repository is laid out ---

/**
 * A files project whose setup writes `made.txt`, and the folder `go` runs in: its main checkout, a linked worktree of it, a
 * repository with its git folder elsewhere, or a submodule.
 */
function layout(name, kind, setup = 'echo made > made.txt') {
  const root = join(scratch, `${name}-${kind}`);
  const source = kind === 'submodule' ? join(root, 'source') : join(root, 'shop');
  mkdirSync(source, { recursive: true });
  mkdirSync(join(root, 'stores'));
  git(source, 'init', '-q', '-b', 'main', ...(kind === 'separate' ? [`--separate-git-dir=${join(root, 'stores', 'shop.git')}`] : []));
  mkdirSync(join(source, '.relevo', 'issues'), { recursive: true });
  mkdirSync(join(source, 'node_modules'));
  writeFileSync(join(source, '.relevo', 'issues', '1.md'), '# Counter\n\n## Summary\nCount.\n\n## Scenarios\nWHEN the button is pressed\nTHEN the count rises\n\n## Edge cases\n- zero\n');
  writeFileSync(join(source, 'node_modules', 'dep.js'), 'dep\n');
  writeFileSync(join(source, '.gitignore'), '*.local\n');
  writeFileSync(join(source, 'relevo.yml'), `tracker: files\ngit_provider: local\nbranches:\n  base: main\nlimits:\n  run_max_cost: 5\nplatforms:\n  app:\n    stack: node\n    path: .\nworktree:\n  setup: "${setup}"\n`);
  git(source, 'add', '.');
  git(source, 'commit', '-q', '-m', 'init');
  if (kind === 'linked') {
    git(source, 'worktree', 'add', '-q', '-b', 'side', join(root, 'other'));
    return join(root, 'other');
  }
  if (kind === 'submodule') {
    const parent = join(root, 'super');
    mkdirSync(parent);
    git(parent, 'init', '-q', '-b', 'main');
    git(parent, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', source, 'shop');
    git(parent, 'commit', '-q', '-m', 'super');
    // The base of the submodule is its own branch.
    git(join(parent, 'shop'), 'switch', '-q', 'main');
    return join(parent, 'shop');
  }
  return source;
}
/** Step 2 of `go`, run by the agent of a local build or in the worktree of an interactive one. */
const START = `node "${S('start-branch.mjs')}" main ${BRANCH}`;
const LAYOUTS = ['main', 'linked', 'separate', 'submodule'];
const KEPT = /done, but the worktree is kept because it has changes that are not committed/;

for (const kind of LAYOUTS) {
  test(`Scenario: The end of the build looks at the worktree it built in - ${kind}`, () => {
    const from = layout('end', kind);
    const kept = worktreePath(from, 1);
    const dirty = goLocal(from, [], { WORK: 'echo mine > work.txt' });
    assert.match(dirty.stdout, KEPT, dirty.stdout + dirty.stderr);
    assert.equal(readFileSync(join(kept, 'work.txt'), 'utf8'), 'mine\n');
    const again = goLocal(from, [], {});
    assert.equal(again.status, 2, again.stdout + again.stderr);
    assert.match(again.stdout, /commit or move that work/, 'the work is looked for in that same folder');
    assert.equal(readFileSync(join(kept, 'work.txt'), 'utf8'), 'mine\n');
    git(from, 'worktree', 'remove', '--force', kept);
    const done = goLocal(from, [], {});
    assert.match(done.stdout, /done; the worktree was removed/, done.stdout + done.stderr);
    assert.equal(existsSync(kept), false, 'what the setup left is not work');
  });

  test(`Scenario: The end of the build looks at the worktree it built in - a cut run saves its work and a resume enters it, ${kind}`, () => {
    const from = layout('cut', kind);
    const kept = worktreePath(from, 1);
    const cut = goLocal(from, [], { WORK: `${START} && echo mine > work.txt`, CUT: '1' });
    assert.equal(cut.status, 1, cut.stdout + cut.stderr);
    assert.equal(git(from, 'show', `${BRANCH}:work.txt`), 'mine', cut.stdout);
    assert.equal(succeeds(from, 'cat-file', '-e', `${BRANCH}:made.txt`), false, 'what the setup left is not committed');
    writeFileSync(join(kept, 'more.txt'), 'more\n');
    const resumed = goLocal(from, ['--resume'], {});
    assert.equal(resumed.status, 0, resumed.stdout + resumed.stderr);
    assert.equal(git(from, 'show', `${BRANCH}:more.txt`), 'more', resumed.stdout);
  });

  // An interactive `go` makes no worktree of its own from a linked one.
  if (kind !== 'linked') test(`Scenario: The end of the build looks at the worktree it built in - go takes no work for leftovers, ${kind}`, () => {
    const from = layout('interactive', kind);
    const kept = worktreePath(from, 1);
    assert.equal(run(from, 'node', [S('tracker.mjs'), 'state-set', '1', '--add', 'relevo:ready']).status, 0);
    assert.equal(createIn(from).status, 0);
    const head = git(kept, 'rev-parse', 'HEAD');
    writeFileSync(join(kept, 'work.txt'), 'mine\n');
    git(from, 'commit', '-q', '--allow-empty', '-m', 'newer base');
    assert.equal(run(kept, 'node', [S('progress.mjs'), 'class', 'limit']).status, 0);
    const again = createIn(from);
    assert.equal(again.status, 0, again.stderr);
    assert.equal(JSON.parse(again.stdout).stranded, true, again.stderr);
    assert.equal(git(kept, 'rev-parse', 'HEAD'), head, 'a worktree with work is not moved');
    assert.equal(findStranded({ issue: 1, cwd: from, configPath: join(from, 'relevo.yml') })?.worktree, kept);
  });
}

test('Scenario: Changes under a folder that a rescue leaves out - a tracked file of node_modules, and a staged change, keep the worktree', () => {
  const work = {
    modules: 'echo edited > node_modules/dep.js',
    // The index holds another content than the file, which is as the setup left it.
    staged: 'echo mine > made.txt && git add made.txt && echo made > made.txt',
    hidden: 'mkdir .relevo-design && echo mine > .relevo-design/page.html',
  };
  for (const [name, command] of Object.entries(work)) {
    const from = layout(name, 'main');
    const r = goLocal(from, [], { WORK: command });
    assert.match(r.stdout, KEPT, `${name}: ${r.stdout}${r.stderr}`);
    assert.ok(existsSync(worktreePath(from, 1)), name);
  }
});

test('Scenario: The worktree cannot be read at the end - it is kept', () => {
  const from = layout('unreadable', 'main');
  const r = goLocal(from, [], { WORK: 'echo junk > "$(git rev-parse --absolute-git-dir)/index"' });
  assert.match(r.stdout, /done, but the worktree is kept because git could not read it/, r.stdout + r.stderr);
  assert.ok(existsSync(join(worktreePath(from, 1), 'made.txt')));
});

test('Scenario: Only a link comes with the branch - it is no reason to stop, and the file of the setup is set aside', () => {
  const cases = {
    'new-link': { setup: 'mkdir -p conf && echo made > conf/made.txt', work: 'echo mine > conf/made.txt && ln -s relevo.yml alias', path: 'conf/made.txt', content: (kept) => readFileSync(join(kept, 'conf/made.txt'), 'utf8'), expected: 'mine\n' },
    'setup-link': { setup: 'ln -sfn relevo.yml settings.cfg', work: 'ln -sfn .gitignore settings.cfg', path: 'settings.cfg', content: (kept) => readlinkSync(join(kept, 'settings.cfg')), expected: '.gitignore' },
  };
  for (const [name, { setup, work, path, content, expected }] of Object.entries(cases)) {
    for (const mode of ['go', 'local']) {
      const from = layout(`${name}-${mode}`, 'main', setup);
      const kept = worktreePath(from, 1);
      const cut = goLocal(from, [], { WORK: `${START} && ${work}`, CUT: '1' });
      assert.equal(cut.status, 1, cut.stdout + cut.stderr);
      assert.ok(succeeds(from, 'cat-file', '-e', `${BRANCH}:${path}`), cut.stdout);
      let said;
      if (mode === 'go') {
        const created = createIn(from);
        assert.equal(created.status, 0, created.stderr);
        const started = run(kept, 'sh', ['-c', START]);
        said = started.stdout + started.stderr;
        assert.equal(started.status, 0, said);
      } else {
        for (const flags of [[], ['--resume']]) {
          const r = goLocal(from, flags, { WORK: START });
          said = r.stdout + r.stderr;
          assert.equal(r.status, 0, `${name} ${flags}: ${said}`);
        }
      }
      assert.equal(git(kept, 'symbolic-ref', '--short', 'HEAD'), BRANCH, said);
      assert.equal(content(kept), expected, `${name} ${mode}`);
    }
  }
});

test('Scenario: The preparation fails after writing a file the branch tracks - the worktree goes back, and the file returns when it cannot', () => {
  for (const mode of ['go', 'local']) {
    const from = layout(`goes-back-${mode}`, 'main', 'echo made > made.txt && test ! -e broken.local');
    const kept = worktreePath(from, 1);
    const cut = goLocal(from, [], { WORK: `${START} && echo mine > made.txt`, CUT: '1' });
    assert.equal(cut.status, 1, cut.stdout + cut.stderr);
    git(from, 'commit', '-q', '--allow-empty', '-m', 'newer base');
    writeFileSync(join(kept, 'broken.local'), '');
    const enter = () => (mode === 'go' ? createIn(from) : goLocal(from, [], {}));
    const failed = enter();
    const said = failed.stdout + failed.stderr;
    assert.equal(failed.status, mode === 'go' ? EXIT.setup : 1, said);
    assert.equal(git(kept, 'symbolic-ref', '--short', 'HEAD'), BRANCH, said);
    assert.equal(readFileSync(join(kept, 'made.txt'), 'utf8'), 'mine\n');
    assert.equal(git(kept, 'status', '--porcelain'), '');
    assert.match(said, /moved aside and not deleted: made\.txt/);
    rmSync(join(kept, 'broken.local'));
    const done = enter();
    assert.equal(done.status, 0, done.stdout + done.stderr);
  }

  // A restricted file is never moved, so this switch is refused: what was set aside is back where it was.
  const from = layout('cannot-go-back', 'main', 'echo made > made.txt && echo K=2 > .env && test ! -e broken.local');
  const kept = worktreePath(from, 1);
  git(from, 'worktree', 'add', '-q', '-b', BRANCH, kept, 'main');
  writeFileSync(join(kept, 'made.txt'), 'mine\n');
  writeFileSync(join(kept, '.env'), 'K=1\n');
  git(kept, 'add', '.');
  git(kept, 'commit', '-q', '-m', 'wip: checkpoint 1/1 (#1)');
  mkdirSync(stateDir(from, 1), { recursive: true });
  writeBuildStart(stateDir(from, 1), { issue: 1 });
  writeFileSync(join(stateDir(from, 1), 'class'), 'limit');
  label(from);
  git(from, 'commit', '-q', '--allow-empty', '-m', 'newer base');
  writeFileSync(join(kept, 'broken.local'), '');
  const failed = createIn(from);
  assert.equal(failed.status, EXIT.setup, failed.stderr);
  assert.match(failed.stderr, /was left as it is/);
  assert.equal(readFileSync(join(kept, 'made.txt'), 'utf8'), 'made\n');
  assert.equal(readFileSync(join(kept, '.env'), 'utf8'), 'K=2\n');
});

for (const kind of ['separate', 'submodule']) {
  test(`Scenario: The end of the build looks at the worktree it built in - its stranded work is planned and adopted, ${kind}`, () => {
    const from = layout('adopt', kind);
    const kept = worktreePath(from, 1);
    const node = (cwd, script, ...args) => run(cwd, 'node', [S(script), ...args]);
    assert.equal(node(from, 'tracker.mjs', 'state-set', '1', '--add', 'relevo:ready').status, 0);
    assert.equal(createIn(from).status, 0);
    git(kept, 'switch', '-q', '-c', BRANCH);
    writeFileSync(join(kept, 'work.txt'), 'mine\n');
    assert.equal(node(from, 'tracker.mjs', 'state-set', '1', '--add', 'relevo:build-failed', '--remove', 'relevo:ready').status, 0);
    const claim = node(kept, 'go-plan.mjs', '--place', 'local', '--only', '1', '--resume', '--claim');
    assert.equal(claim.status, 0, claim.stderr);
    const started = JSON.parse(claim.stdout).decisions[0];
    assert.deepEqual(started.stranded, { worktree: kept, files: 1 }, claim.stdout);
    const decision = Buffer.from(JSON.stringify({ issue: 1, branch: started.branch, base: 'main', change_id: started.change_id, path: '.', allow_paths: [], issue_hash: started.issue_hash })).toString('base64');
    assert.equal(node(from, 'adopt-stranded.mjs', '--decision', decision).status, 2, 'only from the worktree of the issue');
    const adopted = node(kept, 'adopt-stranded.mjs', '--decision', decision);
    assert.equal(adopted.status, 0, adopted.stderr + adopted.stdout);
    assert.equal(git(from, 'show', `${started.branch}:work.txt`), 'mine');
  });
}

for (const kind of LAYOUTS) {
  test(`Scenario: A file that only the person's configuration restricts - start-branch neither moves nor opens it, ${kind}`, () => {
    const from = layout('own-list', kind, 'echo secret > vault.txt');
    // The base is `main`, which the linked worktree `go` runs in does not hold.
    tracked(kind === 'linked' ? join(dirname(from), 'shop') : from, { 'lock.txt': 'base\n' });
    const home = git(from, 'branch', '--show-current');
    git(from, 'switch', '-q', '-c', BRANCH, 'main');
    tracked(from, { 'lock.txt': 'branch\n', 'vault.local': 'branch\n' });
    git(from, 'switch', '-q', home);
    appendFileSync(join(from, 'relevo.yml'), 'restricted_paths: [vault.txt, vault.local]\n');
    const kept = worktreePath(from, 1);
    git(from, 'worktree', 'add', '-q', '--detach', kept, 'main');
    put(kept, { 'vault.local': 'mine\n' });
    const refused = startBranch(kept);
    assert.equal(refused.status, 1, refused.stdout);
    assert.match(refused.stderr, /vault\.local is a restricted file in the way/);
    assert.equal(readFileSync(join(kept, 'vault.local'), 'utf8'), 'mine\n');
    // A lock file that the install rewrote and the branch changes: it is restored, and what is set up again is recorded.
    rmSync(join(kept, 'vault.local'));
    put(kept, { 'lock.txt': 'installed\n' });
    assert.equal(recordTreeBaseline({ worktree: kept, dir: stateDir(from, 1) }), 1);
    const done = startBranch(kept);
    assert.equal(done.status, 0, done.stdout + done.stderr);
    assert.equal(readFileSync(join(kept, 'vault.txt'), 'utf8'), 'secret\n');
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(stateDir(from, 1), 'tree-baseline.json'), 'utf8'))), []);
  });
}

test('Scenario: A restricted file is not set aside - going back after a failed preparation reads the list of the worktree', () => {
  const from = layout('back-restricted', 'main', 'echo made > made.txt && echo K=2 > vault.local && test ! -e broken.local');
  const person = readFileSync(join(from, 'relevo.yml'), 'utf8');
  writeFileSync(join(from, 'relevo.yml'), `${person}restricted_paths: [vault.local]\n`);
  git(from, 'commit', '-q', '-am', 'restrict');
  writeFileSync(join(from, 'relevo.yml'), person);
  const kept = worktreePath(from, 1);
  git(from, 'worktree', 'add', '-q', '-b', BRANCH, kept, 'main');
  tracked(kept, { 'vault.local': 'K=1\n' });
  mkdirSync(stateDir(from, 1), { recursive: true });
  writeBuildStart(stateDir(from, 1), { issue: 1 });
  writeFileSync(join(stateDir(from, 1), 'class'), 'limit');
  label(from);
  git(from, 'commit', '-q', '--allow-empty', '-m', 'newer base', '--only');
  writeFileSync(join(kept, 'broken.local'), '');
  const failed = createIn(from);
  assert.equal(failed.status, EXIT.setup, failed.stderr);
  assert.match(failed.stderr, /was left as it is[\s\S]*vault\.local is a restricted file/);
  assert.equal(readFileSync(join(kept, 'vault.local'), 'utf8'), 'K=2\n');
  assert.deepEqual(backupsOf(from), []);
});

test('Scenario: A copied folder - the stranded work is not adopted through it', () => {
  const { root, kept } = endedRun('adopt-copied');
  git(kept, 'switch', '-q', '-c', BRANCH);
  const copy = worktreePath(root, 2);
  cpSync(kept, copy, { recursive: true });
  writeFileSync(join(copy, 'src.txt'), 'x\n');
  const before = git(kept, 'rev-parse', 'HEAD');
  const decision = Buffer.from(JSON.stringify({ issue: 2, branch: BRANCH.replace('1-', '2-'), base: 'main', change_id: '2-counter', path: '.', allow_paths: [] })).toString('base64');
  git(copy, 'switch', '-q', '-c', 'feature/2-counter');
  const r = run(copy, 'node', [S('adopt-stranded.mjs'), '--decision', decision]);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /is not the kept worktree of #2/);
  assert.equal(git(kept, 'rev-parse', 'HEAD'), before);
});

// --- may a worktree be read, moved or removed ---

/** The kept worktree of issue 1 of a files project, its run ended. `setup` writes on each preparation. */
function endedRun(name, setup = null) {
  const root = repository(name, { files: true });
  if (setup) {
    appendFileSync(join(root, 'relevo.yml'), `worktree:\n  setup: "${setup}"\n`);
    git(root, 'commit', '-q', '-a', '-m', 'setup');
  }
  label(root);
  assert.equal(createIn(root).status, 0);
  const kept = worktreePath(root, 1);
  endRun(kept);
  return { root, kept };
}
const removeIn = (root) => run(root, 'node', [S('go-worktree.mjs'), 'remove', '1']);

test('Scenario: A kept folder that is no longer a worktree of the repository - nothing is read, moved or removed through it', () => {
  // The folder of the worktrees is inside a repository of its own, as a home folder kept in git is.
  const outer = join(scratch, 'enclosing');
  mkdirSync(join(outer, 'repos'), { recursive: true });
  git(outer, 'init', '-q', '-b', 'mywork');
  writeFileSync(join(outer, 'mine.txt'), 'mine\n');
  writeFileSync(join(outer, '.gitignore'), 'repos/shop/\nrepos/.relevo-worktrees/\n');
  git(outer, 'add', '.');
  git(outer, 'commit', '-q', '-m', 'mine');
  git(outer, 'branch', 'main');
  const { root, kept } = endedRun('enclosing/repos/shop');
  rmSync(join(kept, '.git'));
  writeFileSync(join(kept, 'work.txt'), 'work\n');
  const state = () => [git(outer, 'symbolic-ref', 'HEAD'), git(outer, 'status', '--porcelain'), git(outer, 'for-each-ref')];
  const before = state();
  const answers = [createIn(root), removeIn(root), goLocal(root, []), goLocal(root, ['--resume']), goLocal(root, ['--retry'])];
  assert.deepEqual(answers.map((r) => r.status), [3, 3, 2, 2, 2]);
  for (const r of answers) assert.match(r.stdout + r.stderr, /is not a worktree of this repository/);
  assert.equal(stranded(root)?.foreign, true, 'it counts as found, so that it is not passed over in silence');
  assert.throws(() => toBase({ config, git: (args, cwd) => git(cwd, ...args), repoRoot: root, worktree: kept, issue: 1 }), /is not a worktree/);
  const rescued = run(kept, 'node', [S('rescue-local.mjs'), '1', '--config', join(root, 'relevo.yml')]);
  assert.match(rescued.stdout, /is not the worktree of #1: nothing was committed/);
  assert.deepEqual(state(), before);
  assert.ok(existsSync(join(kept, 'work.txt')) && existsSync(join(outer, 'mine.txt')));
});

test('Scenario: Clean end and failure - go-worktree remove keeps work, a commit on no branch, a review and a re-entered worktree', () => {
  const root = repository('removal', { files: true });
  label(root);
  const kept = worktreePath(root, 1);
  const make = () => assert.equal(createIn(root).status, 0);
  const stays = (why) => {
    const r = removeIn(root);
    assert.equal(r.status, EXIT.exists, r.stderr);
    assert.match(r.stderr, why);
    assert.ok(existsSync(kept));
  };
  make();
  writeFileSync(join(kept, 'work.txt'), 'work\n');
  stays(/changes that are not committed/);
  rmSync(join(kept, 'work.txt'));
  writeMarker({ repoRoot: root, issue: 1, branch: BRANCH, worktree: kept });
  stays(/review or fix made it/);
  writeFileSync(join(dirname(kept), '.created', 'removal-1.json'), 'unreadable');
  stays(/review or fix made it/);
  rmSync(join(dirname(kept), '.created', 'removal-1.json'));
  commit(kept, 'on no branch');
  stays(/commits that no branch holds/);
  // The message of a refusal never drops that commit.
  const refused = createIn(root);
  assert.equal(refused.status, EXIT.exists, refused.stderr);
  assert.doesNotMatch(refused.stderr, /--force/);
  assert.match(refused.stderr, /branch <name>/);
  endRun(kept);
  const moved = createIn(root);
  assert.equal(moved.status, EXIT.failed, moved.stderr);
  assert.doesNotMatch(moved.stderr, /--force|worktree remove/);
  git(kept, 'branch', 'kept-work');
  endRun(kept);
  make();
  writeFileSync(join(kept, 'settings.local'), 'mine\n');
  stays(/a run entered it again/);
  assert.ok(existsSync(join(kept, 'settings.local')));
  git(root, 'worktree', 'remove', '--force', kept);
  make();
  assert.equal(removeIn(root).status, 0);
  assert.equal(existsSync(kept), false, 'a new worktree with nothing in it goes');
});

test('Scenario: Clean end and failure - go-local keeps the commits that no branch holds', () => {
  const root = repository('orphans', { files: true });
  label(root, 'relevo:ready');
  const r = goLocal(root, [], { WORK: 'git commit -q --allow-empty -m lost' });
  assert.match(r.stdout, /kept because it holds commits that no branch holds/, r.stdout + r.stderr);
  assert.ok(existsSync(worktreePath(root, 1)));
});

test('Scenario: A refusal keeps the work it protects - an edit that stops the move is not offered to --force', () => {
  const root = repository('protects', { files: true });
  mkdirSync(join(root, 'node_modules'));
  writeFileSync(join(root, 'node_modules', 'dep.js'), 'a\n');
  git(root, 'add', '-f', 'node_modules');
  git(root, 'commit', '-q', '-m', 'dep');
  label(root);
  assert.equal(createIn(root).status, 0);
  const kept = worktreePath(root, 1);
  appendFileSync(join(kept, 'node_modules', 'dep.js'), 'mine\n');
  endRun(kept);
  writeFileSync(join(root, 'node_modules', 'dep.js'), 'b\n');
  git(root, 'commit', '-q', '-a', '-m', 'base moves');
  const r = createIn(root);
  assert.equal(r.status, EXIT.failed, r.stderr);
  assert.doesNotMatch(r.stderr, /--force/);
  assert.equal(readFileSync(join(kept, 'node_modules', 'dep.js'), 'utf8'), 'a\nmine\n');
});

test('Scenario: The base now tracks a file the preparation had written - it is set aside and the worktree moves, or the file returns', () => {
  for (const mode of ['go', 'go-local']) {
    const { root, kept } = endedRun(`base-tracks-${mode}`, 'echo made > made.txt');
    // The record of the first preparation, which the second start of `go` reads.
    writeFileSync(join(root, 'made.txt'), 'tracked\n');
    writeFileSync(join(root, 'blocker.local'), 'base\n');
    git(root, 'add', '-f', 'made.txt', 'blocker.local');
    git(root, 'commit', '-q', '-m', 'tracks');
    const enter = () => (mode === 'go' ? createIn(root) : goLocal(root, []));
    writeFileSync(join(kept, 'blocker.local'), 'mine\n');
    const refused = enter();
    assert.notEqual(refused.status, 0, refused.stdout);
    assert.match(refused.stdout + refused.stderr, /blocker\.local/);
    assert.equal(readFileSync(join(kept, 'made.txt'), 'utf8'), 'made\n', 'the file that was set aside is back');
    rmSync(join(kept, 'blocker.local'));
    endRun(kept);
    const again = enter();
    assert.equal(again.status, 0, again.stdout + again.stderr);
    assert.match(again.stdout + again.stderr, /moved aside and not deleted: made\.txt/);
    assert.equal(git(kept, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'main'));
    const backups = join(root, '.git', 'relevo', 'set-aside');
    assert.ok(readdirSync(backups).some((folder) => existsSync(join(backups, folder, 'made.txt'))));
  }
});

test('Scenario: The preparation writes under a folder that a rescue leaves out - it is recorded, and a clean end removes the worktree', () => {
  const from = layout('prepared-modules', 'main', 'echo patched >> node_modules/dep.js && mkdir -p .relevo-design && echo x > .relevo-design/x');
  assert.equal(run(from, 'node', [S('tracker.mjs'), 'state-set', '1', '--add', 'relevo:ready']).status, 0);
  assert.equal(createIn(from).status, 0);
  const kept = worktreePath(from, 1);
  assert.equal(clean(kept), 0, 'the preflight passes');
  assert.equal(run(kept, 'node', [S('tree-baseline.mjs'), 'list']).stdout, 'node_modules/dep.js\n.relevo-design/x\n');
  assert.equal(removeIn(from).status, 0);
  const local = goLocal(from, []);
  assert.match(local.stdout, /done; the worktree was removed/, local.stdout + local.stderr);
});

test('Scenario: A file that only the person\'s configuration restricts - it is not opened to record it', () => {
  const root = repository('own-restriction', { files: true });
  appendFileSync(join(root, 'relevo.yml'), 'worktree:\n  setup: "echo secret > vault.txt && echo made > made.txt"\n');
  git(root, 'commit', '-q', '-a', '-m', 'setup');
  appendFileSync(join(root, 'relevo.yml'), 'restricted_paths: [vault.txt]\n');
  label(root);
  const recorded = () => Object.keys(JSON.parse(readFileSync(join(stateDir(root, 1), 'tree-baseline.json'), 'utf8')));
  assert.equal(createIn(root).status, 0);
  assert.deepEqual(recorded(), ['made.txt']);
  git(root, 'worktree', 'remove', '--force', worktreePath(root, 1));
  assert.equal(goLocal(root, []).status, 0);
  assert.deepEqual(recorded(), ['made.txt']);
});

test('Scenario: A file renamed and marked to be added - a cut run saves its work and a resume accepts it', () => {
  const renames = {
    'gate': `mv longoldname.txt new.txt && node "${S('intent-to-add.mjs')}" new.txt longoldname.txt`,
    'plain': 'mv longoldname.txt new.txt && git add -N new.txt',
    'staged': 'git mv longoldname.txt new.txt',
  };
  for (const [name, rename] of Object.entries(renames)) {
    const from = layout(`rename-${name}`, 'main');
    writeFileSync(join(from, 'longoldname.txt'), `${'line\n'.repeat(30)}`);
    git(from, 'add', '.');
    git(from, 'commit', '-q', '-m', 'file');
    const cut = goLocal(from, [], { WORK: `${START} && ${rename}`, CUT: '1' });
    assert.equal(cut.status, 1, cut.stdout + cut.stderr);
    assert.equal(git(from, 'show', '--name-status', '--format=', BRANCH), 'R100\tlongoldname.txt\tnew.txt', `${name}: ${cut.stdout}`);
    const resumed = goLocal(from, ['--resume'], {});
    assert.equal(resumed.status, 0, `${name}: ${resumed.stdout}${resumed.stderr}`);
  }
});

test('Scenario: Work left by a build started in a linked worktree - the main checkout finds it and goes on in it', () => {
  const other = layout('from-main', 'linked');
  const main = join(dirname(other), 'shop');
  assert.equal(run(main, 'node', [S('tracker.mjs'), 'state-set', '1', '--add', 'relevo:ready']).status, 0);
  assert.match(goLocal(other, [], { WORK: `${START} && echo mine > work.txt` }).stdout, KEPT);
  assert.equal(run(main, 'node', [S('tracker.mjs'), 'state-set', '1', '--add', 'relevo:build-failed', '--remove', 'relevo:ready']).status, 0);
  const kept = worktreePath(other, 1);
  const kind = (from) => JSON.parse(run(from, 'node', [S('recovery.mjs'), '--issue', '1']).stdout).kind;
  assert.deepEqual([main, other, kept].map(kind), ['resume', 'resume', 'resume']);
  const made = createIn(main);
  assert.equal(made.status, 0, made.stderr);
  const answer = JSON.parse(made.stdout);
  assert.deepEqual([answer.worktree, answer.stranded], [kept, true]);
  const left = run(main, 'node', [S('go-worktree.mjs'), 'abandon', '1', '--run', answer.run]);
  assert.match(left.stderr, /recorded as ended/);
  assert.equal(removeIn(main).status, 0);
  assert.ok(existsSync(join(kept, 'work.txt')), 'remove takes only the worktree of this folder');
  assert.match(goLocal(main, []).stdout, /--resume/);
  const resumed = goLocal(main, ['--resume']);
  assert.equal(resumed.status, 0, resumed.stdout + resumed.stderr);
  assert.equal(git(main, 'show', `${BRANCH}:work.txt`), 'mine');
  assert.equal(existsSync(worktreePath(main, 1)), false, 'no second worktree');
});

// --- what the preparation records, submodules, copies, a linked worktree that is gone, progress and links ---

/** A layout whose issue 1 is ready. */
function ready(name, kind, setup) {
  const from = layout(name, kind, setup);
  assert.equal(run(from, 'node', [S('tracker.mjs'), 'state-set', '1', '--add', 'relevo:ready']).status, 0);
  return from;
}

test('Scenario: An edit that was there before the preparation - it is not recorded and not restored away, also when the preparation fails', () => {
  for (const mode of ['go', 'local']) {
    const from = ready(`held-${mode}`, 'main', 'echo made > made.txt && test ! -e broken.local');
    const kept = worktreePath(from, 1);
    const enter = () => {
      git(from, 'commit', '-q', '--allow-empty', '-m', 'newer base');
      return mode === 'go' ? createIn(from) : goLocal(from, [], { WORK: 'exit 1' });
    };
    assert.equal(createIn(from).status, 0);
    endRun(kept);
    const edited = () => readFileSync(join(kept, 'node_modules', 'dep.js'), 'utf8');
    writeFileSync(join(kept, 'node_modules', 'dep.js'), 'mine\n');
    writeFileSync(join(kept, 'broken.local'), '');
    const failed = enter();
    assert.match(failed.stdout + failed.stderr, /is kept, nothing in it was removed/);
    assert.equal(edited(), 'mine\n', `${mode}: a setup that fails`);
    rmSync(join(kept, 'broken.local'));
    for (const time of ['first', 'second']) {
      const done = enter();
      assert.equal(edited(), 'mine\n', `${mode}: ${time} setup that succeeds: ${done.stdout}${done.stderr}`);
      endRun(kept);
    }
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(stateDir(from, 1), 'tree-baseline.json'), 'utf8'))), ['made.txt'], mode);
  }
});

test('Scenario: A worktree with a submodule that was initialised - a clean end and remove keep it, also once it is deinitialised', () => {
  const lib = join(scratch, 'lib');
  mkdirSync(lib);
  git(lib, 'init', '-q', '-b', 'main');
  commit(lib, 'lib');
  const withSubmodule = (name) => {
    const from = ready(name, 'main', 'git -c protocol.file.allow=always submodule --quiet update --init');
    git(from, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', lib, 'lib');
    git(from, 'commit', '-q', '-m', 'submodule');
    return from;
  };
  const local = withSubmodule('submodule-local');
  const done = goLocal(local, [], { WORK: `${START} && git -C lib commit -q --allow-empty -m inner && git add lib && git commit -q -m "wip: checkpoint 1/1 (#1)"` });
  assert.match(done.stdout, /done, but the worktree is kept because it holds a submodule that was initialised/, done.stdout + done.stderr);
  const inner = git(local, 'rev-parse', `${BRANCH}:lib`);
  git(join(worktreePath(local, 1), 'lib'), 'cat-file', '-e', inner);

  const interactive = withSubmodule('submodule-go');
  const kept = worktreePath(interactive, 1);
  assert.equal(createIn(interactive).status, 0);
  for (const step of ['initialised', 'deinitialised']) {
    if (step === 'deinitialised') git(kept, 'submodule', '--quiet', 'deinit', '-f', 'lib');
    const r = removeIn(interactive);
    assert.equal(r.status, EXIT.exists, `${step}: ${r.stderr}`);
    assert.match(r.stderr, /holds a submodule that was initialised/);
    assert.ok(existsSync(kept), step);
  }
  const refused = createIn(interactive);
  assert.match(refused.stderr, /delete the folder.*git worktree prune/);
  assert.doesNotMatch(refused.stderr, /--force/);
  // git refuses the plain removal of a worktree with submodules, so the messages that name it say what to do then.
  assert.equal(succeeds(interactive, 'worktree', 'remove', kept), false);
  for (const message of [startOver(kept), leftAsItIs(kept, new Error('x'))]) assert.match(message, /delete the folder and run git worktree prune/);
  assert.doesNotMatch(startOver(join(scratch, 'nowhere')), /submodules/);
});

test('Scenario: A copied folder - it is not taken for a worktree, and the head of the one it was copied from stays', () => {
  const { root, kept } = endedRun('copied');
  git(kept, 'switch', '-q', '-c', BRANCH);
  git(root, 'commit', '-q', '--allow-empty', '-m', 'newer base');
  const copy = worktreePath(root, 2);
  cpSync(kept, copy, { recursive: true });
  cpSync(stateDir(root, 1), stateDir(root, 2), { recursive: true });
  writeFileSync(join(root, '.relevo', 'issues', '2.md'), '# Two\n');
  writeFileSync(join(root, '.git', 'relevo', 'issues', '2.json'), JSON.stringify({ labels: ['relevo:ready'], closed: false, hash: null }));
  for (const command of ['create', 'remove']) {
    const r = run(root, 'node', [S('go-worktree.mjs'), command, '2']);
    assert.equal(r.status, EXIT.exists, `${command}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /is not a worktree of this repository/);
  }
  assert.equal(git(kept, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
});

test('Scenario: The linked worktree it was made from is gone - the kept worktree is still one, and the real reason is told', () => {
  for (const [name, work, why] of [['clean', '', 'this run entered it again'], ['dirty', 'echo mine > work.txt', 'it has changes that are not committed']]) {
    const other = ready(`gone-${name}`, 'linked');
    const main = join(dirname(other), 'shop');
    const first = goLocal(other, [], { WORK: 'exit 1' });
    assert.notEqual(first.status, 0, first.stdout);
    git(main, 'worktree', 'remove', '--force', other);
    const again = goLocal(main, [], { WORK: work });
    assert.match(again.stdout, new RegExp(`done, but the worktree is kept because ${why}`), again.stdout + again.stderr);
  }
});

test('Scenario: The progress of a build that continues in another folder\'s worktree - status from the folder that started it shows it', () => {
  const other = ready('progress', 'linked');
  const main = join(dirname(other), 'shop');
  assert.notEqual(goLocal(other, [], { WORK: 'exit 1' }).status, 0);
  const seen = join(dirname(other), 'status.txt');
  const running = join(dirname(other), 'running.json');
  const lib = (name) => fileURLToPath(new URL(`../scripts/lib/${name}`, import.meta.url));
  const script = join(dirname(other), 'running.mjs');
  writeFileSync(script, `import { execFileSync } from 'node:child_process';
import { realState } from ${JSON.stringify(lib('build-state.mjs'))};
import { readLocalBuilds } from ${JSON.stringify(lib('status-local.mjs'))};
const git = (args) => execFileSync('git', args, { cwd: ${JSON.stringify(main)}, encoding: 'utf8' });
console.log(JSON.stringify(readLocalBuilds({ repoRoot: ${JSON.stringify(main)}, state: realState, git }).map((b) => b.issue)));
`);
  const done = goLocal(main, [], { WORK: `cd "${main}" && node "${S('go-local.mjs')}" status 1 > "${seen}" && node "${script}" > "${running}"` });
  assert.match(done.stdout, /building #1 again in the kept worktree .*other-1/, done.stdout + done.stderr);
  assert.match(readFileSync(seen, 'utf8'), /\[\d+ min\]/);
  assert.equal(readFileSync(running, 'utf8'), '[1]\n');
  const after = run(main, 'node', [S('go-local.mjs'), 'status', '1']);
  assert.match(after.stdout, /Ended/, after.stdout);
});

// --- the list a run was started with holds for every step of it ---

for (const [name, kind, madeBy] of [['run-list-linked', 'main', 'main'], ['run-list-separate', 'separate', 'linked']]) {
  test(`Scenario: The list of the folder that started the run - the worktree was made by the ${madeBy} folder, ${kind}`, () => {
    const main = layout(name, kind);
    git(main, 'switch', '-q', '-c', BRANCH);
    tracked(main, { 'vault.local': 'branch\n' });
    git(main, 'switch', '-q', 'main');
    const other = join(dirname(main), 'other');
    git(main, 'worktree', 'add', '-q', '-b', 'side', other, 'main');
    // Neither is the folder the run is started from.
    const [maker, starter] = madeBy === 'main' ? [main, other] : [other, main];
    const kept = worktreePath(maker, 1);
    git(maker, 'worktree', 'add', '-q', '--detach', kept, 'main');
    mkdirSync(stateDir(maker, 1), { recursive: true });
    writeBuildStart(stateDir(maker, 1), { issue: 1 });
    writeFileSync(join(stateDir(maker, 1), 'class'), 'limit');
    assert.equal(run(main, 'node', [S('tracker.mjs'), 'state-set', '1', '--add', 'relevo:ready']).status, 0);
    appendFileSync(join(starter, 'relevo.yml'), 'restricted_paths: [vault.txt, vault.local]\n');
    put(kept, { 'vault.local': 'mine\n' });
    const work = [
      'echo secret > vault.txt',
      `node "${S('tree-baseline.mjs')}" record`,
      `node "${S('commit-change.mjs')}" --message m -- vault.txt >&2`,
      START,
    ].join('; ');
    const r = goLocal(starter, [], { WORK: work });
    const said = r.stdout + r.stderr;
    assert.match(said, /vault\.local is a restricted file in the way/);
    assert.equal(readFileSync(join(kept, 'vault.local'), 'utf8'), 'mine\n', 'not moved');
    assert.match(said, /vault\.txt {2}restricted file in the diff/, 'not committed');
    assert.equal(succeeds(main, 'cat-file', '-e', `${BRANCH}:vault.txt`), false);
    assert.ok(!('vault.txt' in JSON.parse(readFileSync(join(stateDir(maker, 1), 'tree-baseline.json'), 'utf8'))), 'not opened');
  });
}

test('Scenario: The rescue reads the list of the worktree too - a cut run whose checkout does not restrict the file', () => {
  const from = layout('rescue-own', 'main');
  appendFileSync(join(from, 'relevo.yml'), 'restricted_paths: [vault.txt]\n');
  git(from, 'commit', '-q', '-a', '-m', 'restrict');
  // The checkout no longer says it; the base the worktree is made from does.
  writeFileSync(join(from, 'relevo.yml'), readFileSync(join(from, 'relevo.yml'), 'utf8').replace('restricted_paths: [vault.txt]\n', ''));
  const r = goLocal(from, [], { WORK: `${START} && echo secret > vault.txt && echo mine > work.txt`, CUT: '1' });
  const said = r.stdout + r.stderr;
  assert.equal(r.status, 1, said);
  assert.match(said, /restricted file vault\.txt/);
  assert.equal(git(from, 'log', '--all', '--format=%H', '--', 'vault.txt'), '', 'nothing holds it');
  const found = findStranded({ issue: 1, cwd: from, configPath: join(from, 'relevo.yml') });
  const assessed = assessKept({ issue: 1, config: loadConfig(readFileSync(join(from, 'relevo.yml'), 'utf8')).config, found, decision: null, configPath: join(from, 'relevo.yml') });
  assert.equal(assessed.state, 'refuse', JSON.stringify(assessed));
  assert.match(assessed.message, /restricted file vault\.txt/);
  // The commit itself refuses it too, also where no assessment runs before it.
  const decision = Buffer.from(JSON.stringify({ issue: 1, branch: BRANCH, base: 'main', change_id: '1-counter', path: '.', allow_paths: [], issue_hash: 'h' })).toString('base64');
  const adopted = run(found.worktree, 'node', [S('adopt-stranded.mjs'), '--decision', decision, '--config', join(from, 'relevo.yml')]);
  assert.match(adopted.stdout, /vault\.txt {2}restricted file in the diff/, adopted.stdout + adopted.stderr);
  assert.equal(git(from, 'log', '--all', '--format=%H', '--', 'vault.txt'), '');
});

test('Scenario: The list of the folder that started the run - a run that cannot record what only it restricts does not go on', () => {
  for (const mode of ['go', 'local']) {
    const from = layout(`unrecorded-${mode}`, 'main');
    mkdirSync(dirname(dirname(stateDir(from, 1))), { recursive: true });
    writeFileSync(dirname(stateDir(from, 1)), 'not a folder');
    const enter = () => (mode === 'go' ? createIn(from) : goLocal(from, [], { WORK: 'touch ran.local' }));
    appendFileSync(join(from, 'relevo.yml'), 'restricted_paths: [vault.txt]\n');
    const refused = enter();
    assert.equal(refused.status, 1, refused.stdout + refused.stderr);
    assert.match(refused.stdout + refused.stderr, /could not be recorded/);
    assert.equal(existsSync(worktreePath(from, 1)), false, 'nothing was built in it');
    // Nothing that only this run restricts: it goes on, as without a state folder before.
    git(from, 'commit', '-q', '-a', '-m', 'restrict');
    const done = enter();
    assert.equal(done.status, 0, done.stdout + done.stderr);
  }
});

test('Scenario: A later run keeps the earlier restrictions - a folder that does not restrict the file enters the worktree that left it', () => {
  const from = layout('earlier-list', 'main');
  const strict = join(dirname(from), 'strict');
  git(from, 'worktree', 'add', '-q', '-b', 'side', strict, 'main');
  appendFileSync(join(strict, 'relevo.yml'), 'restricted_paths: [vault.txt]\n');
  const kept = worktreePath(strict, 1);
  assert.equal(run(from, 'node', [S('tracker.mjs'), 'state-set', '1', '--add', 'relevo:ready']).status, 0);
  const cut = goLocal(strict, [], { WORK: `${START} && echo secret > vault.txt && echo mine > work.txt`, CUT: '1' });
  assert.equal(cut.status, 1, cut.stdout + cut.stderr);
  assert.equal(run(from, 'node', [S('tracker.mjs'), 'state-set', '1', '--add', 'relevo:build-failed', '--remove', 'relevo:building,relevo:local']).status, 0);
  const recorded = () => JSON.parse(readFileSync(join(stateDir(strict, 1), 'restricted.json'), 'utf8'));
  assert.ok(recorded().includes('vault.txt'));

  const made = createIn(from);
  assert.equal(made.status, 0, made.stderr);
  assert.deepEqual([JSON.parse(made.stdout).worktree, JSON.parse(made.stdout).stranded], [kept, true]);
  assert.ok(recorded().includes('vault.txt'), 'the claim and the new record keep it');
  const planned = run(kept, 'node', [S('go-plan.mjs'), '--place', 'local', '--only', '1', '--resume']);
  assert.match(planned.stdout + planned.stderr, /cannot be resumed: the stranded work includes the restricted file vault\.txt/);
  const issue = JSON.parse(run(from, 'node', [S('tracker.mjs'), 'issue-get', '1', '--fields', 'title,body']).stdout);
  const decision = Buffer.from(JSON.stringify({ issue: 1, branch: BRANCH, base: 'main', change_id: '1-counter', path: '.', allow_paths: [], issue_hash: issueHash(issue) })).toString('base64');
  const adopted = run(kept, 'node', [S('adopt-stranded.mjs'), '--decision', decision]);
  assert.match(adopted.stdout + adopted.stderr, /vault\.txt {2}restricted file in the diff/);
  assert.equal(git(from, 'log', '--all', '--format=%H', '--', 'vault.txt'), '', 'nothing holds it');
});

test('Scenario: The list of the folder that started the run - go-local records it before the preparation, which may be cut', () => {
  const from = layout('record-early', 'main', 'cp ../.state/shop-1/restricted.json seen.local');
  appendFileSync(join(from, 'relevo.yml'), 'restricted_paths: [vault.txt]\n');
  const r = goLocal(from, [], { WORK: 'exit 1' });
  const seen = join(worktreePath(from, 1), 'seen.local');
  assert.ok(existsSync(seen), r.stdout + r.stderr);
  assert.ok(JSON.parse(readFileSync(seen, 'utf8')).includes('vault.txt'));
});

test('Scenario: The record of the list cannot be read - a kept worktree is not built in, and is not left as a live run', () => {
  for (const mode of ['go', 'local']) {
    const from = ready(`damaged-${mode}`, 'main');
    const enter = () => (mode === 'go' ? createIn(from) : goLocal(from, [], { WORK: 'touch ran.local' }));
    assert.equal(createIn(from).status, 0);
    const kept = worktreePath(from, 1);
    endRun(kept);
    writeFileSync(join(stateDir(from, 1), 'restricted.json'), '["vault.t');
    rmSync(join(kept, 'ran.local'), { force: true });
    for (const time of ['first', 'second']) {
      const refused = enter();
      assert.notEqual(refused.status, 0, `${mode} ${time}: ${refused.stdout}`);
      assert.match(refused.stdout + refused.stderr, /restricted\.json/, `${mode} ${time}: ${refused.stdout}${refused.stderr}`);
      assert.doesNotMatch(refused.stdout + refused.stderr, /another run is building|TypeError|at file:/, `${mode} ${time}`);
    }
    const removed = removeIn(from);
    assert.equal(removed.status, EXIT.exists, `${mode}: ${removed.stdout}${removed.stderr}`);
    assert.match(removed.stderr, /restricted\.json cannot be read or are damaged/, mode);
    assert.equal(existsSync(join(kept, 'ran.local')), false, 'no agent ran');
    assert.equal(readFileSync(join(stateDir(from, 1), 'restricted.json'), 'utf8'), '["vault.t', 'not overwritten');
  }
});

// --- the place of the record, written in the data git keeps for the worktree ---

const LINK_DIR = process.platform === 'win32' ? 'junction' : 'dir';
/** Makes `path` a link to `target`, which takes what was at `path`. */
function linkAway(path, target) {
  mkdirSync(dirname(target), { recursive: true });
  renameSync(path, target);
  symlinkSync(target, path, LINK_DIR);
}
const placeFile = (worktree) => join(git(worktree, 'rev-parse', '--absolute-git-dir'), 'relevo-state');
const COMMIT = `node "${S('commit-change.mjs')}" --message m -- vault.txt`;
const commits = (from) => git(from, 'log', '--all', '--format=%H', '--', 'vault.txt');
const failedLabel = (from) => assert.equal(run(from, 'node', [S('tracker.mjs'), 'state-set', '1', '--add', 'relevo:build-failed', '--remove', 'relevo:ready,relevo:building,relevo:local']).status, 0);
/** A kept worktree on the branch, with a file that only the `relevo.yml` of the folder that made it restricts. */
function restrictedBuild(name, kind) {
  const from = ready(name, kind);
  appendFileSync(join(from, 'relevo.yml'), 'restricted_paths: [vault.txt]\n');
  const kept = worktreePath(from, 1);
  // In a linked worktree `create` makes none, so a local build makes it there.
  const made = kind === 'linked' ? goLocal(from, [], { WORK: 'echo x > work.txt' }) : createIn(from);
  assert.equal(made.status, 0, made.stderr);
  git(kept, 'switch', '-q', '-c', BRANCH);
  put(kept, { 'vault.txt': 'secret\n', 'work.txt': 'mine\n' });
  endRun(kept);
  rmSync(join(kept, 'ran.local'), { force: true });
  return { from, kept };
}

const LINKS = [
  ['all-renamed', (from, kept) => [dirname(kept), join(dirname(from), 'disk')]],
  ['all-inside', (from, kept) => [dirname(kept), join(from, 'in.local', '.relevo-worktrees')]],
  ['all-same-name', (from, kept) => [dirname(kept), join(dirname(from), 'disk', '.relevo-worktrees')]],
  ['one-renamed', (from, kept) => [kept, join(dirname(from), 'disk', 'elsewhere')]],
  ['one-inside', (from, kept) => [kept, join(from, 'in.local', '.relevo-worktrees', 'held')]],
  ['one-same-name', (from, kept) => [kept, join(dirname(from), 'disk', '.relevo-worktrees', basename(kept))]],
];

for (const [name, link] of LINKS) {
  for (const kind of LAYOUTS) {
    test(`Scenario: A worktree behind a link - ${name}, ${kind}: every step finds the list and nothing commits the restricted file`, () => {
      const { from, kept } = restrictedBuild(`place-${name}`, kind);
      const file = placeFile(kept);
      const written = readFileSync(file, 'utf8');
      assert.equal(written, stateDir(from, 1), 'as the starting folder names it');
      linkAway(...link(from, kept));
      const real = realpathSync(kept);
      git(from, 'worktree', 'repair', real);

      // A session opened inside.
      const inside = createIn(real);
      assert.equal(inside.status, EXIT.linked, inside.stderr);
      const agent = run(real, 'sh', ['-c', COMMIT]);
      assert.match(agent.stdout + agent.stderr, /vault\.txt {2}restricted file in the diff/);
      const rescued = run(real, 'node', [S('rescue-local.mjs'), '1', '--config', join(from, 'relevo.yml')]);
      assert.match(JSON.parse(rescued.stdout).detail, /restricted file vault\.txt/, rescued.stdout);
      const decision = Buffer.from(JSON.stringify({ issue: 1, branch: BRANCH, base: 'main', change_id: '1-counter', path: '.', allow_paths: [], issue_hash: 'h' })).toString('base64');
      const adopted = run(real, 'node', [S('adopt-stranded.mjs'), '--decision', decision, '--config', join(real, 'relevo.yml')]);
      assert.match(adopted.stdout, /vault\.txt/, adopted.stdout + adopted.stderr);
      assert.equal(commits(from), '');

      // From every folder of the clone that can resume it.
      for (const folder of kind === 'linked' ? [from, join(dirname(from), 'shop')] : [from]) {
        failedLabel(folder);
        const resumed = goLocal(folder, ['--resume'], { WORK: 'echo x > ran.local' });
        assert.match(resumed.stdout + resumed.stderr, /restricted file vault\.txt/);
        assert.equal(commits(from), '');
      }
      rmSync(join(real, 'vault.txt'));
      const folder = kind === 'linked' ? join(dirname(from), 'shop') : from;
      failedLabel(folder);
      const built = goLocal(folder, ['--resume'], { WORK: `echo secret > vault.txt; ${COMMIT} >&2` });
      assert.match(built.stdout + built.stderr, /vault\.txt {2}restricted file in the diff/);
      assert.equal(commits(from), '');
      assert.equal(readFileSync(file, 'utf8'), written, 'what was written stays');
    });
  }
}

for (const [name, spoil] of [
  ['the folder is not there', (file) => rmSync(readFileSync(file, 'utf8'), { recursive: true })],
  ['the folder is a file', (file) => {
    const state = readFileSync(file, 'utf8');
    rmSync(state, { recursive: true });
    writeFileSync(state, '');
  }],
  ['what is written is no path', (file) => writeFileSync(file, '')],
  ['what is written cannot be read', (file) => {
    rmSync(file);
    mkdirSync(file);
  }],
]) {
  test(`Scenario: The written place is gone - ${name}: every step stops and names it`, () => {
    const { from, kept } = restrictedBuild(`gone-${name.replaceAll(' ', '-')}`, 'main');
    const file = placeFile(kept);
    const state = stateDir(from, 1);
    spoil(file);
    const tips = () => git(from, 'for-each-ref', '--format=%(refname) %(objectname)');
    const before = tips();
    const stopped = (r, status) => {
      const said = r.stdout + r.stderr;
      assert.equal(r.status, status, said);
      assert.ok(said.includes(`named in ${file} is not there or cannot be read`), said);
    };
    stopped(createIn(from), EXIT.failed);
    stopped(createIn(kept), 2);
    failedLabel(from);
    stopped(goLocal(from, ['--resume'], { WORK: 'echo x > ran.local' }), 2);
    stopped(run(kept, 'sh', ['-c', COMMIT]), 2);
    stopped(run(kept, 'node', [S('start-branch.mjs'), 'main', BRANCH]), 2);
    const rescued = run(kept, 'node', [S('rescue-local.mjs'), '1', '--config', join(from, 'relevo.yml')]);
    assert.equal(JSON.parse(rescued.stdout).state, 'not_pushed', rescued.stdout);
    run(kept, 'node', [S('progress.mjs'), 'class', 'limit']);
    if (name.startsWith('the folder')) assert.ok(!existsSync(state) || !lstatSync(state).isDirectory(), 'it is not made again, empty');
    assert.equal(removeIn(from).status, EXIT.exists);
    assert.equal(tips(), before);
    assert.ok(existsSync(join(kept, 'work.txt')) && !existsSync(join(kept, 'ran.local')));
  });
}

test('Scenario: A repository that holds its own state folder - the written place is used', () => {
  const { from, kept } = restrictedBuild('own-state', 'main');
  const target = join(dirname(from), 'disk', '.relevo-worktrees', 'shop-1');
  linkAway(kept, target);
  put(join(dirname(target), '.state', 'shop-1'), { 'restricted.json': '[]' });
  assert.equal(progressDir({ env: {}, cwd: realpathSync(kept) }), stateDir(from, 1));
  // As git writes it with `worktree.useRelativePaths`: from where the folder really is.
  writeFileSync(join(kept, '.git'), `gitdir: ${relative(realpathSync(kept), join(from, '.git', 'worktrees', 'shop-1'))}\n`);
  assert.equal(progressDir({ env: {}, cwd: kept }), stateDir(from, 1), 'through the link');
  put(realpathSync(kept), { 'nested/inner/keep.local': '' });
  git(join(kept, 'nested'), 'init', '-q');
  assert.equal(progressDir({ env: {}, cwd: join(realpathSync(kept), 'nested', 'inner') }), stateDir(from, 1), 'also below a nested repository');
});

/** A worktree kept by an earlier version: nothing says where its record is. */
function unplaced(from, kept) {
  rmSync(placeFile(kept));
  rmSync(join(stateDir(from, 1), 'worktree-owner'), { force: true });
}

for (const [mode, enter] of [
  ['go-worktree create', (from) => createIn(from)],
  ['go-local --resume', (from) => {
    failedLabel(from);
    return goLocal(from, ['--resume'], { WORK: 'echo x > ran.local' });
  }],
]) {
  test(`Scenario: A worktree behind a link - ${mode} writes the place of a kept worktree that has none`, () => {
    const { from, kept } = restrictedBuild(`entered-${mode.replaceAll(' ', '-')}`, 'main');
    unplaced(from, kept);
    const entered = enter(from);
    assert.equal(readFileSync(placeFile(kept), 'utf8'), stateDir(from, 1), entered.stdout + entered.stderr);
    linkAway(kept, join(dirname(from), 'disk', 'elsewhere'));
    const real = realpathSync(kept);
    git(from, 'worktree', 'repair', real);
    put(real, { 'vault.txt': 'secret\n' });
    const committed = run(real, 'sh', ['-c', COMMIT]);
    assert.match(committed.stdout + committed.stderr, /vault\.txt {2}restricted file in the diff/);
    assert.equal(commits(from), '');
  });
}

test('Scenario: A worktree behind a link - a session opened in a kept worktree records its list and its place', () => {
  const { from, kept } = restrictedBuild('opened-inside', 'main');
  unplaced(from, kept);
  appendFileSync(join(kept, 'relevo.yml'), 'restricted_paths: [own.txt]\n');
  const inside = createIn(kept);
  assert.equal(inside.status, EXIT.linked, inside.stderr);
  assert.equal(readFileSync(placeFile(kept), 'utf8'), stateDir(from, 1));
  assert.ok(JSON.parse(readFileSync(join(stateDir(from, 1), 'restricted.json'), 'utf8')).includes('own.txt'));
});

test('a place written for a quiet run that never ended does not make it look alive', () => {
  const { from, kept } = restrictedBuild('quiet-unplaced', 'main');
  unplaced(from, kept);
  const state = stateDir(from, 1);
  rmSync(join(state, 'ended.json'), { force: true });
  rmSync(join(state, 'class'), { force: true });
  const hourAgo = new Date(Date.now() - 60 * 60000);
  for (const name of readdirSync(state)) utimesSync(join(state, name), hourAgo, hourAgo);
  assert.equal(writePlace(kept, state), null);
  assert.equal(liveMinutes(state), null);
});

// What makes the write of the place fail for a script and every process it starts: half of the content is written, or none.
const failingPlace = join(scratch, 'failing-place.cjs');
writeFileSync(failingPlace, `const fs = require('node:fs');
const { writeFileSync, renameSync } = fs;
const full = () => Object.assign(new Error('no space left'), { code: 'ENOSPC' });
const place = (path) => /relevo-state(\\.\\d+\\.tmp)?$/.test(String(path));
fs.writeFileSync = (path, data, ...rest) => {
  if (!place(path)) return writeFileSync(path, data, ...rest);
  writeFileSync(path, '', ...rest);
  throw full();
};
fs.renameSync = (from, to) => {
  if (place(to)) throw full();
  return renameSync(from, to);
};
require('node:module').syncBuiltinESMExports();
`);

for (const [mode, enter] of [
  ['go-worktree create', ['go-worktree.mjs', 'create', '1']],
  ['go-local', ['go-local.mjs', '1']],
]) {
  test(`Scenario: The place cannot be written - ${mode} names that file and leaves no half-written place`, () => {
    const { from, kept } = restrictedBuild(`unwritable-${mode.replaceAll(' ', '-')}`, 'main');
    unplaced(from, kept);
    const file = placeFile(kept);
    failedLabel(from);
    const r = spawnSync('node', ['--require', failingPlace, S(enter[0]), ...enter.slice(1)], { cwd: from, env, encoding: 'utf8' });
    const said = r.stdout + r.stderr;
    assert.notEqual(r.status, 0, said);
    assert.ok(said.includes(`${file} could not be written (ENOSPC)`), said);
    assert.ok(!existsSync(file), 'no place at all');
    assert.deepEqual(readdirSync(dirname(file)).filter((name) => name.startsWith('relevo-state')), []);
    assert.ok(!existsSync(join(kept, 'ran.local')), 'no agent ran');
  });
}

// The agent of a local build, whose environment names the record folder, as `go-local` starts it.
for (const [name, between] of [
  ['as it is', ''],
  ['after a progress step', `node "${S('progress.mjs')}" phase development; `],
]) {
  test(`Scenario: The record folder disappears during a local build - ${name}: the commit stops and names it`, () => {
    const from = ready(`vanished-${name.replaceAll(' ', '-')}`, 'main');
    appendFileSync(join(from, 'relevo.yml'), 'restricted_paths: [vault.txt]\n');
    const WORK = `echo secret > vault.txt; rm -rf "$RELEVO_PROGRESS_DIR"; ${between}[ ! -e "$RELEVO_PROGRESS_DIR" ] && echo not-made-again >&2; ${COMMIT} >&2; echo "commit=$?" >&2; unset RELEVO_PROGRESS_DIR; ${COMMIT} >&2; true`;
    const r = goLocal(from, [], { WORK });
    const said = r.stdout + r.stderr;
    assert.match(said, /not-made-again/);
    assert.match(said, /commit=2\b/);
    assert.ok(said.includes('relevo-state is not there or cannot be read'), said);
    assert.equal(commits(from), '');
  });
}

test('Scenario: A record that belongs to another worktree - the project moved and cloned again at the old place', () => {
  const { from } = restrictedBuild('moved-and-cloned', 'main');
  const moved = join(dirname(dirname(from)), 'moved-and-cloned-away');
  renameSync(dirname(from), moved);
  const away = join(moved, basename(from));
  const awayKept = worktreePath(away, 1);
  git(away, 'worktree', 'repair', awayKept);
  cpSync(away, from, { recursive: true });
  rmSync(join(from, '.git', 'worktrees'), { recursive: true, force: true });
  git(from, 'checkout', '-q', '--', 'relevo.yml');
  assert.equal(createIn(from).status, EXIT.ok);
  const committed = run(awayKept, 'sh', ['-c', COMMIT]);
  assert.equal(committed.status, 2, committed.stdout + committed.stderr);
  assert.ok(committed.stderr.includes(`named in ${placeFile(awayKept)} is not there or cannot be read, or does not hold the record of this worktree`), committed.stderr);
  const entered = createIn(away);
  assert.equal(entered.status, EXIT.failed, entered.stdout + entered.stderr);
  assert.match(entered.stderr, /does not hold the record of this worktree/);
  assert.equal(commits(away), '');
});

test('Scenario: A record that belongs to another worktree - a worktree moved away, and the issue built again', () => {
  const { from, kept } = restrictedBuild('moved-worktree', 'main');
  const away = join(dirname(from), 'elsewhere');
  git(from, 'worktree', 'move', kept, away);
  git(away, 'switch', '-q', '--detach');
  git(from, 'checkout', '-q', '--', 'relevo.yml');
  git(from, 'branch', '-q', '-D', BRANCH);
  assert.equal(createIn(from).status, EXIT.ok);
  const committed = run(away, 'sh', ['-c', COMMIT]);
  assert.match(committed.stderr, /does not hold the record of this worktree/);
  assert.equal(commits(from), '');
});

test('Scenario: A worktree behind a link - a link that is removed after the build stops nothing', () => {
  const from = ready('link-removed', 'main');
  appendFileSync(join(from, 'relevo.yml'), 'restricted_paths: [vault.txt]\n');
  const kept = worktreePath(from, 1);
  const disk = join(dirname(from), 'disk');
  mkdirSync(dirname(kept), { recursive: true });
  linkAway(dirname(kept), disk);
  assert.equal(createIn(from).status, EXIT.ok);
  unlinkSync(dirname(kept));
  renameSync(disk, dirname(kept));
  git(from, 'worktree', 'repair', kept);
  put(kept, { 'vault.txt': 'secret\n' });
  const committed = run(kept, 'sh', ['-c', COMMIT]);
  assert.match(committed.stdout + committed.stderr, /vault\.txt {2}restricted file in the diff/);
});

for (const linked of [false, true]) {
  for (const [name, enter] of [
    ['create cut in the setup', createIn],
    ['go-local cut in the setup', (from) => goLocal(from, [])],
  ]) {
    test(`Scenario: A run cut during the install - ${name}${linked ? ', behind a link,' : ''} leaves the place and the list`, () => {
      const from = ready(`cut-${name.replaceAll(' ', '-')}-${linked}`, 'main', 'kill -9 $PPID');
      appendFileSync(join(from, 'relevo.yml'), 'restricted_paths: [vault.txt]\n');
      const kept = worktreePath(from, 1);
      if (linked) {
        mkdirSync(dirname(kept), { recursive: true });
        linkAway(dirname(kept), join(dirname(from), 'disk'));
      }
      const cut = enter(from);
      assert.equal(cut.signal, 'SIGKILL', cut.stdout + cut.stderr);
      const real = realpathSync(kept);
      assert.equal(readFileSync(placeFile(real), 'utf8'), stateDir(from, 1));
      put(real, { 'vault.txt': 'secret\n' });
      const committed = run(real, 'sh', ['-c', COMMIT]);
      assert.match(committed.stdout + committed.stderr, /vault\.txt {2}restricted file in the diff/);
      assert.equal(commits(from), '');
    });
  }
}

// `post-checkout` runs inside `git worktree add`: it kills the script that waits for it, before the place is written.
test('Scenario: A run cut during git worktree add - go-local has recorded the list', () => {
  const from = ready('cut-add-go-local', 'main');
  writeFileSync(join(from, '.git', 'hooks', 'post-checkout'), '#!/bin/sh\nkill -9 $(ps -o ppid= -p $PPID)\n', { mode: 0o755 });
  appendFileSync(join(from, 'relevo.yml'), 'restricted_paths: [vault.txt]\n');
  const cut = goLocal(from, []);
  assert.equal(cut.signal, 'SIGKILL', cut.stdout + cut.stderr);
  const kept = worktreePath(from, 1);
  put(kept, { 'vault.txt': 'secret\n' });
  const committed = run(kept, 'sh', ['-c', COMMIT]);
  assert.match(committed.stdout + committed.stderr, /vault\.txt {2}restricted file in the diff/);
  assert.equal(commits(from), '');
});

test('a new worktree is made over a damaged record of an earlier build, which is written again', () => {
  const from = ready('damaged-new', 'main');
  appendFileSync(join(from, 'relevo.yml'), 'restricted_paths: [vault.txt]\n');
  const record = join(stateDir(from, 1), 'restricted.json');
  put(stateDir(from, 1), { 'restricted.json': '{bad' });
  const made = createIn(from);
  assert.equal(made.status, EXIT.ok, made.stdout + made.stderr);
  assert.ok(JSON.parse(readFileSync(record, 'utf8')).includes('vault.txt'));
});

// Git ends `worktree add` with the error of the hook and leaves the worktree it made.
for (const linked of [false, true]) {
  for (const [name, enter] of [['create', createIn], ['go-local', (from) => goLocal(from, [])]]) {
    test(`Scenario: A checkout hook that fails - ${name}${linked ? ', behind a link' : ''}: the worktree left behind has its list and its place`, () => {
      const from = ready(`failed-hook-${name}-${linked}`, 'main');
      writeFileSync(join(from, '.git', 'hooks', 'post-checkout'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
      appendFileSync(join(from, 'relevo.yml'), 'restricted_paths: [vault.txt]\n');
      const kept = worktreePath(from, 1);
      if (linked) {
        mkdirSync(dirname(kept), { recursive: true });
        linkAway(dirname(kept), join(dirname(from), 'disk'));
      }
      const failed = enter(from);
      assert.equal(failed.status, 1, failed.stdout + failed.stderr);
      assert.match(failed.stdout + failed.stderr, /could not prepare the worktree/);
      const real = realpathSync(kept);
      assert.equal(readFileSync(placeFile(real), 'utf8'), stateDir(from, 1));
      assert.ok(JSON.parse(readFileSync(join(stateDir(from, 1), 'restricted.json'), 'utf8')).includes('vault.txt'));
      put(real, { 'vault.txt': 'secret\n' });
      const committed = run(real, 'sh', ['-c', COMMIT]);
      assert.match(committed.stdout + committed.stderr, /vault\.txt {2}restricted file in the diff/);
      assert.equal(commits(from), '');
    });
  }
}

// What fails, or cuts, a preparation while `broken` is there; `left` says whether its worktree stays.
const BROKEN_PREPARATIONS = [
  { cause: 'a setup that fails', left: false, setup: (broken) => `test ! -e '${broken}'` },
  { cause: 'a checkout hook that fails', left: true, hook: (broken) => `test ! -e '${broken}'` },
  { cause: 'a run cut during the setup', left: true, cut: true, setup: (broken) => `test ! -e '${broken}' || kill -9 $PPID` },
];
for (const [name, enter] of [['create', createIn], ['go-local', (from) => goLocal(from, [])]]) {
  for (const { cause, left, cut, setup, hook } of BROKEN_PREPARATIONS) {
    test(`Scenario: What a failed preparation left is not an abandoned build - ${name}, ${cause}`, () => {
      const id = `unbuilt-${name}-${cause.replaceAll(' ', '-')}`;
      const broken = join(scratch, `broken-${id}`);
      writeFileSync(broken, '');
      const from = ready(id, 'main', setup?.(broken));
      if (hook) writeFileSync(join(from, '.git', 'hooks', 'post-checkout'), `#!/bin/sh\n${hook(broken)}\n`, { mode: 0o755 });
      const failed = enter(from);
      if (cut) assert.equal(failed.signal, 'SIGKILL', failed.stdout + failed.stderr);
      else assert.equal(failed.status, name === 'create' && !hook ? EXIT.setup : EXIT.failed, failed.stdout + failed.stderr);
      const kept = worktreePath(from, 1);
      assert.equal(existsSync(kept), left);
      // It passes again: a run that took the build over would start an agent.
      rmSync(broken);
      // The issue is being built on another machine.
      assert.equal(run(from, 'node', [S('tracker.mjs'), 'state-set', '1', '--add', 'relevo:building,relevo:local', '--remove', 'relevo:ready,relevo:build-failed']).status, 0);
      const dir = stateDir(from, 1);
      mkdirSync(join(dir, 'claim.lock'), { recursive: true });
      writeFileSync(join(dir, 'build.json.1.tmp'), '{');
      const age = () => {
        const past = new Date(Date.now() - 60 * 60000);
        for (const file of readdirSync(dir)) utimesSync(join(dir, file), past, past);
      };
      age();
      const labels = labelsIn(from);
      for (const flags of [[], ['--resume'], ['--retry']]) {
        const r = goLocal(from, flags);
        assert.equal(r.status, 2, `${flags}: ${r.stdout}${r.stderr}`);
        assert.match(r.stdout, /no state on this machine/, `${flags}`);
        assert.equal(labelsIn(from), labels, `${flags}`);
        assert.equal(existsSync(kept), left, `${flags}`);
        assert.equal(existsSync(join(kept, 'ran.local')), false, `${flags}: no agent starts`);
      }
      // With the record of a build, the same folder is an abandoned one, with its worktree or without it.
      rmSync(join(dir, 'claim.lock'), { recursive: true });
      writeBuildStart(dir, { issue: 1, process: true });
      age();
      const r = goLocal(from, []);
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.match(r.stdout, left ? /building #1 again in the kept worktree/ : /building #1 in /);
      assert.doesNotMatch(labelsIn(from), /relevo:building/);
    });
  }
}
