// Stranded work: the work that the developer finished in the kept worktree of an issue and that no commit holds, because the
// commit guard refused the first checkpoint. Implements "Resume adopts the stranded work of a kept worktree" and "Stranded work
// that cannot be adopted is refused with the step to take" of the go specification.
//
// `assessStranded` decides, without changing anything that matters (the index is restored), whether `--resume` can adopt it:
//   none    no kept worktree with uncommitted work: `--resume` answers as it always did
//   adopt   the safe commit would accept the work
//   refuse  it would not, or the branch is not one that can be adopted: `message` names the path and the step, nothing was changed
// The scans are those of `commit-change.mjs` (dry run), so the two cannot disagree on the rules.
//
// `git(args) -> stdout` is bound to the worktree and injected so the logic can be tested; it throws when git fails.

import { realpathSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { commitChange } from './commit-change.mjs';
import { changedPaths } from './rescue-work.mjs';
import { changedSince, loadBaseline } from './tree-baseline.mjs';
import { isOwnCommit, wipSubject } from './wip-commit.mjs';
import { WORKTREES_FOLDER, placeIn, stateOf, worktreePath } from './worktree-path.mjs';

const REF = /^[A-Za-z0-9._/-]+$/;

/** The root of the main checkout from any of its worktrees: the parent of the common git folder. Throws when it cannot be read. */
export function mainRoot(git) {
  const common = git(['rev-parse', '--path-format=absolute', '--git-common-dir']).trim();
  return dirname(common);
}

/** The folder that names `path` as the worktree of the issue (`worktreePath` of it is `path`), or null when `path` is not one. Pure. */
export function rootOfWorktree(path, issue) {
  const name = basename(path);
  const suffix = `-${issue}`;
  if (basename(dirname(path)) !== WORKTREES_FOLDER || !name.endsWith(suffix) || name === suffix) return null;
  return join(dirname(dirname(path)), name.slice(0, -suffix.length));
}

const sameFolder = (one, other) => {
  try {
    return realpathSync.native(one) === realpathSync.native(other);
  } catch {
    return false;
  }
};

/**
 * `rootOfWorktree` for a worktree that is there: the folder that named it when its state folder was written, which a link does
 * not change, while that folder still leads to it; else the one its path gives.
 */
export function homeOf(path, issue) {
  const place = placeIn(path);
  const written = place && rootOfWorktree(join(dirname(dirname(place)), basename(place)), issue);
  return written && sameFolder(worktreePath(written, issue), path) ? written : rootOfWorktree(path, issue);
}

/**
 * The kept worktree of an issue, seen from any folder of the repository (`git` runs there): { worktree, root }, or null. `root` is
 * the folder that names it, where `go-local` ran: not the parent of the common git folder when that was a linked worktree or a
 * submodule, or with `--separate-git-dir`. Inside the worktree of the issue it is that one; else the one made from this folder, else
 * the one of the main checkout, and else one that git lists, made from another linked worktree. Every caller that looks for the
 * worktree of an issue asks here, so that they agree. Throws when git cannot be read.
 */
export function keptWorktree({ git, issue, exists }) {
  const top = git(['rev-parse', '--show-toplevel']).trim();
  const inside = homeOf(top, issue);
  if (inside) return { worktree: worktreePath(inside, issue), root: inside };
  for (const root of [top, mainRoot(git)]) {
    const worktree = worktreePath(root, issue);
    if (exists(worktree)) return { worktree, root };
  }
  for (const line of String(git(['worktree', 'list', '--porcelain'])).split('\n')) {
    const path = line.startsWith('worktree ') ? line.slice('worktree '.length) : null;
    const root = path ? homeOf(path, issue) : null;
    if (root && exists(path)) return { worktree: worktreePath(root, issue), root };
  }
  return null;
}

const none = { state: 'none' };
const refuse = (message, extra = {}) => ({ state: 'refuse', message, ...extra });

/** The refusal of a path or finding that the safe commit would refuse, with the step that fits. */
function refusalFor({ issue, violations, findings }) {
  const hard = violations.find((v) => v.tier === 'hard');
  if (hard) {
    return refuse(`#${issue} cannot be resumed: the stranded work includes the protected path ${hard.path} (${hard.rule}), which no run may change and no Allow-paths: line allows. A person makes that edit on the base branch and reverts the change in the worktree before running /relevo:go ${issue} again. Nothing was changed`, { path: hard.path, reason: 'protected path' });
  }
  const restricted = violations.find((v) => v.tier === 'restricted');
  if (restricted) {
    return refuse(`#${issue} cannot be resumed: the stranded work includes the restricted file ${restricted.path}. Such a file is never adopted: remove it from the worktree and run /relevo:go ${issue} again. The worktree was left as it is`, { path: restricted.path, reason: 'restricted file' });
  }
  const finding = findings[0];
  if (finding) {
    const what = finding.kind === 'marker' ? 'a temporary marker' : 'a possible credential';
    return refuse(`#${issue} cannot be resumed: ${finding.file ?? 'a file'}:${finding.line} holds ${what}. Such a file is never adopted: take it out of the worktree and run /relevo:go ${issue} again. The worktree was left as it is`, { path: finding.file ?? null, reason: what });
  }
  const outside = violations.filter((v) => v.tier === 'scope' || v.tier === 'soft');
  if (outside.length > 0) {
    const lines = outside.map((v) => `Allow-paths: ${v.path}`);
    return refuse(`#${issue} cannot be resumed: the stranded work includes ${outside.map((v) => v.path).join(', ')}, which the issue does not allow (${outside[0].tier === 'soft' ? 'a dependency file' : 'outside the platform'}). Add the line${lines.length > 1 ? 's' : ''} ${lines.map((l) => `\`${l}\``).join(', ')} with /relevo:issue ${issue} and run /relevo:go ${issue} again. The worktree was left as it is`, { path: outside[0].path, reason: outside[0].tier === 'soft' ? 'dependency file' : 'outside the platform' });
  }
  return refuse(`#${issue} cannot be resumed: the safe commit refused the stranded work. The worktree was left as it is`);
}

/**
 * Look at the kept worktree of the issue (`git` runs inside it).
 *   issue, base, local   the number, the base branch, and whether branches are local (a files project)
 *   allow, within, change, rulesFile, platformPaths, restricted   what the safe commit applies (the decision of the planner)
 *   baseline  what the install step left in the tree (tree-baseline.mjs): not work
 * Returns { state, paths?, branch?, message?, path?, reason? }.
 */
export function assessStranded({ git, issue, base, local = false, allow = [], within = null, change = null, rulesFile = null, platformPaths = [], restricted, baseline = {} }) {
  let paths;
  try {
    paths = changedSince(changedPaths(git(['status', '--porcelain=v1', '-z', '--untracked-files=all'])), baseline, git, restricted);
  } catch (error) {
    return refuse(`#${issue} cannot be resumed: the worktree could not be read (${String(error?.message ?? error).split('\n')[0].slice(0, 160)}). Nothing was changed; check it and run it again`);
  }
  if (paths.length === 0) return none;

  let branch;
  let log;
  try {
    branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).trim();
    if (!REF.test(base ?? '') || base.includes('..')) throw new Error('the base is not a plain name');
    log = git(['log', '--format=%s', `${local ? '' : 'origin/'}${base}..HEAD`]);
  } catch (error) {
    return refuse(`#${issue} cannot be resumed: the branch of the worktree could not be read (${String(error?.message ?? error).split('\n')[0].slice(0, 160)}). Nothing was claimed or changed; check it and run it again`);
  }
  if (!new RegExp(`^feature/${issue}-`).test(branch)) {
    return refuse(`#${issue} cannot be resumed: the kept worktree is on ${branch === 'HEAD' ? 'no branch' : `the branch ${branch}`}, not on the branch of the issue. Nothing was changed`);
  }
  const subjects = log.split('\n').map((s) => s.trim()).filter(Boolean);
  if (subjects.includes(wipSubject(issue))) {
    return refuse(`#${issue} cannot be resumed: the branch has a commit "${wipSubject(issue)}", so QA rejected earlier work. Run /relevo:fix ${issue} to correct it. Nothing was changed`);
  }
  const foreign = subjects.find((s) => !isOwnCommit(s, issue));
  if (foreign) {
    return refuse(`#${issue} cannot be resumed: a commit that is not one of Relevo's for this issue: "${foreign.slice(0, 80)}". The work is not adopted. Nothing was changed`);
  }

  let result;
  try {
    result = commitChange({ git, message: 'dry run', paths, allow, rulesFile, platformPaths, within, change, restricted, dryRun: true });
  } catch (error) {
    return refuse(`#${issue} cannot be resumed: the stranded work could not be checked (${String(error?.message ?? error).split('\n')[0].slice(0, 160)}). Nothing was changed`);
  }
  if (!result.ok) return refusalFor({ issue, violations: result.violations, findings: result.findings });
  return { state: 'adopt', paths, branch };
}

/** The baseline of the build of an issue, from its state folder next to the worktrees. */
export const baselineOf = (root, issue, worktree) => loadBaseline(stateOf(root, issue, worktree));

