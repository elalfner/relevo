// The worktree of an interactive `go` in Claude Code. Implements "An interactive Claude Code run builds in its own
// worktree" of the execution-modes specification: the skill makes the worktree here, enters it with EnterWorktree, and
// asks for its removal here when the run ends cleanly.
//
// Processes go through an injected runner, so tests need no git or network:
//   capture(cmd, args, { cwd }) -> stdout (throws when the command fails)

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { baseRef, localRefs } from './base-ref.mjs';
import { placeIn, stateDir, stateOf, worktreePath, writePlace } from './worktree-path.mjs';
import { clearMarker, readMarker } from './worktree-marker.mjs';
import { resolveLabelNames } from './labels.mjs';
import { staysPut } from './recovery.mjs';
import { restrictedList } from './restricted-paths.mjs';
import { quote } from './resume-check.mjs';
import { putBack, setAside } from './set-aside.mjs';
import { keptWorktree, rootOfWorktree } from './stranded-work.mjs';
import { recordProblem } from './run-list.mjs';
import { heldPaths, loadBaseline, restoreLeftovers, restrictedIn, saveBaseline } from './tree-baseline.mjs';
import { isWorktreeOf, keptBecause, notAWorktree, onARef, removal } from './worktree-guard.mjs';

// Whether the list this run was started with restricts more than the worktree does and cannot be recorded (`restrict`, false
// when it cannot write): the later steps of the run would not know it, so the run must not go on.
export const unrecorded = (restrict, state, list, worktree) => restrict?.(state, list) === false && list.some((entry) => !restrictedIn(worktree).includes(entry));
export const notRecorded = (state) => `the restricted paths of this run could not be recorded in ${state}, so its later steps would not know them: make that folder writable`;

// git refuses the plain removal that the messages name when the worktree has submodules.
const submoduleHint = (worktree) => (existsSync(join(worktree, '.gitmodules')) ? ' If git refuses because of its submodules, push the commits made inside them, delete the folder and run git worktree prune.' : '');

/** How a `--retry` that a kept worktree stops starts over. */
export const startOver = (worktree) => ` To start over, save or discard what it holds, run git worktree remove "${worktree}", then --retry.${submoduleHint(worktree)}`;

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

// Until prepared, a moved worktree keeps its old commit in this ref, and in the other that what the install rewrote was restored.
const MOVED = 'refs/worktree/relevo-moved';
const RESTORED = 'refs/worktree/relevo-restored';

// The restrictions in force in the worktree: those of the configuration in use and of its own `relevo.yml`.
const restrictedAt = (config, worktree) => restrictedIn(worktree, restrictedList(config));

// What the install rewrote is not work of the person, and it would stop a switch.
const restoreInstalled = ({ git, home, worktree, issue, restricted }) =>
  restoreLeftovers((args) => git(args, worktree), loadBaseline(stateOf(home, issue)), restricted);

// What the person holds in a worktree before it is prepared again (`heldPaths`); null when it cannot be told.
export function heldBefore({ config, git, home, worktree, issue }) {
  try {
    return heldPaths((args) => git(args, worktree), loadBaseline(stateOf(home, issue)), restrictedAt(config, worktree));
  } catch {
    return null;
  }
}

/**
 * Where the worktree of the issue is, for `create` and `abandon`: the one of this folder, else the one another folder of the
 * repository made (`keptWorktree`), else the one `create` makes here. `home` is the folder that names it.
 */
function locate({ ctx, issue, runner, exists }) {
  let found = null;
  try {
    found = exists(worktreePath(ctx.repoRoot, issue)) ? null : keptWorktree({ git: (args) => runner.capture('git', args, { cwd: ctx.repoRoot }), issue, exists });
  } catch {
    // git cannot list: the one of this folder
  }
  const home = found?.root ?? ctx.repoRoot;
  return { home, worktree: worktreePath(home, issue) };
}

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

