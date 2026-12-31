// The route of a build: how an issue is built. Implements "An issue can say its route" of the issue specification and
// "The route of a build" and "A run can override the route" of the go specification.
//
// An issue may carry one line `Route: direct` or `Route: pipeline`, like the line `Model:`. The line is part of the text of the
// issue, so the hash of the issue covers it. A fenced code block is not read, so an example in the text does not count.

import { withoutCode } from './issue-parse.mjs';

export const ROUTES = ['pipeline', 'direct'];
const ROUTE_RE = /^\s*(?:[-*+]\s+)?Route:\s*(.*?)\s*$/i;
const ACCEPTED = ROUTES.join(' or ');

/** Returns { route, problems }: the value of the one `Route:` line, or null when there is none or the text has a problem. */
export function parseIssueRoute(body) {
  const found = withoutCode(body).map((line) => ({ line: line.trim(), match: line.match(ROUTE_RE) })).filter((l) => l.match);
  const problems = found
    .filter((l) => !ROUTES.includes(l.match[1]))
    .map((l) => `Route: must be ${ACCEPTED} (got ${JSON.stringify(l.match[1])})`);
  if (found.length > 1) problems.push(`Route: appears more than once, keep one line: ${found.map((l) => JSON.stringify(l.line)).join(' and ')}`);
  return { route: problems.length === 0 ? found[0]?.match[1] ?? null : null, problems };
}

/** Why `value` cannot be given to `--route`, or null when it can. */
export function routeFlagProblem(value) {
  if (ROUTES.includes(value)) return null;
  return `--route must be ${ACCEPTED}${value === undefined ? '' : ` (got ${JSON.stringify(value)})`}`;
}

/**
 * The route of one run, as the fields of a `start` decision: { route, route_source, qa_retries }.
 * `flag` is the value of `--route` (already checked), which wins over the line of the issue. A Direct build takes no retry.
 */
export function applyRoute(body, flag, retries) {
  const line = flag ? null : parseIssueRoute(body).route;
  const route = flag || line || 'pipeline';
  let source = 'default';
  if (flag) source = 'flag';
  else if (line) source = 'issue';
  return { route, route_source: source, qa_retries: route === 'direct' ? 0 : retries };
}
