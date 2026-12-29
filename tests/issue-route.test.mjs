import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoute, parseIssueRoute, routeFlagProblem } from '../scripts/lib/issue-route.mjs';
import { parseIssueModels } from '../scripts/lib/issue-model.mjs';

test('no route line reads as none, and the run is a Pipeline build with the retries of the configuration', () => {
  assert.deepEqual(parseIssueRoute('## Summary\n\nnothing about a route\n'), { route: null, problems: [] });
  assert.deepEqual(parseIssueRoute(undefined), { route: null, problems: [] });
  assert.deepEqual(applyRoute('## Summary\n', null, 2), { route: 'pipeline', route_source: 'default', qa_retries: 2 });
});

test('both values are read, with the key in any case and in a bullet, and a Direct build takes no retry', () => {
  assert.deepEqual(parseIssueRoute('Text\n\nRoute: direct\n'), { route: 'direct', problems: [] });
  assert.deepEqual(parseIssueRoute('- route: pipeline\n'), { route: 'pipeline', problems: [] });
  assert.deepEqual(applyRoute('Route: direct\n', null, 2), { route: 'direct', route_source: 'issue', qa_retries: 0 });
  assert.deepEqual(applyRoute('Route: pipeline\n', null, 2), { route: 'pipeline', route_source: 'issue', qa_retries: 2 });
});

test('another value, another case or nothing is a problem that names the two routes', () => {
  for (const value of ['fast', 'Direct', '']) {
    const r = parseIssueRoute(`Route: ${value}\n`);
    assert.equal(r.route, null, value);
    assert.deepEqual(r.problems, [`Route: must be pipeline or direct (got ${JSON.stringify(value)})`]);
  }
});

test('two route lines are one problem that names both', () => {
  const r = parseIssueRoute('Route: direct\n\ntext\n\n- Route: pipeline\n');
  assert.equal(r.route, null);
  assert.deepEqual(r.problems, ['Route: appears more than once, keep one line: "Route: direct" and "- Route: pipeline"']);
});

test('a line inside a fenced code block is an example, not a route', () => {
  assert.deepEqual(parseIssueRoute('```\nRoute: fast\nRoute: direct\n```\n'), { route: null, problems: [] });
  assert.deepEqual(parseIssueRoute('```\nRoute: fast\n```\n\nRoute: direct\n'), { route: 'direct', problems: [] });
});

test('the route line and the model lines do not interfere', () => {
  const body = 'Model: haiku\nRoute: direct\nQA-model: sonnet\n';
  assert.deepEqual(parseIssueRoute(body), { route: 'direct', problems: [] });
  assert.deepEqual(parseIssueModels(body), { dev: 'haiku', qa: 'sonnet', problems: [] });
});

test('the flag of a run wins over the line of the issue', () => {
  assert.deepEqual(applyRoute('Route: direct\n', 'pipeline', 2), { route: 'pipeline', route_source: 'flag', qa_retries: 2 });
  assert.deepEqual(applyRoute('Summary\n', 'direct', 2), { route: 'direct', route_source: 'flag', qa_retries: 0 });
});

test('the flag takes the two routes and nothing else', () => {
  assert.equal(routeFlagProblem('pipeline'), null);
  assert.equal(routeFlagProblem('direct'), null);
  assert.equal(routeFlagProblem('fast'), '--route must be pipeline or direct (got "fast")');
  assert.equal(routeFlagProblem(undefined), '--route must be pipeline or direct');
});
