import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { budgetStatus, phaseSummary, readLedger, readPhaseDurations, recordAgent, recordPhaseDuration, subagentTurns, wholeNumber } from '../scripts/lib/run-budget.mjs';
import { recordPhase } from '../scripts/lib/phase-log.mjs';
import { runClock, writeRunLimits } from '../scripts/lib/time-limit.mjs';

const SCRIPT = fileURLToPath(new URL('../scripts/run-budget.mjs', import.meta.url));
const progress = () => mkdtempSync(join(tmpdir(), 'relevo-budget-'));
const run = (dir, args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, ...(dir ? { RELEVO_PROGRESS_DIR: dir } : { RELEVO_PROGRESS_DIR: '' }) }, cwd: mkdtempSync(join(tmpdir(), 'relevo-budget-cwd-')) });
const check = (dir, args = []) => {
  const r = run(dir, ['check', ...args]);
  return { code: r.status, json: JSON.parse(r.stdout.trim()) };
};
const record = (dir, agent, toolUses, extra = []) => run(dir, ['record', '--agent', agent, '--tool-uses', String(toolUses), ...extra]);

test('wholeNumber accepts only non-negative whole numbers', () => {
  assert.equal(wholeNumber('12'), 12);
  assert.equal(wholeNumber(' 7 '), 7);
  assert.equal(wholeNumber(0), 0);
  ['1.5', '-3', '12abc', '', 'abc', undefined, null, '1e3', '99999999999999'].forEach((v) => assert.equal(wholeNumber(v), null, String(v)));
});

test('Scenario: The run is within its limits - nothing stops and the turns of the subagents are counted', () => {
  const dir = progress();
  assert.equal(record(dir, 'relevo:dev', 66, ['--duration-ms', '1360760', '--tokens', '197794']).status, 0);
  assert.equal(record(dir, 'relevo:qa-spec', 21).status, 0);
  const { code, json } = check(dir, ['--max-turns', '100', '--max-minutes', '50']);
  assert.equal(code, 0);
  assert.equal(json.known, true);
  assert.equal(json.stop, false);
  assert.equal(json.subagent_turns, 67 + 22, 'tool calls plus the turn that gave the answer, for each agent');
  assert.deepEqual(json.agents, ['relevo:dev', 'relevo:qa-spec']);
});

test('Scenario: The turns of the subagents reach the limit between two lenses - the check says stop and exits 1', () => {
  const dir = progress();
  record(dir, 'relevo:dev', 66);
  record(dir, 'relevo:qa-spec', 21);
  assert.equal(check(dir, ['--max-turns', '100']).code, 0, '89 turns of 100');
  record(dir, 'relevo:qa-security', 10);
  const { code, json } = check(dir, ['--max-turns', '100']);
  assert.equal(code, 1, '100 turns reach a limit of 100');
  assert.equal(json.stop, true);
  assert.equal(json.reason, 'turns');
  assert.equal(json.subagent_turns, 100);
});

test('Scenario: The time of the run reaches its limit before a retry - the check says minutes', () => {
  const dir = progress();
  const now = Date.now();
  recordPhase(dir, { phase: 'planning' }, now - 51 * 60000);
  recordPhase(dir, { phase: 'development' }, now - 50 * 60000);
  const { code, json } = check(dir, ['--max-turns', '100', '--max-minutes', '50']);
  assert.equal(code, 1);
  assert.equal(json.reason, 'minutes');
  assert.ok(json.elapsed_minutes >= 51);
  const young = progress();
  recordPhase(young, { phase: 'planning' }, now - 10 * 60000);
  assert.equal(check(young, ['--max-minutes', '50']).code, 0);
});

