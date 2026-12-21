// The edit of the text of an issue (body and, optionally, title) through the tracker: the rules of `can-edit-issue`, whatever the backend.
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

/**
 * Changes the title and/or the body in one step, under the same rules and with at most one withdrawal of `ready`.
 * A title is changed only when the issue has no branch `feature/<n>-*`: `hasBranch(n)` says whether one exists and may throw when it cannot be read;
 * then the title is kept (the body is still written) and the message says why.
 * @param {{ tracker: object, number: string|number, title?: string, body?: string, withdraw?: boolean, labels?: Record<string,string>, hasBranch?: (n) => boolean }} input
 * @returns {{ ok: boolean, outcome: 'edited'|'withdrawn'|'unchanged'|'refused', message: string, titleChanged: boolean }}
 */
export function editIssue({ tracker, number, title, body, withdraw = false, labels = {}, hasBranch = () => false }) {
  const issue = tracker.issueGet(number, 'state,labels,body,title');
  const wantTitle = typeof title === 'string' && title.trim() !== String(issue.title ?? '').trim();
  const wantBody = typeof body === 'string' && norm(issue.body) !== norm(body);
  if (!wantTitle && !wantBody) return { ok: true, outcome: 'unchanged', titleChanged: false, message: `#${number}: the title and the text are the ones the issue already has; nothing was changed.` };
  const verdict = canEditIssue(issue, labels);
  if (!verdict.editable && !verdict.withdrawable) {
    return { ok: false, outcome: 'refused', titleChanged: false, message: `#${number} cannot be edited${verdict.label ? ` (${verdict.label})` : ''}: ${verdict.reason}. Neither the title nor the text was changed.` };
  }
  if (verdict.withdrawable && !withdraw) {
    return {
      ok: false, outcome: 'refused', titleChanged: false,
      message: `#${number} is approved (${verdict.label}): editing it withdraws the approval. Nothing was changed. Ask the person first; only after a clear yes, run this again with --withdraw-approval.`,
    };
  }
  let keepTitle = '';
  if (wantTitle) {
    try {
      if (hasBranch(number)) keepTitle = `#${number} already has a branch feature/${number}-*: its name comes from the title, so another title would leave two branches. The title was not changed.`;
    } catch (error) {
      keepTitle = `It could not be read whether #${number} has a branch (${String(error?.message ?? error).split('\n')[0].slice(0, 160)}). The title was not changed.`;
    }
  }
  const setTitle = wantTitle && !keepTitle;
  if (!setTitle && !wantBody) return { ok: false, outcome: 'refused', titleChanged: false, message: `${keepTitle} Nothing was changed.` };
  if (verdict.withdrawable) tracker.stateSet(number, { remove: [resolveLabelNames(labels).ready] });
  if (setTitle) tracker.issueEdit(number, { title: title.trim(), ...(wantBody ? { body } : {}) });
  else tracker.issueEditBody(number, body);
  const what = setTitle && wantBody ? 'the title and the text were written' : (setTitle ? 'the title was written' : 'the text was written');
  const withdrawn = verdict.withdrawable
    ? ` the approval was withdrawn (${verdict.label} removed) and`
    : '';
  const next = verdict.withdrawable ? ' The issue is built only after it is approved again with ready: offer that to the person next.' : '';
  return {
    ok: true, outcome: verdict.withdrawable ? 'withdrawn' : 'edited', titleChanged: setTitle,
    message: `#${number}:${withdrawn} ${what}.${keepTitle ? ` ${keepTitle}` : ''}${next}`.replace(/\s+/g, ' '),
  };
}
