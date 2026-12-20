// Decides, from the event of an edited issue, whether its approval is withdrawn at once.
// Implements "Editing an approved issue withdraws the approval when the edit happens" of openspec/specs/go/spec.md.
import { LABELS, resolveLabelNames } from './labels.mjs';

// The states that hold an approval and that nothing has claimed yet.
const APPROVED = ['ready', 'queued', 'blocked'];

/**
 * The labels an unapproved issue loses: every lifecycle label, the request (`go`) and the local mark. Overlays such as `urgent`
 * stay. Shared by the planner (the withdrawal at build time) and the withdrawal at edit time.
 * @param {string[]} labels  the labels of the issue
 * @param {Record<string,string>} [overrides]  the `labels` setting of relevo.yml
 */
export function labelsToWithdraw(labels, overrides = {}) {
  const names = resolveLabelNames(overrides);
  const lifecycle = LABELS.filter((l) => l.kind !== 'overlay').map((l) => names[l.key]);
  return [...lifecycle, names.go, names.local].filter((n, i, all) => labels.includes(n) && all.indexOf(n) === i);
}

const norm = (text) => String(text ?? '').replace(/\r\n?/g, '\n').trimEnd();

/**
 * @param {{ payload: object, labels: string[], overrides?: Record<string,string> }} input
 *   `payload` is the event of `issues: edited`; `labels` are the labels the issue has now (read live, not from the payload).
 * @returns {{ action: 'none', reason: string } | { action: 'withdraw', issue: number, remove: string[], edited: 'title'|'body'|'title and body', editor: string|null }}
 */
export function decideWithdrawal({ payload, labels, overrides = {} }) {
  const names = resolveLabelNames(overrides);
  const issue = payload?.issue;
  if (payload?.action !== 'edited' || !issue || typeof issue.number !== 'number') return { action: 'none', reason: 'not the edit of an issue' };
  if (issue.pull_request) return { action: 'none', reason: 'a pull request, not an issue' };
  const have = new Set(labels);
  const claimed = LABELS.filter((l) => l.kind !== 'overlay' && !APPROVED.includes(l.key) && l.key !== 'needs-spec').some((l) => have.has(names[l.key]));
  if (claimed) return { action: 'none', reason: 'the issue is claimed or built: the claim check stops edits' };
  if (!APPROVED.some((k) => have.has(names[k]))) return { action: 'none', reason: 'the issue holds no approval' };
  const changes = payload.changes ?? {};
  const title = 'title' in changes && norm(changes.title?.from) !== norm(issue.title);
  const body = 'body' in changes && norm(changes.body?.from) !== norm(issue.body);
  if (!title && !body) return { action: 'none', reason: 'the title and the body have the text they had' };
  return {
    action: 'withdraw', issue: issue.number, remove: labelsToWithdraw(labels, overrides),
    edited: title && body ? 'title and body' : body ? 'body' : 'title', editor: payload.sender?.login ?? null,
  };
}