test('Scenario: The guard cannot read its inputs - it says it does not know and nothing stops', () => {
  const none = check(null, ['--max-turns', '1', '--max-minutes', '5']);
  assert.equal(none.code, 0);
  assert.equal(none.json.known, false);
  assert.equal(none.json.stop, false);
  // No phase log: the minutes cannot be judged, the turns still can.
  const dir = progress();
  record(dir, 'relevo:dev', 5);
  const noClock = check(dir, ['--max-turns', '100', '--max-minutes', '1']);
  assert.equal(noClock.code, 0);
  assert.equal(noClock.json.elapsed_minutes, null);
  // A damaged ledger: bad lines are skipped, the good ones count.
  const damaged = progress();
  writeFileSync(join(damaged, 'budget.jsonl'), 'not json\n{"agent":"a b","tool_uses":3}\n{"agent":"relevo:dev","tool_uses":-1}\n');
  appendFileSync(join(damaged, 'budget.jsonl'), `${JSON.stringify({ agent: 'relevo:dev', tool_uses: 4, at: 1 })}\n`);
  assert.deepEqual(readLedger(damaged).map((e) => e.tool_uses), [4]);
  assert.equal(check(damaged, ['--max-turns', '100']).json.subagent_turns, 5);
});

test('Scenario: Only numbers are recorded - a figure that is not a whole number writes nothing', () => {
  const dir = progress();
  ['1.5', 'abc', '-2', '3; rm -rf /', ''].forEach((v) => assert.equal(record(dir, 'relevo:dev', v).status, 0, `${v}: the command itself never fails`));
  assert.equal(record(dir, 'bad agent name', 3).status, 0);
  assert.equal(record(dir, 'relevo:dev', 2, ['--tokens', 'lots']).status, 0, 'a bad optional figure is left out, the call is kept');
  assert.deepEqual(readLedger(dir).map((e) => [e.agent, e.tool_uses, e.tokens]), [['relevo:dev', 2, null]]);
  assert.equal(recordAgent(dir, { agent: 'relevo:dev', toolUses: '7' }), true);
  assert.equal(recordAgent(null, { agent: 'relevo:dev', toolUses: 7 }), false, 'no folder, no ledger');
});

test('the limits come from relevo.yml when no flag gives them, and a flag wins over the file', () => {
  const dir = progress();
  record(dir, 'relevo:dev', 49);
  const cwd = mkdtempSync(join(tmpdir(), 'relevo-budget-cfg-'));
  writeFileSync(join(cwd, 'relevo.yml'), 'limits:\n  run_max_cost: 5\n  run_max_turns: 50\n');
  const asked = (args) => {
    const r = spawnSync(process.execPath, [SCRIPT, 'check', ...args], { encoding: 'utf8', env: { ...process.env, RELEVO_PROGRESS_DIR: dir }, cwd });
    return { code: r.status, json: JSON.parse(r.stdout.trim()) };
  };
  assert.equal(asked([]).code, 1, '50 turns reach the 50 of the file');
  assert.equal(asked(['--max-turns', '80']).code, 0, 'the flag wins');
});

test('Scenario: an option that is not a whole number is ignored, and the guard says so in notes', () => {
  const dir = progress();
  const cwd = mkdtempSync(join(tmpdir(), 'relevo-budget-flag-'));
  writeFileSync(join(cwd, 'relevo.yml'), 'limits:\n  run_max_cost: 5\n  run_max_minutes: 40\n');
  const asked = (args) => JSON.parse(spawnSync(process.execPath, [SCRIPT, 'check', ...args], { encoding: 'utf8', env: { ...process.env, RELEVO_PROGRESS_DIR: dir }, cwd }).stdout.trim());
  const decimal = asked(['--max-minutes', '7.5']);
  assert.equal(decimal.max_minutes, 40, 'the value of relevo.yml applies');
  assert.equal(decimal.stop, false);
  assert.equal(decimal.notes.length, 1);
  assert.match(decimal.notes[0], /ignored --max-minutes "7\.5": it is not a whole number/);
  assert.deepEqual(asked(['--max-minutes', '9']).notes, [], 'a whole number says nothing');
});