// An ended run's clean worktree goes to the base. Ignored files stay, and it throws rather than lose anything: an untracked file
// still as the preparation left it, where the base tracks one, is moved aside first, as before any other switch.
// Returns { since, reinstall, back, notes } while it has to be prepared, else null. `home` is the folder that names the worktree.
export function toBase({ config, git, repoRoot, worktree, issue, home = repoRoot }) {
  if (!isWorktreeOf({ git, worktree, repoRoot })) throw new Error(notAWorktree(worktree));
  fetchBase(config, git, repoRoot);
  if (!onARef(git, worktree)) throw Object.assign(new Error('it has commits that no branch holds: give them a branch first'), { orphans: true });
  const head = headOf(git, worktree);
  const branch = String(git(['branch', '--show-current'], worktree)).trim();
  const ref = baseRef(config, config.branches.base);
  let since = String(git(['for-each-ref', '--format=%(objectname)', MOVED], worktree)).trim();
  const moves = String(git(['rev-parse', ref], worktree)).trim() !== head;
  if (!since && moves) git(['update-ref', MOVED, (since = head)], worktree);
  const restricted = restrictedAt(config, worktree);
  if (moves && restoreInstalled({ git, home, worktree, issue, restricted }).length) git(['update-ref', RESTORED, head], worktree);
  const moved = [];
  try {
    makeRoom({ git, home, worktree, issue, restricted, ref, moved, ignored: false });
    detach(git, worktree, ref);
  } catch (err) {
    throw Object.assign(err, { notPutBack: stayAside(putBack(moved)) });
  }
  const notes = forget({ home, issue, moved });
  if (!since) return null;
  const reinstall = String(git(['for-each-ref', '--format=%(objectname)', RESTORED], worktree)).trim() !== '';
  return { since, reinstall, back: branch ? [branch] : ['--detach', head], notes };
}

export function prepared(git, worktree) {
  for (const ref of [MOVED, RESTORED]) git(['update-ref', '-d', ref], worktree);
}

const listOf = (entries) => `${entries.slice(0, 20).map((entry) => quote(entry.path, 200)).join(', ')}${entries.length > 20 ? ` and ${entries.length - 20} more` : ''}`;
const backupsOf = (entries) => [...new Set(entries.map((entry) => entry.backup))].join(' and ');
const stayAside = (kept) => (kept.length > 0 ? `\nNot put back, because something else is in the way: ${listOf(kept)}, in ${backupsOf(kept)}` : '');

const makeRoom = ({ git, home, worktree, issue, restricted, ref, moved, ignored }) =>
  setAside({ git: (args) => git(args, worktree), ref, moved, restricted, baseline: loadBaseline(stateOf(home, issue)), ignored });

// What was moved aside is tracked now: what is written there afterwards is work. Returns what to say.
function forget({ home, issue, moved }) {
  if (moved.length === 0) return [];
  const state = stateOf(home, issue);
  const gone = new Set(moved.map((entry) => entry.path));
  saveBaseline(state, Object.fromEntries(Object.entries(loadBaseline(state)).filter(([path]) => !gone.has(path))));
  return [`moved aside and not deleted: ${listOf(moved)}. The backup is in ${backupsOf(moved)}`];
}

// An unprepared worktree goes back. What the preparation left where `back` tracks a file is moved aside first, and returns to its
// place when this switch fails. Returns what to say.
export function goBack({ config, git, repoRoot, worktree, issue, back, home = repoRoot }) {
  if (!isWorktreeOf({ git, worktree, repoRoot })) return notAWorktree(worktree);
  const moved = [];
  try {
    // Read here, before the switch: the branch may restrict less.
    const restricted = restrictedAt(config, worktree);
    restoreInstalled({ git, home, worktree, issue, restricted });
    // `back` is a branch, or `--detach` and a commit.
    const ref = back.length === 1 ? `refs/heads/${back[0]}` : back.at(-1);
    makeRoom({ git, home, worktree, issue, restricted, ref, moved });
    git(['switch', '--no-overwrite-ignore', ...back], worktree);
  } catch (err) {
    return leftAsItIs(worktree, Object.assign(err, { notPutBack: stayAside(putBack(moved)) }));
  }
  const done = `${worktree} is kept, nothing in it was removed: enter it again`;
  const notes = forget({ home, issue, moved });
  return notes.length === 0 ? done : `${done}. In the way of its branch, ${notes[0]}`;
}

