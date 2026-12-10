import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, clearRetestWhenDone, holdersOf, release, reserve, retestNotice, takeFrom } from '../scripts/lib/reservations.mjs';

const SCRIPT = new URL('../scripts/reservations.mjs', import.meta.url).pathname;
const porcelain = (...paths) => paths.map((p) => `worktree ${p}\nHEAD abc\nbranch refs/heads/x\n`).join('\n');
const review = (change, reservations, extra = {}) => ({ state: { change, openedAt: '2026-01-01T10:00:00.000Z', reservations, items: [{ id: 1, title: 'a', status: 'ok' }], ...extra }, mtime: null });
const deps = (states, { exists = () => true } = {}) => ({ worktrees: () => porcelain(...Object.keys(states)), stateAt: (p) => states[p], exists });

test('Scenario: The device is held - the second review is told which issue and since when', () => {
  const found = holdersOf(deps({ '/a': review('10-cart', [{ kind: 'device', key: 'emulator-5554' }]), '/b': null }));
  const r = check(found, { kind: 'device', key: 'emulator-5554', issue: '11' });
  assert.equal(r.free, false);
  assert.equal(r.holder.issue, '10');
  assert.match(r.message, /issue #10 since 2026-01-01T10:00:00.000Z.*another device or take this one/);
});

test('Scenario: Different devices - neither review is stopped', () => {
  const found = holdersOf(deps({ '/a': review('10-cart', [{ kind: 'device', key: 'emulator-5554' }]) }));
  assert.equal(check(found, { kind: 'device', key: 'emulator-5556', issue: '11' }).free, true);
});

test('what the same issue holds in another folder is not a conflict', () => {
  const found = holdersOf(deps({ '/a': review('10-cart', [{ kind: 'device', key: 'x' }]) }));
  assert.equal(check(found, { kind: 'device', key: 'x', issue: '10' }).free, true);
});

test('Scenario: A held port - says which issue holds it and asks for another', () => {
  const r = check(holdersOf(deps({ '/a': review('10-cart', [{ kind: 'port', key: '5174' }]) })), { kind: 'port', key: 5174, issue: '11' });
  assert.match(r.message, /port 5174.*issue #10.*another port/);
});

test('Scenario: The instance is held - stops and asks', () => {
  const r = check(holdersOf(deps({ '/a': review('10-cart', [{ kind: 'instance', key: 'api' }]) })), { kind: 'instance', key: 'api', issue: '11' });
  assert.match(r.message, /instance api.*issue #10.*stop and ask/);
});

test('Scenario: The review ends - what it reserved is free', () => {
  const found = holdersOf(deps({ '/a': review('10-cart', [{ kind: 'device', key: 'x' }], { ended: { how: 'passed', at: 'z' } }) }));
  assert.equal(check(found, { kind: 'device', key: 'x', issue: '11' }).free, true);
});

test('Scenario: The folder is gone - the reservation is free', () => {
  const found = holdersOf(deps({ '/a': review('10-cart', [{ kind: 'device', key: 'x' }]) }, { exists: () => false }));
  assert.equal(check(found, { kind: 'device', key: 'x', issue: '11' }).free, true);
});

test('Scenario: The session ended without closing - it stays held and the message says how to close it', () => {
  const r = check(holdersOf(deps({ '/a': review('10-cart', [{ kind: 'device', key: 'x' }]) })), { kind: 'device', key: 'x', issue: '11' });
  assert.equal(r.free, false);
  assert.match(r.message, /\/relevo:review 10 --close from \/a/);
});

test('Scenario: Reservations cannot be read - never free, and it asks', () => {
  const found = holdersOf({ worktrees: () => porcelain('/a'), exists: () => true, stateAt: () => { throw new Error('bad json'); } });
  const r = check(found, { kind: 'device', key: 'x', issue: '11' });
  assert.equal(r.free, false);
  assert.equal(r.holder, undefined);
  assert.match(r.message, /cannot be read.*ask the person/);
});

test('reserve is idempotent and release frees it', () => {
  const state = { items: [] };
  reserve(state, 'port', 5174);
  reserve(state, 'port', '5174');
  assert.equal(state.reservations.length, 1);
  release(state, 'port', 5174);
  assert.deepEqual(state.reservations, []);
  assert.throws(() => reserve(state, 'cpu', 1), /one of device, port, instance/);
});

test('Scenario: The person takes the device - the other review goes back to pending, its audit is discarded and the mark clears when it passes again', () => {
  const state = { reservations: [{ kind: 'device', key: 'x' }], items: [{ id: 1, title: 'a', status: 'ok', note: 'n' }, { id: 2, title: 'b', status: 'ok' }], audit: { verdict: 'REVIEW PASSED' }, waivers: [1], agreed: true };
  takeFrom(state, { kind: 'device', key: 'x', by: 11, now: new Date('2026-02-02T00:00:00Z') });
  assert.deepEqual(state.reservations, []);
  assert.deepEqual(state.items.map((i) => i.status), ['pending', 'pending']);
  assert.equal(state.audit, null);
  assert.equal(state.agreed, false);
  assert.match(retestNotice(state), /device x was taken by the review of issue #11.*2 lines pending/);
  state.items.forEach((i) => { i.status = 'ok'; });
  clearRetestWhenDone(state);
  assert.equal(retestNotice(state), null);
});

test('the script: check is free, reserve records, a second issue is refused with exit 1, take needs --yes', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'resv-')));
  const run = (cwd, ...a) => spawnSync('node', [SCRIPT, ...a], { cwd, encoding: 'utf8' });
  spawnSync('git', ['init', '-q'], { cwd: root });
  mkdirSync(join(root, 'evidence'));
  writeFileSync(join(root, 'evidence', 'review-state.json'), JSON.stringify({ change: '10-cart', openedAt: 'now', items: [{ id: 1, title: 'a', status: 'ok' }] }));
  assert.equal(run(root, 'reserve', '--kind', 'device', '--key', 'emu-1', '--issue', '10').status, 0);
  assert.equal(JSON.parse(readFileSync(join(root, 'evidence', 'review-state.json'), 'utf8')).reservations[0].key, 'emu-1');
  const held = run(root, 'check', '--kind', 'device', '--key', 'emu-1', '--issue', '11');
  assert.equal(held.status, 1);
  assert.match(held.stderr, /issue #10/);
  assert.equal(run(root, 'take', '--kind', 'device', '--key', 'emu-1', '--from', root, '--by', '11').status, 2);
  assert.equal(run(root, 'take', '--kind', 'device', '--key', 'emu-1', '--from', root, '--by', '11', '--yes').status, 0);
  assert.equal(run(root, 'check', '--kind', 'device', '--key', 'emu-1', '--issue', '11').status, 0);
  assert.equal(JSON.parse(readFileSync(join(root, 'evidence', 'review-state.json'), 'utf8')).retest.by, '11');
});

test('review-state: retest and reopen say that the review was taken, and confirming every line clears the mark', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'resv-state-')));
  const file = join(dir, 'review-state.json');
  const state = takeFrom({ kind: 'device', reservations: [{ kind: 'device', key: 'emu-1' }], items: [{ id: 1, title: 'a', status: 'ok' }], audit: null }, { kind: 'device', key: 'emu-1', by: 11 });
  writeFileSync(file, JSON.stringify(state));
  const cli = new URL('../scripts/review-state.mjs', import.meta.url).pathname;
  const run = (...a) => spawnSync('node', [cli, ...a, '--state', file], { encoding: 'utf8' });
  assert.match(run('retest').stdout, /emu-1 was taken by the review of issue #11/);
  assert.match(run('reopen').stdout, /must be tested again/);
  run('set', '1', 'ok');
  assert.equal(run('retest').stdout, '');
});

test('skills: review documents the reservations in order and go reports an instance in use without stopping', () => {
  const root = new URL('../', import.meta.url).pathname;
  const review = readFileSync(`${root}skills/review/SKILL.md`, 'utf8');
  assert.match(review, /## Reservations/);
  assert.match(review, /only once the device is reserved|only then clear the log/);
  assert.ok(review.indexOf('reservations.mjs reserve --kind device') < review.indexOf('logcat -c`'), 'the device is reserved before its log is cleared');
  assert.match(review, /take --kind device .* --yes/);
  assert.match(review, /never stop a server you did not start|never stop a server you did not start with `extra-server.mjs`/i);
  const go = readFileSync(`${root}skills/go/SKILL.md`, 'utf8');
  assert.match(go, /reservations\.mjs check --kind instance/);
  assert.match(go, /go on with the build and add one line/);
});
