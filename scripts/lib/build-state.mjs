// The state of a build on a machine, computed on read from the progress folder and the worktree. Implements "The state of
// a local build is kept beside the worktrees" and "The progress of a local build can be read while it runs" of
// execution-modes. The snapshot is built when somebody looks.
//
// Files of the folder written here: `build.json` ({ issue, changeId, startedAt, process, run }), `ended.json` ({ status, at }),
// `totals.json` (what the run used) and `snapshot.json` (the last snapshot, written at the end, which keeps the tasks
// once the worktree is removed). The rest are written by the scripts that already write them.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { RUN_LIST_FILE, saveRunList } from './run-list.mjs';
import { join } from 'node:path';
import { groupInProgress, readGroups } from './group-progress.mjs';
import { readLensLog, readClass } from './phase-log.mjs';
import { currentPhase, readAnnouncement, readTreeFacts } from './progress.mjs';
import { readLedger } from './run-budget.mjs';
import { BASELINE_FILE } from './tree-baseline.mjs';
import { REUSED_FILE } from './worktree-guard.mjs';
import { OWNER_FILE, resetStateDir } from './worktree-path.mjs';

const readJson = (dir, name) => {
  try {
    return JSON.parse(readFileSync(join(dir, name), 'utf8'));
  } catch {
    return null;
  }
};
function writeJson(dir, name, value) {
  try {
    const file = join(dir, name);
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(value));
    renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}

/** The start of a build; `process` when `go-local.mjs` records its end, `run` the identifier of an interactive one. Never throws. */
export const writeBuildStart = (dir, { issue, changeId = null, login = null, process: ownProcess = false, run = null, now = Date.now() }) => writeJson(dir, 'build.json', { issue: Number(issue), changeId, startedAt: now, ...(typeof login === 'string' && login ? { login } : {}), ...(ownProcess ? { process: true } : {}), ...(run ? { run } : {}) });
/** Adds the id of the change to what `build.json` holds (an interactive build learns it when it plans). */
export function writeChangeId(dir, changeId) {
  const current = readJson(dir, 'build.json') ?? {};
  return writeJson(dir, 'build.json', { ...current, changeId });
}
export const writeBuildEnd = (dir, { status, now = Date.now() }) => writeJson(dir, 'ended.json', { status, at: now });
export const writeTotals = (dir, totals) => writeJson(dir, 'totals.json', totals);
export const writeSnapshot = (dir, snapshot) => (snapshot ? writeJson(dir, 'snapshot.json', snapshot) : false);
export const readSnapshot = (dir) => (dir ? readJson(dir, 'snapshot.json') : null);

/** Ended: a recorded end, or a class with no process of its own. Unreadable is not ended. */
export function runIsOver(dir) {
  if (existsSync(join(dir, 'ended.json'))) return true;
  const build = readJson(dir, 'build.json');
  return build !== null && build.process !== true && readClass(dir) !== null;
}

/** The identifier of the run that holds the folder, or null. */
export const runId = (dir) => readJson(dir, 'build.json')?.run ?? null;

/** Minutes since a run with no recorded end changed its state, if it may be at work (QUIET_MINUTES); else null. */
export function liveMinutes(dir, now = Date.now()) {
  try {
    const at = runIsOver(dir) ? null : newestChange(dir);
    return at === null || now - at > QUIET_MINUTES * 60000 ? null : Math.max(0, Math.floor((now - at) / 60000));
  } catch {
    return null;
  }
}

/** Forgets an earlier run, how it ended and its identifier, before a worktree is taken. Never throws. */
export function reopenRun(dir) {
  for (const name of ['class', 'ended.json']) {
    try {
      rmSync(join(dir, name), { force: true });
    } catch {
      // the folder cannot be written: the run goes on
    }
  }
  const build = readJson(dir, 'build.json');
  if (build?.run) writeJson(dir, 'build.json', { ...build, run: undefined });
}

const CLAIM = 'claim.lock';

