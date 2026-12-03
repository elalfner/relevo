// Keeps the work of a local build that was cut (a usage limit, a quota, a killed process). Implements "A local build cut by a limit keeps its work"
// of the execution-modes specification and "Resume saves the work of an old worktree before it continues" of the go specification.
//
// `localDecision` builds the decision that the planner would have given the run (the branch, the change, the platform folder, the
// `Allow-paths:` of the issue and the hash of its text), because a cut run has none. `isSaved` says whether the outcome of the rescue
// leaves nothing to lose, so the worktree may go and the issue may move on.

import { branchName, changeId } from './branch.mjs';
import { issueHash } from './issue-hash.mjs';
import { parseIssueBody } from './issue-parse.mjs';
import { resolvePlatform } from './platform-of.mjs';

/** { decision, planner }: `decision` for `runRescue`, `planner` (allow_paths, path, change_id) for `assessKept`. `current` is the branch of the worktree. */
export function localDecision({ issue, title, body, config, current }) {
  const platform = resolvePlatform({ platforms: config.platforms, body });
  const within = platform.ok ? platform.entry.path : null;
  const allow = parseIssueBody(body).allowPaths;
  const id = changeId(issue, title);
  // The branch of the worktree when it is the issue's; otherwise the one the issue would have, so the rescue carries the work there.
  const branch = new RegExp(`^feature/${issue}-`).test(current ?? '') ? current : branchName(issue, title);
  return {
    decision: { issue, branch, base: config.branches.base, change: id, within, allow, issueHash: issueHash({ title, body }) },
    planner: { allow_paths: allow, path: within, change_id: id },
  };
}

/**
 * Whether the work is safe after `result` ({ state, commit }): pushed (`kept`), nothing to keep, or, in a files project that has no remote,
 * committed here. Anything else (a refusal, a remote that is ahead, a failed push) leaves the work where it was, and the worktree must stay.
 */
export function isSaved(result, { files = false } = {}) {
  if (!result) return false;
  if (result.state === 'kept' || result.state === 'nothing') return true;
  return files && result.state === 'not_pushed' && Boolean(result.commit);
}
