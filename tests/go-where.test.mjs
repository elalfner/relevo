import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cloudState, readCloudFacts, whereGoRuns } from '../scripts/lib/go-where.mjs';

test('a remote session is told apart by CLAUDE_CODE_REMOTE, as everywhere else', () => {
  assert.equal(whereGoRuns({ env: { CLAUDE_CODE_REMOTE: 'true' }, workflowPresent: true, secrets: ['ANTHROPIC_API_KEY'] }).remote, true);
  assert.equal(whereGoRuns({ env: {}, workflowPresent: true, secrets: ['ANTHROPIC_API_KEY'] }).remote, false);
});

test('Scenario: Approved issue, cloud available - workflow, credential and no pause', () => {
  assert.deepEqual(cloudState({ workflowPresent: true, secrets: ['CLAUDE_CODE_OAUTH_TOKEN'], variable: null }), { builds: true, reason: null, credential: 'present' });
});

test('Scenario: The cloud cannot build - no workflow, no credential, or paused', () => {
  assert.equal(cloudState({ workflowPresent: false, secrets: ['ANTHROPIC_API_KEY'] }).reason, 'no_workflow');
  assert.equal(cloudState({ workflowPresent: true, secrets: [] }).reason, 'no_credential');
  assert.equal(cloudState({ workflowPresent: true, secrets: ['ANTHROPIC_API_KEY'], variable: 'off' }).reason, 'paused');
  assert.equal(cloudState({ workflowPresent: true, secrets: ['ANTHROPIC_API_KEY'], variable: ' OFF ' }).builds, false);
});

test('secrets that cannot be read leave the credential unknown, not missing', () => {
  assert.deepEqual(cloudState({ workflowPresent: true, secrets: null }), { builds: true, reason: null, credential: 'unknown' });
});

test('with Antigravity the credential is the Gemini key', () => {
  assert.equal(cloudState({ workflowPresent: true, secrets: ['GEMINI_API_KEY'], agentBuild: 'antigravity' }).builds, true);
  assert.equal(cloudState({ workflowPresent: true, secrets: ['ANTHROPIC_API_KEY'], agentBuild: 'antigravity' }).reason, 'no_credential');
});

test('readCloudFacts reads the workflow, the secrets and the variable with gh api, and a failure of each is not fatal', () => {
  const calls = [];
  const gh = (args) => {
    calls.push(args);
    const path = args[1];
    if (path.endsWith('relevo-go.yml')) return JSON.stringify({ name: 'relevo-go.yml' });
    if (path.endsWith('/actions/secrets')) return JSON.stringify({ secrets: [{ name: 'ANTHROPIC_API_KEY' }] });
    throw new Error('HTTP 404');
  };
  assert.deepEqual(readCloudFacts({ gh, repo: 'o/r' }), { workflowPresent: true, secrets: ['ANTHROPIC_API_KEY'], variable: null });
  assert.ok(calls.every((c) => c[0] === 'api'), 'only REST calls, which work in a remote session');
  assert.deepEqual(readCloudFacts({ gh: () => { throw new Error('HTTP 403'); }, repo: 'o/r' }), { workflowPresent: false, secrets: null, variable: null });
});

const WEB = { CLAUDE_CODE_REMOTE: 'true' };
const CLOUD_UP = { workflowPresent: true, secrets: ['ANTHROPIC_API_KEY'] };

test('Scenario: a web session without --here builds nothing and offers the go label, naming --here and the machine', () => {
  const r = whereGoRuns({ env: WEB, ...CLOUD_UP, issue: '42' });
  assert.equal(r.mode, 'offer');
  assert.match(r.message, /`\/relevo:go 42 --here`/);
  assert.match(r.message, /`go` label/);
  assert.match(r.message, /your own machine/);
  assert.match(r.message, /no hard limits of turns or cost/);
  assert.match(r.message, /model and the context of this conversation/);
  assert.match(r.message, /tools of the project may be missing/);
  assert.doesNotMatch(r.message, /no toolchain/);
});

test('Scenario: --here in a web session builds there, with no message to print', () => {
  const r = whereGoRuns({ env: WEB, ...CLOUD_UP, here: true });
  assert.deepEqual([r.mode, r.message, r.note], ['build_here', null, null]);
  assert.equal(whereGoRuns({ env: WEB, workflowPresent: false, secrets: null, here: true }).mode, 'build_here', 'the cloud plays no part in a build here');
});

