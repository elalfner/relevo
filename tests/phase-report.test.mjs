// The time by phase and the hand-off time in the comments of a run, as render-message.mjs writes them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handOffTimes } from '../scripts/lib/hand-off.mjs';
import { renderMessage } from '../scripts/lib/messages.mjs';
import { recordAgent, recordPhaseDuration } from '../scripts/lib/run-budget.mjs';
import { STATE_FOLDER, WORKTREES_FOLDER } from '../scripts/lib/worktree-path.mjs';

const SCRIPT = fileURLToPath(new URL('../scripts/render-message.mjs', import.meta.url));
const BUILT = { assignee: 'ana', issue: 31, title: 'T', tasks_done: 2, tasks_total: 2, branch: 'b', scenarios: 3 };
const tmp = () => mkdtempSync(join(tmpdir(), 'relevo-phases-'));

function render(data, { cwd = tmp(), env = {}, args = [] } = {}) {
  const base = { ...process.env };
  delete base.RELEVO_PROGRESS_DIR;
  delete base.GITHUB_REPOSITORY;
  const r = spawnSync('node', [SCRIPT, 'built', ...args], { cwd, input: JSON.stringify(data), encoding: 'utf8', env: { ...base, ...env } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

function ledger(dir) {
  recordPhaseDuration(dir, { phase: 'preflight', durationMs: 12000 });
  recordAgent(dir, { agent: 'relevo:dev', toolUses: 9, durationMs: 480000, tokens: 120000, label: 'group 1' });
  recordPhaseDuration(dir, { phase: 'gate', durationMs: 90000 });
  recordAgent(dir, { agent: 'relevo:qa-spec', toolUses: 3, durationMs: 60000, tokens: 40000 });
  return dir;
}

const phaseLines = (out) => out.split('\n').filter((l) => /^- (preflight|developer|validation|QA |CI|comprobaciones|desarrollador|validación)/.test(l));

test('the built comment shows one line per recorded phase, in the configured language', () => {
  const env = { RELEVO_PROGRESS_DIR: ledger(tmp()) };
  const en = render(BUILT, { env });
  assert.match(en, /^Time by phase:$/m);
  assert.deepEqual(phaseLines(en), ['- preflight: 12 s', '- developer, group 1: 8 min, 120,000 tokens', '- validation gate: 90 s', '- QA spec: 60 s, 40,000 tokens']);
  const es = render(BUILT, { env, args: ['--language', 'es'] });
  assert.match(es, /^Tiempo por fase:$/m);
  assert.equal(phaseLines(es)[1], '- desarrollador, grupo 1: 8 min, 120.000 tokens');
});

test('Scenario: A launch of several groups - its line of the built comment names its tasks', () => {
  const dir = tmp();
  recordAgent(dir, { agent: 'relevo:dev', toolUses: 9, durationMs: 30000, label: 'tasks 1.1-2.4' });
  const env = { RELEVO_PROGRESS_DIR: dir };
  assert.deepEqual(phaseLines(render(BUILT, { env })), ['- developer, tasks 1.1-2.4: 30 s']);
  assert.deepEqual(phaseLines(render(BUILT, { env, args: ['--language', 'es'] })), ['- desarrollador, tareas 1.1-2.4: 30 s']);
});

test('a line of the built comment with no tokens shows the duration only', () => {
  const dir = tmp();
  recordAgent(dir, { agent: 'relevo:qa-code', toolUses: 2, durationMs: 30000 });
  assert.deepEqual(phaseLines(render(BUILT, { env: { RELEVO_PROGRESS_DIR: dir } })), ['- QA code: 30 s']);
});

test('a ledger that cannot be read leaves the lines out, and what the caller passes stands for no figure', () => {
  const dir = tmp();
  mkdirSync(join(dir, 'budget.jsonl'));
  const passed = { ...BUILT, phases: [{ phase: 'ci', duration_ms: 1000, tokens: null }], wait_ms: 3600000, phase_lines: 'Time by phase:', wait_line: 'Hand-off time', run_started_at: 1 };
  const out = render(passed, { env: { RELEVO_PROGRESS_DIR: dir } });
  assert.match(out, /is built/);
  assert.doesNotMatch(out, /Time by phase|Hand-off time|relevo:fix-run/);
});

test('Scenario: A local build - the summary reads the local state of the build', () => {
  const root = join(tmp(), WORKTREES_FOLDER);
  const worktree = join(root, 'app-31');
  const state = join(root, STATE_FOLDER, 'app-31');
  mkdirSync(worktree, { recursive: true });
  mkdirSync(state, { recursive: true });
  ledger(state);
  assert.equal(phaseLines(render(BUILT, { cwd: worktree })).length, 4);
});

// A `gh` that answers the timeline of a build that failed, waited 9 hours and passed.
function withGh(config, script) {
  const dir = tmp();
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(join(dir, 'relevo.yml'), config);
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\n${script}\n`);
  chmodSync(join(bin, 'gh'), 0o755);
  return { cwd: dir, env: { PATH: `${bin}${delimiter}${process.env.PATH}`, GITHUB_REPOSITORY: 'o/r', CLAUDE_CODE_REMOTE: '' } };
}

const labeled = (name, hour) => ({ event: 'labeled', label: { name: `relevo:${name}` }, created_at: `2026-12-01T${hour}:00:00Z` });
const TIMELINE = JSON.stringify([labeled('building', '00'), labeled('build-failed', '01'), labeled('building', '10'), labeled('built', '11')]);
const GH = `case "$*" in *timeline*) echo '${TIMELINE}';; *comments*) echo '[]';; *) echo me;; esac`;

test('the built comment says the hand-off time before this build', () => {
  const options = withGh('limits:\n  run_max_cost: 5\n', GH);
  assert.match(render(BUILT, options), /^Hand-off time before this build: 9 h$/m);
  assert.match(render(BUILT, { ...options, args: ['--language', 'es'] }), /^Tiempo de relevo antes de esta construcción: 9 h$/m);
});

test('the built comment has no hand-off line when the timeline cannot be read', () => {
  assert.doesNotMatch(render(BUILT, withGh('limits:\n  run_max_cost: 5\n', 'exit 1')), /Hand-off time/);
});

test('a files project shows the phase lines and no hand-off line', () => {
  const options = withGh('tracker: files\ngit_provider: local\nlimits:\n  run_max_cost: 5\n', GH);
  const out = render(BUILT, { ...options, env: { ...options.env, RELEVO_PROGRESS_DIR: ledger(tmp()) } });
  assert.equal(phaseLines(out).length, 4);
  assert.doesNotMatch(out, /Hand-off time/);
});

test('the comment that ends a fix carries its start, and the hand-off reader takes it from there', () => {
  const started = Date.parse('2026-12-01T02:00:00Z');
  const done = { issue: 31, title: 'T', summary: 's', qa: 'QA PASSED', commit: 'abc1234', iteration: 1, state: 'built' };
  const failed = { assignee: 'ana', issue: 31, title: 'T', finding: 'f', branch: 'b' };
  const stopped = { issue: 31, iteration: 1 };
  for (const [kind, data] of [['fix_done', done], ['build_failed', failed], ['fix_stopped', stopped]]) {
    for (const language of ['en', 'es']) {
      const body = renderMessage(kind, { ...data, run_started_at: started }, language);
      const comments = [{ user: { type: 'Bot' }, created_at: '2026-12-01T03:00:00Z', body }];
      assert.deepEqual(handOffTimes({ comments }).map((e) => [e.kind, e.ms]), [['fix', 3600000]], `${kind} ${language}`);
    }
    assert.doesNotMatch(renderMessage(kind, { ...data, run_started_at: 'yesterday', fix_run_marker: '<!-- relevo:fix-run x -->' }), /relevo:fix-run/);
  }
});
