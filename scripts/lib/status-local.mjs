// The builds that are running on this machine, for `status`. Implements "Status shows the builds of this machine" of the status
// specification. It reads the state folders beside the worktrees and never writes or interrupts anything.

import { existsSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { rootOfWorktree } from './stranded-work.mjs';
import { STATE_FOLDER, WORKTREES_FOLDER, stateDir, worktreePath } from './worktree-path.mjs';

// The builds named after this folder that have a state folder.
function namedHere(repoRoot) {
  const folder = join(dirname(repoRoot), WORKTREES_FOLDER, STATE_FOLDER);
  if (!existsSync(folder)) return [];
  const prefix = `${basename(repoRoot)}-`;
  return readdirSync(folder)
    .filter((name) => name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length)))
    .map((name) => ({ root: repoRoot, issue: Number(name.slice(prefix.length)) }));
}

// The worktrees of issues that git lists, also those made from another folder of the repository.
function listed(git) {
  try {
    return git(['worktree', 'list', '--porcelain']).split('\n').flatMap((line) => {
      const path = line.startsWith('worktree ') ? line.slice('worktree '.length) : '';
      const issue = /-(\d+)$/.exec(path)?.[1];
      const root = issue ? rootOfWorktree(path, issue) : null;
      return root ? [{ root, issue: Number(issue) }] : [];
    });
  } catch {
    return [];
  }
}

/**
 * [{ issue, phase, group, tasks, minutes, lastChangeMinutes }] for the builds of the repository at `repoRoot` that have a state
 * folder, a worktree and no end: the ones that are running. `state.snapshot` is injected (see `realState` of build-state.mjs), and
 * `git(args) -> stdout`, run in `repoRoot`. Never throws.
 */
export function readLocalBuilds({ repoRoot, state, now = Date.now(), git = null }) {
  try {
    const found = new Map([...namedHere(repoRoot), ...(git ? listed(git) : [])].map((e) => [worktreePath(e.root, e.issue), e]));
    return [...found]
      .map(([worktree, { root, issue }]) => {
        if (!existsSync(worktree)) return null;
        const snapshot = state.snapshot({ dir: stateDir(root, issue), worktree, changeId: null, now });
        if (!snapshot || snapshot.ended) return null;
        return {
          issue, phase: snapshot.phase, group: snapshot.group, tasks: snapshot.tasks, minutes: snapshot.minutes,
          lastChangeMinutes: snapshot.lastChange === null ? null : Math.max(0, Math.floor((now - snapshot.lastChange) / 60000)),
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.issue - b.issue);
  } catch {
    return [];
  }
}
