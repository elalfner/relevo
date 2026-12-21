// The one decision of how an issue continues after a failed build. Implements "One recovery decides what follows a failed build"
// of the recovery specification. `go`, `fix`, `review` and `status` show what it says and derive nothing of their own.
//
// Pure: facts in, one recovery out. `recovery-facts.mjs` reads the facts; the words come from the next-step table. The failure
// comment is not a fact: what it says to do is never read, only the limits that a resume which finished no task recorded in it.

import { recoveryFact, recoveryStep } from './next-step.mjs';
import { STALE_TEXT } from './resume-check.mjs';
import { isOwnCommit, wipSubject } from './wip-commit.mjs';

const literal = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A commit subject is text that anyone with a push can write: one line, bounded.
const quote = (text) => String(text).replace(/[\u0000-\u001f\u007f`"]+/g, ' ').trim().slice(0, 80);

// The commits that only finished work has: the commit of the build, of a fix, and the archive of `ship`.
const isFinished = (subject, issue) => new RegExp(`^(?:feat|fix|chore\\(openspec\\)): .*\\(#${issue}\\)$`).test(subject);
// The base branch merged into the branch of the issue, which `review` does: it is neither work nor a person's commit.
const isBaseMerge = (subject, issue, base) => new RegExp(`^Merge (?:remote-tracking branch '[\\w.-]+/|branch ')${literal(base)}' into feature/${issue}-`).test(subject);

/**
 * The recovery of an issue: { kind, command, line, facts, branch }. `kind` is `resume`, `rebuild`, `fix`, `retry`, `raise-limit`,
 * `undecided`, or `none` when the issue has no failed build to recover from. `command` is null for `raise-limit`, `undecided` and
 * `none`, and `line` is null for `none`.
 *
 *   issue       the number
 *   state       the lifecycle state of its labels (`build-failed`, `changes-requested`, ...), or null when they cannot be read
 *   base        the base branch
 *   branch      the branch of the issue (local in a files project), or null when there is none
 *   commits     [{ subject }] over the base, newest first; null when they cannot be read
 *   resume      the answer of `resumeState` for that branch, or null
 *   stalled     the answer of `stallBlock` ({ raise }), or null
 *   stranded    whether the kept worktree holds work that no commit has
 *   unreadable  what could not be read: `labels`, `branch`, `commits`
 */
export function decideRecovery({ issue, state = null, base = null, branch = null, commits = null, resume = null, stalled = null, stranded = false, unreadable = [] }, { language = 'en' } = {}) {
  const subjects = Array.isArray(commits) ? commits.map((c) => String(c.subject ?? '').trim()) : null;
  const facts = [];
  const saw = (id, value) => facts.push(recoveryFact(id, value, language));
  if (state) saw('state', state);
  if (branch) saw('branch', branch);
  else if (state === 'build-failed' && !unreadable.includes('branch')) saw('no-branch');
  if (subjects?.length) saw('tip', quote(subjects[0]));
  else if (branch && subjects) saw('empty');
  if (stranded) saw('stranded');

  const answer = (kind) => {
    if (kind === 'none') return { kind, command: null, line: null, facts, branch };
    const { command, line } = recoveryStep({ kind, issue, language, limits: stalled?.raise ?? null, facts });
    return { kind, command, line, facts, branch };
  };

  // What a reviewer asked for is corrected, whatever the branch looks like.
  if (state === 'changes-requested') return answer('fix');
  if (state !== null && state !== 'build-failed') return answer('none');
  const missing = [...unreadable];
  if (state === null && !missing.includes('labels')) missing.push('labels');
  if (branch && !subjects && !missing.includes('commits')) missing.push('commits');
  if (missing.length > 0) {
    missing.forEach((what) => saw('unreadable', what));
    return answer('undecided');
  }
  if (!branch) return answer(stranded ? 'resume' : 'rebuild');

  const rejected = wipSubject(issue);
  const foreign = subjects.find((s) => !(isOwnCommit(s, issue) || s === rejected || isFinished(s, issue) || isBaseMerge(s, issue, base)));
  if (foreign !== undefined) {
    saw('foreign', quote(foreign));
    return answer('undecided');
  }
  if (subjects.some((s) => s === rejected || isFinished(s, issue))) return answer('fix');
  if (stranded) return answer('resume');
  // Nothing but the specification (or nothing at all) on the branch: there is nothing to continue.
  if (subjects.every((s) => s === `docs: specification for #${issue}`)) return answer('retry');
  if (resume?.state === 'resume') return answer(stalled ? 'raise-limit' : 'resume');
  if (Object.values(STALE_TEXT).includes(resume?.reason)) return answer('retry');
  if (resume?.reason) saw('reason', resume.reason);
  return answer('undecided');
}