/** Why a kept worktree did not move, and how to clear that without losing the work it protects: never with `--force`. */
export const leftAsItIs = (worktree, err) => {
  const next = err.orphans
    ? `Give those commits a branch: git -C "${worktree}" branch <name>`
    : `Clear that, or save what it holds and then remove it: git worktree remove "${worktree}"`;
  return `${worktree} was left as it is: ${String(err.stderr || err.message).trim().slice(0, 300)}\n${next}${err.orphans ? '' : submoduleHint(worktree)}${err.notPutBack ?? ''}`;
};

/**
 * Make the worktree of an issue from `origin/<base>` (local `<base>` in a files project). `linked`: the session is already in a linked
 * worktree (build there). `exists`: the worktree of the issue is already there.
 * `prepareState(dir) -> boolean` empties and creates the state folder of the build; `state` is its path, or null.
 * `dependencies({ issue, worktree }) -> { status: 'none' | 'installed' | 'stop', messages }` installs what the platform of the issue needs
 * (install-deps.mjs); on `stop` the worktree is removed, because nothing was built in it, and the exit is `install`.
 * `setup({ worktree, mainPath }) -> { status: 'none' | 'ok' | 'stop', messages }` runs `worktree.setup`; `stop` likewise, exit `setup`.
 * `baseline({ worktree, dir })` records what the preparation left changed (tree-baseline.mjs); it never stops the build.
 * A `takeable` worktree of an ended run (`claim`) is entered again (`reused`): at the base, or as is when `stranded`.
 * `release` records the end again when the run stops; `reopen` forgets an earlier one. `restrict(state, list) -> boolean`
 * records the restricted list of this run in its state folder, on every start.
 */
