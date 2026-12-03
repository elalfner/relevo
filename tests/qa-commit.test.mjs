import test from 'node:test';
import assert from 'node:assert/strict';
import { commitMarker, lastApprovedCommit, parseCommit } from '../scripts/lib/qa-commit.mjs';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const comment = (commit, over = {}) => ({ user: { type: 'Bot' }, created_at: '2026-03-09T10:00:00Z', body: `QA passed\n${commitMarker(commit)}`, ...over });

test('Scenario: QA passes - the marker holds the commit identifier and nothing else', () => {
  const marker = commitMarker(A);
  assert.match(marker, /^<!-- relevo:qa-commit \{"v":1,"commit":"a{40}"\} -->$/);
  assert.equal(commitMarker('not-a-sha'), '');
  assert.equal(commitMarker(undefined), '');
});

test('Scenario: A marker from an account without write access - it is ignored', () => {
  assert.equal(parseCommit(comment(A)), A);
  assert.equal(parseCommit(comment(A, { user: { type: 'User' }, author_association: 'COLLABORATOR' })), A);
  assert.equal(parseCommit(comment(A, { user: { type: 'User' }, author_association: 'NONE' })), null);
  assert.equal(parseCommit(comment(A, { user: { type: 'User' }, author_association: 'CONTRIBUTOR' })), null);
});

test('Scenario: Several valid records - the most recent one counts', () => {
  const list = [comment(B, { created_at: '2026-03-10T10:00:00Z' }), comment(A, { created_at: '2026-03-09T10:00:00Z' })];
  assert.equal(lastApprovedCommit(list), B);
  assert.equal(lastApprovedCommit([comment(A), comment(B)]), B);
});

test('Scenario: An unreadable record - it is treated as no record', () => {
  assert.equal(lastApprovedCommit([]), null);
  assert.equal(lastApprovedCommit(undefined), null);
  assert.equal(parseCommit({ user: { type: 'Bot' }, body: '<!-- relevo:qa-commit {"v":1,"commit":"zz"} -->' }), null);
  assert.equal(parseCommit({ user: { type: 'Bot' }, body: '<!-- relevo:qa-commit {oops -->' }), null);
  assert.equal(parseCommit({ user: { type: 'Bot' }, body: `${commitMarker(A)}\n${commitMarker(B)}` }), null);
  assert.equal(lastApprovedCommit([comment(A), { user: { type: 'Bot' }, created_at: '2026-04-01T00:00:00Z', body: 'broken' }]), A);
});

import { renderMessage } from '../scripts/lib/messages.mjs';

test('the comments that end a run carry the marker, and the visible text does not change', () => {
  const built = { assignee: 'a', issue: 1, title: 't', tasks_done: 1, tasks_total: 1, branch: 'feature/1-t', scenarios: 's' };
  assert.doesNotMatch(renderMessage('built', built), /qa-commit/);
  assert.match(renderMessage('built', { ...built, qa_commit: A }), new RegExp(`relevo:qa-commit \\{"v":1,"commit":"${A}"\\}`));
  assert.doesNotMatch(renderMessage('built', { ...built, qa_commit: 'x"y' }), /qa-commit/);
  const text = renderMessage('qa_passed', { issue: 4, commit: A }, 'es');
  assert.match(text, /pasó QA en el commit aaaaaaa/);
  assert.equal(lastApprovedCommit([{ user: { type: 'Bot' }, body: text }]), A);
});