test('Scenario: a relevo.yml that does not validate does not switch the limits off in silence', () => {
  const dir = progress();
  const cwd = mkdtempSync(join(tmpdir(), 'relevo-budget-bad-'));
  writeFileSync(join(cwd, 'relevo.yml'), 'limits:\n  run_max_cost: 5\n  run_max_minutes: 3\n');
  const r = spawnSync(process.execPath, [SCRIPT, 'check'], { encoding: 'utf8', env: { ...process.env, RELEVO_PROGRESS_DIR: dir }, cwd });
  const json = JSON.parse(r.stdout.trim());
  assert.equal(r.status, 0, 'it still fails open');
  assert.equal(json.max_minutes, null);
  assert.equal(json.notes.length, 1);
  assert.match(json.notes[0], /^config_invalid: .*relevo\.yml does not validate, so its limits were not read \(limits\.run_max_minutes\)/);
});

test('an unknown command exits 2, and subagentTurns of nothing is 0', () => {
  assert.equal(run(progress(), ['wander']).status, 2);
  assert.equal(subagentTurns([]), 0);
  assert.equal(budgetStatus({ dir: null }).known, false);
});

test('Scenario: The developer sees the time limit - check prints the UTC times the time guard enforces', () => {
  const dir = progress();
  const now = Date.now();
  recordPhase(dir, { phase: 'planning' }, now - 5 * 60000);
  recordPhase(dir, { phase: 'development' }, now - 4 * 60000); // a later phase does not move the start
  const { json } = check(dir, ['--max-minutes', '50']);
  const clock = runClock({ dir, fallbackMinutes: 50, now });
  assert.equal(json.soft_limit_at, new Date(clock.soft).toISOString());
  assert.equal(json.hard_stop_at, new Date(clock.hard).toISOString());
  assert.match(json.hard_stop_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert.equal(Date.parse(json.hard_stop_at) - Date.parse(json.soft_limit_at), 10 * 60000);
});

test('Scenario: The job timeout is earlier - the hard stop given is that earlier one', () => {
  const dir = progress();
  const now = Date.now();
  recordPhase(dir, { phase: 'planning' }, now);
  writeRunLimits(dir, { run_max_minutes: 50, job_deadline: now + 52 * 60000 });
  const status = budgetStatus({ dir, limits: { run_max_minutes: 50 }, now });
  assert.equal(status.hard_stop_at, new Date(now + 52 * 60000).toISOString());
  assert.ok(Date.parse(status.soft_limit_at) <= Date.parse(status.hard_stop_at));
});

test('Scenario: The limits cannot be read - no times are given', () => {
  const none = budgetStatus({ dir: null, limits: { run_max_minutes: 50 } });
  assert.equal(none.known, false);
  assert.equal(none.soft_limit_at, null);
  assert.equal(none.hard_stop_at, null);
  const noClock = check(progress(), ['--max-minutes', '50']);
  assert.equal(noClock.json.soft_limit_at, null);
  assert.equal(noClock.json.hard_stop_at, null);
});

test('Scenario: Many turns with no limit - with none the guard launches on, and the minutes still stop it', () => {
  const dir = progress();
  record(dir, 'relevo:dev', 120);
  const off = check(dir, ['--max-turns', 'none', '--max-minutes', '50']);
  assert.equal(off.code, 0);
  assert.equal(off.json.stop, false);
  assert.equal(off.json.max_turns, null);
  assert.equal(off.json.subagent_turns, 121);
  assert.deepEqual(off.json.notes, []);
  const now = Date.now();
  recordPhase(dir, { phase: 'planning' }, now - 61 * 60000);
  const late = check(dir, ['--max-turns', 'none', '--max-minutes', '50']);
  assert.equal(late.code, 1);
  assert.equal(late.json.reason, 'minutes');
});

test('Scenario: Many turns with no limit - none in relevo.yml is read from the file', () => {
  const dir = progress();
  record(dir, 'relevo:dev', 120);
  const file = join(dir, 'relevo.yml');
  writeFileSync(file, 'limits:\n  run_max_turns: none\n  run_max_cost: none\n');
  const r = check(dir, ['--config', file]);
  assert.equal(r.code, 0);
  assert.equal(r.json.max_turns, null);
});

const PREFLIGHT = fileURLToPath(new URL('../scripts/preflight.mjs', import.meta.url));
// `--checks config` needs no tool of the machine; the run has a relevo.yml or it does not.
const preflight = (progressFolder, yml) => {
  const cwd = mkdtempSync(join(tmpdir(), 'relevo-budget-pre-'));
  if (yml) writeFileSync(join(cwd, 'relevo.yml'), yml);
  return spawnSync(process.execPath, [PREFLIGHT, '--checks', 'config'], { encoding: 'utf8', env: { ...process.env, RELEVO_PROGRESS_DIR: progressFolder }, cwd });
};

test('Scenario: A phase that is not an agent is recorded with the agents - record --phase writes it in the same ledger and no limit counts it', () => {
  const dir = progress();
  record(dir, 'relevo:dev', 4, ['--label', 'group 2']);
  assert.equal(run(dir, ['record', '--phase', 'ci', '--duration-ms', '900']).status, 0);
  assert.equal(recordPhaseDuration(dir, { phase: 'gate', durationMs: 1200 }, 5), true);
  assert.deepEqual(readPhaseDurations(dir).map((p) => [p.phase, p.duration_ms]), [['ci', 900], ['gate', 1200]]);
  assert.deepEqual(readLedger(dir).map((e) => [e.agent, e.label]), [['relevo:dev', 'group 2']]);
  const { json } = check(dir, ['--max-turns', '100']);
  assert.equal(json.subagent_turns, 5);
  assert.deepEqual(json.agents, ['relevo:dev']);
});

test('record writes no phase line for an unknown phase or a bad duration, and no label that is not short plain text', () => {
  const dir = progress();
  assert.equal(run(dir, ['record', '--phase', 'deploy', '--duration-ms', '5']).status, 0);
  assert.equal(run(dir, ['record', '--phase', 'gate', '--duration-ms', '1.5']).status, 0);
  assert.equal(run(dir, ['record', '--phase', 'gate']).status, 0);
  record(dir, 'relevo:dev', 1, ['--label', 'see: the findings\nof the lens']);
  assert.deepEqual(readPhaseDurations(dir), []);
  assert.equal('label' in readLedger(dir)[0], false);
});

test('Scenario: One line per phase that ran - attempts are summed and the phases come in the order of a run', () => {
  const agent = (name, duration_ms, tokens, label) => ({ agent: name, duration_ms, tokens, label });
  const summary = phaseSummary({
    agents: [agent('relevo:qa-bugs', 5, 50), agent('relevo:dev', 30, 300, 'group 2'), agent('relevo:qa-spec', 4, 40), agent('relevo:dev', 7, 70), agent('relevo:dev', 10, 100, 'group 1'), agent('relevo:qa-spec', 6, 60), agent('relevo:other', 9, 90)],
    phases: [{ phase: 'ci', duration_ms: 8 }, { phase: 'gate', duration_ms: 2 }, { phase: 'preflight', duration_ms: 1 }, { phase: 'gate', duration_ms: 3 }],
  });
  assert.deepEqual(summary, [
    { phase: 'preflight', duration_ms: 1, tokens: null },
    { phase: 'group', group: 1, duration_ms: 10, tokens: 100 },
    { phase: 'group', group: 2, duration_ms: 30, tokens: 300 },
    { phase: 'fix', duration_ms: 7, tokens: 70 },
    { phase: 'gate', duration_ms: 5, tokens: null },
    { phase: 'spec', duration_ms: 10, tokens: 100 },
    { phase: 'bugs', duration_ms: 5, tokens: 50 },
    { phase: 'ci', duration_ms: 8, tokens: null },
  ]);
});

test('the agent names Antigravity records are read as those of Claude Code', () => {
  const agent = (name, label) => ({ agent: name, label, duration_ms: 1, tokens: 1 });
  const summary = phaseSummary({ agents: [agent('relevo-dev', 'group 3'), agent('relevo-dev'), agent('relevo-qa-security'), agent('relevo-qa-interface'), agent('relevo-other')] });
  assert.deepEqual(summary.map((e) => [e.phase, e.group]), [['group', 3], ['fix', undefined], ['security', undefined], ['interface', undefined]]);
});

test('Scenario: A phase did not run - it has no entry, and no zero stands in for it', () => {
  const summary = phaseSummary({ agents: [{ agent: 'relevo:dev', label: 'group 1', duration_ms: 10, tokens: 100 }], phases: [{ phase: 'gate', duration_ms: 2 }] });
  assert.deepEqual(summary.map((e) => e.phase), ['group', 'gate']);
  assert.deepEqual(phaseSummary({}), []);
});

test('Scenario: Duration without tokens - the entry keeps the duration, and a sum that lacks a part is not known', () => {
  const lens = (duration_ms, tokens) => ({ agent: 'relevo:qa-code', duration_ms, tokens });
  assert.deepEqual(phaseSummary({ agents: [lens(5, null)] }), [{ phase: 'code', duration_ms: 5, tokens: null }]);
  assert.deepEqual(phaseSummary({ agents: [lens(5, 50), lens(6, null)] }), [{ phase: 'code', duration_ms: 11, tokens: null }]);
  assert.deepEqual(phaseSummary({ agents: [lens(null, null)] }), [], 'nothing is known of it');
});

test('Scenario: Figures that cannot be recorded or read - preflight answers and exits as it did', () => {
  const file = join(progress(), 'a-file');
  writeFileSync(file, '');
  const unusable = join(file, 'inside');
  const passed = preflight(unusable, 'limits:\n  run_max_cost: 5\n');
  assert.deepEqual([passed.status, passed.stdout, passed.stderr], [0, 'preflight ok (config)\n', '']);
  assert.equal(preflight(unusable, null).status, 1);
  assert.equal(recordPhaseDuration(unusable, { phase: 'gate', durationMs: 1 }), false);
  assert.deepEqual(readPhaseDurations(unusable), []);
});

test('preflight records its duration in the progress folder, when it fails too', () => {
  const dir = progress();
  assert.equal(preflight(dir, 'limits:\n  run_max_cost: 5\n').status, 0);
  assert.equal(preflight(dir, null).status, 1);
  assert.deepEqual(readPhaseDurations(dir).map((p) => p.phase), ['preflight', 'preflight']);
  assert.ok(readPhaseDurations(dir).every((p) => p.duration_ms >= 0));
});

test('Scenario: A launch of several groups - record keeps its tasks label, and the summary counts it under its first section', () => {
  const dir = progress();
  record(dir, 'relevo:dev', 4, ['--label', 'tasks 1.1-2.4', '--duration-ms', '10', '--tokens', '100']);
  record(dir, 'relevo:dev', 4, ['--label', 'tasks 3.1-4.2', '--duration-ms', '20', '--tokens', '200']);
  assert.deepEqual(readLedger(dir).map((e) => e.label), ['tasks 1.1-2.4', 'tasks 3.1-4.2']);
  assert.deepEqual(phaseSummary({ agents: readLedger(dir) }), [
    { phase: 'group', group: 1, tasks: '1.1-2.4', duration_ms: 10, tokens: 100 },
    { phase: 'group', group: 3, tasks: '3.1-4.2', duration_ms: 20, tokens: 200 },
  ]);
});

test('launches that start in one section are one entry, whose range covers them all', () => {
  const agent = (label) => ({ agent: 'relevo-dev', label, duration_ms: 1, tokens: 1 });
  const summary = phaseSummary({ agents: [agent('tasks 1.2-1.9'), agent('tasks 1.10-1.10'), agent('tasks 1.1-1.1'), agent('group 1')] });
  assert.deepEqual(summary, [{ phase: 'group', group: 1, tasks: '1.1-1.10', duration_ms: 4, tokens: 4 }]);
});
