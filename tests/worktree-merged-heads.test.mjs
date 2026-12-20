import test from 'node:test';
import assert from 'node:assert/strict';
import { mergedHeadsOf } from '../scripts/lib/worktree-removal-deps.mjs';

test('Scenario: cleaning the worktree of a merged issue in a web session - the merged pull requests are read over REST, with no GraphQL', () => {
  const calls = [];
  const run = (cmd, args) => {
    calls.push([cmd, ...args]);
    if (cmd === 'git') return 'https://github.com/acme/app.git\n';
    return JSON.stringify([[{ merged_at: '2026-10-01T00:00:00Z', head: { sha: 'aaa' } }], [{ merged_at: null, head: { sha: 'bbb' } }]]);
  };
  assert.deepEqual(mergedHeadsOf({ branch: 'feature/7-x', main: '.', env: { CLAUDE_CODE_REMOTE: 'true' }, run }), ['aaa']);
  const gh = calls.find((c) => c[0] === 'gh');
  assert.deepEqual(gh.slice(0, 2), ['gh', 'api']);
  assert.ok(gh.includes('--paginate') && gh.includes('--slurp'));
  assert.match(gh.at(-1), /^repos\/acme\/app\/pulls\?state=closed&head=acme%3Afeature%2F7-x/);
  assert.ok(!calls.some((c) => c.includes('pr')));
});

test('a web session that cannot name the repository throws, so the worktree is kept', () => {
  const run = (cmd) => { if (cmd === 'git') throw new Error('no remote'); return '[]'; };
  assert.throws(() => mergedHeadsOf({ branch: 'b', main: '.', env: { CLAUDE_CODE_REMOTE: 'true' }, run }), /no repository found/);
});

test('Scenario: a terminal - gh pr list is still used', () => {
  const calls = [];
  const run = (cmd, args) => { calls.push([cmd, ...args]); return JSON.stringify([{ headRefOid: 'ccc' }]); };
  assert.deepEqual(mergedHeadsOf({ branch: 'b', main: '.', env: {}, run }), ['ccc']);
  assert.deepEqual(calls[0].slice(0, 3), ['gh', 'pr', 'list']);
});
