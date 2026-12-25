// What the working tree looked like when the agent was about to start. The install step of a build (`flutter pub get`,
// `npm ci`) can rewrite a lockfile, and `worktree.setup` can write files or links that git does not ignore, and a rescue
// or a checkpoint that finds that file changed would take it for work of the agent: the safe commit refuses a dependency
// file the issue did not list, and refuses the whole commit with it, so the real work would be lost with it. The baseline
// records, for each file that already differed from the commit before the agent started, a fingerprint of its content (of
// a link, the target it names). Afterwards a file that still has that fingerprint was not touched by the agent and is left
// out. A file the agent changed again has another fingerprint and stays in, so the scans judge it as they judge any change.
//
// Kept under $RELEVO_PROGRESS_DIR, outside the working tree. A restricted file is never opened: it has no fingerprint,
// so it is never left out. A path that cannot be read is left out of the record, and a record that cannot be taken or read is
// empty: what is not recorded stays in (the safe side).
//
// `git(args) -> stdout` is injected so the logic can be tested; it throws when git fails.

import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseStatus } from './checkout-check.mjs';
import { statusPaths } from './rescue-work.mjs';
import { isRestricted, restrictedListFromText } from './restricted-paths.mjs';
import { withRunList } from './run-list.mjs';
import { progressDir } from './worktree-path.mjs';

export const BASELINE_FILE = 'tree-baseline.json';

/**
 * A fingerprint of what each path holds now, or null when it cannot be told (restricted, unreadable, a nested repository, a name that
 * is not valid UTF-8): Map(path -> fingerprint). A file is its content and, as git tracks it, whether it is executable (`x:`). A
 * symbolic link is `link:` and the target it names, and is never followed: a regular file of that same text has another
 * fingerprint. A path that is not there, also because a folder on its way is now a link or a file, is `gone`.
 */
export function fingerprints(git, paths, restricted) {
  const prints = new Map(paths.map((path) => [path, null]));
  const files = [];
  let top = null;
  for (const path of prints.keys()) {
    // U+FFFD is what a byte that is not UTF-8 was read as: the real name is not known, and nothing would be found under this one.
    if (isRestricted(path, restricted) || path.includes('\uFFFD')) continue;
    try {
      top ??= topOf(git);
      const { stat, at, behind } = entryOf(top, path);
      if (behind || !stat) prints.set(path, 'gone');
      else if (stat.isSymbolicLink()) prints.set(path, `link:${readlinkSync(at, 'buffer').toString('base64')}`);
      // Anything else is no content to hash: a folder is a nested repository, and a pipe would never end.
      else if (stat.isFile()) files.push({ path, mode: stat.mode & 0o100 ? 'x:' : '' });
    } catch {
      // unreadable: null
    }
  }
  // From the top: the names are relative to it, and the folder of this process may hold another file of the same name.
  const inTop = (args) => git(['-C', top, ...args]);
  for (const group of groups(files)) {
    for (const [i, hash] of hashes(inTop, group.map((file) => file.path)).entries()) {
      if (hash) prints.set(group[i].path, `${group[i].mode}${hash}`);
    }
  }
  return prints;
}

// One git process per group, not per file: a preparation can leave thousands. The command line has a length limit.
function groups(files) {
  const all = [];
  let length = Infinity;
  for (const file of files) {
    if (length + file.path.length > 6000) {
      all.push([]);
      length = 0;
    }
    all.at(-1).push(file);
    length += file.path.length + 1;
  }
  return all;
}

// A group that git refuses as a whole (one unreadable file) is read path by path.
function hashes(git, paths) {
  try {
    const found = git(['hash-object', '--', ...paths]).trim().split('\n');
    if (found.length === paths.length) return found;
  } catch {
    // below
  }
  return paths.map((path) => {
    try {
      return git(['hash-object', '--', path]).trim();
    } catch {
      return null;
    }
  });
}

// The top of the working tree, which need not be the folder of this process.
function topOf(git) {
  const top = git(['rev-parse', '--show-toplevel']).trim();
  // A top that cannot be seen from here (a path git writes in its own way) would make every path read as deleted.
  if (!top || !lstatSync(top, { throwIfNoEntry: false })) throw new Error('no working tree');
  return top;
}

// What is at `path` under `top`, without following any link. `behind`: a folder on the way is now a link or a file. Throws when it
// cannot be told.
function entryOf(top, path) {
  const parts = path.split('/').filter(Boolean);
  const name = parts.pop();
  let at = top;
  for (const part of parts) {
    at = join(at, part);
    const folder = lstatSync(at, { throwIfNoEntry: false });
    if (!folder?.isDirectory()) return { behind: Boolean(folder) };
  }
  at = join(at, name);
  return { at, behind: false, stat: lstatSync(at, { throwIfNoEntry: false }) };
}

const differing = (git) => statusPaths(git(['status', '--porcelain=v1', '-z', '--untracked-files=all']));

/** { path: fingerprint } for every file that differs from the commit right now, also under the folders a rescue leaves out. */
export function takeBaseline(git, restricted) {
  const paths = differing(git);
  return Object.fromEntries([...fingerprints(git, paths, restricted)].filter(([, print]) => print));
}

