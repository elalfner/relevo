// The edit of the body of an issue through the tracker: the rules of `can-edit-issue`, whatever the backend.
// Implements "The tracker refuses to edit an approved issue unless told to withdraw the approval" of openspec/specs/issue/spec.md.
import { canEditIssue } from '../can-edit-issue.mjs';
import { resolveLabelNames } from '../labels.mjs';

const norm = (text) => String(text ?? '').replace(/\r\n?/g, '\n').trimEnd();

/**
 * @param {{ tracker: object, number: string|number, body: string, withdraw?: boolean, labels?: Record<string,string> }} input
 *   `labels` is the `labels` setting of relevo.yml.
 * @returns {{ ok: boolean, outcome: 'edited'|'withdrawn'|'unchanged'|'refused', message: string }}
 * Nothing is changed unless `ok` is true and the outcome is `edited` or `withdrawn`. It throws when the tracker fails.
 */
export function editBody({ tracker, number, body, withdraw = false, labels = {} }) {
  const issue = tracker.issueGet(number, 'state,labels,body');
  if (norm(issue.body) === norm(body)) return { ok: true, outcome: 'unchanged', message: `#${number}: the text is the one the issue already has; nothing was changed.` };
  const verdict = canEditIssue(issue, labels);
  if (verdict.editable) {
    tracker.issueEditBody(number, body);
    return { ok: true, outcome: 'edited', message: `#${number}: the text was written.` };
  }
  if (verdict.withdrawable) {
    if (!withdraw) {
      return {
        ok: false, outcome: 'refused',
        message: `#${number} is approved (${verdict.label}): editing it withdraws the approval. Nothing was changed. Ask the person first; only after a clear yes, run this again with --withdraw-approval.`,
      };
    }
    tracker.stateSet(number, { remove: [resolveLabelNames(labels).ready] });
    tracker.issueEditBody(number, body);
    return {
      ok: true, outcome: 'withdrawn',
      message: `#${number}: the approval was withdrawn (${verdict.label} removed) and the text was written. The issue is built only after it is approved again with ready: offer that to the person next.`,
    };
  }
  return { ok: false, outcome: 'refused', message: `#${number} cannot be edited${verdict.label ? ` (${verdict.label})` : ''}: ${verdict.reason}. Nothing was changed.` };
}
