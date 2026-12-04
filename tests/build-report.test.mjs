// Implements the Build report scenarios of the execution-modes specification (issue #259), with a fake tracker and a fake clock.

import test from 'node:test';
import assert from 'node:assert/strict';
import { EDIT_INTERVAL_MS, createReporter, findReport, parseReport, renderReport } from '../scripts/lib/build-report.mjs';
import { parseUsageMarker } from '../scripts/lib/run-usage.mjs';

const T0 = Date.UTC(2026, 11, 2, 10, 0, 0);

function world({ comments = [], failCreate = 0, failEdit = 0, editError = null } = {}) {
  const log = [];
  const said = [];
  let clock = T0;
  let nextId = 100;
  let createFails = failCreate;
  let editFails = failEdit;
  const tracker = {
    commentCreate: (issue, body) => {
      if (createFails > 0) { createFails -= 1; throw new Error('HTTP 403: no permission'); }
      nextId += 1;
      log.push({ verb: 'create', issue, id: nextId, body });
      return { id: nextId, url: `https://github.com/o/r/issues/${issue}#issuecomment-${nextId}` };
    },
    commentEdit: (issue, id, body) => {
      if (editError) throw editError;
      if (editFails > 0) { editFails -= 1; throw new Error('network down'); }
      log.push({ verb: 'edit', issue, id: String(id), body });
    },
    commentsList: () => comments,
  };
  const make = (extra = {}) => createReporter({ tracker, issue: 42, login: 'ana', now: () => clock, say: (m) => said.push(m), ...extra });
  return { tracker, log, said, make, tick: (ms) => { clock += ms; } };
}

const view = (key, line = '[1 min] development') => ({ key, line, live: { turns: 4, tokens: 1200 } });

test('Scenario: The build starts - one comment is created with the login, the phase and the minutes', () => {
  const w = world();
  const r = w.make();
  assert.equal(r.publish(view('a')), true);
  assert.equal(w.log.length, 1);
  assert.equal(w.log[0].verb, 'create');
  assert.match(w.log[0].body, /\*\*Build report\*\*/);
  assert.match(w.log[0].body, /Run by @ana\./);
  assert.match(w.log[0].body, /\[1 min\] development/);
  assert.match(w.log[0].body, /So far: 4 turns, 1,200 tokens\./);
  assert.match(w.log[0].body, /Last edit: 2026-12-02 10:00 UTC/);
  assert.doesNotMatch(w.log[0].body, /\$\d/, 'the cost is not known while the build runs');
});

test('Scenario: The build progresses - the same comment is edited, never a second one, with 60 seconds between edits', () => {
  const w = world();
  const r = w.make();
  r.publish(view('a'));
  w.tick(30_000);
  assert.equal(r.publish(view('b')), false, 'inside the 60 seconds nothing is written');
  w.tick(EDIT_INTERVAL_MS);
  assert.equal(r.publish(view('b')), true, 'the later state goes out once they have passed');
  assert.deepEqual(w.log.map((l) => l.verb), ['create', 'edit']);
  assert.equal(w.log[1].id, String(w.log[0].id));
  assert.equal(r.publish(view('b')), false, 'a state that is already published is not written again');
});

test('Scenario: Two changes within 60 seconds - the later state is published by the closing edit', () => {
  const w = world();
  const r = w.make();
  r.publish(view('a'));
  w.tick(10_000);
  r.publish(view('b'));
  w.tick(10_000);
  r.publish(view('c'));
  w.tick(10_000);
  assert.equal(w.log.length, 1);
  assert.equal(r.close({ status: 0, usage: { turns: 9, cost: 1.5, tokens: 5000 } }), true);
  assert.equal(w.log.length, 2, 'the closing edit does not wait');
});

test('Scenario: The build ends with usage - the comment holds the sentence, the marker and the note of the local build', () => {
  const w = world();
  const r = w.make();
  r.publish(view('a'));
  w.tick(5_000);
  r.close({ status: 0, usage: { turns: 18, cost: 2.5, tokens: 90000, cached: null, quota: [{ window: 'five_hour', before: 10, after: 14 }], agents: [{ name: 'main', turns: 18 }], models: [{ model: 'm', cost: 2.5 }] } });
  const body = w.log.at(-1).body;
  assert.match(body, /This run used 18 turns, about \$2\.50, 90,000 tokens\./);
  assert.match(body, /Quota: the 5-hour window/);
  assert.match(body, /local build run by @ana, not a cloud run\./);
  assert.doesNotMatch(body, /So far/);
  const run = parseUsageMarker({ user: { type: 'Bot' }, body });
  assert.deepEqual([run.turns, run.cost, run.tokens], [18, 2.5, 90000]);
  assert.match(body, /"local":true,"by":"ana"/);
});

test('Scenario: No quota windows - the comment leaves the quota out with no error', () => {
  const w = world();
  const r = w.make();
  r.close({ status: 0, usage: { turns: 3, cost: 0.4, tokens: 100 } });
  assert.doesNotMatch(w.log[0].body, /Quota/);
  assert.equal(r.state().failed, false);
});

test('Scenario: No usage - the comment says the usage is unknown and carries no marker', () => {
  const w = world();
  const r = w.make();
  r.close({ status: 1, usage: null });
  assert.match(w.log[0].body, /The usage of this run is unknown/);
  assert.doesNotMatch(w.log[0].body, /relevo:usage/);
  assert.match(w.log[0].body, /relevo:build-report/);
});

