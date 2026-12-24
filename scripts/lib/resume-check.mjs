// Can a run continue from the branch of its issue, or must it stop? Implements "A later run resumes from the checkpoints"
// of the go specification.
//
// A branch is resumed only when nothing on it is a person's: every commit over the base is the specification, a checkpoint
// or the work kept at a limit, for this issue; the tip is a checkpoint or a limit commit (never a QA rejection, which has
// a finding and belongs to `fix`); and the tip carries the hash of the issue text, which has not changed since.
//
// `git(args) -> stdout` is injected so the logic can be tested. The refs `origin/<base>` and `origin/<branch>` are read
// as they are; the command-line wrapper fetches them first. In a files project (`local`) the branches are the local ones.

import { isCheckpoint, isOwnCommit, issueHashOf, wipSubject } from './wip-commit.mjs';

const REF = /^[A-Za-z0-9._/-]+$/;

/** The reasons of `existing` that mean the branch is Relevo's but was made for a text of the issue that is not the one now. */
export const STALE_TEXT = {
  noHash: 'the tip of the branch carries no hash of the issue text',
  changed: 'the text of the issue changed since the last checkpoint',
};

/**
 * A commit subject or a branch name is text that anyone with a push can write, and it reaches public comments: one line, bounded,
 * with no markup, link, image or mention, and URLs broken apart.
 */
export const quote = (text, max = 80) => String(text)
  .replace(/[\u0000-\u001f\u007f`"<>@\[\]!]+/g, ' ')
  .replace(/:\/\//g, ': //')
  .replace(/www\./gi, 'www ')
  .trim()
  .slice(0, max);

/** The commits of the branch over the base, newest first, as { sha, subject, body }. Throws when git cannot read them. */
export function branchCommits({ git, base, branch, local = false }) {
  const log = git(['log', '--format=%H%x1f%s%x1f%b%x1e', local ? `${base}..${branch}` : `origin/${base}..origin/${branch}`]);
  return log.split('\x1e').map((c) => c.replace(/^\n/, '')).filter((c) => c.trim()).map((c) => {
    const [sha, subject, body] = c.split('\x1f');
    return { sha: sha.trim(), subject: (subject ?? '').trim(), body: body ?? '' };
  });
}

/**
 * { state, reason, commits, checkpoints, tip }:
 *   absent    no such branch on the remote
 *   empty     the branch holds no commit over the base: nothing to continue and nothing to lose
 *   resume    the run may continue from it
 *   existing  it may not: `reason` says why
 */
export function resumeState({ git, base, branch, issue, issueHash, local = false }) {
  if (![base, branch].every((r) => typeof r === 'string' && REF.test(r) && !r.includes('..'))) return { state: 'existing', reason: 'the base or the branch is not a plain name' };
  try {
    git(['rev-parse', '--verify', '-q', local ? `refs/heads/${branch}` : `refs/remotes/origin/${branch}`]);
  } catch {
    return { state: 'absent', reason: null };
  }
  let commits;
  try {
    commits = branchCommits({ git, base, branch, local });
  } catch (error) {
    return { state: 'existing', reason: `git could not read the branch: ${String(error.message).split('\n')[0].slice(0, 160)}` };
  }
  if (commits.length === 0) return { state: 'empty', reason: 'the branch has no commit over the base' };
  const foreign = commits.find((c) => !isOwnCommit(c.subject, issue));
  if (foreign) return { state: 'existing', reason: `a commit that is not one of Relevo's for this issue: "${quote(foreign.subject)}"` };
  const tip = commits[0];
  if (!isCheckpoint(tip.subject, issue) && tip.subject !== wipSubject(issue, 'limit')) return { state: 'existing', reason: 'the tip of the branch is not a checkpoint' };
  const hash = issueHashOf(tip.body);
  if (!hash) return { state: 'existing', reason: STALE_TEXT.noHash };
  if (!issueHash || hash !== issueHash) return { state: 'existing', reason: STALE_TEXT.changed };
  return { state: 'resume', reason: null, commits: commits.length, checkpoints: commits.filter((c) => isCheckpoint(c.subject, issue)).length, tip: tip.sha.slice(0, 7) };
}
