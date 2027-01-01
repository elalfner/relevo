// Keeps the work of a run that was cut. When the runner stops the agent (turn or cost limit) or the job is cancelled or
// times out, the failure path of `go` never runs, so the work lives only in the working tree of the runner. A step that
// always runs calls this to commit and push it. Implements "The work is kept when the runner cuts the run" of the go
// specification.
//
// It commits through `commitChange`, so it has the same refusals as any commit of Relevo: protected paths, restricted
// files, temporary markers and credentials. It pushes only after a commit (or when earlier commits of the branch were
// never pushed), never with force, and only as a fast-forward of what the remote has: it overwrites nothing.
//
// `git(args) -> stdout` is injected so the logic can be tested; it throws when git fails.

import { commitChange, refusalText } from './commit-change.mjs';
import { unfinished } from './resume-check.mjs';
import { baseRef } from './base-ref.mjs';
import { isCheckpoint, tasksOf, withIssueHash, withTasks, wipSubject } from './wip-commit.mjs';
import { doneTaskIds } from './task-groups.mjs';
import { readFileSync } from './guarded-fs.mjs';
import { changedSince } from './tree-baseline.mjs';

// What a run leaves in the working tree that is not the work: tools and the folders of the Relevo scripts.
const NOT_WORK = [/^node_modules\//, /^\.relevo-(receipt|plugin|design)\//];
const NAME_RE = /^[A-Za-z0-9._/-]+$/;

/**
 * Every path of `git status --porcelain=v1 -z`: a renamed or copied file gives its new path and its old one. The mark is in either
 * column: the second one for a file that was renamed and only marked with `git add --intent-to-add`.
 */
export function statusPaths(porcelainZ) {
  const parts = String(porcelainZ ?? '').split('\0');
  const paths = [];
  for (let i = 0; i < parts.length; i += 1) {
    const entry = parts[i];
    if (entry.length < 4) continue;
    paths.push(entry.slice(3));
    if (/[RC]/.test(entry.slice(0, 2))) {
      i += 1;
      if (parts[i]) paths.push(parts[i]);
    }
  }
  return [...new Set(paths)];
}

/** The `statusPaths` that are work: what tools and Relevo leave is out. */
export const changedPaths = (porcelainZ) => statusPaths(porcelainZ).filter((p) => !NOT_WORK.some((re) => re.test(p)));

/** The decision of the workflow is data: only what looks like a name or a number is read from it. */
export function readDecision(b64) {
  try {
    const d = JSON.parse(Buffer.from(String(b64 ?? ''), 'base64').toString('utf8'));
    const name = (v) => (typeof v === 'string' && NAME_RE.test(v) && !v.includes('..') ? v : null);
    const issue = Number.isInteger(d.issue) && d.issue > 0 ? d.issue : null;
    const allow = Array.isArray(d.allow_paths) ? d.allow_paths.filter((p) => typeof p === 'string' && p.trim() && !p.startsWith('-')) : [];
    const path = typeof d.path === 'string' && !d.path.includes('..') && !d.path.startsWith('-') ? d.path : null;
    if (issue === null || name(d.branch) === null) return null;
    const issueHash = typeof d.issue_hash === 'string' && /^[0-9a-f]{64}$/.test(d.issue_hash) ? d.issue_hash : null;
    return { issue, branch: name(d.branch), base: name(d.base), change: name(d.change_id), within: path, allow, issueHash };
  } catch {
    return null;
  }
}

/**
 * The tasks that the commit of a run stopped at a limit holds: the ones checked in the `tasks.md` of the change, in the working tree,
 * that no commit of the branch over the base already names (a checkpoint, or an earlier limit commit). It is what the boxes say, read
 * when the run cannot say anything more. `[]` for no task, and for anything that cannot be read (no change, no base, no file, a git
 * error): the commit is then made as it always was.
 */
export function limitTasks({ git, decision, local = false }) {
  try {
    if (!decision.change || !decision.base) return [];
    const done = doneTaskIds(readFileSync(`openspec/changes/${decision.change}/tasks.md`, 'utf8'));
    if (done.length === 0) return [];
    const named = namedTasks(git, decision, local);
    return done.filter((id) => !named.has(id));
  } catch {
    return [];
  }
}

/** The task numbers that the commits of the branch over the base name in their `Relevo-Tasks:` trailer. Throws when git fails. */
export function namedTasks(git, decision, local = false) {
  return new Set(git(['log', '--format=%b%x1e', `${local ? '' : 'origin/'}${decision.base}..HEAD`]).split('\x1e').flatMap((body) => tasksOf(body)));
}

/**
 * Commit and push what a cut run left, or what a group of tasks just finished (a checkpoint). Returns
 * { state, branch, files, commit, detail }:
 *   kept        the work is on the branch of the issue on the remote; with `unfinished`, it is only a specification with no tasks.md
 *   unsafe      a commit was refused (protected path, restricted file, marker or credential): nothing was pushed
 *   not_pushed  the commit was made (or there was one) but the push failed
 *   existing    the remote branch has commits that this branch lacks: it was not touched
 *   nothing     there was nothing to keep (the run is on a branch that is not the issue's and holds no edits)
 * The branch may already be on the remote because of the checkpoints of this same run: a push that is a fast-forward of
 * the remote tip is allowed, and any other push is refused, so nothing is ever overwritten.
 *   baseline  { path: fingerprint } of what the install step left in the working tree before the agent started: a file still
 *             at that content is not work of the agent and is left out (see tree-baseline.mjs)
 *   tasks    the numbers of the tasks of the group (a checkpoint): they go in as a trailer, so the checkpoint is found by them and not by its number
 *            Without them, and without a `subject`, the commit of a run cut at a limit names the tasks that are checked and that no commit names yet (`limitTasks`).
 *   subject  the subject of the commit (`wip: stopped by limit (#N)` by default); the hash of the issue text goes in as a trailer
 *   onRefused  called with what `commitChange` found when it refuses the commit
 */
export function rescueWork({ git, decision, rulesFile = null, platformPaths = [], restricted, subject = null, tasks = null, baseline = {}, local = false, onRefused = null }) {
  const result = (state, extra = {}) => ({ state, branch: decision.branch, files: 0, commit: null, detail: '', ...extra });
  let current;
  try {
    current = git(['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  } catch (error) {
    return result('not_pushed', { detail: `git could not read the branch: ${firstLine(error)}` });
  }
  if (current !== decision.branch) {
    // The run never moved to the branch of the issue. The working tree of a runner is gone when the job ends, so the edits
    // are carried to a new branch, from where the run stands, and committed there. On the base branch (or a detached head)
    // that branch is the issue's; anywhere else, or when the issue's branch already exists here, it is a separate
    // `rescue/<branch>` so that nothing of another branch is mixed with the issue. The base branch is never committed to.
    let left = 0;
    let exists = false;
    try {
      left = changedSince(changedPaths(git(['status', '--porcelain=v1', '-z', '--untracked-files=all'])), baseline, git, restricted).length;
      try {
        git(['rev-parse', '--verify', '-q', `refs/heads/${decision.branch}`]);
        exists = true;
      } catch { /* no such local branch */ }
    } catch { /* the count is only information */ }
    const onBase = current === 'HEAD' || (decision.base !== null && current === decision.base);
    if (left === 0) return result('nothing', { detail: `the branch of the issue was not created (the run is on ${current || 'no branch'})` });
    const target = onBase && !exists ? decision.branch : `rescue/${decision.branch}`;
    try {
      git(['checkout', '-b', target]);
    } catch (error) {
      return result('not_pushed', { files: left, detail: `the branch ${target} could not be created to keep ${left} changed file(s): ${firstLine(error)}` });
    }
    decision = { ...decision, branch: target };
  }

  // A repository with no remote (a files project) cannot push: the commits are made and kept here, and the state says so.
  // `local` is a files project, which compares with its own branches whether or not a remote exists.
  let remoteless = local;
  if (!remoteless) {
    try {
      remoteless = git(['remote']).trim() === '';
    } catch { /* an unreadable remote list is treated as a remote that exists */ }
  }

  try {
    if (remoteless) throw Object.assign(new Error('no remote'), { skip: true });
    const tip = git(['ls-remote', '--heads', 'origin', decision.branch]).trim().split(/\s+/)[0];
    if (tip) {
      // A remote tip that this branch contains is the work of this run (its checkpoints): pushing is a fast-forward. Any
      // other, including a commit this clone does not even have, belongs to someone else and is left alone.
      let contained = false;
      try {
        git(['merge-base', '--is-ancestor', tip, 'HEAD']);
        contained = true;
      } catch { /* not an ancestor, or an object this clone does not have */ }
      if (!contained) return result('existing', { detail: 'the branch is already on the remote with commits this run does not have, so it was not touched' });
    }
  } catch (error) {
    if (!error.skip) return result('not_pushed', { detail: `git could not ask the remote: ${firstLine(error)}` });
  }

  let paths;
  let ahead = 0;
  try {
    paths = changedSince(changedPaths(git(['status', '--porcelain=v1', '-z', '--untracked-files=all'])), baseline, git, restricted);
    if (decision.base) ahead = Number(git(['rev-list', '--count', `${remoteless ? '' : 'origin/'}${decision.base}..HEAD`]).trim()) || 0;
  } catch (error) {
    return result('not_pushed', { detail: `git could not read the working tree: ${firstLine(error)}` });
  }
  if (paths.length === 0 && ahead === 0) return result('nothing', { detail: 'the working tree has nothing to keep' });

  let commit = null;
  if (paths.length > 0) {
    let committed;
    try {
      committed = commitChange({
        git, message: withTasks(withIssueHash(subject ?? wipSubject(decision.issue, 'limit'), decision.issueHash), tasks ?? (subject === null ? limitTasks({ git, decision, local: remoteless }) : null)), paths, allow: decision.allow, rulesFile, platformPaths,
        within: decision.within, change: decision.change, restricted,
      });
    } catch (error) {
      return result('not_pushed', { files: paths.length, detail: `the commit failed: ${firstLine(error)}` });
    }
    if (!committed.ok) {
      onRefused?.(committed);
      return result('unsafe', { files: paths.length, detail: refusalText(committed) });
    }
    commit = committed.commit;
  }

  if (remoteless) {
    // With no file left to commit, what the branch holds is already kept: there is nowhere to push it.
    if (commit === null) return result('nothing', { detail: 'the commits of the branch are kept in this repository' });
    return result('not_pushed', { files: paths.length, commit, detail: 'there is no remote: the commits are kept in this repository' });
  }

  try {
    git(['push', '-u', 'origin', decision.branch]);
  } catch (error) {
    return result('not_pushed', { files: paths.length, commit, detail: `the push failed: ${firstLine(error)}` });
  }
  // A run that was not on the branch of the issue keeps its work on another, which no later run reads.
  const bare = decision.base !== null && !decision.branch.startsWith('rescue/') && unfinished({ git, range: `${baseRef({ tracker: 'github' }, decision.base)}...HEAD`, issue: decision.issue });
  return result('kept', { files: paths.length, commit, detail: commit ? `committed ${paths.length} file(s) as ${commit}` : 'the commits of the branch were pushed', ...checkpointsOf(git, decision, remoteless), ...(bare ? { unfinished: true } : {}) });
}

/**
 * The number of checkpoints the branch holds over the base, counted with the rule of the resume check, for the comment of a run
 * that was cut: `{ checkpoints }`, or `{}` when it cannot be counted (no base, a branch of its own, a git error). An unknown is
 * never reported as 0, which the comment reads as "no checkpoint was saved".
 */
function checkpointsOf(git, decision, local = false) {
  if (decision.base === null || decision.branch.startsWith('rescue/')) return {};
  try {
    const subjects = git(['log', '--format=%s', `${local ? '' : 'origin/'}${decision.base}..HEAD`]).split('\n');
    return { checkpoints: subjects.filter((subject) => isCheckpoint(subject, decision.issue)).length };
  } catch {
    return {};
  }
}

function firstLine(error) {
  return String(error?.stderr || error?.message || error).trim().split('\n')[0].slice(0, 200);
}