test('Scenario: --local on the web builds nothing, with or without --here, and names the same ways out', () => {
  for (const here of [false, true]) {
    const r = whereGoRuns({ env: WEB, ...CLOUD_UP, here, local: true, issue: '42' });
    assert.equal(r.mode, 'refuse_local');
    assert.match(r.message, /`--local` does not work on the web/);
    assert.match(r.message, /`\/relevo:go 42 --here`/);
    assert.match(r.message, /`go` label/);
    assert.match(r.message, /your own machine/);
  }
});

test('Scenario: the cloud cannot build - the refusal still names --here and the own machine, and no go label', () => {
  for (const [facts, reason] of [[{ workflowPresent: false }, 'no_workflow'], [{ workflowPresent: true, secrets: [] }, 'no_credential'], [{ workflowPresent: true, secrets: ['ANTHROPIC_API_KEY'], variable: 'off' }, 'paused']]) {
    for (const local of [false, true]) {
      const r = whereGoRuns({ env: WEB, ...facts, local });
      assert.equal(r.cloud.reason, reason);
      assert.match(r.message, /--here/);
      assert.match(r.message, /your own machine/);
      assert.doesNotMatch(r.message, /`go` label/);
    }
  }
});

test('Scenario: --here outside a web session is ignored with one line that says it was not needed', () => {
  const r = whereGoRuns({ env: {}, ...CLOUD_UP, here: true });
  assert.deepEqual([r.mode, r.note], ['machine', 'here_not_needed']);
  assert.match(r.message, /--here was not needed here/);
  const plain = whereGoRuns({ env: {}, ...CLOUD_UP });
  assert.deepEqual([plain.mode, plain.note, plain.message], ['machine', null, null]);
  const local = whereGoRuns({ env: {}, ...CLOUD_UP, local: true });
  assert.deepEqual([local.mode, local.message], ['machine', null], '--local outside the web is not touched');
});

test('the messages come in Spanish with --language es', () => {
  assert.match(whereGoRuns({ env: WEB, ...CLOUD_UP, language: 'es-AR' }).message, /límites duros[\s\S]*--here[\s\S]*propia máquina/);
  assert.match(whereGoRuns({ env: WEB, ...CLOUD_UP, local: true, language: 'es' }).message, /`--local` no funciona en la web/);
  assert.match(whereGoRuns({ env: {}, ...CLOUD_UP, here: true, language: 'es' }).message, /no hacía falta/);
});

test('go-where.mjs reads --here, --local and --issue and prints the mode', () => {
  const bin = fileURLToPath(new URL('../scripts/go-where.mjs', import.meta.url));
  const run = (extra) => JSON.parse(execFileSync('node', [bin, '--repo', 'o/r', ...extra], { encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_REMOTE: 'true', PATH: `${fakeGh()}:${process.env.PATH}` } }));
  assert.equal(run([]).mode, 'offer');
  assert.equal(run(['--here']).mode, 'build_here');
  assert.equal(run(['--here', '--local']).mode, 'refuse_local');
  assert.match(run(['--issue', '42']).message, /go 42 --here/);
});

/** A folder with a fake `gh` that answers every api call as a repository where the cloud can build. */
function fakeGh() {
  const dir = mkdtempSync(join(tmpdir(), 'fake-gh-'));
  const gh = join(dir, 'gh');
  writeFileSync(gh, `#!/bin/sh\ncase "$2" in\n  */actions/secrets) echo '{"secrets":[{"name":"ANTHROPIC_API_KEY"}]}';;\n  */variables/*) exit 1;;\n  *) echo '{}';;\nesac\n`);
  chmodSync(gh, 0o755);
  return dir;
}

