// What a retry does with the branch of its issue, and what the planner says when the recovery of a failed build (recovery.mjs) and a
// command disagree. Implements "Retry asks once and deletes the branch" and "The wrong command says it once" of the recovery specification.
//
// Only `deleteBranch` destroys anything, and only the branch a person said yes to: `go-plan.mjs --retry --confirm-delete <branch>`.
// `git(args) -> stdout` is injected; it throws when it fails. A files project (`local`) has local branches, the others a remote.

import { execFileSync } from 'node:child_process';

const defaultGit = (args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** The branches of one issue. */
export function issueBranches({ issue, local = false, git = defaultGit }) {
  const pattern = `feature/${issue}-*`;
  const out = local ? git(['branch', '--list', pattern, '--format=%(refname:short)']) : git(['ls-remote', '--heads', 'origin', `refs/heads/${pattern}`]);
  return out.split('\n').map((line) => (local ? line : line.split('\trefs/heads/')[1] ?? '').trim()).filter(Boolean);
}

/** Deletes `branch`, only when it is a branch of that issue that exists under exactly that name. */
export function deleteBranch({ issue, branch, local = false, git = defaultGit }) {
  if (!new RegExp(`^feature/${issue}-[A-Za-z0-9._-]+$`).test(branch) || !issueBranches({ issue, local, git }).includes(branch)) {
    throw new Error(`"${branch}" is not a branch of #${issue}: nothing was deleted`);
  }
  git(local ? ['branch', '-D', branch] : ['push', 'origin', '--delete', branch]);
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
export const webRetry = ({ issue, branch = null, repo = null }) => `#${issue}: a session on the web cannot ${branch ? `delete the branch ${branch}, so delete it on ${branchesPage(repo)}, then ` : 'build it again on the old approval, so '}apply ready again on #${issue} (remove it first if it is there) and run /relevo:go ${issue} without --retry`;

/** A command that was the answer of the recovery and is refused all the same. It names no other command. */
export const contradiction = ({ issue, reason = null }) => `#${issue}: the recovery gave this command and it is refused${reason ? ` (${reason})` : ''}. This is a defect of Relevo: nothing was changed, report it`;
