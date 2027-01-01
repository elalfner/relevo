// The checkpoints made while a launch of the developer builds, so that a cut in the middle of it loses little. Implements
// "The work is saved while the developer builds" of the go specification.
//
// `begin` leaves `mid-launch.json` in the progress folder right before the launch and `end` removes it right after, so
// nothing is saved at any other moment. While it is there, a checkpoint is due after a tool call of the developer when a
// section of tasks.md is complete and no commit names its tasks, or when `SAVE_EVERY_MS` passed with work that no commit
// holds. It goes through the same safe commit and push as every checkpoint (`runRescue`), from the root of the working tree.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { baseRef, branchRef, localRefs } from './base-ref.mjs';
import { refusalText } from './commit-change.mjs';
import { loadConfig } from './config.mjs';
import { groupInProgress, readGroupTasks, readGroups, recordCheckpointed } from './group-progress.mjs';
import { runRescue } from './rescue-run.mjs';
import { changedPaths, namedTasks, readDecision } from './rescue-work.mjs';
import { restrictedListFromText } from './restricted-paths.mjs';
import { REPLICA_MARK, sectionedTasks } from './task-groups.mjs';
import { changedSince, loadBaseline, restrictedIn } from './tree-baseline.mjs';
import { progressDir } from './worktree-path.mjs';
import { checkpointSubject } from './wip-commit.mjs';

export const SAVE_EVERY_MS = 5 * 60 * 1000;
export const LOCK_STALE_MS = 2 * 60 * 1000;
// Older than any launch: what a cut session left armed.
export const MAX_AGE_MS = 4 * 60 * 60 * 1000;
export const STATE_FILE = 'mid-launch.json';
export const LOCK_FILE = 'mid-launch.lock';
// What is compared with the remote is asked only when there is one.
const REMOTE = { tracker: 'github' };

const gitIn = (cwd) => (args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });

const textOf = (file) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

const tasksFile = (root, change) => (change ? textOf(join(root, 'openspec', 'changes', change, 'tasks.md')) : '');

/** The launch in progress, or null when there is none that can be read. */
export function readState(dir) {
  try {
    if (!dir) return null;
    const state = JSON.parse(readFileSync(join(dir, STATE_FILE), 'utf8'));
    const whole = typeof state.decision === 'string' && typeof state.root === 'string' && Number.isFinite(state.since) && Number.isFinite(state.began);
    return whole && [state.groups, state.tried, state.told].every(Array.isArray) ? state : null;
  } catch {
    return null;
  }
}

function writeState(dir, state) {
  const file = join(dir, STATE_FILE);
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(state));
  renameSync(tmp, file);
}

/**
 * The launch in progress for a call of `session`, or null. The first call binds the launch to its session. A launch of
 * another session, or older than `MAX_AGE_MS`, was left by a session that was cut: it is removed.
 */
export function claim({ dir, session, now = Date.now() }) {
  const state = readState(dir);
  if (!state) return null;
  if (now - state.began > MAX_AGE_MS || (state.session && session && state.session !== session)) {
    end({ dir });
    return null;
  }
  if (!state.session && session) writeState(dir, { ...state, session });
  return state;
}

/** The launch ended: no more checkpoints until the next `begin`. */
export function end({ dir }) {
  if (dir) rmSync(join(dir, STATE_FILE), { force: true });
}

/**
 * A launch of the developer starts: { armed } and, when nothing will be saved during it, the `reason`. A change with a
 * `[replica]` task is not saved in the middle of a launch: its template is found through the checkpoints of the groups.
 */
export function begin({ dir, decision: encoded, cwd = process.cwd(), now = Date.now() }) {
  const no = (reason) => ({ armed: false, reason });
  try {
    end({ dir }); // what an earlier launch that was cut left
    const decision = readDecision(encoded);
    if (!decision) return no('the decision cannot be read');
    if (!dir) return no('there is no progress folder');
    const root = gitIn(cwd)(['rev-parse', '--show-toplevel']).trim();
    const tasks = sectionedTasks(tasksFile(root, decision.change));
    if (tasks.some((task) => REPLICA_MARK.test(task.rest))) return no('the change has replica tasks');
    // A Direct build records no groups: its only launch is one.
    const groups = readGroupTasks(dir) ?? [tasks.filter((task) => !task.done).map((task) => task.id)];
    writeState(dir, { decision: encoded, root, since: now, began: now, groups, tried: [], told: [] });
    return { armed: true };
  } catch (error) {
    return no(String(error.message).split('\n')[0].slice(0, 200));
  }
}

function lock(dir, now) {
  const file = join(dir, LOCK_FILE);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      writeFileSync(file, String(process.pid), { flag: 'wx' });
      return () => rmSync(file, { force: true });
    } catch (error) {
      if (error.code !== 'EEXIST') return null;
      try {
        if (now - statSync(file).mtimeMs < LOCK_STALE_MS) return null;
        rmSync(file, { force: true });
      } catch {
        return null;
      }
    }
  }
  return null;
}

