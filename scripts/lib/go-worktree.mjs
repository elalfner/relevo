// The worktree of an interactive `go` in Claude Code. Implements "An interactive Claude Code run builds in its own
// worktree" of the execution-modes specification: the skill makes the worktree here, enters it with EnterWorktree, and
// asks for its removal here when the run ends cleanly.
//
// Processes go through an injected runner, so tests need no git or network:
//   capture(cmd, args, { cwd }) -> stdout (throws when the command fails)

import { baseRef, localRefs } from './base-ref.mjs';
import { stateDir, worktreePath } from './worktree-path.mjs';
import { clearMarker, readMarker } from './worktree-marker.mjs';
import { resolveLabelNames } from './labels.mjs';
import { staysPut } from './recovery.mjs';
import { restrictedList } from './restricted-paths.mjs';
import { loadBaseline, restoreLeftovers } from './tree-baseline.mjs';

/** How a `--retry` that a kept worktree stops starts over. */
export const startOver = (worktree) => ` To start over, save or discard what it holds, run git worktree remove "${worktree}", then --retry.`;

/** Exit codes of `go-worktree.mjs`. The skill reads `exists` and `linked` as answers, not failures. */
export const EXIT = { ok: 0, failed: 1, usage: 2, exists: 3, linked: 4, install: 5, setup: 6 };

const fail = (status, message) => ({ status, worktree: null, messages: [message] });
// git prints progress first, so the reason is the `fatal:` or `error:` line, or the last one.
function firstLine(err) {
  const lines = String(err.stderr ?? err.message).trim().split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /^(fatal|error):/.test(l)) ?? lines.at(-1) ?? 'git failed';
}

function context(issue, runner) {
  if (!/^\d+$/.test(String(issue))) return { early: fail(EXIT.usage, 'give the issue number: go-worktree.mjs create|remove|abandon <issue>') };
  try {
    const repoRoot = runner.capture('git', ['rev-parse', '--show-toplevel'], {}).trim();
    const [gitDir, commonDir] = runner
      .capture('git', ['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir'], { cwd: repoRoot })
      .trim()
      .split('\n');
    return { repoRoot, linked: gitDir !== commonDir };
  } catch {
    return { early: fail(EXIT.usage, 'not inside a git repository (or git is older than 2.31)') };
  }
}

// A files project builds from its own base branch and has no remote to fetch from.
const fetchBase = (config, git, cwd) => {
  if (!localRefs(config)) git(['fetch', 'origin', config.branches.base], cwd);
};
const gitOf = (runner) => (args, cwd) => runner.capture('git', args, { cwd });

const detach = (git, worktree, ref) => git(['switch', '--no-overwrite-ignore', '--detach', ref], worktree);
const headOf = (git, worktree) => String(git(['rev-parse', 'HEAD'], worktree)).trim();
const onARef = (git, worktree) => String(git(['for-each-ref', '--count=1', '--contains', 'HEAD', 'refs/heads', 'refs/remotes'], worktree)).trim() !== '';

// Until prepared, a moved worktree keeps its old commit in this ref, and in the other that what the install rewrote was restored.
const MOVED = 'refs/worktree/relevo-moved';
const RESTORED = 'refs/worktree/relevo-restored';

// What the install rewrote is not work of the person, and it would stop a switch.
const restoreInstalled = ({ config, git, repoRoot, worktree, issue }) =>
  restoreLeftovers((args) => git(args, worktree), loadBaseline(stateDir(repoRoot, issue)), restrictedList(config));

// Only for an issue a build can start or continue, and never a worktree `review` or `fix` made.
export function takeable({ repoRoot, issue, config, labelsOf = null }) {
  if (readMarker({ repoRoot, issue })) return false;
  if (!labelsOf) return true;
  const names = resolveLabelNames(config.labels);
  try {
    const labels = labelsOf().map((l) => l.name ?? l);
    return ['ready', 'queued', 'blocked', 'build-failed'].some((k) => labels.includes(names[k]));
  } catch {
    return false;
  }
}

// An ended run's clean worktree goes to the base. Ignored files stay; it throws rather than lose anything.
// Returns { since, reinstall, back } while it has to be prepared, else null.
export function toBase({ config, git, repoRoot, worktree, issue }) {
  fetchBase(config, git, repoRoot);
  if (!onARef(git, worktree)) throw new Error('it has commits that no branch holds: give them a branch first');
  const head = headOf(git, worktree);
  const branch = String(git(['branch', '--show-current'], worktree)).trim();
  const ref = baseRef(config, config.branches.base);
  let since = String(git(['for-each-ref', '--format=%(objectname)', MOVED], worktree)).trim();
  const moves = String(git(['rev-parse', ref], worktree)).trim() !== head;
  if (!since && moves) git(['update-ref', MOVED, (since = head)], worktree);
  if (moves && restoreInstalled({ config, git, repoRoot, worktree, issue }).length) git(['update-ref', RESTORED, head], worktree);
  detach(git, worktree, ref);
  if (!since) return null;
  const reinstall = String(git(['for-each-ref', '--format=%(objectname)', RESTORED], worktree)).trim() !== '';
  return { since, reinstall, back: branch ? [branch] : ['--detach', head] };
}

