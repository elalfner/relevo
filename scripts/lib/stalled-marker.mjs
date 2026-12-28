// The marker of a build that was resumed and stopped again at a limit without finishing a task. Implements "A resume that finishes no
// task stops the loop" of the go specification.
//
// The comment of that stop carries `<!-- relevo:stalled {"turns":..,"minutes":..,"cost":..} -->`, the limits in force. It is read from the
// last failure comment of a `trusted` author; another resume is refused until a limit is higher (resume-gate.mjs).

import { HEADING } from './failure-comment.mjs';
import { trusted } from './qa-commit.mjs';

// Only on a line of its own, as Relevo writes it: a title or another text that holds a marker is not a record.
const MARKER_RE = /^<!-- relevo:stalled (\{[^\n]*?\}) -->[ \t\r]*$/gm;
const good = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
// The turns and the cost may have been `none` (no limit) when the run stopped: the marker then holds the word.
const goodOrNone = (n) => good(n) || n === 'none';

/** The marker for the limits in force. Throws when one is not a positive number (or `none`, for the turns and the cost). */
export function stalledMarker({ turns, minutes, cost }) {
  if (!good(minutes) || !goodOrNone(turns) || !goodOrNone(cost)) throw new Error('the stalled marker needs the minutes limit as a positive number and the turns and the cost limits as positive numbers or none');
  return `<!-- relevo:stalled ${JSON.stringify({ turns, minutes, cost })} -->`;
}

/** The limits recorded by the last failure comment of a `trusted` author, or null (not exactly one marker, or a bad field). */
export function latestStalled(comments) {
  const list = Array.isArray(comments) ? comments : [];
  const last = [...list].reverse().find((c) => trusted(c) && HEADING.test(String(c.body ?? '').split('\n')[0]));
  if (!last) return null;
  const found = [...String(last.body ?? '').matchAll(MARKER_RE)];
  if (found.length !== 1) return null;
  let data;
  try {
    data = JSON.parse(found[0][1]);
  } catch {
    return null;
  }
  return good(data?.minutes) && goodOrNone(data?.turns) && goodOrNone(data?.cost) ? { turns: data.turns, minutes: data.minutes, cost: data.cost } : null;
}

/**
 * Did a resumed run stop at a limit with no task finished? Unknown counts are never taken for a stall.
 *   resumed       whether the run continued from a branch
 *   doneAtStart   tasks of tasks.md checked when it started; doneAtEnd, when it stopped
 */
export function madeNoProgress({ resumed, reason, doneAtStart, doneAtEnd }) {
  if (resumed !== true || reason !== 'run limit reached') return false;
  if (!Number.isInteger(doneAtStart) || !Number.isInteger(doneAtEnd)) return false;
  return doneAtEnd <= doneAtStart;
}
