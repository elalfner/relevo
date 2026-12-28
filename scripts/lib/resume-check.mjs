// Can a run continue from the branch of its issue, or must it stop? Implements "A later run resumes from the checkpoints"
// of the go specification.
//
// A branch is resumed only when nothing on it is a person's: every commit over the base is the specification, a checkpoint
// or the work kept at a limit, for this issue; the tip is a checkpoint or a limit commit (never a QA rejection, which has
// a finding and belongs to `fix`); and the tip carries the hash of the issue text, which has not changed since. A branch
// that holds only a specification with no `tasks.md` is not resumed either: a resumed run writes no artifact.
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

/** The reason of `existing` for a branch whose run was cut while it wrote the specification: it can only be built again. */
export const UNFINISHED = 'the specification was not finished: the branch holds no tasks.md and no code';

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

const range = ({ base, branch, local, dots }) => (local ? `${base}${dots}${branch}` : `origin/${base}${dots}origin/${branch}`);

/** Whether all these files are of a change folder of the issue with no tasks.md: no code to keep and no task to build. False with no file. */
export function onlyUnfinishedSpec(files, issue) {
  const folder = `openspec/changes/${issue}-`;
  return files.length > 0 && files.every((f) => f.startsWith(folder) && !(f.split('/').length === 4 && f.endsWith('/tasks.md')));
}

/** `onlyUnfinishedSpec` of what `range` changes. False when the files cannot be read. */
export function unfinished({ git, range: dots, issue }) {
  try {
    // No setting of the user's git may leave a file out.
    const files = String(git(['diff', '--name-only', '--no-renames', '--no-relative', '--ignore-submodules=none', '-z', dots])).split('\0').filter(Boolean);
    return onlyUnfinishedSpec(files, issue);
  } catch {
    return false;
  }
}

/** The commits of the branch over the base, newest first, as { sha, subject, body }. Throws when git cannot read them. */
export function branchCommits({ git, base, branch, local = false }) {
  const log = git(['log', '--format=%H%x1f%s%x1f%b%x1e', range({ base, branch, local, dots: '..' })]);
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
 *   existing  it may not: `reason` says why, and `unfinished` that it holds only a specification with no tasks.md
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
  const stale = !hash ? STALE_TEXT.noHash : !issueHash || hash !== issueHash ? STALE_TEXT.changed : null;
  // Told for a stale tip too: work kept in a worktree goes on over a changed text, never over an unfinished branch.
  const bare = unfinished({ git, range: range({ base, branch, local, dots: '...' }), issue });
  if (stale || bare) return { state: 'existing', reason: stale ?? UNFINISHED, ...(bare ? { unfinished: true } : {}) };
  return { state: 'resume', reason: null, commits: commits.length, checkpoints: commits.filter((c) => isCheckpoint(c.subject, issue)).length, tip: tip.sha.slice(0, 7) };
}
