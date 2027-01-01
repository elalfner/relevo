// The group in progress of a build, kept in the progress folder by the two scripts that know the groups: `task-groups.mjs`
// records how many there are, `checkpoint.mjs` records the one it committed. Implements "The progress shows the group in
// progress" of the go specification. Best effort: nothing here throws, and a folder that cannot be written is no error.

import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FILE = 'groups.json';
const TASKS_FILE = 'group-tasks.json';
const whole = (v) => (Number.isInteger(v) && v > 0 ? v : null);

function write(dir, value, name = FILE) {
  try {
    if (!dir) return false;
    const file = join(dir, name);
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(value));
    renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}

/**
 * A run with `of` groups starts: none is committed yet. A resumed run counts its own groups, from 1. `tasks`, the task
 * numbers of each group, is kept beside it for the checkpoints made while the developer builds.
 */
export const recordGroups = (dir, of, tasks = null) => {
  if (tasks) write(dir, tasks, TASKS_FILE);
  return whole(of) !== null && write(dir, { of, done: 0 });
};

/** The task numbers of each group as recorded, or null. */
export function readGroupTasks(dir) {
  try {
    if (!dir) return null;
    const data = JSON.parse(readFileSync(join(dir, TASKS_FILE), 'utf8'));
    return Array.isArray(data) && data.length > 0 && data.every(Array.isArray) ? data : null;
  } catch {
    return null;
  }
}

/**
 * The checkpoint of group `k` of `of` was committed. Within one record of `of` groups the count never goes down: a launch
 * of several groups may already have recorded more than the group committed now.
 */
export function recordCheckpointed(dir, k, of) {
  if (whole(of) === null || !Number.isInteger(k) || k < 0) return false;
  const before = readGroups(dir);
  return write(dir, { of, done: before?.of === of ? Math.max(before.done, k) : k });
}

/** { of, done } as recorded, or null when nothing valid is there. */
export function readGroups(dir) {
  try {
    if (!dir) return null;
    const data = JSON.parse(readFileSync(join(dir, FILE), 'utf8'));
    const of = whole(data.of);
    const done = Number.isInteger(data.done) && data.done >= 0 ? data.done : null;
    return of !== null && done !== null ? { of, done } : null;
  } catch {
    return null;
  }
}

/** { group, of }: the last committed plus one, capped at the total; null when nothing was recorded. */
export function groupInProgress(groups) {
  return groups ? { group: Math.min(groups.done + 1, groups.of), of: groups.of } : null;
}
