import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../', import.meta.url).pathname;
const BODY = '## Scenarios\n- **WHEN** a\n- **THEN** b\n\n## Edge cases\n- c\n';
const dir = mkdtempSync(join(tmpdir(), 'goplan-'));
const config = join(dir, 'relevo.yml');
writeFileSync(config, 'limits:\n  run_max_cost: 5\nteam:\n  spec_writer: persona-a\n  members: [persona-a, persona-b]\n');
const state = (over = {}) => ({
  issues: [{
    number: 7, title: 'Show the version', body: BODY, state: 'open', labels: ['relevo:ready', 'relevo:go'], assignees: ['persona-b'],
    milestone: { number: 1, due_on: null }, ready_at: '2026-10-15T10:00:00Z', ready_by: 'persona-a', go_by: 'persona-a', ...over,
  }],
  completed: [], running: [], permissions: { 'persona-a': 'write' },
});

function plan(over, only = '7') {
  const input = join(dir, `state-${Math.random().toString(36).slice(2)}.json`);
  const out = join(dir, `out-${Math.random().toString(36).slice(2)}.txt`);
  writeFileSync(input, JSON.stringify(state(over)));
  const r = spawnSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', config, '--only', only, '--github-output', out], { encoding: 'utf8' });
  let text = '';
  try { text = readFileSync(out, 'utf8'); } catch { /* not written */ }
  return { status: r.status, out: text, stderr: r.stderr };
}
const parse = (text) => Object.fromEntries(text.trim().split('\n').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));

test('Scenario: Gates pass - the output says start and carries the decision, encoded, for the build job', () => {
  const r = plan();
  assert.equal(r.status, 0, r.stderr);
  const o = parse(r.out);
  assert.equal(o.action, 'start');
  const decision = JSON.parse(Buffer.from(o.decision_b64, 'base64').toString('utf8'));
  assert.equal(decision.issue, 7);
  assert.equal(decision.branch, 'feature/7-show-the-version');
  assert.equal(decision.base, 'dev');
  assert.equal(decision.assignee, 'persona-b');
  assert.ok(!/[\n=]/.test(o.decision_b64.replace(/=+$/, '')), 'a single line, safe for the output file');
});

test('Scenario: Issue not ready to build - the output names the outcome and no build is started', () => {
  assert.equal(parse(plan({ body: 'no scenarios here' }).out).action, 'needs-spec');
  assert.equal(parse(plan({ milestone: null }).out).action, 'start', 'a missing milestone does not stop the build');
  assert.equal(parse(plan({ assignees: [] }).out).action, 'no-assignee');
  assert.equal(parse(plan({ body: `${BODY}\nDepends-on: #1\n` }).out).action, 'block');
});

test('an issue the planner does not consider (already built) gives action none and an empty decision', () => {
  const o = parse(plan({ labels: ['relevo:built'] }).out);
  assert.equal(o.action, 'none');
  assert.equal(o.decision_b64, '');
});

test('the output option needs --only, because it describes one issue', () => {
  const input = join(dir, 'state-all.json');
  writeFileSync(input, JSON.stringify(state()));
  const r = spawnSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', config, '--github-output', join(dir, 'x.txt')], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--github-output needs --only/);
});

test('without --github-output nothing is written and the JSON on stdout is unchanged', () => {
  const input = join(dir, 'state-plain.json');
  writeFileSync(input, JSON.stringify(state()));
  const out = execFileSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', config, '--only', '7'], { encoding: 'utf8' });
  assert.equal(JSON.parse(out).decisions[0].action, 'start');
});

test('Scenario: Run started by the workflow - the hash and the allowed paths survive the base64 round trip', () => {
  const o = parse(plan({ body: `${BODY}\nAllow-paths: composer.json, composer.lock\n` }).out);
  const decision = JSON.parse(Buffer.from(o.decision_b64, 'base64').toString('utf8'));
  assert.match(decision.issue_hash, /^[0-9a-f]{64}$/);
  assert.deepEqual(decision.allow_paths, ['composer.json', 'composer.lock']);
});

