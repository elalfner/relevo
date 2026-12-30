// Before a switch: moves each untracked path that sits where the other commit tracks a path, and that git ignores or that is still
// as the preparation left it (tree-baseline.mjs), into a folder of its own inside the git folder. git would overwrite an ignored one
// without a word, or, told not to, refuse for ever over a file that the install step or `worktree.setup` writes again. Nothing is
// deleted or overwritten, and no symbolic link is followed. A restricted file is never moved: in the backup no rule of the list
// would name it, and its read denial would be gone.

import { chmodSync, constants, copyFileSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readlinkSync, renameSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isRestricted } from './restricted-paths.mjs';
import { quote } from './resume-check.mjs';
import { fingerprints } from './tree-baseline.mjs';

/** The first part of `path` that is there and is no folder, or `path` itself when it is there; null when the place is free. */
function inTheWay(top, path) {
  const parts = path.split('/');
  for (let n = 1; n <= parts.length; n += 1) {
    const part = parts.slice(0, n).join('/');
    const entry = lstatSync(join(top, part), { throwIfNoEntry: false });
    if (!entry) return null;
    if (!entry.isDirectory() || n === parts.length) return part;
  }
}

/** `path` and, for a folder, all that it holds. A link is not followed. */
function withContents(top, path) {
  if (!lstatSync(join(top, path)).isDirectory()) return [path];
  return [path, ...readdirSync(join(top, path)).flatMap((name) => withContents(top, `${path}/${name}`))];
}

/** Copies a file, a link or a folder to a free place, with its mode. A link stays a link: `cpSync` fails on one that leads nowhere. */
function copy(from, to) {
  const entry = lstatSync(from);
  if (entry.isSymbolicLink()) return symlinkSync(readlinkSync(from), to);
  if (entry.isDirectory()) {
    mkdirSync(to);
    readdirSync(from).forEach((name) => copy(join(from, name), join(to, name)));
  } else copyFileSync(from, to, constants.COPYFILE_EXCL);
  chmodSync(to, entry.mode & 0o7777);
}

/** Removes a file, a link or a folder. A link goes by itself: `rmSync` of some Node versions leaves one that leads nowhere. */
function remove(path) {
  if (lstatSync(path).isSymbolicLink()) unlinkSync(path);
  else rmSync(path, { recursive: true });
}

/** A rename or, when `to` is on another file system, a copy and only then the removal of `from`. It writes over nothing. */
function move(from, to, rename) {
  try {
    rename(from, to);
    return;
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
  }
  if (lstatSync(to, { throwIfNoEntry: false })) throw new Error(`${quote(to, 400)} is there already`);
  try {
    copy(from, to);
  } catch (error) {
    rmSync(to, { recursive: true, force: true }); // a part of a copy, made just now
    throw error;
  }
  try {
    remove(from);
  } catch (error) {
    error.message = `copied to ${to}, but not removed: ${error.message}`;
    throw error;
  }
}

/**
 * Makes room for the step from HEAD to `ref`. Each path is added to `moved` as soon as it has moved, so that the caller can put
 * back what did move when a later one, or the step itself, fails. The backup is in the common git folder: the one of a linked
 * worktree goes away with the worktree. With a restricted file that git ignores in the way, it moves nothing and throws; an untracked
 * one that git does not ignore is never moved, and the switch refuses it. With `ignored: false` only what the preparation left is
 * moved, and an ignored file in the way is left for the switch to refuse.
 */
export function setAside({ git, ref, moved, restricted, baseline = {}, ignored = true, rename = renameSync }) {
  const [top, commonDir] = git(['rev-parse', '--path-format=absolute', '--show-toplevel', '--git-common-dir']).trim().split('\n');
  const written = git(['diff', '--name-only', '--no-renames', '-z', '--diff-filter=AMT', 'HEAD', ref]).split('\0').filter(Boolean);
  const specs = [...new Set(written.map((path) => inTheWay(top, path)).filter(Boolean))].map((path) => `:(literal)${path}`);
  const inTop = (args) => git(['-C', top, ...args]);
  const others = (...only) => {
    const found = [];
    // In groups: the command line has a length limit.
    for (let i = 0; i < specs.length; i += 500) {
      found.push(...inTop(['ls-files', '-z', '--others', ...only, '--exclude-standard', '--', ...specs.slice(i, i + 500)]).split('\0').filter(Boolean));
    }
    return found;
  };
  // Not ignored, and still as recorded. A restricted file has no fingerprint, so it never matches.
  const recorded = others().filter((path) => Object.hasOwn(baseline, path));
  const now = fingerprints(inTop, recorded, restricted);
  const left = recorded.filter((path) => now.get(path) === baseline[path]);
  const found = [...(ignored ? others('--ignored') : []), ...left];
  if (found.length === 0) return;
  const paths = found.map((listed) => listed.replace(/\/$/, '')); // a repository nested in an ignored folder is listed as a folder
  const held = paths.flatMap((path) => withContents(top, path)).find((path) => isRestricted(path, restricted));
  if (held) throw new Error(`${quote(held, 200)} is a restricted file in the way of the branch, so it is not moved: move it yourself and run again`);
  const root = join(commonDir, 'relevo', 'set-aside');
  mkdirSync(root, { recursive: true });
  const backup = mkdtempSync(join(root, `${new Date().toISOString().replace(/[:.]/g, '-')}-`));
  for (const path of paths) {
    mkdirSync(dirname(join(backup, path)), { recursive: true });
    move(join(top, path), join(backup, path), rename);
    moved.push({ top, path, backup });
  }
}

/** Puts each path of `moved` back, never over anything and never through a link. Returns those that stay in their backup. */
export function putBack(moved, rename = renameSync) {
  return [...moved].reverse().filter(({ top, path, backup }) => {
    if (inTheWay(top, path)) return true;
    try {
      mkdirSync(dirname(join(top, path)), { recursive: true });
      move(join(backup, path), join(top, path), rename);
      return false;
    } catch {
      return true;
    }
  });
}
