// Withdraws the approval of an issue whose title or body was just edited: the work of the `withdraw` job of relevo-queue.yml.
// Implements "Editing an approved issue withdraws the approval when the edit happens" of openspec/specs/go/spec.md.
// Only REST (`gh api`) is used, so it runs where GraphQL is blocked; the client is injected (`gh(args) -> stdout`, throws on failure).
import { decideWithdrawal } from './edit-withdrawal.mjs';
import { labelEvent } from './github.mjs';
import { renderMessage } from './messages.mjs';
import { resolveLabelNames } from './labels.mjs';

const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})(?:\[bot\])?$/;
const labelNames = (labels) => (labels ?? []).map((l) => (typeof l === 'string' ? l : l.name));
const notFound = (e) => /404|Not Found/i.test(String(e?.stderr ?? e?.message ?? e));

/**
 * @param {{ gh: Function, repo: string, payload: object, config?: object }} input
 * @returns {{ action: 'none', reason: string } | { action: 'withdrawn', issue: number, removed: string[], edited: string, editor: string }}
 * Throws when a label cannot be removed or the comment cannot be posted: the run then fails in Actions.
 */
export function withdrawOnEdit({ gh, repo, payload, config = {} }) {
  const overrides = config.labels ?? {};
  // The payload is enough to rule out most edits: no request is made for an issue that holds no approval or whose text did not change.
  const quick = decideWithdrawal({ payload, labels: labelNames(payload?.issue?.labels), overrides });
  if (quick.action === 'none') return quick;
  const number = quick.issue;
  // The labels now, not at the time of the event: a run that came first may have withdrawn the approval already.
  const live = JSON.parse(gh(['api', `repos/${repo}/issues/${number}`]));
  const decision = decideWithdrawal({ payload, labels: labelNames(live.labels), overrides });
  if (decision.action === 'none') return decision;
  if (!decision.editor || !LOGIN.test(decision.editor)) throw new Error('the event does not name who edited the issue');

  let approver = null;
  try {
    const timeline = JSON.parse(gh(['api', '--paginate', '--slurp', `repos/${repo}/issues/${number}/timeline?per_page=100`])).flat();
    const by = labelEvent(timeline, resolveLabelNames(overrides).ready).by;
    approver = by && LOGIN.test(by) ? by : null;
  } catch {
    approver = null; // the comment says it without the name
  }

  decision.remove.forEach((name) => {
    try {
      gh(['api', '-X', 'DELETE', `repos/${repo}/issues/${number}/labels/${encodeURIComponent(name)}`]);
    } catch (e) {
      if (!notFound(e)) throw e; // already gone: another run took it
    }
  });
  const body = renderMessage('approval_withdrawn_on_edit', { issue: number, edited: decision.edited, editor: decision.editor, ...(approver ? { approver } : {}) }, config.language ?? 'en');
  gh(['api', '-X', 'POST', `repos/${repo}/issues/${number}/comments`, '-f', `body=${body}`]);
  return { action: 'withdrawn', issue: number, removed: decision.remove, edited: decision.edited, editor: decision.editor };
}
