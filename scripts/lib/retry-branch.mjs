// A retry and the branch of its issue. Only `deleteBranch` destroys, and only a branch a person said yes to.
// A files project (`local`) has local branches only.

import { execFileSync } from 'node:child_process';
import { pickLanguage } from './language.mjs';
import { quote } from './resume-check.mjs';

const defaultGit = (args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

export function issueBranches({ issue, local = false, git = defaultGit }) {
  const pattern = `feature/${issue}-*`;
  const out = local ? git(['branch', '--list', pattern, '--format=%(refname:short)']) : git(['ls-remote', '--heads', 'origin', `refs/heads/${pattern}`]);
  return out.split('\n').map((line) => (local ? line : line.split('\trefs/heads/')[1] ?? '').trim()).filter(Boolean);
}

export function retryableBranches({ issue, local = false, git = defaultGit }) {
  const here = issueBranches({ issue, local: true, git });
  return local ? here : [...new Set([...issueBranches({ issue, git }), ...here])];
}

/** The worktree that has `branch` checked out, or null. */
export function worktreeHolding({ branch, git = defaultGit }) {
  let folder = null;
  for (const line of git(['worktree', 'list', '--porcelain']).split('\n')) {
    if (line.startsWith('worktree ')) folder = line.slice('worktree '.length);
    else if (line === `branch refs/heads/${branch}`) return folder;
  }
  return null;
}

/** A branch a worktree holds cannot be deleted, so nothing is. */
export const heldBranch = ({ issue, branch, folder }) => `#${issue}: the worktree ${folder} holds the branch ${branch}, so nothing was deleted. Switch that folder to another branch or remove it, then run /relevo:go ${issue} --retry again`;

/** A name Relevo gives? A pushed `$(...)` must never be pasted into a command. */
export const isRelevoBranch = (issue, branch) => new RegExp(`^feature/${issue}-[A-Za-z0-9._-]+$`).test(branch);

/** A branch of the issue that a retry neither asks about nor deletes. */
export const foreignBranch = ({ issue, branch }) => `#${issue} has the branch ${quote(branch, 200)}, which is not a branch Relevo made (Relevo never uses some of its characters), so nothing was deleted. A person renames or deletes it, then runs /relevo:go ${issue} --retry again`;

/** Deletes `branch`, remote and local, only if it is one of that issue. */
export function deleteBranch({ issue, branch, local = false, git = defaultGit }) {
  if (!isRelevoBranch(issue, branch) || !retryableBranches({ issue, local, git }).includes(branch)) {
    throw new Error(`"${branch}" is not a branch of #${issue}: nothing was deleted`);
  }
  const here = issueBranches({ issue, local: true, git }).includes(branch);
  const folder = here ? worktreeHolding({ branch, git }) : null;
  if (folder) throw new Error(heldBranch({ issue, branch, folder }));
  if (!local && issueBranches({ issue, git }).includes(branch)) git(['push', 'origin', '--delete', branch]);
  if (here) git(['branch', '-D', branch]);
}

/** The plan with the retry of `issue` held until a yes to deleting `branch`. */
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

/** Starting over on the web: no branch deletion, and a new `ready`. */
export function webRetry({ issue, branch = null, repo = null, language = 'en' }) {
  const name = branch ? quote(branch, 200) : null;
  if (pickLanguage(language) === 'es') {
    const page = repo ? branchesPage(repo) : 'la página de ramas del repositorio';
    return `#${issue}: una sesión en la web no puede ${name ? `borrar la rama ${name}, así que bórrala en ${page}, luego ` : 'construirlo de nuevo con la aprobación anterior, así que '}pon ready otra vez en #${issue} (quítala primero si está puesta) y ejecuta /relevo:go ${issue} sin --retry`;
  }
  return `#${issue}: a session on the web cannot ${name ? `delete the branch ${name}, so delete it on ${branchesPage(repo)}, then ` : 'build it again on the old approval, so '}apply ready again on #${issue} (remove it first if it is there) and run /relevo:go ${issue} without --retry`;
}

/** The recovery's command, refused all the same; it names no other. */
export const contradiction = ({ issue, reason = null }) => `#${issue}: the recovery gave this command and it is refused${reason ? ` (${reason})` : ''}. This is a defect of Relevo: nothing was changed, report it`;