test('Scenario: go in a session on the web for a failed build - the line of the recovery, and --here only when it is to resume', () => {
  for (const local of [false, true]) {
    for (const kind of ['fix', 'retry', 'raise-limit', 'undecided']) {
      const recovery = { kind, command: null, line: `the line of ${kind}` };
      const r = whereGoRuns({ env: WEB, ...CLOUD_UP, local, issue: '42', recovery });
      assert.match(r.message, new RegExp(`the line of ${kind}`));
      assert.doesNotMatch(r.message, /--here`|`go` label/);
      assert.deepEqual(r.recovery, recovery);
    }
    const r = whereGoRuns({ env: WEB, ...CLOUD_UP, local, issue: '42', recovery: { kind: 'resume', command: '/relevo:go 42', line: 'the line of resume' } });
    assert.match(r.message, /the line of resume[\s\S]*`\/relevo:go 42 --here`[\s\S]*`go` label/);
  }
});

test('Scenario: go in a session on the web for a failed build - go-where.mjs reads the recovery over REST, and only for a failed build', () => {
  const dir = mkdtempSync(join(tmpdir(), 'go-where-failed-'));
  writeFileSync(join(dir, 'relevo.yml'), 'limits:\n  run_max_cost: 5\n');
  const labels = { 7: 'relevo:changes-requested', 8: 'relevo:build-failed', 9: 'relevo:ready' };
  const issues = Object.entries(labels).map(([n, label]) => `  repos/o/r/issues/${n}) echo '{"number":${n},"title":"T","body":"","state":"open","labels":[{"name":"${label}"}]}';;`);
  writeFileSync(join(dir, 'gh'), `#!/bin/sh\ncase "$2" in\n${issues.join('\n')}\n  */actions/secrets) echo '{"secrets":[{"name":"ANTHROPIC_API_KEY"}]}';;\n  */variables/*) exit 1;;\n  */matching-refs/*) echo '[]';;\n  */comments*) echo '[[]]';;\n  *) echo '{}';;\nesac\n`);
  chmodSync(join(dir, 'gh'), 0o755);
  const bin = fileURLToPath(new URL('../scripts/go-where.mjs', import.meta.url));
  const run = (issue) => JSON.parse(execFileSync('node', [bin, '--repo', 'o/r', '--issue', issue], { cwd: dir, encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_REMOTE: 'true', PATH: `${dir}:${process.env.PATH}` } }));
  const fix = run('7');
  assert.equal(fix.recovery.kind, 'fix');
  assert.equal(fix.message, fix.recovery.line);
  assert.match(fix.message, /\/relevo:fix 7/);
  const again = run('8');
  assert.equal(again.recovery.kind, 'retry');
  assert.match(again.message, /apply ready again on #8/);
  assert.doesNotMatch(again.message, /--here/);
  const ready = run('9');
  assert.equal(ready.recovery, null);
  assert.match(ready.message, /`\/relevo:go 9 --here`/);
  rmSync(dir, { recursive: true, force: true });
});

test('Scenario: An issue that does not exist - a session on the web shows the line of the recovery and offers no way to build it', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'go-where-missing-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'relevo.yml'), 'limits:\n  run_max_cost: 5\n');
  writeFileSync(join(dir, 'gh'), `#!/bin/sh\ncase "$2" in\n  repos/o/r/issues/99) echo '{"message":"Not Found"}'; echo 'gh: Not Found (HTTP 404)' >&2; exit 1;;\n  repos/o/r/issues/98) echo 'gh: Server Error (HTTP 502)' >&2; exit 1;;\n  */actions/secrets) echo '{"secrets":[{"name":"ANTHROPIC_API_KEY"}]}';;\n  */variables/*) exit 1;;\n  *) echo '{}';;\nesac\n`);
  chmodSync(join(dir, 'gh'), 0o755);
  const bin = fileURLToPath(new URL('../scripts/go-where.mjs', import.meta.url));
  const run = (issue, ...flags) => JSON.parse(execFileSync('node', [bin, '--repo', 'o/r', '--issue', issue, ...flags], { cwd: dir, encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_REMOTE: 'true', PATH: `${dir}:${process.env.PATH}` } }));
  const line = '#99: there is no such issue, or this session cannot see it';
  const missing = { kind: 'none', command: null, line };
  for (const flags of [[], ['--here'], ['--local'], ['--local', '--here']]) {
    const r = run('99', ...flags);
    assert.deepEqual(r.recovery, missing, flags.join(' '));
    assert.doesNotMatch(r.message ?? '', /\/relevo:go|`go` label/, flags.join(' '));
  }
  assert.equal(run('99').message, line);
  assert.ok(run('99', '--local').message.endsWith(`\n${line}`));
  // Any other failure is answered as before, with the ways out.
  const unread = run('98');
  assert.equal(unread.recovery, null);
  assert.match(unread.message, /`\/relevo:go 98 --here`[\s\S]*`go` label/);
  // A number that no issue can have is not asked about.
  assert.equal(run('0').recovery, null);
});

test('Scenario: A value that is not a route - go-where, the first script of a run, refuses it before anything is read', () => {
  const bin = fileURLToPath(new URL('../scripts/go-where.mjs', import.meta.url));
  const run = (...extra) => spawnSync(process.execPath, [bin, '--repo', 'o/r', ...extra], { encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_REMOTE: '', PATH: `${fakeGh()}:${process.env.PATH}` } });
  const bad = run('--route', 'fast');
  assert.equal(bad.status, 2);
  assert.equal(bad.stdout, '');
  assert.equal(bad.stderr.trim(), '--route must be pipeline or direct (got "fast")');
  assert.equal(run('--route').stderr.trim(), '--route must be pipeline or direct');
  for (const route of ['pipeline', 'direct']) assert.equal(JSON.parse(run('--route', route).stdout).mode, 'machine');
});

