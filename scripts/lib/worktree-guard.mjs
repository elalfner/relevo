// The two questions every caller asks before it reads, moves or removes the worktree of a build. Implements "A kept folder that is
// no longer a worktree of the repository" and "Clean end and failure" of the execution-modes specification. Both fail safe: what
// cannot be told keeps the folder and leaves it alone.
//
// `git(args, cwd) -> stdout` is injected; it throws when git fails.

import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { changesBeyond, loadBaseline, restrictedIn } from './tree-baseline.mjs';
import { recordProblem } from './run-list.mjs';
import { createdPath, stateOf } from './worktree-path.mjs';

/** In the state folder: a run entered the worktree again, so it is never removed for it. Written by `claimEndedRun`. */
export const REUSED_FILE = 'reused';

const real = (path) => {
  try {
    return realpathSync.native(path);
  } catch {
    return resolve(path);
  }
};

/**
 * Whether git, asked inside `worktree`, answers for that very folder, as a linked worktree of the repository of `repoRoot`. A folder
 * that lost its `.git` is answered for by whatever repository holds it, and one that was replaced by another one. A copy of a
 * worktree shares its head and index with it: the folder of its git files names the one it was made for (`gitdir`).
 */
export function isWorktreeOf({ git, worktree, repoRoot }) {
  try {
    const ask = (cwd, ...what) => String(git(['rev-parse', '--path-format=absolute', ...what], cwd)).trim().split('\n').map(real);
    const [top, own, common] = ask(worktree, '--show-toplevel', '--git-dir', '--git-common-dir');
    const [theirs] = ask(repoRoot, '--git-common-dir');
    const madeFor = dirname(resolve(own, readFileSync(join(own, 'gitdir'), 'utf8').trim()));
    return top === real(worktree) && common === theirs && own !== common && real(madeFor) === real(worktree);
  } catch {
    return false;
  }
}

export const notAWorktree = (worktree) => `${worktree} is not a worktree of this repository (its link to it is lost, or something else is there), so nothing in it was read or changed through git. Keep what you need from it, move it away or delete it, and run git worktree prune`;

/** Whether a branch, of this machine or of the remote, holds the commit the worktree is on. Throws when git cannot be read. */
export const onARef = (git, worktree) => String(git(['for-each-ref', '--count=1', '--contains', 'HEAD', 'refs/heads', 'refs/remotes'], worktree)).trim() !== '';

// The git folder of a submodule of a linked worktree is inside that worktree's own, or inside the folder of the submodule: removing the
// worktree deletes the commits made there, which the branch may name. `git worktree remove` refuses it too without `--force`.
function holdsSubmodule(git, worktree) {
  const modules = join(String(git(['rev-parse', '--path-format=absolute', '--git-dir'], worktree)).trim(), 'modules');
  if (existsSync(modules) && readdirSync(modules).length > 0) return true;
  return String(git(['ls-files', '--stage', '-z'], worktree)).split('\0')
    .some((entry) => entry.startsWith('160000 ') && existsSync(join(worktree, entry.slice(entry.indexOf('\t') + 1), '.git')));
}

/**
 * Why the worktree of an issue must not be removed, or null when removing it loses nothing that git shows: { code, reason }.
 * `repoRoot` is the folder that names the worktree, which may be gone; `here`, a folder of the repository that is there.
 * `baseline`: what the preparation left (that of the state folder by default).
 */
export function keptBecause({ git, worktree, repoRoot, here = repoRoot, issue, restricted, baseline = null }) {
  const because = (code, reason) => ({ code, reason });
  if (!isWorktreeOf({ git, worktree, repoRoot: here })) return because('foreign', 'it is not a worktree of this repository');
  const state = stateOf(repoRoot, issue, worktree);
  const damaged = recordProblem(state);
  if (damaged) return because('unread', damaged);
  try {
    if (holdsSubmodule(git, worktree)) return because('submodule', 'it holds a submodule that was initialised, and commits made inside it would be removed with it');
    // The file, not its contents: a marker that cannot be read holds it too.
    if (existsSync(createdPath(repoRoot, issue))) return because('held', 'review or fix made it');
    if (!onARef(git, worktree)) return because('orphans', 'it holds commits that no branch holds');
    if (changesBeyond((args) => git(args, worktree), baseline ?? loadBaseline(state), restrictedIn(worktree, restricted)).length > 0) return because('changes', 'it has changes that are not committed');
  } catch {
    return because('unread', 'git could not read it');
  }
  return existsSync(join(state, REUSED_FILE)) ? because('reused', 'a run entered it again') : null;
}

/** What to tell a person who has to clear the folder: `--force` only when `blocked` (`keptBecause`) is null, so it drops no work. */
export function removal(worktree, blocked) {
  if (!blocked) return `git worktree remove --force "${worktree}"`;
  if (blocked.code === 'submodule') return `save what it holds, also the commits inside its submodules that are not pushed, then delete the folder "${worktree}" and run git worktree prune`;
  const branch = blocked.code === 'orphans' ? `give its commits a branch (git -C "${worktree}" branch <name>), then ` : '';
  return `${branch}git worktree remove "${worktree}"`;
}