export function prepared(git, worktree) {
  for (const ref of [MOVED, RESTORED]) git(['update-ref', '-d', ref], worktree);
}

// An unprepared worktree goes back. Returns what to say.
export function goBack({ config, git, repoRoot, worktree, issue, back }) {
  try {
    restoreInstalled({ config, git, repoRoot, worktree, issue });
    git(['switch', '--no-overwrite-ignore', ...back], worktree);
    return `${worktree} is kept, nothing in it was removed: enter it again`;
  } catch (err) {
    return leftAsItIs(worktree, err);
  }
}

export const leftAsItIs = (worktree, err) => `${worktree} was left as it is: ${String(err.stderr || err.message).trim().slice(0, 300)}\nClear that, or remove it: git worktree remove --force "${worktree}"`;

/**
 * Make the worktree of an issue from `origin/<base>` (local `<base>` in a files project). `linked`: the session is already in a linked
 * worktree (build there). `exists`: the worktree of the issue is already there.
 * `prepareState(dir) -> boolean` empties and creates the state folder of the build; `state` is its path, or null.
 * `dependencies({ issue, worktree }) -> { status: 'none' | 'installed' | 'stop', messages }` installs what the platform of the issue needs
 * (install-deps.mjs); on `stop` the worktree is removed, because nothing was built in it, and the exit is `install`.
 * `setup({ worktree, mainPath }) -> { status: 'none' | 'ok' | 'stop', messages }` runs `worktree.setup`; `stop` likewise, exit `setup`.
 * `baseline({ worktree, dir })` records what the preparation left changed (tree-baseline.mjs); it never stops the build.
 * A `takeable` worktree of an ended run (`claim`) is entered again (`reused`): at the base, or as is when `stranded`.
 * `release` records the end again when the run stops; `reopen` forgets an earlier one.
 */
export function createWorktree({ issue, config, runner, exists = () => false, claim = () => false, labelsOf = null, recovery = () => null, stranded = () => false, release = () => {}, reopen = () => {}, prepareState = () => true, dependencies = () => ({ status: 'none', messages: [] }), setup = () => ({ status: 'none', messages: [] }), baseline = null }) {
  const ctx = context(issue, runner);
  if (ctx.early) return ctx.early;
  if (ctx.linked) {
    return fail(EXIT.linked, 'this session is already in a linked worktree: build here, no worktree is made');
  }
  const base = config.branches.base;
  const worktree = worktreePath(ctx.repoRoot, issue);
  const keepBaseline = (dir) => {
    try {
      baseline?.({ worktree, dir });
    } catch {
      // best effort
    }
  };
  if (exists(worktree)) {
    const state = stateDir(ctx.repoRoot, issue);
    const mine = takeable({ repoRoot: ctx.repoRoot, issue, config, labelsOf });
    const next = mine ? recovery() : null;
    if (staysPut(next?.kind)) return { status: EXIT.exists, worktree, messages: [`${worktree} is left as it is. ${next.line}${startOver(worktree)}`] };
    if (mine && claim({ state })) {
      const kept = stranded({ worktree });
      let moved = null;
      try {
        if (!kept) moved = toBase({ config, git: gitOf(runner), repoRoot: ctx.repoRoot, worktree, issue });
      } catch (err) {
        release(state);
        return { status: EXIT.failed, worktree, messages: [leftAsItIs(worktree, err)] };
      }
      let notes = [];
      if (moved) {
        // What the preparation writes is not work of the person.
        const stop = (status, messages) => {
          keepBaseline(state);
          const note = goBack({ config, git: gitOf(runner), repoRoot: ctx.repoRoot, worktree, issue, back: moved.back });
          release(state);
          return { status, worktree, messages: [...messages, note] };
        };
        const deps = dependencies({ issue, worktree, since: moved.since, reinstall: moved.reinstall });
        if (deps.status === 'stop') return stop(EXIT.install, deps.messages);
        const set = setup({ worktree, mainPath: ctx.repoRoot });
        if (set.status === 'stop') return stop(EXIT.setup, [...deps.messages, ...set.messages]);
        keepBaseline(state);
        prepared(gitOf(runner), worktree);
        notes = [...deps.messages, ...set.messages];
      }
      const why = kept ? 'the work in it is stranded work, and --resume adopts it' : 'its run has ended';
      return { status: EXIT.ok, worktree, base, state, reused: true, ...(kept ? { stranded: true } : {}), messages: [...notes, `using the kept worktree ${worktree}: ${why}`] };
    }
    return {
      status: EXIT.exists,
      worktree,
      messages: [`${worktree} already exists: another run is building #${issue}, or it is kept for review or fix, or a failed one left it. Finish it or remove it first (git worktree remove --force "${worktree}")`],
    };
  }
  // Before anything slow: no second run may take this worktree meanwhile.
  reopen(stateDir(ctx.repoRoot, issue));
  try {
    // A folder deleted by hand leaves a registration that fails `worktree add`.
    runner.capture('git', ['worktree', 'prune'], { cwd: ctx.repoRoot });
    fetchBase(config, gitOf(runner), ctx.repoRoot);
    runner.capture('git', ['worktree', 'add', '--detach', worktree, baseRef(config, base)], { cwd: ctx.repoRoot });
    clearMarker({ repoRoot: ctx.repoRoot, issue });
  } catch (err) {
    return fail(EXIT.failed, `could not prepare the worktree: ${firstLine(err)}`);
  }
  const deps = dependencies({ issue, worktree });
  if (deps.status === 'stop') {
    try {
      runner.capture('git', ['worktree', 'remove', '--force', worktree], { cwd: ctx.repoRoot });
    } catch (err) {
      return { status: EXIT.install, worktree, messages: [...deps.messages, `could not remove ${worktree}: ${firstLine(err)}; run git worktree remove --force "${worktree}"`] };
    }
    return { status: EXIT.install, worktree: null, messages: deps.messages };
  }
  // The optional setup command; a failure leaves nothing behind.
  const set = setup({ worktree, mainPath: ctx.repoRoot });
  if (set.status === 'stop') {
    try {
      runner.capture('git', ['worktree', 'remove', '--force', worktree], { cwd: ctx.repoRoot });
    } catch (err) {
      return { status: EXIT.setup, worktree, messages: [...set.messages, `could not remove ${worktree}: ${firstLine(err)}; run git worktree remove --force "${worktree}"`] };
    }
    return { status: EXIT.setup, worktree: null, messages: set.messages };
  }
  const state = stateDir(ctx.repoRoot, issue);
  const ready = prepareState(state) ? state : null;
  if (ready && deps.status === 'installed') keepBaseline(ready);
  return { status: EXIT.ok, worktree, base, state: ready, messages: [...deps.messages, ...set.messages] };
}

