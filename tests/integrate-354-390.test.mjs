// Holds together the two changes that met in scripts/lib/messages.mjs and scripts/lib/github.mjs: the answer of GitHub for an
// unreadable dependency (#390) and the time by phase, the fix-run marker and the exported `apiJson` (#354).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiJson } from '../scripts/lib/github.mjs';
import { renderMessage, unreadableDependency } from '../scripts/lib/messages.mjs';

test('the list of what an issue waits for is posted whole, with what GitHub answered', () => {
  const blockers = [11, 12, 13, 14]
    .map((n) => unreadableDependency({ ref: `acme/api#${n}`, repo: 'acme/api', answer: { status: '404', message: 'Not Found' } }))
    .join(', ');
  assert.ok(blockers.length > 400, 'longer than a value that is shortened');
  const body = renderMessage('blocked_notice', { issue: 1, title: 'T', blockers });
  assert.ok(body.includes(blockers));
  assert.match(blockers, /GitHub answered 404: Not Found; check the RELEVO_LINKS_TOKEN secret/);
});

test('the time by phase is posted whole and a fix run carries its hidden start', () => {
  const phases = Array.from({ length: 20 }, (_, i) => ({ phase: 'group', group: i + 1, duration_ms: 60000, tokens: 1000 }));
  const built = renderMessage('built', { assignee: 'ana', issue: 1, title: 'T', tasks_done: 1, tasks_total: 1, branch: 'b', scenarios: 1, phases });
  assert.match(built, /- developer, group 20: /);
  assert.doesNotMatch(built, /truncated/);
  const stopped = renderMessage('fix_stopped', { issue: 1, iteration: 1, run_started_at: 1700000000000 });
  assert.match(stopped, /<!-- relevo:fix-run \{"started_at":1700000000000\} -->/);
});

test('apiJson is the shared reader of a paginated answer', () => {
  assert.deepEqual(apiJson(() => '[[1],[2]]', 'repos/a/b/issues', { paginate: true }), [1, 2]);
});
