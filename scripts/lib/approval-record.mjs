// The record of the text that `ready` approved: a comment with the fingerprint of the title and the body, written by the
// `record` job of relevo-queue.yml and read back to tell whether the text is still the approved one.
// Implements "Applying ready records the approved text" and the trust rules of "In a remote session the approval is checked
// against the record of the approved text" of openspec/specs/go/spec.md.
// Only REST (`gh api`) is used; the client is injected (`gh(args) -> stdout`, throws on failure).
import { issueHash, shortHash } from './issue-hash.mjs';
import { resolveLabelNames } from './labels.mjs';
import { renderMessage } from './messages.mjs';

// The marker and one visible line, nothing else: text that another comment of the workflow token quotes is never a record.
const RECORD = /^<!-- relevo:approved-text hash=([0-9a-f]{64}) at=([0-9TZ:.+-]+) -->\r?\n[^\r\n]*$/;

// Written by the workflow token and never edited since.
const trusted = (comment) => comment?.user?.login === 'github-actions[bot]' && comment.user.type === 'Bot'
  && Boolean(comment.created_at) && comment.created_at === comment.updated_at;

/**
 * The comment to write for the event of an applied label. The text and the moment come from the payload, never from a fresh
 * read, so an edit made after the approval cannot be recorded as approved.
 * @param {{ payload: object, config?: object }} input  `payload` is the event of `issues: labeled`
 * @returns {{ action: 'none', reason: string } | { action: 'record', issue: number, hash: string, at: string, body: string }}
 * Throws when the approval is in the payload but its moment cannot be read.
 */
export function buildApprovalRecord({ payload, config = {} }) {
  const issue = payload?.issue;
  if (payload?.action !== 'labeled' || !issue || !Number.isInteger(issue.number)) return { action: 'none', reason: 'not a label applied to an issue' };
  if (issue.pull_request) return { action: 'none', reason: 'a pull request, not an issue' };
  if (payload.label?.name !== resolveLabelNames(config.labels).ready) return { action: 'none', reason: 'the label is not ready' };
  const at = issue.updated_at;
  if (typeof at !== 'string' || Number.isNaN(Date.parse(at))) throw new Error('the event does not say when the label was applied');
  const hash = issueHash({ title: issue.title, body: issue.body });
  const line = renderMessage('approval_record', { fingerprint: shortHash(hash) }, config.language ?? 'en');
  return { action: 'record', issue: issue.number, hash, at, body: `<!-- relevo:approved-text hash=${hash} at=${at} -->\n${line}` };
}

/**
 * Posts the record of an applied `ready`. Throws when the comment cannot be posted: the run then fails in Actions and there
 * is no record.
 */
export function recordApproval({ gh, repo, payload, config = {} }) {
  const record = buildApprovalRecord({ payload, config });
  if (record.action === 'none') return record;
  gh(['api', '-X', 'POST', `repos/${repo}/issues/${record.issue}/comments`, '-f', `body=${record.body}`]);
  return { action: 'recorded', issue: record.issue, hash: record.hash, at: record.at };
}

/**
 * The trusted record of the latest approval, or null.
 * @param {{ comments: object[], readyAt: string|null }} input  `comments` as the REST API gives them; `readyAt` is when
 *   `ready` was last applied, from the timeline. A record of a moment before it belongs to an earlier approval.
 * @returns {{ hash: string, at: string } | null}
 */
export function readApprovalRecord({ comments, readyAt }) {
  const since = Date.parse(readyAt ?? '');
  if (Number.isNaN(since)) return null;
  let found = null;
  (comments ?? []).forEach((comment) => {
    const m = trusted(comment) ? RECORD.exec(comment.body ?? '') : null;
    // Jobs may finish out of order: the latest moment wins, not the latest comment.
    if (m && Date.parse(m[2]) >= since && (!found || Date.parse(m[2]) >= Date.parse(found.at))) found = { hash: m[1], at: m[2] };
  });
  return found;
}

/**
 * Whether the text of an issue is the one its latest approval recorded.
 * @param {{ comments: object[], title: string, body: string|null, readyAt: string|null }} input
 * @returns {'match' | 'mismatch' | 'none'}  `none`: there is no record to trust
 */
export function matchApprovedText({ comments, title, body, readyAt }) {
  const record = readApprovalRecord({ comments, readyAt });
  if (!record) return 'none';
  return record.hash === issueHash({ title, body }) ? 'match' : 'mismatch';
}