export function createWorktree({ issue, config, runner, exists = () => false, claim = () => false, labelsOf = null, recovery = () => null, stranded = () => false, release = () => {}, reopen = () => {}, prepareState = () => true, restrict = () => true, dependencies = () => ({ status: 'none', messages: [] }), setup = () => ({ status: 'none', messages: [] }), baseline = null }) {
  const ctx = context(issue, runner);
  if (ctx.early) return ctx.early;
  if (ctx.linked) {
    // A session opened in the worktree of a build: the list of its run is recorded with what that worktree already holds.
    const root = rootOfWorktree(ctx.repoRoot, issue);
    const state = placeIn(ctx.repoRoot) ?? (root ? stateDir(root, issue) : null);
    const damaged = state && recordProblem(state);
    if (damaged) return fail(EXIT.failed, `${ctx.repoRoot} is left as it is: ${damaged}`);
    const unwritten = state && exists(state) ? (unrecorded(restrict, state, restrictedList(config), ctx.repoRoot) ? notRecorded(state) : writePlace(ctx.repoRoot, state)) : null;
    if (unwritten) return fail(EXIT.failed, unwritten);
    return fail(EXIT.linked, 'this session is already in a linked worktree: build here, no worktree is made');
  }
  const base = config.branches.base;
  const { home, worktree } = locate({ ctx, issue, runner, exists });
  // Nothing is made or entered for an issue that does not exist: the recovery says there is none.
  if (labelsOf) {
    try {
      labelsOf();
    } catch {
      const found = recovery({ worktree });
      // A kept one is left as it is.
      if (found?.kind === 'none' && found.line) return exists(worktree) ? { status: EXIT.exists, worktree, messages: [found.line] } : fail(EXIT.usage, found.line);
    }
  }
  // Nothing in a new worktree.
  let held = [];
  const keepBaseline = (dir) => {
    try {
      baseline?.({ worktree, dir, restricted: restrictedList(config), held });
    } catch {
      // best effort
    }
  };
  if (exists(worktree)) {
    const git = gitOf(runner);
    // Before anything reads through it: git would answer with the repository around a folder that lost its link.
    if (!isWorktreeOf({ git, worktree, repoRoot: ctx.repoRoot })) return { status: EXIT.exists, worktree, messages: [notAWorktree(worktree)] };
    const state = stateOf(home, issue);
    // Before anything is judged by the list: without its record it would be judged by less.
    const damaged = recordProblem(state);
    if (damaged) return { status: EXIT.failed, worktree, messages: [`${worktree} is left as it is: ${damaged}`] };
    const mine = takeable({ repoRoot: home, issue, config, labelsOf });
    const next = mine ? recovery({ worktree }) : null;
    if (staysPut(next?.kind)) return { status: EXIT.exists, worktree, messages: [`${worktree} is left as it is. ${next.line}${startOver(worktree)}`] };
    if (mine && claim({ state })) {
      // Written before anything inside the worktree is read, so that every step finds the record.
      const unwritten = unrecorded(restrict, state, restrictedList(config), worktree) ? notRecorded(state) : writePlace(worktree, state);
      if (unwritten) {
        release(state);
        return { status: EXIT.failed, worktree, messages: [`${worktree} is left as it is: ${unwritten}`] };
      }
      const kept = stranded({ worktree });
      let moved = null;
      try {
        if (!kept) {
          held = heldBefore({ config, git, home, worktree, issue });
          moved = toBase({ config, git, repoRoot: ctx.repoRoot, home, worktree, issue });
        }
      } catch (err) {
        release(state);
        return { status: EXIT.failed, worktree, messages: [leftAsItIs(worktree, err)] };
      }
      let notes = [];
      if (moved) {
        // What the preparation writes is not work of the person.
        const stop = (status, messages) => {
          keepBaseline(state);
          const note = goBack({ config, git, repoRoot: ctx.repoRoot, home, worktree, issue, back: moved.back });
          release(state);
          return { status, worktree, messages: [...moved.notes, ...messages, note] };
        };
        const deps = dependencies({ issue, worktree, since: moved.since, reinstall: moved.reinstall });
        if (deps.status === 'stop') return stop(EXIT.install, deps.messages);
        const set = setup({ worktree, mainPath: ctx.repoRoot });
        if (set.status === 'stop') return stop(EXIT.setup, [...deps.messages, ...set.messages]);
        keepBaseline(state);
        prepared(git, worktree);
        notes = [...moved.notes, ...deps.messages, ...set.messages];
      }
      const why = kept ? 'the work in it is stranded work, and --resume adopts it' : 'its run has ended';
      return { status: EXIT.ok, worktree, base, state, reused: true, ...(kept ? { stranded: true } : {}), messages: [...notes, `using the kept worktree ${worktree}: ${why}`] };
    }
    const blocked = keptBecause({ git, worktree, repoRoot: home, here: ctx.repoRoot, issue, restricted: restrictedList(config) });
    return {
      status: EXIT.exists,
      worktree,
      messages: [`${worktree} already exists: another run is building #${issue}, or it is kept for review or fix, or a failed one left it. Finish it or remove it first (${removal(worktree, blocked)})`],
    };
  }
  // Before anything slow: no second run may take this worktree meanwhile.
  const state = stateDir(ctx.repoRoot, issue);
  reopen(state);
  try {
    // A folder deleted by hand leaves a registration that fails `worktree add`.
    runner.capture('git', ['worktree', 'prune'], { cwd: ctx.repoRoot });
    fetchBase(config, gitOf(runner), ctx.repoRoot);
    runner.capture('git', ['worktree', 'add', '--detach', worktree, baseRef(config, base)], { cwd: ctx.repoRoot });
    clearMarker({ repoRoot: ctx.repoRoot, issue });
  } catch (err) {
    // A failing `post-checkout` hook leaves the new worktree: it gets its list and its place too.
    const left = exists(worktree)
      ? [recordProblem(state) ?? (unrecorded(restrict, state, restrictedList(config), worktree) ? notRecorded(state) : null), writePlace(worktree, state)]
      : [];
    return fail(EXIT.failed, [`could not prepare the worktree: ${firstLine(err)}`, ...left.filter(Boolean)].join('\n'));
  }
  // Nothing was built in a new worktree that cannot be prepared, so it goes.
  const drop = (status, messages) => {
    try {
      runner.capture('git', ['worktree', 'remove', '--force', worktree], { cwd: ctx.repoRoot });
    } catch (err) {
      return { status, worktree, messages: [...messages, `could not remove ${worktree}: ${firstLine(err)}; run git worktree remove --force "${worktree}"`] };
    }
    return { status, worktree: null, messages };
  };
  // Before anything slow, so that a run cut from here on leaves the list and the place.
  // A damaged record of an earlier build does not stop this one: the new state folder below empties it.
  if (!recordProblem(state) && unrecorded(restrict, state, restrictedList(config), worktree)) return drop(EXIT.failed, [notRecorded(state)]);
  const unplaced = writePlace(worktree, state);
  if (unplaced) return drop(EXIT.failed, [unplaced]);
  const deps = dependencies({ issue, worktree });
  if (deps.status === 'stop') return drop(EXIT.install, deps.messages);
  // The optional setup command; a failure leaves nothing behind.
  const set = setup({ worktree, mainPath: ctx.repoRoot });
  if (set.status === 'stop') return drop(EXIT.setup, set.messages);
  const ready = prepareState(state) ? state : null;
  // The new state folder is empty.
  const unwritten = unrecorded(restrict, state, restrictedList(config), worktree) ? notRecorded(state) : writePlace(worktree, state);
  if (unwritten) {
    if (ready) release(state);
    return drop(EXIT.failed, [unwritten]);
  }
  if (ready && (deps.status === 'installed' || set.status === 'ok')) keepBaseline(ready);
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
  const { home, worktree } = locate({ ctx, issue, runner, exists });
  const say = (status, message) => ({ status, worktree, messages: [message] });
  if (!exists(worktree)) return say(EXIT.ok, `${worktree} is not there: there is no run to end`);
  const state = stateOf(home, issue);
  const held = readMarker({ repoRoot: home, issue }) ? 'review or fix made it' : run && holderOf(state) === run ? null : '--run does not name the run that holds it';
  if (held) return say(EXIT.exists, `${worktree} is left as it is: ${held}`);
  if (!isWorktreeOf({ git: gitOf(runner), worktree, repoRoot: ctx.repoRoot })) {
    release(state);
    return say(EXIT.failed, notAWorktree(worktree));
  }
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

/**
 * Remove the worktree of an issue after a clean end, from the main working tree, unless `keptBecause` holds it: then nothing is
 * touched (exit `exists`). Only the one this folder names. The state folder stays. `restricted` is that of the configuration in use.
 */
export function removeWorktree({ issue, runner, exists = () => true, restricted = [] }) {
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
  const blocked = keptBecause({ git: gitOf(runner), worktree, repoRoot: ctx.repoRoot, issue, restricted });
  if (blocked) return { status: EXIT.exists, worktree, messages: [`${worktree} is left as it is: ${blocked.reason}`] };
  try {
    runner.capture('git', ['worktree', 'remove', '--force', worktree], { cwd: ctx.repoRoot });
  } catch (err) {
    return { status: EXIT.failed, worktree, messages: [`could not remove ${worktree}: ${firstLine(err)}; run git worktree remove --force "${worktree}"`] };
  }
  return { status: EXIT.ok, worktree, messages: [] };
}