// The tasks of the sections in which every task is marked, in file order. The tasks under no section count as one.
function completeTasks(tasks) {
  const open = new Set(tasks.filter((task) => !task.done).map((task) => task.section));
  return tasks.filter((task) => !open.has(task.section)).map((task) => task.id);
}

// Work that no commit holds, or commits that did not reach the remote.
function unsaved({ git, root, decision, configText, remoteless }) {
  const restricted = restrictedIn(root, restrictedListFromText(configText));
  const status = git(['status', '--porcelain=v1', '-z', '--untracked-files=all']);
  if (changedSince(changedPaths(status), loadBaseline(progressDir()), git, restricted).length > 0) return true;
  if (remoteless) return false;
  try {
    let from = `refs/remotes/${branchRef(REMOTE, decision.branch)}`;
    try {
      git(['rev-parse', '--verify', '-q', from]);
    } catch {
      from = baseRef(REMOTE, decision.base); // the branch was never pushed
    }
    return Number(git(['rev-list', '--count', `${from}..HEAD`]).trim()) > 0;
  } catch {
    return false;
  }
}

/** What the developer is told when the safe commit refuses a path. A possible credential is never part of it. */
export function refusalMessage(violations) {
  const shown = violations.map((v) => ({ ...v, path: String(v.path).replace(/\p{Cc}/gu, '?') }));
  return [
    'Relevo could not save a checkpoint of your work, because the safe commit refuses these files:',
    refusalText({ findings: [], violations: shown }),
    'Undo your change to them if your tasks can be done without it, and go on. If a task needs one of them, report it as an open question. If they are still changed when your launch ends, the build stops.',
  ].join('\n');
}

function save({ dir, state, decision, now }) {
  const { root, groups } = state;
  const git = gitIn(root);
  // Never on another branch or in a merge: the rescue would move to the branch, and a merge takes no partial commit.
  if (git(['rev-parse', '--abbrev-ref', 'HEAD']).trim() !== decision.branch) return null;
  if (existsSync(join(root, git(['rev-parse', '--git-path', 'MERGE_HEAD']).trim()))) return null;
  const configText = textOf(join(root, 'relevo.yml'));
  const loaded = loadConfig(configText);
  const remoteless = (loaded.ok && localRefs(loaded.config)) || git(['remote']).trim() === '';

  const tasks = sectionedTasks(tasksFile(root, decision.change));
  const complete = completeTasks(tasks);
  const tried = new Set(state.tried);
  // `tried` only stops an immediate retry: a save after `SAVE_EVERY_MS` names every complete task that no commit names.
  const fresh = complete.some((id) => !tried.has(id));
  const due = now - state.since >= SAVE_EVERY_MS;
  let unnamed = [];
  if (decision.base && complete.length > 0 && (fresh || due)) {
    const named = namedTasks(git, decision, remoteless);
    unnamed = complete.filter((id) => !named.has(id));
    if (fresh && !unnamed.some((id) => !tried.has(id))) {
      // All named already: git is not asked about them again.
      state = { ...state, tried: [...new Set([...tried, ...complete])] };
      writeState(dir, state);
    }
  }
  const finished = unnamed.some((id) => !tried.has(id));
  if (!finished && (!due || !unsaved({ git, root, decision, configText, remoteless }))) return null;
  const names = unnamed;

  const of = groups.length;
  const first = names.length > 0 ? groups.findIndex((group) => group.includes(names[0])) + 1 : 0;
  const k = Math.min(first || groupInProgress(readGroups(dir))?.group || 1, of);
  let violations = [];
  let result;
  try {
    result = runRescue({ decision, subject: checkpointSubject(decision.issue, k, of), tasks: names, onRefused: (refused) => { violations = refused.violations; } });
  } catch {
    result = { state: 'not_pushed', commit: null };
  }

  let message = null;
  let { told } = state;
  if (result.state === 'unsafe') {
    const set = violations.map((v) => `${v.path} ${v.rule}`).sort().join('\n');
    if (violations.length > 0 && !told.includes(set)) {
      told = [...told, set];
      message = refusalMessage(violations);
    }
  } else if (result.commit || result.state === 'kept' || result.state === 'nothing') {
    const done = new Set(tasks.filter((task) => task.done).map((task) => task.id));
    const saved = groups.filter((group) => group.length > 0 && group.every((id) => done.has(id))).length;
    if (saved > (readGroups(dir)?.done ?? 0)) recordCheckpointed(dir, saved, of);
  }
  // `end` may have removed the launch in the meantime: it stays removed.
  if (readState(dir)) writeState(dir, { ...state, since: now, tried: [...new Set([...state.tried, ...names])], told });
  return message;
}

/**
 * Makes the checkpoint that is due, if any, and returns what to tell the developer, or null. It runs with the root of the
 * working tree of the launch as its working directory. A call that finds another one at work does nothing.
 */
export function checkpointIfDue({ dir, now = Date.now() }) {
  if (!readState(dir)) return null;
  const release = lock(dir, now);
  if (!release) return null;
  try {
    const state = readState(dir);
    const decision = state && readDecision(state.decision);
    return decision ? save({ dir, state, decision, now }) : null;
  } finally {
    release();
  }
}
