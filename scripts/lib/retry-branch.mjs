// What a retry does with the branch of its issue, and what the planner says when the recovery of a failed build (recovery.mjs) and a
// command disagree. Implements "Retry asks once and deletes the branch" and "The wrong command says it once" of the recovery specification.
//
// Only `deleteBranch` destroys anything, and only the branch a person said yes to: `go-plan.mjs --retry --confirm-delete <branch>`.
// `git(args) -> stdout` is injected; it throws when it fails. A files project (`local`) has local branches only, the others a
// remote and whatever this machine holds of it.

import { execFileSync } from 'node:child_process';
import { quote } from './resume-check.mjs';

const defaultGit = (args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** The branches of one issue. */
export function issueBranches({ issue, local = false, git = defaultGit }) {
  const pattern = `feature/${issue}-*`;
  const out = local ? git(['branch', '--list', pattern, '--format=%(refname:short)']) : git(['ls-remote', '--heads', 'origin', `refs/heads/${pattern}`]);
  return out.split('\n').map((line) => (local ? line : line.split('\trefs/heads/')[1] ?? '').trim()).filter(Boolean);
}

/** Every branch of the issue that a retry would delete: on the remote, and on this machine. */
export function retryableBranches({ issue, local = false, git = defaultGit }) {
  const here = issueBranches({ issue, local: true, git });
  return local ? here : [...new Set([...issueBranches({ issue, git }), ...here])];
}

/** The folder of the worktree that has `branch` checked out, or null. */
export function worktreeHolding({ branch, git = defaultGit }) {
  let folder = null;
  for (const line of git(['worktree', 'list', '--porcelain']).split('\n')) {
    if (line.startsWith('worktree ')) folder = line.slice('worktree '.length);
    else if (line === `branch refs/heads/${branch}`) return folder;
  }
  return null;
}

/** A branch that a worktree holds cannot be deleted, so nothing of the retry is. */
export const heldBranch = ({ issue, branch, folder }) => `#${issue}: the worktree ${folder} holds the branch ${branch}, so nothing was deleted. Switch that folder to another branch or remove it, then run /relevo:go ${issue} --retry again`;

/** Deletes `branch` on the remote and on this machine, only when it is a branch of that issue that exists under exactly that name. */
export function deleteBranch({ issue, branch, local = false, git = defaultGit }) {
  if (!new RegExp(`^feature/${issue}-[A-Za-z0-9._-]+$`).test(branch) || !retryableBranches({ issue, local, git }).includes(branch)) {
    throw new Error(`"${branch}" is not a branch of #${issue}: nothing was deleted`);
  }
  const here = issueBranches({ issue, local: true, git }).includes(branch);
  const folder = here ? worktreeHolding({ branch, git }) : null;
  if (folder) throw new Error(heldBranch({ issue, branch, folder }));
  if (!local && issueBranches({ issue, git }).includes(branch)) git(['push', 'origin', '--delete', branch]);
  if (here) git(['branch', '-D', branch]);
}

/** The result of the planner with the retry of `issue` held back until the person says yes to deleting `branch`. */
export function askToDelete(result, { issue, branch }) {
  const decisions = result.decisions.map((d) => (d.issue === issue && d.action === 'start'
    ? {
      issue,
      action: 'report',
      report: 'confirm_delete',
      branch,
      reason: `#${issue} has the branch ${branch}: building it again from the beginning deletes that branch and what is on it. Delete ${branch}?`,
      labels: { add: [], remove: [] },
      comment: null,
      assign: null,
    }
    : d));
  const summary = {};
  decisions.forEach((d) => { summary[d.action] = (summary[d.action] ?? 0) + 1; });
  return { ...result, decisions, summary };
}

/** `--retry` that meets a branch in a run nobody watches. */
export const unwatchedRetry = ({ issue, branch }) => `#${issue} has the branch ${branch}, and nothing is deleted in a run nobody watches: a person runs /relevo:go ${issue} --retry on a machine`;

const branchesPage = (repo) => (repo ? `https://github.com/${repo}/branches` : 'the branches page of the repository');

/** Starting over in a session on the web, which may not delete a branch and needs a new `ready` to build again. */
export const webRetry = ({ issue, branch = null, repo = null }) => `#${issue}: a session on the web cannot ${branch ? `delete the branch ${quote(branch, 200)}, so delete it on ${branchesPage(repo)}, then ` : 'build it again on the old approval, so '}apply ready again on #${issue} (remove it first if it is there) and run /relevo:go ${issue} without --retry`;

/** A command that was the answer of the recovery and is refused all the same. It names no other command. */
export const contradiction = ({ issue, reason = null }) => `#${issue}: the recovery gave this command and it is refused${reason ? ` (${reason})` : ''}. This is a defect of Relevo: nothing was changed, report it`;
