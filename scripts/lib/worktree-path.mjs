// Where the worktree of an issue lives: next to the repository, never inside it. Shared by `go-local` and
// `go-worktree` so that the two cannot name it differently.

import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path';

export const WORKTREES_FOLDER = '.relevo-worktrees';

/** The worktree of an issue: `<parent of the repository>/.relevo-worktrees/<repository>-<issue>`. Pure. */
export function worktreePath(repoRoot, issue) {
  return join(dirname(repoRoot), WORKTREES_FOLDER, `${basename(repoRoot)}-${issue}`);
}

export const CREATED_FOLDER = '.created';

/** The marker of a worktree that Relevo created for an issue: `<parent>/.relevo-worktrees/.created/<repository>-<issue>.json`. Outside the state folder, which a new build empties. Pure. */
export function createdPath(repoRoot, issue) {
  return join(dirname(repoRoot), WORKTREES_FOLDER, CREATED_FOLDER, `${basename(repoRoot)}-${issue}.json`);
}

export const STATE_FOLDER = '.state';

/** The state folder of the build of an issue: `<parent of the repository>/.relevo-worktrees/.state/<repository>-<issue>`. Pure. */
export function stateDir(repoRoot, issue) {
  return join(dirname(repoRoot), WORKTREES_FOLDER, STATE_FOLDER, `${basename(repoRoot)}-${issue}`);
}

// In the data git keeps for a worktree, which no content of a repository can write: the path of its state folder, as the folder
// that started the run names it. A link does not change what it leads to, so no step has to work it out from folder names.
const PLACE_FILE = 'relevo-state';
// What `progressDir` answers instead of a written folder that cannot be used: inside a file, so nothing is read or made there.
const UNUSABLE = 'unusable';
/** In a written state folder: the git data of its worktree. A folder that holds another record, or one made again, is not used. */
export const OWNER_FILE = 'worktree-owner';

const realOf = (path) => {
  try {
    return realpathSync.native(path);
  } catch {
    return path;
  }
};

/** The data git keeps for the linked worktree at `folder`, from its `.git` file, without running git; else null. */
function gitDataOf(folder) {
  try {
    const pointer = /^gitdir: ([^\r\n]+)/.exec(readFileSync(join(folder, '.git'), 'utf8'))?.[1];
    // git writes a relative one from where the folder really is, not from a link to it.
    return pointer ? resolve(isAbsolute(pointer) ? folder : realpathSync.native(folder), pointer) : null;
  } catch {
    return null;
  }
}

/** The state folder written for the worktree at `folder`, or null when none is. One that cannot be used is never null. */
export function placeIn(folder) {
  const data = gitDataOf(folder);
  if (!data) return null;
  const file = join(data, PLACE_FILE);
  try {
    const place = readFileSync(file, 'utf8');
    if (isAbsolute(place) && realOf(readFileSync(join(place, OWNER_FILE), 'utf8')) === realOf(data)) return place;
  } catch (error) {
    if (error.code === 'ENOENT' && !existsSync(file)) return null;
  }
  return join(file, UNUSABLE);
}

/** Why `dir` is no state folder, when it stands for a written one that cannot be used; else null. */
export function placeProblem(dir) {
  if (basename(dir) !== UNUSABLE || basename(dirname(dir)) !== PLACE_FILE) return null;
  const file = dirname(dir);
  let named = '';
  try {
    named = ` ${JSON.stringify(readFileSync(file, 'utf8').slice(0, 500))}`;
  } catch {
    // the file itself is what cannot be read
  }
  return `the record folder${named} named in ${file} is not there or cannot be read, or does not hold the record of this worktree: restore it, or remove that file once you know that the folder restricts nothing that you need`;
}

/**
 * Writes `state` for the worktree at `folder`, when it is a folder, and marks it as that worktree's. What is written stays.
 * Null, or what to say when it cannot be written.
 */
export function writePlace(folder, state) {
  const data = gitDataOf(folder);
  if (!data || !existsSync(state)) return null;
  const file = join(data, PLACE_FILE);
  if (existsSync(file)) return null;
  // Complete or not there: an empty place would stop every later step.
  const tmp = `${file}.${process.pid}.tmp`;
  let writing = join(state, OWNER_FILE);
  try {
    // The owner first: a place whose folder names no owner is not used.
    writeFileSync(writing, realOf(data));
    writing = file;
    writeFileSync(tmp, state);
    renameSync(tmp, file);
    return null;
  } catch (error) {
    try {
      rmSync(tmp, { force: true });
    } catch {
      // what cannot be written cannot be removed either
    }
    return `${writing} could not be written (${error.code ?? error.message}), so the later steps of this run would not find its record: make its folder writable`;
  }
}

/** The state folder of the worktree of an issue that `repoRoot` names: the one written for it, else `stateDir`. */
export const stateOf = (repoRoot, issue, worktree = worktreePath(repoRoot, issue)) => placeIn(worktree) ?? stateDir(repoRoot, issue);

// The one written for the worktree that holds `cwd`: the nearest folder up from it with one, past nested repositories.
function writtenOver(cwd) {
  for (let folder = resolve(cwd); ; folder = dirname(folder)) {
    const place = placeIn(folder);
    if (place || dirname(folder) === folder) return place;
  }
}

/**
 * The progress folder of this process: `RELEVO_PROGRESS_DIR` when it is set; else the one written for the worktree that holds
 * the working directory; else, inside `.relevo-worktrees/<repository>-<issue>`, the state folder of that name when it exists;
 * otherwise null. A written one that cannot be used comes first, also over the variable (`placeProblem` says why). Never throws.
 */
export function progressDir({ env = process.env, cwd = process.cwd(), exists = existsSync } = {}) {
  try {
    const set = env?.RELEVO_PROGRESS_DIR;
    const written = writtenOver(cwd);
    if (written && (!set || placeProblem(written))) return written;
    if (set) return set;
    const parts = resolve(cwd).split(sep);
    const at = parts.lastIndexOf(WORKTREES_FOLDER);
    const name = at === -1 ? undefined : parts[at + 1];
    if (!name || name === STATE_FOLDER || !/^.+-\d+$/.test(name)) return null;
    const dir = join(parts.slice(0, at + 1).join(sep) || sep, STATE_FOLDER, name);
    return exists(dir) ? dir : null;
  } catch {
    return null;
  }
}

/** Empties and creates a state folder, so a new build replaces the state of the last one; its owner stays. True when it is there; never throws. */
export function resetStateDir(dir) {
  try {
    const mark = join(dir, OWNER_FILE);
    const owner = existsSync(mark) ? readFileSync(mark, 'utf8') : null;
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    if (owner !== null) writeFileSync(mark, owner);
    return true;
  } catch {
    return false;
  }
}
