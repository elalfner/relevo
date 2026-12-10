// May Relevo remove a worktree? Implements "What nothing would be lost means" of the issue-folder specification. One decision for
// `review`, `fix`, `ship` and the cleanup, so that they cannot disagree. Read-only: `inspectRemoval` removes nothing.
//
// A worktree is removable only when Relevo made it (it has a marker), it is not the main tree, locked or where the session is, and
// nothing in it would be lost: no uncommitted change or untracked file, every commit on the remote or in a merged pull request
// (in a project with no remote the commits stay in the local branch), no evidence waiting, and no restricted file that the main checkout
// lacks (compared by name; none is opened).
//
// Everything that touches the machine is injected:
//   deps.git(args, cwd) -> stdout (throws)   deps.marker() -> { worktree } | null   deps.restricted(folder) -> relative names of restricted files
//   deps.evidence(folder) -> { images: string[], openReview: boolean }   deps.mergedHeads(branch) -> commit ids of merged pull requests (throws offline)
import { parseWorktrees } from './branch-worktree.mjs';
import { baseRef, branchRef, localRefs } from './base-ref.mjs';

const lines = (text) => String(text).split('\n').filter((l) => l.trim());
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (items, max = 5) => `${items.slice(0, max).join(', ')}${items.length > max ? ` and ${items.length - max} more` : ''}`;

/** Whether the porcelain entry of `path` is locked. Pure. */
function isLocked(porcelain, path) {
  const entry = String(porcelain).split(/\n\s*\n/).find((b) => b.split('\n').includes(`worktree ${path}`));
  return Boolean(entry) && entry.split('\n').some((l) => l === 'locked' || l.startsWith('locked '));
}

/**
 * { removable, reasons }. `path` is the worktree, `branch` the branch of its issue, `session` the folder the session runs in.
 * `reasons` are plain sentences, empty when it can go. A reason that says the worktree is not Relevo's means it is never removed.
 */
export function inspectRemoval({ path, branch, config, session, deps }) {
  const reasons = [];
  let porcelain = '';
  try {
    porcelain = deps.git(['worktree', 'list', '--porcelain'], session);
  } catch {
    return { removable: false, reasons: ['could not list the worktrees'] };
  }
  const main = parseWorktrees(porcelain)[0]?.path;
  const marker = deps.marker();
  if (!marker || marker.worktree !== path) return { removable: false, reasons: ['Relevo did not create it'] };
  if (path === main) return { removable: false, reasons: ['it is the main working tree'] };
  if (isLocked(porcelain, path)) reasons.push('it is locked');
  if (session && (session === path || session.startsWith(`${path}/`))) reasons.push('this session is in it');

  try {
    const changed = lines(deps.git(['-C', path, 'status', '--porcelain', '--untracked-files=all'], session)).length;
    if (changed > 0) reasons.push(plural(changed, 'uncommitted change or untracked file', 'uncommitted changes or untracked files'));
  } catch {
    reasons.push('could not read its tree');
  }

  if (!localRefs(config)) {
    const remote = branchRef(config, branch);
    try {
      const head = deps.git(['-C', path, 'rev-parse', 'HEAD'], session).trim();
      let ahead;
      try {
        ahead = lines(deps.git(['-C', path, 'rev-list', `${remote}..HEAD`], session)).length;
      } catch {
        ahead = null; // the remote branch is gone: only a merge accounts for the commits
      }
      if (ahead !== 0) {
        const inBase = (() => {
          try {
            deps.git(['merge-base', '--is-ancestor', head, baseRef(config, config.branches.base)], path);
            return true;
          } catch {
            return false;
          }
        })();
        let merged = false;
        try {
          merged = deps.mergedHeads(branch).includes(head);
        } catch {
          reasons.push('could not read the pull request (no network?)');
          merged = true; // already explained
        }
        if (!inBase && !merged) reasons.push(ahead === null ? `its branch is not on the remote and its commits are in no merged pull request` : `${plural(ahead, 'commit', 'commits')} that ${ahead === 1 ? 'is' : 'are'} not on ${remote} or in a merged pull request`);
      }
    } catch {
      reasons.push('could not read its commits');
    }
  }

  const evidence = deps.evidence(path);
  if (evidence.openReview) reasons.push('it holds an open review');
  if (evidence.images.length > 0) reasons.push(`${plural(evidence.images.length, 'image is', 'images are')} still in evidence/ to attach (${list(evidence.images)})`);

  const mainHas = new Set(deps.restricted(main));
  const lacking = deps.restricted(path).filter((name) => !mainHas.has(name));
  if (lacking.length > 0) reasons.push(`it holds ${plural(lacking.length, 'restricted file', 'restricted files')} that the main checkout does not have (${list(lacking)}); Relevo never reads them, so a person decides`);

  return { removable: reasons.length === 0, reasons };
}

/**
 * Remove the worktree when `inspectRemoval` says nothing would be lost, without `--force`. { removed, reasons }.
 * `deps.clearMarker()` forgets the marker once it is gone.
 */
export function removeIfSafe({ path, branch, config, session, deps }) {
  const found = inspectRemoval({ path, branch, config, session, deps });
  if (!found.removable) return { removed: false, reasons: found.reasons };
  try {
    deps.git(['worktree', 'remove', path], session);
  } catch (err) {
    const why = String(err.stderr ?? err.message).trim().split('\n').find((l) => /^(fatal|error):/.test(l.trim())) ?? String(err.message).split('\n')[0];
    return { removed: false, reasons: [`git could not remove it: ${why.replace(/^(fatal|error):\s*/, '')}`] };
  }
  deps.clearMarker();
  return { removed: true, reasons: [] };
}
