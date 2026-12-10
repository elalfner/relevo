// What an open review reserves on the machine: a device, a port, a local instance. Each open review records its own
// reservations in its evidence/review-state.json; the ones of every worktree of the clone are read to decide whether
// something is free. Nothing here reads a disk: the callers inject the reads.
import { existsSync } from 'node:fs';
import { parseWorktrees } from './branch-worktree.mjs';
import { issueOfChange } from './checkout-check.mjs';

export const KINDS = ['device', 'port', 'instance'];

const assertKind = (kind) => {
  if (!KINDS.includes(kind)) throw new Error(`a reservation is one of ${KINDS.join(', ')}`);
};
const same = (r, kind, key) => r.kind === kind && String(r.key) === String(key);

/** Reserves `key` in the state of this review. Reserving it twice keeps one reservation. */
export function reserve(state, kind, key, now = new Date()) {
  assertKind(kind);
  state.reservations = state.reservations ?? [];
  if (!state.reservations.some((r) => same(r, kind, key))) state.reservations.push({ kind, key: String(key), at: now.toISOString() });
  return state;
}

/** Frees `key` in the state of this review. */
export function release(state, kind, key) {
  assertKind(kind);
  state.reservations = (state.reservations ?? []).filter((r) => !same(r, kind, key));
  return state;
}

/**
 * Takes a reservation from the review whose state this is, after the person said yes. Nothing is deleted: the lines the person
 * confirmed go back to pending, the audit and the agreement are discarded and the review is marked to be tested again.
 */
export function takeFrom(state, { kind, key, by, now = new Date() }) {
  assertKind(kind);
  release(state, kind, key);
  state.items = state.items.map((i) => ({ ...i, status: 'pending', note: null, precheck: null, auto: null }));
  state.audit = null;
  state.waivers = [];
  state.agreed = false;
  if (state.kind === 'api') state.runs = [];
  state.retest = { kind, key: String(key), by: String(by), at: now.toISOString() };
  return state;
}

/** What a review marked to be tested again says when it is resumed or receives a message; null when it is not marked. */
export function retestNotice(state) {
  const r = state.retest;
  if (!r) return null;
  const pending = (state.items ?? []).filter((i) => i.status === 'pending').length;
  return `the ${r.kind} ${r.key} was taken by the review of issue #${r.by} on ${r.at}: this review must be tested again (${pending} line${pending === 1 ? '' : 's'} pending, the audit was discarded)`;
}

/** The mark goes away once every line is confirmed again. */
export const clearRetestWhenDone = (state) => {
  if (state.retest && state.items.length > 0 && state.items.every((i) => i.status === 'ok')) delete state.retest;
  return state;
};

/**
 * Every reservation held by an open review of the clone. `deps.worktrees()` -> porcelain, `deps.stateAt(path)` -> { state, mtime } | null
 * (it throws when the state exists and cannot be read), `deps.exists(path)` -> whether the folder exists.
 * Returns { holders } or { unreadable: <message> }. A review that ended and a folder that no longer exists hold nothing.
 */
export function holdersOf(deps) {
  const holders = [];
  try {
    for (const w of parseWorktrees(deps.worktrees())) {
      if (!deps.exists(w.path)) continue;
      const read = deps.stateAt(w.path);
      if (!read || read.state.ended) continue;
      for (const r of read.state.reservations ?? []) {
        holders.push({ kind: r.kind, key: String(r.key), issue: issueOfChange(read.state.change), path: w.path, change: read.state.change ?? null, since: read.state.openedAt ?? read.mtime ?? null });
      }
    }
  } catch (error) {
    return { unreadable: String(error.message ?? error) };
  }
  return { holders };
}

/** Is `key` free for the review of `issue`? What the same issue holds in another folder is not a conflict. */
export function check({ holders, unreadable }, { kind, key, issue }) {
  assertKind(kind);
  if (unreadable !== undefined) return { free: false, unreadable, message: `the reservations cannot be read (${unreadable}): ask the person before touching the ${kind} ${key}` };
  const holder = holders.find((h) => same(h, kind, key) && String(h.issue) !== String(issue));
  if (!holder) return { free: true };
  const since = holder.since ? ` since ${holder.since}` : '';
  const close = `if that session ended, close it with /relevo:review ${holder.issue} --close from ${holder.path}`;
  const message = {
    device: `the device ${key} is held by the open review of issue #${holder.issue}${since}: use another device or take this one (the other review would have to be tested again); ${close}`,
    port: `the port ${key} is held by the open review of issue #${holder.issue}${since}: ask for another port; ${close}`,
    instance: `the local instance ${key} is held by the open review of issue #${holder.issue}${since}: stop and ask the person; ${close}`,
  }[kind];
  return { free: false, holder, message };
}

export const realFolderExists = existsSync;