test('the decision printed on stdout for a run started by hand carries the same hash', () => {
  const input = join(dir, 'state-hash.json');
  writeFileSync(input, JSON.stringify(state()));
  const out = JSON.parse(execFileSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', config, '--only', '7'], { encoding: 'utf8' }));
  const viaWorkflow = JSON.parse(Buffer.from(parse(plan().out).decision_b64, 'base64').toString('utf8'));
  assert.equal(out.decisions[0].issue_hash, viaWorkflow.issue_hash);
});

test('Scenario: Output for a start - platform, stack and path are written next to the action', () => {
  const many = join(dir, 'relevo-many.yml');
  writeFileSync(many, 'limits:\n  run_max_cost: 5\nteam:\n  spec_writer: persona-a\n  members: [persona-a, persona-b]\nplatforms:\n  web:\n    stack: vue\n    path: apps/web\n  api:\n    stack: laravel\n    path: apps/api\n');
  const run = (over) => {
    const input = join(dir, `state-${Math.random().toString(36).slice(2)}.json`);
    const out = join(dir, `out-${Math.random().toString(36).slice(2)}.txt`);
    writeFileSync(input, JSON.stringify(state(over)));
    const r = spawnSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', many, '--only', '7', '--github-output', out], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return parse(readFileSync(out, 'utf8'));
  };
  const start = run({ body: `${BODY}\nPlatform: web\n` });
  assert.deepEqual([start.action, start.platform, start.stack, start.path], ['start', 'web', 'vue', 'apps/web']);
  const decision = JSON.parse(Buffer.from(start.decision_b64, 'base64').toString('utf8'));
  assert.deepEqual([decision.platform, decision.stack, decision.path, decision.targets], ['web', 'vue', 'apps/web', []]);
  const back = run({});
  assert.equal(back.action, 'needs-spec');
  assert.deepEqual([back.platform, back.stack, back.path], ['', '', ''], 'empty unless the decision is a start');
});

test('Scenario: Blocked by another repository - go-plan prints the block naming the reference, and starts once it is completed', () => {
  const cfg = join(dir, 'relevo-links.yml');
  writeFileSync(cfg, 'limits:\n  run_max_cost: 5\nteam:\n  spec_writer: persona-a\n  members: [persona-a, persona-b]\nlinks: [acme/api]\n');
  const run = (extra) => {
    const input = join(dir, `state-${Math.random().toString(36).slice(2)}.json`);
    const out = join(dir, `out-${Math.random().toString(36).slice(2)}.txt`);
    writeFileSync(input, JSON.stringify({ ...state({ body: `${BODY}\nDepends-on: acme/api#12\n` }), ...extra }));
    const r = spawnSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', cfg, '--only', '7', '--github-output', out], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return { printed: JSON.parse(r.stdout), out: parse(readFileSync(out, 'utf8')) };
  };
  const waiting = run({});
  assert.equal(waiting.out.action, 'block');
  assert.equal(waiting.printed.decisions[0].reason, 'waiting for acme/api#12');
  assert.equal(run({ completedExternal: ['acme/api#12'] }).out.action, 'start');
});

test('Scenario: No credential - a start becomes local: nothing claimed, the issue keeps ready, one comment says what to do', () => {
  const run = (extra, over) => {
    const input = join(dir, `state-${Math.random().toString(36).slice(2)}.json`);
    const out = join(dir, `out-${Math.random().toString(36).slice(2)}.txt`);
    writeFileSync(input, JSON.stringify(state(over)));
    const r = spawnSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', config, '--only', '7', '--github-output', out, ...extra], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return { printed: JSON.parse(r.stdout), out: parse(readFileSync(out, 'utf8')) };
  };
  const without = run(['--credential', 'false']);
  assert.equal(without.out.action, 'local');
  const d = without.printed.decisions[0];
  assert.deepEqual(d.labels, { add: [], remove: ['relevo:go'] }, 'the issue keeps ready and loses the request');
  assert.equal(d.comment.kind, 'cloud_not_configured');
  assert.equal(d.comment.data.actor, 'persona-a');
  assert.deepEqual([without.out.platform, without.out.stack, without.out.path], ['', '', ''], 'the build job gets nothing to start');
  assert.deepEqual(without.printed.summary, { local: 1 });
  assert.equal(run(['--credential', 'true']).out.action, 'start', 'with a credential nothing changes');
  assert.equal(run([]).out.action, 'start');
  // Every other decision is applied as usual.
  assert.equal(run(['--credential', 'false'], { assignees: [] }).out.action, 'no-assignee');
});

function retryPlan(over, retryBy = 'persona-a') {
  const input = join(dir, `retry-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(input, JSON.stringify({ ...state({ labels: ['relevo:build-failed'], ready_at: null, ready_by: null, ...over }), retry_by: retryBy }));
  return spawnSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', config, '--only', '7', '--retry'], { encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_REMOTE: '' } });
}

test('Scenario: Retry of a build-failed issue - go-plan --retry starts it without ready', () => {
  const r = retryPlan();
  assert.equal(r.status, 0, r.stderr);
  const decision = JSON.parse(r.stdout).decisions[0];
  assert.equal(decision.action, 'start');
  assert.deepEqual(decision.labels, { add: ['relevo:building'], remove: ['relevo:build-failed'] });
});

test('go-plan --retry needs --only, and a person without permission is denied', () => {
  const input = join(dir, 'noonly.json');
  writeFileSync(input, JSON.stringify(state()));
  const noOnly = spawnSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', config, '--retry'], { encoding: 'utf8' });
  assert.equal(noOnly.status, 2);
  assert.match(noOnly.stderr, /--retry needs --only/);
  assert.equal(JSON.parse(retryPlan({}, 'stranger').stdout).decisions[0].action, 'denied');
});

test('go-plan --place: the cloud is the default and ignores an approved issue with no request; another place is refused', () => {
  assert.equal(parse(plan({ labels: ['relevo:ready'], go_by: null }).out).action, 'none');
  const input = join(dir, 'place.json');
  writeFileSync(input, JSON.stringify(state()));
  const bad = spawnSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', config, '--place', 'moon'], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /--place must be cloud or local/);
});

test('go-plan: a go label on a build-failed issue is a rebuild without a branch and a refusal with one', () => {
  assert.equal(parse(plan({ labels: ['relevo:build-failed', 'relevo:go'], has_branch: false }).out).action, 'start');
  assert.equal(parse(plan({ labels: ['relevo:build-failed', 'relevo:go'], has_branch: true }).out).action, 'refuse');
});

test('go-plan: a body edited after the approval is not built, and a last edit that could not be read builds nothing and changes nothing', () => {
  const withEdit = (edit) => {
    const input = join(dir, `edit-${Math.random().toString(36).slice(2)}.json`);
    writeFileSync(input, JSON.stringify({ ...state(), last_edited: { 7: edit } }));
    return JSON.parse(execFileSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', config, '--only', '7'], { encoding: 'utf8' })).decisions[0];
  };
  const edited = withEdit({ ok: true, at: '2026-10-16T10:00:00Z' });
  assert.equal(edited.action, 'unapproved');
  assert.equal(edited.comment.kind, 'approval_withdrawn');
  const failed = withEdit({ ok: false, reason: 'HTTP 403' });
  assert.equal(failed.action, 'report');
  assert.deepEqual(failed.labels, { add: [], remove: [] });
  assert.equal(withEdit({ ok: true, at: null }).action, 'start');
});

test('go-plan --place local: a ready issue with no request starts for the person of the file, and a draft is reported', () => {
  const local = (over, extra = {}) => {
    const input = join(dir, `local-${Math.random().toString(36).slice(2)}.json`);
    writeFileSync(input, JSON.stringify({ ...state(over), person: 'persona-a', ...extra }));
    return JSON.parse(execFileSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', config, '--only', '7', '--place', 'local'], { encoding: 'utf8' })).decisions[0];
  };
  const started = local({ labels: ['relevo:ready'], go_by: null });
  assert.equal(started.action, 'start');
  assert.deepEqual(started.labels, { add: ['relevo:building', 'relevo:local'], remove: ['relevo:ready'] });
  assert.equal(local({ labels: ['bug'] }).report, 'needs_ready');
  assert.equal(local({ labels: ['relevo:ready'] }, { person: 'nobody' }).report, 'no_permission');
});

test('Scenario: No credential - with --credential false the issue stays ready, loses go, and the comment is the one of a cloud not configured', () => {
  const input = join(dir, 'nocred.json');
  writeFileSync(input, JSON.stringify(state()));
  const out = JSON.parse(execFileSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', config, '--only', '7', '--credential', 'false'], { encoding: 'utf8' }));
  const d = out.decisions[0];
  assert.equal(d.action, 'local');
  assert.deepEqual(d.labels, { add: [], remove: ['relevo:go'] });
  assert.equal(d.comment.kind, 'cloud_not_configured');
  assert.equal(d.comment.data.actor, 'persona-a');
});

// --- resume-a-cut-build: --resume reads the answer of the check from the state file, as --retry reads its person ---
function resumePlan(over, extra = {}) {
  const input = join(dir, `state-r-${Math.random().toString(36).slice(2)}.json`);
  const out = join(dir, `out-r-${Math.random().toString(36).slice(2)}.txt`);
  const st = state({ labels: ['relevo:build-failed'], ready_by: null, ready_at: null, go_by: null, has_branch: true, ...over });
  writeFileSync(input, JSON.stringify({ ...st, retry_by: 'persona-a', person: 'persona-a', ...extra }));
  const r = spawnSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', config, '--only', '7', '--resume', '--place', 'local', '--github-output', out], { encoding: 'utf8' });
  let text = '';
  try { text = readFileSync(out, 'utf8'); } catch { /* not written */ }
  return { status: r.status, out: text, stderr: r.stderr, stdout: r.stdout };
}

test('Scenario: --resume on a branch the check accepts - the output says start and claims building', () => {
  const r = resumePlan({ resume_check: { state: 'resume', reason: null } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(parse(r.out).action, 'start');
  const decision = JSON.parse(Buffer.from(parse(r.out).decision_b64, 'base64').toString('utf8'));
  assert.deepEqual(decision.labels, { add: ['relevo:building', 'relevo:local'], remove: ['relevo:build-failed'] });
});

test('--resume on a branch the check refuses, or after a stall with the same limits, builds nothing', () => {
  const refused = resumePlan({ resume_check: { state: 'existing', reason: 'the text of the issue changed since the last checkpoint' } });
  assert.equal(parse(refused.out).action, 'report');
  assert.match(refused.stdout, /resume_refused/);
  const stalled = resumePlan({ resume_check: { state: 'resume', reason: null }, stalled: { turns: 100, minutes: 50, cost: 5 } });
  assert.equal(parse(stalled.out).action, 'report');
  assert.match(stalled.stdout, /resume_stalled/);
});

test('--resume needs --only, and cannot be given with --retry', () => {
  const noOnly = spawnSync('node', [`${root}scripts/go-plan.mjs`, '--input', join(dir, 'state-all.json'), '--config', config, '--resume'], { encoding: 'utf8' });
  assert.equal(noOnly.status, 2);
  assert.match(noOnly.stderr, /--resume needs --only/);
  const both = spawnSync('node', [`${root}scripts/go-plan.mjs`, '--input', join(dir, 'state-all.json'), '--config', config, '--only', '7', '--resume', '--retry'], { encoding: 'utf8' });
  assert.equal(both.status, 2);
  assert.match(both.stderr, /cannot be given together/);
});

test('Scenario: Retry in a web session - refused, and the message says to apply ready again and run go without --retry', () => {
  // A `gh` that always fails: the refusal must not depend on the sign-in or the network of the machine.
  const bin = join(dir, 'no-gh');
  mkdirSync(bin);
  writeFileSync(join(bin, 'gh'), '#!/bin/sh\nexit 1\n');
  chmodSync(join(bin, 'gh'), 0o755);
  const r = spawnSync('node', [`${root}scripts/go-plan.mjs`, '--repo', 'o/r', '--config', config, '--only', '7', '--retry'], { encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_REMOTE: 'true', PATH: `${bin}:${process.env.PATH}` } });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--retry is not available in a session on the web/);
  assert.match(r.stderr, /apply ready again on #7.*without --retry/);
});

test('go-plan --can-ask: a local run offers to approve an edited text, and without the flag the approval is withdrawn', () => {
  const run = (...flags) => {
    const input = join(dir, `ask-${Math.random().toString(36).slice(2)}.json`);
    writeFileSync(input, JSON.stringify({ ...state({ labels: ['relevo:ready'], go_by: null }), person: 'persona-a', last_edited: { 7: { ok: true, at: '2026-10-16T10:00:00Z' } } }));
    return JSON.parse(execFileSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', config, '--only', '7', '--place', 'local', ...flags], { encoding: 'utf8' })).decisions[0];
  };
  const asked = run('--can-ask');
  assert.equal(asked.report, 'approve_edited');
  assert.equal(asked.approval.approver, 'persona-a');
  assert.deepEqual(asked.labels, { add: [], remove: [] });
  const withdrawn = run();
  assert.equal(withdrawn.action, 'unapproved');
  assert.equal(withdrawn.comment.kind, 'approval_withdrawn');
});

test('Scenario: The workflow reads the limits from relevo.yml - the output carries the turn and cost limits, empty for none', () => {
  const o = parse(plan().out);
  assert.equal(o.max_turns, '100');
  assert.equal(o.max_cost, '5');
  writeFileSync(config, 'limits:\n  run_max_turns: none\n  run_max_cost: none\nteam:\n  spec_writer: persona-a\n  members: [persona-a, persona-b]\n');
  try {
    const off = parse(plan().out);
    assert.equal(off.action, 'start');
    assert.equal(off.max_turns, '');
    assert.equal(off.max_cost, '');
  } finally {
    writeFileSync(config, 'limits:\n  run_max_cost: 5\nteam:\n  spec_writer: persona-a\n  members: [persona-a, persona-b]\n');
  }
});

test('go-plan --route: the run takes that route on a machine', () => {
  const input = join(dir, 'route.json');
  writeFileSync(input, JSON.stringify({ ...state({ body: `${BODY}\nRoute: direct\n` }), person: 'persona-a' }));
  const run = (extra) => JSON.parse(execFileSync('node', [`${root}scripts/go-plan.mjs`, '--input', input, '--config', config, '--only', '7', '--place', 'local', ...extra], { encoding: 'utf8' })).decisions[0];
  assert.deepEqual([run([]).route, run([]).route_source], ['direct', 'issue']);
  const over = run(['--route', 'pipeline']);
  assert.deepEqual([over.route, over.route_source, over.qa_retries], ['pipeline', 'flag', 1]);
});

test('Scenario: A value that is not a route - go-plan refuses before it reads anything and names the two values', () => {
  const missing = join(dir, 'no-such-file.yml');
  for (const extra of [['--route', 'fast'], ['--route']]) {
    const r = spawnSync('node', [`${root}scripts/go-plan.mjs`, '--config', missing, '--place', 'local', ...extra], { encoding: 'utf8' });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /--route must be pipeline or direct/);
    assert.equal(r.stdout, '');
  }
});

test('go-plan --route is refused for a cloud build', () => {
  for (const extra of [[], ['--place', 'cloud']]) {
    const r = spawnSync('node', [`${root}scripts/go-plan.mjs`, '--config', config, '--route', 'direct', ...extra], { encoding: 'utf8' });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /--route is only for a build on this machine/);
  }
});