test('Scenario: A retry - the same comment is edited, the totals are added and each attempt is listed with its result', () => {
  const w = world();
  const first = w.make();
  first.publish(view('a'));
  first.close({ status: 1, usage: { turns: 10, cost: 1, tokens: 1000 } });
  const comments = [{ author: { login: 'ana' }, url: `https://github.com/o/r/issues/42#issuecomment-${w.log[0].id}`, body: w.log.at(-1).body }];
  const w2 = world({ comments });
  const second = w2.make({ resumed: true });
  second.publish(view('x'));
  second.close({ status: 0, usage: { turns: 5, cost: 0.5, tokens: 500 } });
  assert.deepEqual(w2.log.map((l) => l.verb), ['edit', 'edit'], 'no second comment');
  assert.equal(w2.log[0].id, String(w.log[0].id));
  const body = w2.log.at(-1).body;
  assert.match(body, /Attempts: attempt 1: failed \(status 1\); attempt 2: finished\./);
  assert.match(body, /All 2 attempts together: This run used 15 turns, about \$1\.50, 1,500 tokens\./);
});

test('a resume continues an attempt that left no end as interrupted, and another person\'s report is not taken', () => {
  const body = renderReport({ attempts: [{ result: 'running' }], login: 'ana', now: T0 });
  const url = 'https://github.com/o/r/issues/42#issuecomment-77';
  assert.deepEqual(findReport([{ author: { login: 'ana' }, url, body }], 'ana'), { id: '77', attempts: [{ result: 'running', status: null, turns: null, cost: null, tokens: null }] });
  assert.equal(findReport([{ author: { login: 'bob' }, url, body }], 'ana'), null);
  assert.equal(findReport([{ author: { login: 'ana' }, url, body: 'a person writes <!-- relevo:build-report {"attempts":"x"} -->' }], 'ana'), null);
  const w = world({ comments: [{ author: { login: 'ana' }, url, body }] });
  const r = w.make({ resumed: true });
  r.publish(view('a'));
  assert.deepEqual(r.state().attempts.map((a) => a.result), ['interrupted', 'running']);
  assert.equal(w.log[0].verb, 'edit');
});

test('Scenario: GitHub refuses - the terminal says so once, the build goes on and the next change tries again', () => {
  const w = world({ failCreate: 2 });
  const r = w.make();
  assert.equal(r.publish(view('a')), false);
  assert.equal(r.publish(view('b')), false);
  assert.equal(w.said.length, 1, 'said once');
  assert.match(w.said[0], /Build report could not be published on the issue \(HTTP 403: no permission\)/);
  assert.equal(r.publish(view('c')), true, 'the next change tries again');
  assert.equal(w.log[0].verb, 'create');
});

test('an edit that fails is retried at the next change, without waiting for a new key to be stored', () => {
  const w = world({ failEdit: 1 });
  const r = w.make();
  r.publish(view('a'));
  w.tick(EDIT_INTERVAL_MS);
  assert.equal(r.publish(view('b')), false);
  assert.equal(r.publish(view('b')), true);
  assert.equal(w.said.length, 1);
});

test('Scenario: The comment was deleted - the next edit creates a new one', () => {
  const w = world();
  const r = w.make();
  r.publish(view('a'));
  const first = w.log[0].id;
  const gone = world({ editError: Object.assign(new Error('x'), { stderr: 'gh: Not Found (HTTP 404)' }) });
  const r2 = gone.make();
  r2.publish(view('a'));
  gone.tick(EDIT_INTERVAL_MS);
  r2.publish(view('b'));
  assert.deepEqual(gone.log.map((l) => l.verb), ['create', 'create']);
  assert.notEqual(gone.log[0].id, gone.log[1].id);
  assert.ok(first);
});

test('the text is in the language of the project', () => {
  const w = world();
  const r = w.make({ language: 'es' });
  r.publish(view('a'));
  assert.match(w.log[0].body, /\*\*Informe de construcción\*\*/);
  assert.match(w.log[0].body, /Ejecutado por @ana\./);
  r.close({ status: 0, usage: { turns: 3, cost: 0.4, tokens: 100 } });
  assert.match(w.log.at(-1).body, /construcción local de @ana/);
  assert.match(w.log.at(-1).body, /Última edición/);
});

test('parseReport reads only attempts of a known shape', () => {
  assert.equal(parseReport('nothing'), null);
  assert.deepEqual(parseReport('<!-- relevo:build-report {"attempts":[{"result":"ok","turns":3},{"result":"bad"}]} -->').attempts, [{ result: 'ok', status: null, turns: 3, cost: null, tokens: null }]);
});

test('Scenario: Progress in the marker - a running edit holds phase, group, tasks and minutes; a report without it parses (#260)', () => {
  const progress = { phase: { phase: 'development', attempt: 1, of: 3 }, group: { group: 2, of: 3 }, tasks: { done: 4, total: 9 }, minutes: 12 };
  const body = renderReport({ attempts: [{ result: 'running' }], progress, login: 'ana', now: T0 });
  assert.deepEqual(parseReport(body).progress, progress);
  const old = renderReport({ attempts: [{ result: 'running' }], login: 'ana', now: T0 });
  assert.equal(parseReport(old).progress, null);
  assert.equal(parseReport(old).attempts.length, 1);
  const bad = body.replace('"minutes":12', '"minutes":"x"');
  assert.equal(parseReport(bad).progress, null);
  const closing = renderReport({ attempts: [{ result: 'ok', status: 0 }], progress, login: 'ana', now: T0, final: true });
  assert.equal(parseReport(closing).progress, null);
});