/** Takes the state folder of an ended run (`quiet`: of a quiet one), keeping the install baseline, the restricted list and its owner. True for one caller only. */
export function claimEndedRun(dir, { issue, quiet = false, run = null, now = Date.now() }) {
  const lock = join(dir, CLAIM);
  try {
    if (quiet) mkdirSync(dir, { recursive: true });
    mkdirSync(lock);
  } catch {
    return false;
  }
  try {
    if (quiet ? liveMinutes(dir, now) !== null : !runIsOver(dir)) return false;
    for (const name of readdirSync(dir)) {
      if (![CLAIM, BASELINE_FILE, RUN_LIST_FILE, OWNER_FILE].includes(name)) rmSync(join(dir, name), { recursive: true, force: true });
    }
    writeBuildStart(dir, { issue, run });
    writeFileSync(join(dir, REUSED_FILE), '');
    return true;
  } catch {
    return false;
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

/** The newest modification time of the files of the folder, in ms, or null. */
function newestChange(dir) {
  let newest = null;
  for (const name of readdirSync(dir)) {
    if (name.endsWith('.tmp') || name === 'snapshot.json' || name === OWNER_FILE || name === CLAIM) continue;
    try {
      const at = statSync(join(dir, name)).mtimeMs;
      if (newest === null || at > newest) newest = at;
    } catch {
      // a file that went away is not a change
    }
  }
  return newest === null ? null : Math.round(newest);
}

/** Whether the folder holds no more than what preparing a worktree writes: no build recorded anything in it. */
export function onlyPrepared(dir) {
  try {
    return readdirSync(dir).every((name) => name.endsWith('.tmp') || [RUN_LIST_FILE, OWNER_FILE, CLAIM].includes(name));
  } catch {
    return false;
  }
}

/**
 * The snapshot of a build, or null when the issue has no folder. `git(args) -> stdout` is run in the worktree.
 * { issue, changeId, login, phase, group, tasks, startedAt, lastChange, minutes, lenses, agents, outcome, totals, ended }
 */
export function buildSnapshot({ dir, worktree, git, base = null, branch = null, now = Date.now(), changeId = null }) {
  try {
    if (!dir || !existsSync(dir)) return null;
    const build = readJson(dir, 'build.json') ?? {};
    const id = changeId ?? build.changeId ?? null;
    const alive = Boolean(worktree) && existsSync(worktree);
    const facts = alive ? readTreeFacts({ cwd: worktree, changeId: id, base, branch, git }) : { hasChange: false, tasks: null, committed: false };
    const tasks = alive ? facts.tasks : readSnapshot(dir)?.tasks ?? null;
    const startedAt = Number.isFinite(build.startedAt) ? build.startedAt : null;
    const ended = readJson(dir, 'ended.json');
    return {
      issue: Number.isInteger(build.issue) ? build.issue : null,
      changeId: id,
      login: typeof build.login === 'string' && build.login ? build.login : null,
      phase: currentPhase({ announced: readAnnouncement(dir), facts }),
      group: groupInProgress(readGroups(dir)),
      tasks,
      startedAt,
      lastChange: newestChange(dir),
      minutes: startedAt === null ? null : Math.max(0, Math.floor((now - startedAt) / 60000)),
      lenses: readLensLog(dir),
      agents: readLedger(dir),
      outcome: readClass(dir),
      totals: readJson(dir, 'totals.json'),
      ended: ended && Number.isInteger(ended.status) ? { status: ended.status, at: Number.isFinite(ended.at) ? ended.at : null } : null,
    };
  } catch {
    return null;
  }
}

/** The real files and git for `go-local.mjs`: what `runLocal` takes as `state`. */
export const realState = {
  reopen: reopenRun,
  live: liveMinutes,
  onlyPrepared,
  claim: claimEndedRun,
  prepare: resetStateDir,
  restrict: saveRunList,
  snapshot: ({ dir, worktree, changeId, now }) => buildSnapshot({
    dir, worktree, changeId, now, git: (args) => execFileSync('git', args, { cwd: worktree, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
  }),
  start: writeBuildStart,
  end: writeBuildEnd,
  totals: writeTotals,
  save: writeSnapshot,
  read: (path) => {
    try {
      return readFileSync(path, 'utf8');
    } catch {
      return null;
    }
  },
};

/** How long a local build may be quiet before `--resume` takes it as abandoned: more than this, never exactly this. */
export const QUIET_MINUTES = 15;

/**
 * Whether a local build still `building` can be resumed: its `ended.json` exists, or its last change is
 * more than 15 minutes old. With no state at all (`lastChange` null) it cannot be told: not abandoned, `known: false`.
 * Returns { abandoned, minutes, known }; `minutes` is how long ago the build last changed (null when unknown).
 */
export function abandonedBuild({ ended, lastChange, now = Date.now() }) {
  const minutes = Number.isFinite(lastChange) ? Math.max(0, Math.floor((now - lastChange) / 60000)) : null;
  if (ended) return { abandoned: true, minutes, known: true };
  if (minutes === null) return { abandoned: false, minutes: null, known: false };
  return { abandoned: now - lastChange > QUIET_MINUTES * 60000, minutes, known: true };
}
