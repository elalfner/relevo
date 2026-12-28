// How a failed build continues. Pure: facts (recovery-facts.mjs) in, one recovery out.
// Of the failure comment only the recorded stall is a fact.

import { recoveryFact, recoveryStep } from './next-step.mjs';
import { quote, STALE_TEXT } from './resume-check.mjs';
import { webRetry } from './retry-branch.mjs';
import { isOwnCommit, wipSubject } from './wip-commit.mjs';

const literal = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Commits of finished work only: the build, a fix, the archive of `ship`.
const isFinished = (subject, issue) => new RegExp(`^(?:feat|fix|chore\\(openspec\\)): .*\\(#${issue}\\)$`).test(subject);
// `review`'s merge of the base: neither work nor a person's commit.
const isBaseMerge = (subject, issue, base) => new RegExp(`^Merge (?:remote-tracking branch '[\\w.-]+/|branch ')${literal(base)}' into feature/${issue}-[A-Za-z0-9._-]+$`).test(subject);

/** A kept worktree is not moved for these: `fix` may be working there, unmarked. */
export const staysPut = (kind) => ['fix', 'raise-limit', 'undecided'].includes(kind);

/**
 * { kind, command, line, facts, branch }. `kind`: `resume`, `rebuild`, `fix`, `retry`, `raise-limit`, `undecided` or `none` (no failed
 * build, with no `line`; or no such issue, with one). `absent` is the tracker (`files`, `github`) that has no such issue. On the web `retry` and `rebuild` are a `retry` with no command.
 * `unreadable` names `labels`, `branch`, `commits`; `commits` are those over the base, newest first.
 */
export function decideRecovery({ issue, state = null, base = null, branch = null, commits = null, resume = null, stalled = null, stranded = false, unreadable = [], web = false, repo = null, abandoned = false, absent = null }, { language = 'en' } = {}) {
  if (absent) return { kind: 'none', command: null, line: recoveryFact(`no-issue-${absent}`, issue, language), facts: [], branch: null };
  const subjects = Array.isArray(commits) ? commits.map((c) => String(c.subject ?? '').trim()) : null;
  const facts = [];
  const saw = (id, value) => facts.push(recoveryFact(id, value, language));
  // The state of an abandoned build is assumed, not seen.
  if (state && !abandoned) saw('state', state);
  if (branch) saw('branch', quote(branch, 200));
  else if (state === 'build-failed' && !unreadable.includes('branch')) saw('no-branch');
  if (subjects?.length) saw('tip', quote(subjects[0]));
  else if (branch && subjects) saw('empty');
  // A never-committed specification is not work to resume.
  const draft = Boolean(stranded?.draft) && !subjects?.length;
  if (draft) saw('draft', quote(stranded.worktree.split('/').slice(-2).join('/'), 200));
  else if (stranded) saw('stranded');

  const answer = (kind) => {
    if (kind === 'none') return { kind, command: null, line: null, facts, branch };
    if (web && (kind === 'retry' || kind === 'rebuild')) {
      // A branch with no commit of its own holds nothing: the next build starts it from the base, so none is to be deleted.
      const toDelete = subjects?.length === 0 ? null : branch;
      return { kind: 'retry', command: null, line: webRetry({ issue, branch: toDelete, repo, language }), facts, branch };
    }
    const { command, line } = recoveryStep({ kind, issue, language, limits: stalled?.raise ?? null, facts });
    return { kind, command, line, facts, branch };
  };

  // What a reviewer asked for is corrected, whatever the branch.
  if (state === 'changes-requested') return answer('fix');
  if (state !== null && state !== 'build-failed') return answer('none');
  const missing = [...unreadable];
  if (state === null && !missing.includes('labels')) missing.push('labels');
  if (branch && !subjects && !missing.includes('commits')) missing.push('commits');
  if (missing.length > 0) {
    missing.forEach((what) => saw('unreadable', what));
    return answer('undecided');
  }
  if (draft) return answer('undecided');
  if (!branch) return answer(!stranded ? 'rebuild' : stalled ? 'raise-limit' : 'resume');

  const rejected = wipSubject(issue);
  const foreign = subjects.find((s) => !(isOwnCommit(s, issue) || s === rejected || isFinished(s, issue) || isBaseMerge(s, issue, base)));
  if (foreign !== undefined) {
    saw('foreign', quote(foreign));
    return answer('undecided');
  }
  if (subjects.some((s) => s === rejected || isFinished(s, issue))) return answer('fix');
  // An unfinished specification is built again; code or a tasks.md in the kept worktree is work to continue.
  if (resume?.unfinished && (!stranded || stranded.unfinished)) return answer('retry');
  if (stranded) return answer(stalled ? 'raise-limit' : 'resume');
  // Nothing of its own on the branch: the next build starts it from the base, so there is nothing to delete.
  if (subjects.length === 0) return answer('rebuild');
  // Only the specification on the branch: nothing to continue.
  if (subjects.every((s) => s === `docs: specification for #${issue}`)) return answer('retry');
  if (resume?.state === 'resume') return answer(stalled ? 'raise-limit' : 'resume');
  if (Object.values(STALE_TEXT).includes(resume?.reason)) return answer('retry');
  if (resume?.reason) saw('reason', quote(resume.reason, 200));
  return answer('undecided');
}