/**
 * For a session that could not enter the worktree `create` answered with: the run is recorded as ended (`release`), so that the
 * next `go` can enter it. Nothing is removed. Only `run`, the identifier `create` gave, marks it, and only while it is still the
 * one that holds the state folder (`holderOf`): a run of another session records nothing that tells it is at work. One that
 * `review` or `fix` made is not marked.
 */
export function abandonWorktree({ issue, run = null, runner, exists = () => true, holderOf = () => null, release = () => true }) {
  const ctx = context(issue, runner);
  if (ctx.early) return ctx.early;
  if (ctx.linked) return fail(EXIT.linked, 'this session is in a linked worktree: run this from the main working tree');
  const worktree = worktreePath(ctx.repoRoot, issue);
  const say = (status, message) => ({ status, worktree, messages: [message] });
  if (!exists(worktree)) return say(EXIT.ok, `${worktree} is not there: there is no run to end`);
  const state = stateDir(ctx.repoRoot, issue);
  const held = readMarker({ repoRoot: ctx.repoRoot, issue }) ? 'review or fix made it' : run && holderOf(state) === run ? null : '--run does not name the run that holds it';
  if (held) return say(EXIT.exists, `${worktree} is left as it is: ${held}`);
  let orphan = false;
  let unread = '';
  try {
    orphan = !onARef(gitOf(runner), worktree);
  } catch (err) {
    unread = ` git could not read it: ${firstLine(err)}`;
  }
  const branch = `git -C "${worktree}" branch <name>`;
  if (!release(state)) {
    const first = orphan ? `give its commits a branch (${branch}), then ` : '';
    return say(EXIT.failed, `${worktree} is kept, but its run could not be recorded as ended: ${first}remove it with git worktree remove "${worktree}"${unread}`);
  }
  if (orphan) return say(EXIT.ok, `${worktree} is kept and its run is recorded as ended. It has commits that no branch holds: they need a branch before the next go can enter it (${branch})`);
  return say(EXIT.ok, `${worktree} is kept and its run is recorded as ended${unread ? `.${unread}` : ', so the next go can enter it'}`);
}

/** Remove the worktree of an issue after a clean end, from the main working tree. The state folder stays. */
export function removeWorktree({ issue, runner, exists = () => true }) {
  const ctx = context(issue, runner);
  if (ctx.early) return ctx.early;
  if (ctx.linked) return fail(EXIT.linked, 'leave the worktree first (ExitWorktree with keep), then remove it from the main working tree');
  const worktree = worktreePath(ctx.repoRoot, issue);
  if (!exists(worktree)) {
    // The folder may be gone while git still lists it: drop that registration so the issue can be built again.
    try {
      runner.capture('git', ['worktree', 'prune'], { cwd: ctx.repoRoot });
    } catch (err) {
      return { status: EXIT.failed, worktree, messages: [`could not prune the worktrees: ${firstLine(err)}; run git worktree prune`] };
    }
    return { status: EXIT.ok, worktree, messages: [`${worktree} is not there: nothing to remove`] };
  }
  try {
    runner.capture('git', ['worktree', 'remove', '--force', worktree], { cwd: ctx.repoRoot });
  } catch (err) {
    return { status: EXIT.failed, worktree, messages: [`could not remove ${worktree}: ${firstLine(err)}; run git worktree remove --force "${worktree}"`] };
  }
  return { status: EXIT.ok, worktree, messages: [] };
}
