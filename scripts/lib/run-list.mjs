// The restricted list a run was started with, kept in the state folder of its build. The later steps of the run work in the
// worktree, whose `relevo.yml` may not hold every entry of that list, so they join it with their own. It only adds restrictions.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { placeProblem, progressDir } from './worktree-path.mjs';

export const RUN_LIST_FILE = 'restricted.json';

/** Adds `list` to what is recorded, until the folder is emptied. False when it cannot be read or written; never throws. */
export function saveRunList(dir, list) {
  try {
    mkdirSync(dir, { recursive: true });
    const tmp = join(dir, `${RUN_LIST_FILE}.${process.pid}.tmp`);
    writeFileSync(tmp, JSON.stringify([...new Set([...loadRunList(dir), ...list])]));
    renameSync(tmp, join(dir, RUN_LIST_FILE));
    return true;
  } catch {
    return false;
  }
}

/** The recorded list, or [] when there is none. Throws when there is one that cannot be read: its restrictions must not drop. */
export function loadRunList(dir) {
  if (!dir) return [];
  const gone = placeProblem(dir);
  if (gone) throw new Error(gone);
  const file = join(dir, RUN_LIST_FILE);
  try {
    const list = JSON.parse(readFileSync(file, 'utf8'));
    if (Array.isArray(list) && list.every((entry) => typeof entry === 'string' && entry !== '')) return list;
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return [];
  }
  throw new Error(`the recorded restricted paths in ${file} cannot be read or are damaged: repair that file, or remove it once you know it restricts nothing that you need`);
}

/** Why the record of `dir` cannot be used, or null. */
export function recordProblem(dir) {
  try {
    loadRunList(dir);
    return null;
  } catch (err) {
    return err.message;
  }
}

/** `list` joined with the one recorded in `dir`, by default the state folder of the run of this process. */
export const withRunList = (list, dir = progressDir()) => [...new Set([...list, ...loadRunList(dir)])];