export function saveBaseline(dir, baseline) {
  if (!dir) return false;
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, BASELINE_FILE), JSON.stringify(baseline));
    return true;
  } catch {
    return false;
  }
}

/** The saved baseline, or {} when there is none or it cannot be read. Only string fingerprints are kept. */
export function loadBaseline(dir) {
  if (!dir) return {};
  try {
    const raw = JSON.parse(readFileSync(join(dir, BASELINE_FILE), 'utf8'));
    return Object.fromEntries(Object.entries(raw).filter(([path, print]) => typeof path === 'string' && typeof print === 'string'));
  } catch {
    return {};
  }
}

// A file may be named `constructor`: only what the record itself holds is in it.
const isRecorded = (baseline, path) => Object.hasOwn(baseline ?? {}, path);

/** The paths the agent changed: those not in the baseline, or whose content is no longer the one recorded. */
export function changedSince(paths, baseline, git, restricted) {
  const now = fingerprints(git, paths.filter((path) => isRecorded(baseline, path)), restricted);
  return paths.filter((path) => !isRecorded(baseline, path) || now.get(path) !== baseline[path]);
}

/**
 * Before a worktree is prepared again: the paths it holds changed that no preparation left so, not in the record or no longer as
 * recorded. They are the person's, and `recordTreeBaseline` never records them, also when the preparation changes them further.
 */
export const heldPaths = (git, baseline, restricted) => changedSince(differing(git), baseline, git, restricted);

/**
 * What removing a worktree would lose, as far as git shows it: every changed path, also under the folders that a rescue leaves out
 * (`node_modules/` and the folders of Relevo), but what is still as the preparation left it. A staged change counts whatever the file
 * holds now: the index may hold something else. Throws when the status cannot be read, and the caller then keeps the worktree.
 */
export function changesBeyond(git, baseline, restricted) {
  const entries = parseStatus(git(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignore-submodules=none']));
  const differ = new Set(changedSince(entries.map(({ path }) => path), baseline, git, restricted));
  return entries
    .filter(({ code, path }) => (code !== '??' && (code[0] !== ' ' || /[RC]/.test(code[1]))) || differ.has(path))
    .map(({ path }) => path);
}

/**
 * The tracked files of the baseline that are still as the install left them: those `restoreLeftovers` puts back. A file that was
 * changed again, or staged, stays, and so does one only marked to be added (the index holds no content of it, so a restore would
 * empty it) and one behind a folder that is now a link or a file: git would remove that to write the file.
 */
export function leftoverPaths(git, baseline, restricted) {
  if (Object.keys(baseline).length === 0) return [];
  const listed = (...args) => git(['diff', '--name-only', '--no-renames', '-z', ...args]).split('\0').filter(Boolean);
  const staged = new Set(listed('--cached'));
  const candidates = listed('--diff-filter=a').filter((path) => !staged.has(path) && isRecorded(baseline, path));
  const now = fingerprints(git, candidates, restricted);
  let top = null; // asked once: there can be thousands of files
  return candidates.filter((path) => now.get(path) === baseline[path] && !entryOf((top ??= topOf(git)), path).behind);
}

/** Puts back the `leftoverPaths`, so that a kept worktree can move. Returns the paths restored. */
export function restoreLeftovers(git, baseline, restricted) {
  const paths = leftoverPaths(git, baseline, restricted);
  if (paths.length) git(['restore', '--worktree', '--', ...paths.map((path) => `:(top,literal)${path}`)]);
  return paths;
}

/**
 * The restrictions in force for a worktree: `given` (of the configuration in use), those of its own `relevo.yml` and those of
 * the configuration its run was started with (run-list.mjs, in the state folder beside it).
 */
export function restrictedIn(worktree, given = []) {
  const config = join(worktree, 'relevo.yml');
  let text = '';
  try {
    text = existsSync(config) ? readFileSync(config, 'utf8') : '';
  } catch {
    // `given`, or else the base list, still holds
  }
  // Without a file of its own, `given` alone: the base list would take back what `restricted_paths_allow` exempted.
  const list = text === '' && given.length > 0 ? given : [...new Set([...restrictedListFromText(text), ...given])];
  return withRunList(list, progressDir({ env: {}, cwd: worktree }));
}

/**
 * Record the baseline of a worktree that was just prepared (install, `worktree.setup`), into the state folder `dir`: what the cloud does with
 * `tree-baseline.mjs record`, for a local build. `held` (`heldPaths`, taken before the preparation) is left out; null, when it could
 * not be told, records nothing and keeps the earlier record. Returns how many files were recorded, or null when it could not be done
 * (every change that is not in the record then counts). Never throws.
 */
export function recordTreeBaseline({ worktree, dir, restricted = [], held = [] }) {
  if (held === null) return null;
  try {
    const git = (args) => execFileSync('git', args, { cwd: worktree, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
    const theirs = new Set(held);
    const baseline = Object.fromEntries(Object.entries(takeBaseline(git, restrictedIn(worktree, restricted))).filter(([path]) => !theirs.has(path)));
    return saveBaseline(dir, baseline) ? Object.keys(baseline).length : null;
  } catch {
    return null;
  }
}
