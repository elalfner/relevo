import test from 'node:test';
import assert from 'node:assert/strict';
import { decideWithdrawal, labelsToWithdraw } from '../scripts/lib/edit-withdrawal.mjs';

const event = (changes, over = {}) => ({
  action: 'edited', issue: { number: 7, title: 'New title', body: 'New body' }, sender: { login: 'eva' }, changes, ...over,
});

test('Scenario: An approved issue is edited - ready, queued and blocked withdraw, with or without go', () => {
  [['relevo:ready'], ['relevo:ready', 'relevo:go'], ['relevo:queued', 'relevo:go'], ['relevo:blocked']].forEach((labels) => {
    const d = decideWithdrawal({ payload: event({ body: { from: 'Old body' } }), labels });
    assert.equal(d.action, 'withdraw', labels.join());
    assert.deepEqual([...d.remove].sort(), [...labels].sort());
    assert.equal(d.edited, 'body');
    assert.equal(d.editor, 'eva');
    assert.equal(d.issue, 7);
  });
  assert.deepEqual(decideWithdrawal({ payload: event({ body: { from: 'x' } }), labels: ['relevo:ready', 'relevo:go', 'relevo:urgent', 'bug'] }).remove.sort(), ['relevo:go', 'relevo:ready']);
});

test('what was edited is the title, the body or both', () => {
  const labels = ['relevo:ready'];
  assert.equal(decideWithdrawal({ payload: event({ title: { from: 'Old' } }), labels }).edited, 'title');
  assert.equal(decideWithdrawal({ payload: event({ title: { from: 'Old' }, body: { from: 'Old' } }), labels }).edited, 'title and body');
});

test('Scenario: The text is saved unchanged - the same value in changes withdraws nothing', () => {
  const labels = ['relevo:ready'];
  assert.equal(decideWithdrawal({ payload: event({ body: { from: 'New body' } }), labels }).action, 'none');
  assert.equal(decideWithdrawal({ payload: event({ body: { from: 'New body\r\n' } }), labels }).action, 'none', 'line endings and trailing blanks are not an edit');
  assert.equal(decideWithdrawal({ payload: event({ title: { from: 'New title' }, body: { from: 'New body' } }), labels }).action, 'none');
  // A null previous body is an empty one.
  assert.equal(decideWithdrawal({ payload: event({ body: { from: null } }, { issue: { number: 7, title: 't', body: null } }), labels }).action, 'none');
});

test('Scenario: Something other than the text changes - no changes of title or body', () => {
  assert.equal(decideWithdrawal({ payload: event({}), labels: ['relevo:ready'] }).action, 'none');
  assert.equal(decideWithdrawal({ payload: event(undefined), labels: ['relevo:ready'] }).action, 'none');
});

test('Scenario: An issue that is not approved or is already claimed - the workflow does nothing', () => {
  const payload = event({ body: { from: 'Old' } });
  ['relevo:building', 'relevo:built', 'relevo:in-review', 'relevo:pr-open', 'relevo:build-failed', 'relevo:changes-requested'].forEach((l) => {
    assert.equal(decideWithdrawal({ payload, labels: ['relevo:ready', l] }).action, 'none', l);
  });
  assert.equal(decideWithdrawal({ payload, labels: [] }).action, 'none', 'no lifecycle label');
  assert.equal(decideWithdrawal({ payload, labels: ['relevo:needs-spec'] }).action, 'none');
  assert.equal(decideWithdrawal({ payload, labels: ['relevo:go'] }).action, 'none', 'a request alone is not an approval');
});

test('a pull request, a deleted event or another action is ignored', () => {
  const payload = event({ body: { from: 'Old' } });
  assert.equal(decideWithdrawal({ payload: { ...payload, action: 'labeled' }, labels: ['relevo:ready'] }).action, 'none');
  assert.equal(decideWithdrawal({ payload: { ...payload, issue: { ...payload.issue, pull_request: {} } }, labels: ['relevo:ready'] }).action, 'none');
  assert.equal(decideWithdrawal({ payload: {}, labels: ['relevo:ready'] }).action, 'none');
});

test('the label names of relevo.yml are honoured', () => {
  const d = decideWithdrawal({ payload: event({ body: { from: 'Old' } }), labels: ['listo', 'adelante'], overrides: { ready: 'listo', go: 'adelante' } });
  assert.equal(d.action, 'withdraw');
  assert.deepEqual(d.remove.sort(), ['adelante', 'listo']);
});

test('labelsToWithdraw keeps overlays that are not go or local', () => {
  assert.deepEqual(labelsToWithdraw(['relevo:ready', 'relevo:urgent', 'relevo:local', 'x']).sort(), ['relevo:local', 'relevo:ready']);
});
