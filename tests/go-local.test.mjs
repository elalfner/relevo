import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../scripts/lib/config.mjs';
import { NO_STATE, planLocalRun, readAnswer, resolveLocalAgent, runLocal } from '../scripts/lib/go-local.mjs';
import { issueHash } from '../scripts/lib/issue-hash.mjs';
import { runFlags } from '../scripts/lib/run-flags.mjs';
import { resolveLabelNames } from '../scripts/lib/labels.mjs';

const root = new URL('../', import.meta.url).pathname;
const { config } = loadConfig(readFileSync(`${root}templates/relevo.yml`, 'utf8'));
const REPO = '/home/me/code/shop';
// The folder of the git files of a worktree names the worktree it was made for.
const GIT_DIR = mkdtempSync(join(tmpdir(), 'relevo-gl-git-'));
test.after(() => rmSync(GIT_DIR, { recursive: true, force: true }));
const gitDirOf = (worktree) => {
  writeFileSync(join(GIT_DIR, 'gitdir'), `${worktree}/.git\n`);
  return GIT_DIR;
};

/** A fake runner: records every call; `fail` maps "cmd arg0 arg1" prefixes to errors, `streamStatus` is the run's exit status. */
function fakeRunner({ login = 'ana', fail = {}, streamStatus = 0, variable = null, stdout = '', whenRun = null, porcelain = '' } = {}) {
  const calls = [];
  return {
    calls,
    capture(cmd, args, options) {
      calls.push({ kind: 'capture', cmd, args, cwd: options.cwd });
      const key = `${cmd} ${args.slice(0, 2).join(' ')}`;
      if (key in fail) throw Object.assign(new Error(fail[key].message ?? 'failed'), fail[key]);
      // As git answers: asked inside a worktree for itself, and for the folder of its git files.
      if (cmd === 'git' && args[0] === 'rev-parse') {
        if (!args.includes('--git-common-dir')) return `${REPO}\n`;
        return args.includes('--show-toplevel') ? `${options.cwd}\n${gitDirOf(options.cwd)}\n${REPO}/.git\n` : `${REPO}/.git\n`;
      }
      if (cmd === 'git' && args[0] === 'for-each-ref') return 'refs/heads/dev\n';
      if (cmd === 'git' && args[0] === 'status') return porcelain;
      if (cmd === 'gh' && args[0] === 'api' && args[1] === 'user') return `${login}\n`;
      if (cmd === 'gh' && args[0] === 'variable') {
        if (variable === null) throw new Error('HTTP 404');
        return `${variable}\n`;
      }
      return '';
    },
    run(cmd, args, options) {
      calls.push({ kind: 'stream', cmd, args, cwd: options.cwd, env: options.env });
      if (streamStatus === 'ENOENT') return Promise.reject(Object.assign(new Error('spawn claude ENOENT'), { code: 'ENOENT' }));
      return whenRun ? whenRun().then(() => ({ status: streamStatus, stdout })) : Promise.resolve({ status: streamStatus, stdout });
    },
  };
}
const run = async (runner, extra = {}) => runLocal({ issue: "42", config, runner, ...extra });

test('Scenario: Local build - a worktree from the base branch, claude -p with the flags of the workflow, removed on a clean end', async () => {
  const runner = fakeRunner();
  const r = await run(runner);
  assert.equal(r.status, 0);
  assert.equal(r.removed, true);
  assert.equal(r.worktree, '/home/me/code/.relevo-worktrees/shop-42');
  const git = runner.calls.filter((c) => c.cmd === 'git').map((c) => c.args.join(' '));
  assert.ok(git.includes('fetch origin dev'));
  assert.ok(git.includes('worktree add --detach /home/me/code/.relevo-worktrees/shop-42 origin/dev'));
  assert.ok(git.includes('worktree remove --force /home/me/code/.relevo-worktrees/shop-42'));
  const claude = runner.calls.find((c) => c.kind === 'stream');
  assert.equal(claude.cmd, 'claude');
  assert.deepEqual(claude.args, ['-p', '/relevo:go 42', ...runFlags(config, { json: true })]);
  assert.equal(claude.cwd, r.worktree);
  assert.equal(claude.env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS, '1');
  assert.equal(claude.env.RELEVO_UNATTENDED, '1');
});

test('a run that ends with work not committed in its worktree keeps the worktree', async () => {
  const runner = fakeRunner({ porcelain: '?? package.json\n M src/App.vue\n' });
  const r = await run(runner);
  assert.equal(r.status, 0);
  assert.equal(r.removed, false);
  assert.ok(!runner.calls.some((c) => c.cmd === 'git' && c.args[0] === 'worktree' && c.args[1] === 'remove'));
});

test('the worktree lies outside the repository, so uncommitted changes in it do not matter', async () => {
  const plan = planLocalRun({ issue: '7', repoRoot: REPO, config });
  assert.ok(!plan.worktree.startsWith(`${REPO}/`));
  assert.equal(plan.git[1][1], 'add');
});

test('Scenario: Local build with Antigravity - agent-guard run with limits, --settings, --model, --effort, time limit and summary outside worktree', async () => {
  const agyConfig = { ...config, agent: { build: 'antigravity' }, limits: { ...config.limits, run_max_tokens: 2000000 } };
  const plan = planLocalRun({ issue: '42', repoRoot: REPO, config: agyConfig });
  assert.equal(plan.claude[0], 'node');
  const [guard, mode, ...rest] = plan.claude[1];
  assert.match(guard, /scripts\/agent-guard\.mjs$/);
  assert.ok(!guard.startsWith(REPO), 'the guard belongs to the plugin, not to the project');
  assert.equal(mode, 'run');
  assert.ok(!rest.includes('--') && !rest.includes('agy'));
  const at = (name) => rest[rest.indexOf(name) + 1];
  assert.equal(at('--prompt'), '/relevo:go 42');
  assert.equal(at('--config'), 'relevo.yml');
  assert.equal(at('--timeout-minutes'), '50');
  assert.equal(at('--model'), 'gemini-4-neon');
  assert.equal(at('--effort'), 'high');
  assert.ok(!at('--settings').startsWith(plan.worktree));
  assert.ok(!at('--summary').startsWith(plan.worktree));
  assert.deepEqual(plan.env, { RELEVO_UNATTENDED: '1', RELEVO_AGENT: 'antigravity' });

  const prepared = [];
  const removed = [];
  const runner = fakeRunner();
  const r = await runLocal({
    issue: '42',
    config: agyConfig,
    runner,
    prepareSettings: (arg) => prepared.push(arg),
    removeSettings: (p) => removed.push(p),
  });
  assert.equal(r.status, 0);
  assert.equal(prepared.length, 1);
  assert.equal(prepared[0].out, plan.settings);
  assert.deepEqual(removed, [plan.settings]);
  const spawned = runner.calls.find((c) => c.kind === 'stream');
  assert.equal(spawned.cmd, 'node');
  assert.equal(spawned.args[1], 'run');

  const enoent = await runLocal({ issue: '42', config: agyConfig, runner: fakeRunner({ streamStatus: 'ENOENT' }) });
  assert.match(enoent.messages.join('\n'), /the agy or node command was not found/);
});

test('Scenario: The guard accepts the planned command (real argument parser, stub agy)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-guard-test-'));
  const stub = join(dir, 'agy');
  writeFileSync(stub, '#!/bin/sh\necho \'{"type":"result","result":"ok"}\'\nexit 0\n');
  chmodSync(stub, 0o755);
  const agyConfig = { ...config, agent: { build: 'antigravity' }, limits: { ...config.limits, run_max_tokens: 2000000 } };
  const plan = planLocalRun({ issue: '42', repoRoot: REPO, config: agyConfig });
  const args = [...plan.claude[1], '--agy', stub, '--max-turns', '5', '--max-tokens', '5000'];
  // the temp folder has no relevo.yml: the limits come from the flags instead of --config
  args.splice(args.indexOf('--config'), 2);
  const r = spawnSync(process.execPath, args, { cwd: dir, encoding: 'utf8' });
  assert.ok(r.status !== 2, `the guard rejected the planned arguments: ${r.stderr}`);
  rmSync(dir, { recursive: true, force: true });
});

test('Scenario: The guard rejects the command - the worktree is kept and its path printed', async () => {
  const agyConfig = { ...config, agent: { build: 'antigravity' }, limits: { ...config.limits, run_max_tokens: 2000000 } };
  const r = await runLocal({ issue: '42', config: agyConfig, runner: fakeRunner({ streamStatus: 2 }) });
  assert.equal(r.status, 2);
  assert.equal(r.removed, false);
  const out = r.messages.join('\n');
  assert.match(out, /the run guard refused to start/);
  assert.ok(out.includes(r.worktree));
});

test('Scenario: Run fails - the worktree stays and its path is printed', async () => {
  const runner = fakeRunner({ streamStatus: 3 });
  const r = await run(runner);
  assert.equal(r.status, 3);
  assert.equal(r.removed, false);
  assert.ok(!runner.calls.some((c) => c.args.includes('remove')));
  assert.match(r.messages.join('\n'), /status 3; the worktree is kept for inspection: \/home\/me\/code\/\.relevo-worktrees\/shop-42/);
});

test('Scenario: Local build - no cloud warning and the variable of the cloud is not read, because a local build starts no cloud', async () => {
  for (const variable of [null, 'on', 'off']) {
    const runner = fakeRunner({ variable });
    const r = await run(runner);
    assert.equal(r.status, 0);
    assert.ok(!r.messages.some((m) => /cloud/.test(m)), `no cloud warning with the variable ${variable}`);
    assert.ok(!runner.calls.some((c) => c.cmd === 'gh' && c.args[0] === 'variable'), 'RELEVO_CLOUD_GO is not read');
  }
});

test('--dry-run prints the plan and runs nothing', async () => {
  const runner = fakeRunner();
  const r = await run(runner, { dryRun: true });
  assert.equal(r.status, 0);
  // Git is only asked where the repository and its worktrees are.
  assert.ok(!runner.calls.some((c) => c.kind === 'stream' || (c.cmd === 'git' && c.args[0] !== 'rev-parse' && c.args.join(' ') !== 'worktree list --porcelain')));
  assert.match(r.messages.join('\n'), /worktree: .*shop-42 \(from origin\/dev\)/);
  assert.match(r.messages.join('\n'), /command: claude -p "\/relevo:go 42" --output-format stream-json --verbose --max-turns 100 --max-budget-usd 5 --allowedTools/);
});

test('missing pieces are explained: no claude, no gh, not signed in, not a repository, a bad issue, an existing worktree', async () => {
  assert.match((await run(fakeRunner({ streamStatus: 'ENOENT' }))).messages.join('\n'), /claude command was not found: install Claude Code/);
  assert.equal((await run(fakeRunner({ streamStatus: 'ENOENT' }))).status, 127);
  assert.match((await run(fakeRunner({ fail: { 'gh auth status': { code: 'ENOENT' } } }))).messages[0], /gh\) is not installed/);
  assert.match((await run(fakeRunner({ fail: { 'gh auth status': {} } }))).messages[0], /not signed in: run `gh auth login`/);
  assert.match((await run(fakeRunner({ fail: { 'git rev-parse --show-toplevel': {} } }))).messages[0], /not inside a git repository/);
  assert.equal((await runLocal({ issue: 'abc', config, runner: fakeRunner() })).status, 2);
  const taken = await run(fakeRunner(), { exists: () => true });
  assert.equal(taken.status, 2);
  assert.match(taken.messages[0], /already exists/);
});

test('a worktree that cannot be prepared stops before claude runs', async () => {
  const runner = fakeRunner({ fail: { 'git fetch origin': { message: 'fatal: unable to access' } } });
  const r = await run(runner);
  assert.equal(r.status, 1);
  assert.match(r.messages.join('\n'), /could not prepare the worktree: fatal: unable to access/);
  assert.ok(!runner.calls.some((c) => c.kind === 'stream'));
});

test('the command-line wrapper rejects a missing issue, bad --agent and a missing relevo.yml', async () => {
  const cli = `${root}scripts/go-local.mjs`;
  const cleanEnv = { ...process.env };
  delete cleanEnv.ANTIGRAVITY_AGENT;
  delete cleanEnv.ANTIGRAVITY_CONVERSATION_ID;
  assert.equal(spawnSync(process.execPath, [cli, '--config', '/nonexistent/relevo.yml', '5'], { encoding: 'utf8', env: cleanEnv }).status, 2);
  const noIssue = spawnSync(process.execPath, [cli, '--config', `${root}templates/relevo.yml`, '--dry-run'], { encoding: 'utf8', cwd: root, env: cleanEnv });
  assert.equal(noIssue.status, 2);
  assert.match(noIssue.stdout + noIssue.stderr, /give the issue number/);
  const badAgent = spawnSync(process.execPath, [cli, '5', '--agent', 'gemini', '--config', `${root}templates/relevo.yml`, '--dry-run'], { encoding: 'utf8', cwd: root, env: cleanEnv });
  assert.equal(badAgent.status, 2);
  assert.match(badAgent.stdout + badAgent.stderr, /--agent must be "claude" or "antigravity"/);
});

test('Scenario: Local retry - the agent runs /relevo:go <n> --retry with the same limits, and the cloud is not asked about', async () => {
  const runner = fakeRunner();
  const r = await run(runner, { retry: true });
  assert.equal(r.status, 0);
  const claude = runner.calls.find((c) => c.kind === 'stream');
  assert.deepEqual(claude.args, ['-p', '/relevo:go 42 --retry', ...runFlags(config, { json: true })]);
  assert.ok(!runner.calls.some((c) => c.cmd === 'gh' && c.args[0] === 'variable'), 'the cloud variable is not read');
  assert.ok(!r.messages.some((m) => /cloud/.test(m)), 'no cloud warning for a retry');
});

test('the source of the local run no longer reads RELEVO_CLOUD_GO', () => {
  assert.doesNotMatch(readFileSync(`${root}scripts/lib/go-local.mjs`, 'utf8'), /RELEVO_CLOUD_GO|cloudBuilds/);
});

test('the dry run shows the retry flag, and Antigravity gets it in its prompt', async () => {
  const dry = await run(fakeRunner(), { retry: true, dryRun: true });
  assert.match(dry.messages.join('\n'), /\/relevo:go 42 --retry/);
  const agy = planLocalRun({ issue: '42', repoRoot: REPO, config: { ...config, agent: { ...config.agent, build: 'antigravity' } }, retry: true });
  assert.ok(agy.claude[1].includes('/relevo:go 42 --retry'));
});

test('Scenario: the build gets its state folder as RELEVO_PROGRESS_DIR, made before it starts and outside every working tree', async () => {
  const prepared = [];
  const runner = fakeRunner();
  const r = await run(runner, { state: { ...NO_STATE, prepare: (d) => { prepared.push(d); return true; } } });
  const stream = runner.calls.find((c) => c.kind === 'stream');
  assert.equal(stream.env.RELEVO_PROGRESS_DIR, '/home/me/code/.relevo-worktrees/.state/shop-42');
  assert.deepEqual(prepared, [stream.env.RELEVO_PROGRESS_DIR]);
  assert.ok(!stream.env.RELEVO_PROGRESS_DIR.startsWith(`${REPO}/`) && !stream.env.RELEVO_PROGRESS_DIR.startsWith(`${r.worktree}/`));
  assert.equal(stream.env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS, '1');
  // the state stays when the worktree is removed
  assert.ok(!runner.calls.some((c) => c.cmd === 'git' && c.args.join(' ').includes('.state')));
});

test('when the state folder cannot be made the build runs as today, without the variable', async () => {
  const runner = fakeRunner();
  const r = await run(runner, { state: { ...NO_STATE, prepare: () => false } });
  assert.equal(r.status, 0);
  assert.equal(runner.calls.find((c) => c.kind === 'stream').env.RELEVO_PROGRESS_DIR, undefined);
});

// ---------- the progress lines of a build, from snapshots (the state folder is injected, and so are the clock and the sleep)

const snap = (over = {}) => ({
  issue: 42, changeId: '42-x', phase: { phase: 'development', attempt: null, of: null }, group: null, tasks: null,
  startedAt: 0, lastChange: 0, minutes: 0, lenses: [], agents: [], outcome: null, totals: null, ended: null, ...over,
});

/** A run that takes one sleep per snapshot: each sleep moves the clock one minute and shows the next snapshot, then the run ends. */
function scripted(snapshots, runnerOptions = {}) {
  let finish;
  const done = new Promise((resolve) => { finish = resolve; });
  let shown = null;
  let next = 0;
  let clock = 0;
  const saved = [];
  const totals = [];
  const started = [];
  const state = {
    ...NO_STATE,
    snapshot: () => shown,
    start: (dir, info) => { started.push(info); shown = snapshots[next++] ?? null; },
    end: () => {},
    totals: (dir, t) => totals.push(t),
    save: (dir, s) => saved.push(s),
    read: (path) => runnerOptions.summary ?? null,
  };
  const sleep = async () => {
    clock += 60000;
    if (next < snapshots.length) shown = { ...snapshots[next++], minutes: Math.floor(clock / 60000) };
    else finish();
    await new Promise((resolve) => setImmediate(resolve));
  };
  const runner = fakeRunner({ ...runnerOptions, whenRun: () => done });
  const lines = [];
  return { runner, state, sleep, now: () => clock, lines, print: (m) => lines.push(m), saved, totals, started };
}
const withTicks = (t, extra = {}) => run(t.runner, { state: t.state, sleep: t.sleep, now: t.now, print: t.print, ...extra });

test('Scenario: A build with three groups - a line for each phase and group, with the minutes', async () => {
  const t = scripted([
    snap({ phase: { phase: 'planning', attempt: null, of: null } }),
    snap({ phase: { phase: 'development', attempt: null, of: null }, group: { group: 1, of: 3 }, tasks: { done: 0, total: 6 } }),
    snap({ phase: { phase: 'development', attempt: null, of: null }, group: { group: 2, of: 3 }, tasks: { done: 2, total: 6 } }),
  ]);
  await withTicks(t);
  const lines = t.lines.filter((l) => /^\[/.test(l));
  assert.deepEqual(lines, [
    '[0 min] planning',
    '[1 min] development · group 1 of 3 · tasks 0 of 6',
    '[2 min] development · group 2 of 3 · tasks 2 of 6',
  ]);
});

test('Scenario: Nothing changes - no line is repeated, and the next one carries the minutes that passed', async () => {
  const same = { phase: { phase: 'development', attempt: null, of: null }, group: { group: 1, of: 2 }, tasks: { done: 1, total: 4 } };
  const t = scripted([snap(same), snap(same), snap(same), snap({ ...same, tasks: { done: 2, total: 4 } })]);
  await withTicks(t);
  const lines = t.lines.filter((l) => /^\[/.test(l));
  assert.equal(lines.length, 2);
  assert.match(lines[1], /^\[3 min\] .*tasks 2 of 4/);
});

test('a lens or an agent that finishes gets a line of its own', async () => {
  const dev = { phase: { phase: 'qa', attempt: 1, of: 2 }, tasks: { done: 3, total: 3 } };
  const t = scripted([
    snap({ ...dev, lenses: [{ lens: 'code', attempt: 1, at: 1, event: 'start' }] }),
    snap({ ...dev, lenses: [{ lens: 'code', attempt: 1, at: 1, event: 'start' }, { lens: 'code', attempt: 1, at: 2, event: 'end' }] }),
    snap({ ...dev, lenses: [{ lens: 'code', attempt: 1, at: 1, event: 'start' }, { lens: 'code', attempt: 1, at: 2, event: 'end' }], agents: [{ agent: 'relevo:dev', tool_uses: 3, duration_ms: null, tokens: null, at: 3 }] }),
  ]);
  await withTicks(t);
  const text = t.lines.join('\n');
  assert.match(text, /QA \(attempt 1 of 2\) · tasks 3 of 3 · QA lens code started/);
  assert.match(text, /QA lens code finished/);
  assert.match(text, /agent relevo:dev finished/);
});

test('the lines are in the language of relevo.yml', async () => {
  const t = scripted([snap({ group: { group: 2, of: 3 }, tasks: { done: 1, total: 2 } })]);
  await run(t.runner, { state: t.state, sleep: t.sleep, now: t.now, print: t.print, config: { ...config, language: 'es' } });
  assert.ok(t.lines.some((l) => /^\[\d+ min\] desarrollo · grupo 2 de 3 · tareas 1 de 2/.test(l)), t.lines.join('\n'));
});

test('Scenario: Antigravity - the same lines come from the same folder, whatever agent runs', async () => {
  const agy = { ...config, agent: { build: 'antigravity' }, limits: { ...config.limits, run_max_tokens: 2000000 } };
  const t = scripted([snap({ group: { group: 1, of: 1 } })]);
  const r = await runLocal({ issue: '42', config: agy, runner: t.runner, state: t.state, sleep: t.sleep, now: t.now, print: t.print });
  assert.equal(r.status, 0);
  assert.ok(t.lines.some((l) => /group 1 of 1/.test(l)));
});

test('Scenario: The progress cannot be written - the build runs as today and says once that its progress is not available', async () => {
  const runner = fakeRunner();
  const lines = [];
  const r = await run(runner, { state: { ...NO_STATE, prepare: () => false }, print: (m) => lines.push(m) });
  assert.equal(r.status, 0);
  assert.equal(lines.filter((l) => /progress of this build is not available/.test(l)).length, 1);
  assert.equal(lines.filter((l) => /^\[/.test(l)).length, 0);
});

test('a snapshot that throws never stops the build', async () => {
  const t = scripted([snap()]);
  t.state.snapshot = () => { throw new Error('boom'); };
  const r = await withTicks(t);
  assert.equal(r.status, 0);
});

test('the change id is derived from the title of the issue and handed to the snapshot', async () => {
  const seen = [];
  const runner = fakeRunner();
  const original = runner.capture;
  runner.capture = (cmd, args, options) => (cmd === 'gh' && args[0] === 'issue' ? 'Add the export button\n' : original(cmd, args, options));
  const state = { ...NO_STATE, snapshot: (a) => { seen.push(a.changeId); return null; } };
  await run(runner, { state });
  assert.ok(seen.length > 0 && seen.every((id) => /^42-/.test(id)), String(seen));
});

// ---------- what the run used

const ANSWER = JSON.stringify({ type: 'result', result: 'Built #42: all tasks done.', num_turns: 18, total_cost_usd: 1.23, usage: { input_tokens: 1000, output_tokens: 500 } });

test('Scenario: Totals reported - the answer and one sentence with turns, cost and tokens are printed, kept in the state, and nothing is posted', async () => {
  const t = scripted([snap()], { stdout: ANSWER });
  const r = await withTicks(t);
  assert.ok(t.lines.includes('Built #42: all tasks done.'));
  const sentence = t.lines.find((l) => /This run used/.test(l));
  assert.match(sentence, /18 turns/);
  assert.match(sentence, /about \$1\.23/);
  assert.match(sentence, /1,500 tokens/);
  assert.deepEqual(t.totals, [{ turns: 18, cost: 1.23, tokens: 1500, cached: null }]);
  assert.ok(!t.runner.calls.some((c) => c.cmd === 'gh' && /comment|api (?!user)/.test(c.args.join(' '))), 'nothing is posted on the issue');
  assert.equal(r.status, 0);
});

const FULL = JSON.stringify({
  type: 'result', result: 'done', num_turns: 5, total_cost_usd: 2, usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 400 },
  modelUsage: { 'claude-opus-5-5': { costUSD: 2 } },
});

test('Scenario: Breakdown reported - the state keeps the models, the cached tokens and the rest, not only three totals', async () => {
  const t = scripted([snap()], { stdout: FULL });
  await withTicks(t);
  assert.equal(t.totals.length, 1);
  assert.equal(t.totals[0].cached, 400);
  assert.deepEqual(t.totals[0].models, [{ model: 'claude-opus-5-5', cost: 2 }]);
});

test('Scenario: Quota reported - the quota windows of the account are kept with the usage', async () => {
  const summary = [
    { type: 'rate_limit_event', rate_limit_info: { rateLimitType: 'five_hour', utilization: 0.1, resetsAt: 1790000000 } },
    { type: 'result', num_turns: 7, usage: { input_tokens: 100, output_tokens: 50 } },
    { type: 'rate_limit_event', rate_limit_info: { rateLimitType: 'five_hour', utilization: 0.4, resetsAt: 1790000000 } },
  ].map((e) => JSON.stringify(e)).join('\n');
  const agy = { ...config, agent: { build: 'antigravity' }, limits: { ...config.limits, run_max_tokens: 2000000 } };
  const t = scripted([snap()], { summary, stdout: 'done' });
  await runLocal({ issue: '42', config: agy, runner: t.runner, state: t.state, sleep: t.sleep, now: t.now, print: t.print });
  assert.equal(t.totals[0].quota[0].window, 'five_hour');
  assert.equal(t.totals[0].quota[0].before, 10);
  assert.equal(t.totals[0].quota[0].after, 40);
});

test('Scenario: No quota or no breakdown - what was not reported is left out, with no error', async () => {
  const t = scripted([snap()], { stdout: ANSWER });
  const r = await withTicks(t);
  assert.ok(!('quota' in t.totals[0]) && !('agents' in t.totals[0]) && !('models' in t.totals[0]));
  assert.equal(r.status, 0);
});

test('Scenario: Who ran the build - the login of the gh sign-in is recorded at the start', async () => {
  const t = scripted([snap()], { login: 'ana' });
  await withTicks(t);
  assert.equal(t.started[0].login, 'ana');
});

test('Scenario: The login cannot be read - it is left out and the build goes on', async () => {
  const t = scripted([snap()], { fail: { 'gh api user': { message: 'HTTP 401' } } });
  const r = await withTicks(t);
  assert.equal(t.started[0].login, null);
  assert.equal(r.status, 0);
});

test('Scenario: The state cannot be written - a throwing totals writer never fails the build', async () => {
  const t = scripted([snap()], { stdout: ANSWER });
  t.state.totals = () => { throw new Error('disk full'); };
  const r = await withTicks(t);
  assert.equal(r.status, 0);
});

test('Scenario: Nothing reported - raw output is printed, nothing is said about usage, and the build is not failed', async () => {
  const t = scripted([snap()], { stdout: 'plain text from the agent\n' });
  const r = await withTicks(t);
  assert.ok(t.lines.includes('plain text from the agent'));
  assert.ok(!t.lines.some((l) => /used/.test(l)));
  assert.deepEqual(t.totals, []);
  assert.equal(r.status, 0);
});

test('the Antigravity path reads the summary of the guard', async () => {
  const summary = JSON.stringify({ type: 'result', status: 'SUCCESS', num_turns: 7, usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 0 } });
  const agy = { ...config, agent: { build: 'antigravity' }, limits: { ...config.limits, run_max_tokens: 2000000 } };
  const t = scripted([snap()], { summary, stdout: 'done' });
  await runLocal({ issue: '42', config: agy, runner: t.runner, state: t.state, sleep: t.sleep, now: t.now, print: t.print });
  assert.match(t.lines.find((l) => /This run used/.test(l)), /7 turns.*150 tokens/);
  assert.deepEqual(t.totals, [{ turns: 7, cost: null, tokens: 150, cached: 0 }]);
});

test('the last snapshot is written at the end, before the worktree goes, so that its tasks stay readable', async () => {
  const t = scripted([snap({ tasks: { done: 3, total: 3 } })]);
  await withTicks(t);
  assert.equal(t.saved.length, 1);
  assert.deepEqual(t.saved[0].tasks, { done: 3, total: 3 });
});

// ---------- local-tracker: a files project builds from its own base branch, with no remote and no gh

const FILES = loadConfig('limits:\n  run_max_cost: 5\ntracker: files\ngit_provider: local\nbranches:\n  base: main\n').config;

test('Scenario: Files project - the worktree is made from the local base, nothing is fetched and gh is never called', async () => {
  const runner = fakeRunner();
  const originalCapture = runner.capture.bind(runner);
  runner.capture = (cmd, args, options) => {
    if (cmd === 'node' && args[1] === 'issue-get') { runner.calls.push({ kind: 'capture', cmd, args }); return JSON.stringify({ title: 'Add the export button' }); }
    return originalCapture(cmd, args, options);
  };
  const r = await runLocal({ issue: '42', config: FILES, runner });
  assert.equal(r.status, 0);
  const git = runner.calls.filter((c) => c.cmd === 'git').map((c) => c.args.join(' '));
  assert.ok(git.includes('worktree add --detach /home/me/code/.relevo-worktrees/shop-42 main'), git.join('\n'));
  assert.ok(!git.some((a) => /fetch|origin/.test(a)), 'no fetch and no origin');
  assert.ok(!runner.calls.some((c) => c.cmd === 'gh'), 'gh is never called, not even to check that it is signed in');
  assert.ok(runner.calls.some((c) => c.cmd === 'node' && c.args[1] === 'issue-get'), 'the title comes from the tracker');
});

test('Scenario: Files project - the dry run names the local base, and a github project still names origin', async () => {
  const files = await runLocal({ issue: '42', config: FILES, runner: fakeRunner(), dryRun: true });
  assert.match(files.messages.join('\n'), /\(from main\)/);
  const github = await runLocal({ issue: '42', config, runner: fakeRunner(), dryRun: true });
  assert.match(github.messages.join('\n'), /\(from origin\/dev\)/);
});

test('Scenario: Local resume - the agent runs /relevo:go <n> --resume with the same limits, and the cloud is not asked about (resume-a-cut-build)', async () => {
  const runner = fakeRunner();
  const r = await run(runner, { resume: true });
  assert.equal(r.status, 0);
  const claude = runner.calls.find((c) => c.kind === 'stream');
  assert.deepEqual(claude.args, ['-p', '/relevo:go 42 --resume', ...runFlags(config, { json: true })]);
  assert.ok(!r.messages.some((m) => /cloud/.test(m)), 'no cloud warning for a resume');
  const dry = await run(fakeRunner(), { resume: true, dryRun: true });
  assert.match(dry.messages.join('\n'), /\/relevo:go 42 --resume/);
  const agy = planLocalRun({ issue: '42', repoRoot: REPO, config: { ...config, agent: { ...config.agent, build: 'antigravity' } }, resume: true });
  assert.ok(agy.claude[1].includes('/relevo:go 42 --resume'));
});

test('--resume and --retry together are refused: one continues, the other builds from the beginning', async () => {
  const r = await run(fakeRunner(), { resume: true, retry: true });
  assert.equal(r.status, 2);
  assert.match(r.messages.join('\n'), /--resume.*--retry/);
});

// ---- frictionless Antigravity local switching (D7, D12, D15)

test('Scenario: --agent antigravity on a Claude repo with limits.run_max_tokens and agents.antigravity', async () => {
  const both = loadConfig(`agent:\n  build: claude\nlimits:\n  run_max_cost: 5\n  run_max_tokens: 2000000\nagents:\n  antigravity:\n    main:\n      model: gemini-4-neon\n      effort: medium\n`).config;
  const dry = await runLocal({ issue: '42', config: both, runner: fakeRunner(), agent: 'antigravity', dryRun: true });
  assert.equal(dry.status, 0);
  const text = dry.messages.join('\n');
  assert.match(text, /agent-guard\.mjs run/);
  assert.match(text, /--settings \S+relevo-agy-settings-shop-42\.json/);
  assert.match(text, /--model gemini-4-neon/);
  assert.match(text, /--effort medium/);

  // Effort-suffixed model omits --effort in planned command.
  const suffixed = loadConfig(`agent:\n  build: claude\nlimits:\n  run_max_cost: 5\n  run_max_tokens: 2000000\nagents:\n  antigravity:\n    main:\n      model: gemini-4-neon-high\n      effort: low\n`).config;
  const suffixedPlan = planLocalRun({ issue: '42', repoRoot: REPO, config: suffixed, agent: 'antigravity' });
  assert.ok(suffixedPlan.claude[1].includes('--model') && suffixedPlan.claude[1].includes('gemini-4-neon-high'));
  assert.ok(!suffixedPlan.claude[1].includes('--effort'));
});

test('Scenario: runtime auto-detection picks Antigravity when ANTIGRAVITY_AGENT or ANTIGRAVITY_CONVERSATION_ID is set', () => {
  assert.deepEqual(resolveLocalAgent({ config, env: { ANTIGRAVITY_AGENT: '1' } }), { ok: true, agent: 'antigravity' });
  assert.deepEqual(resolveLocalAgent({ config, env: { ANTIGRAVITY_CONVERSATION_ID: 'abc' } }), { ok: true, agent: 'antigravity' });
  assert.deepEqual(resolveLocalAgent({ config, env: {} }), { ok: true, agent: 'claude' });
  assert.deepEqual(resolveLocalAgent({ agent: 'claude', config, env: { ANTIGRAVITY_AGENT: '1' } }), { ok: true, agent: 'claude' });
  assert.equal(resolveLocalAgent({ agent: 'bad', config, env: {} }).ok, false);
});

test('Scenario: Missing limits.run_max_tokens stops before creating a worktree', async () => {
  const runner = fakeRunner();
  const r = await runLocal({ issue: '42', config, runner, agent: 'antigravity' });
  assert.equal(r.status, 2);
  assert.equal(r.worktree, null);
  assert.match(r.messages.join('\n'), /limits\.run_max_tokens/);
  assert.ok(!runner.calls.some((c) => c.cmd === 'git' && c.args[0] === 'worktree'), 'no worktree is created');
});

// The dependencies of the platform are installed between the worktree and the agent.
test('Scenario: A path of the platform is missing - the order is worktree, install, agent', async () => {
  const runner = fakeRunner();
  const order = [];
  const r = await run(runner, {
    print: (m) => order.push(`say: ${m}`),
    dependencies: ({ issue, worktree }) => {
      order.push(`install ${issue} ${worktree} after-add=${runner.calls.some((c) => c.args?.[1] === 'add')} agent-started=${runner.calls.some((c) => c.kind === 'stream')}`);
      return { status: 'installed', messages: ['installing the dependencies'] };
    },
  });
  assert.equal(r.status, 0);
  assert.ok(order.includes('install 42 /home/me/code/.relevo-worktrees/shop-42 after-add=true agent-started=false'));
  assert.ok(order.indexOf('say: installing the dependencies') < order.length);
  assert.ok(r.messages.includes('installing the dependencies'));
  assert.ok(runner.calls.some((c) => c.kind === 'stream'));
});

test('Scenario: The installation fails - no agent starts, the worktree is removed and nothing is claimed', async () => {
  const runner = fakeRunner();
  const r = await run(runner, { dependencies: () => ({ status: 'stop', messages: ['`npm ci` failed: 404', 'build #42 again with /relevo:go 42'] }) });
  assert.equal(r.status, 1);
  assert.equal(r.removed, true);
  assert.ok(!runner.calls.some((c) => c.kind === 'stream'));
  assert.ok(runner.calls.some((c) => c.cmd === 'git' && c.args.join(' ') === 'worktree remove --force /home/me/code/.relevo-worktrees/shop-42'));
  assert.ok(!runner.calls.some((c) => c.cmd === 'gh' && c.args[0] === 'issue'));
  assert.ok(r.messages.includes('`npm ci` failed: 404'));
});

test('Scenario: The setup command fails - no agent starts, the worktree is removed and nothing is claimed', async () => {
  const runner = fakeRunner();
  const r = await run(runner, { setup: () => ({ status: 'stop', messages: ['the setup command failed (./prepare.sh): port 5432 is taken'] }) });
  assert.equal(r.status, 1);
  assert.equal(r.removed, true);
  assert.ok(!runner.calls.some((c) => c.kind === 'stream'));
  assert.ok(runner.calls.some((c) => c.cmd === 'git' && c.args.join(' ') === 'worktree remove --force /home/me/code/.relevo-worktrees/shop-42'));
  assert.ok(!runner.calls.some((c) => c.cmd === 'gh' && c.args[0] === 'issue'));
  assert.match(r.messages.join('\n'), /port 5432 is taken/);
});

test('Scenario: The setup command runs after the install and before the agent', async () => {
  const runner = fakeRunner();
  const order = [];
  const r = await run(runner, {
    dependencies: () => { order.push('install'); return { status: 'installed', messages: [] }; },
    setup: () => { order.push(`setup agent-started=${runner.calls.some((c) => c.kind === 'stream')}`); return { status: 'ok', messages: [] }; },
  });
  assert.equal(r.status, 0);
  assert.deepEqual(order, ['install', 'setup agent-started=false']);
});

test('a stop whose worktree cannot be removed says how to remove it', async () => {
  const runner = fakeRunner({ fail: { 'git worktree remove': { stderr: 'busy' } } });
  const r = await run(runner, { dependencies: () => ({ status: 'stop', messages: ['no lock file'] }) });
  assert.equal(r.status, 1);
  assert.equal(r.removed, false);
  assert.match(r.messages.at(-1), /git worktree remove --force/);
});

test('Scenario: The dependencies are already there - the run goes on as before', async () => {
  const runner = fakeRunner();
  const r = await run(runner, { dependencies: () => ({ status: 'none', messages: [] }) });
  assert.equal(r.status, 0);
  assert.ok(runner.calls.some((c) => c.kind === 'stream'));
});

test('Scenario: --resume enters the kept worktree that holds stranded work - no second worktree, no install, no fetch', async () => {
  const runner = fakeRunner({ porcelain: ' M src/App.vue\n' });
  const dependencies = () => { throw new Error('the install must not run in a kept worktree'); };
  const r = await run(runner, { resume: true, exists: () => true, reuse: ({ worktree }) => worktree.endsWith('shop-42'), dependencies });
  assert.equal(r.status, 0);
  const git = runner.calls.filter((c) => c.cmd === 'git').map((c) => c.args.join(' '));
  assert.ok(!git.some((a) => a.startsWith('fetch') || a.startsWith('worktree add')));
  const claude = runner.calls.find((c) => c.kind === 'stream');
  assert.deepEqual(claude.args.slice(0, 2), ['-p', '/relevo:go 42 --resume']);
  assert.equal(claude.cwd, '/home/me/code/.relevo-worktrees/shop-42');
  assert.match(r.messages.join('\n'), /kept worktree .*stranded work is adopted/);
  assert.equal(r.removed, false, 'the work is kept until it is committed');
});

test('a worktree that exists without stranded work, or without --resume, still stops the run', async () => {
  assert.equal((await run(fakeRunner(), { resume: true, exists: () => true, reuse: () => false })).status, 2);
  assert.equal((await run(fakeRunner(), { exists: () => true, reuse: () => true })).status, 2);
});

// ---------- the Build report on the issue (#259): a tracker that records what it is asked, injected into the run

function reportTracker({ failCreate = false, comments = [] } = {}) {
  const calls = [];
  return {
    calls,
    commentCreate: (issue, body) => {
      if (failCreate) throw new Error('HTTP 403: no permission');
      calls.push({ verb: 'create', issue, body });
      return { id: 900, url: `https://github.com/o/r/issues/${issue}#issuecomment-900` };
    },
    commentEdit: (issue, id, body) => { calls.push({ verb: 'edit', issue, id: String(id), body }); },
    commentsList: () => comments,
  };
}
const filesConfig = { ...config, tracker: 'files', git_provider: 'local' };

test('Scenario: The build starts and ends - one Build report is created with the login and closed with the consumption', async () => {
  const tracker = reportTracker();
  const t = scripted([snap(), snap({ group: { group: 1, of: 2 } })], { stdout: ANSWER });
  const r = await withTicks(t, { tracker });
  assert.equal(r.status, 0);
  assert.equal(tracker.calls[0].verb, 'create');
  assert.equal(tracker.calls[0].issue, 42);
  assert.match(tracker.calls[0].body, /Run by @ana\./);
  assert.match(tracker.calls[0].body, /\[0 min\] development/);
  assert.deepEqual([...new Set(tracker.calls.slice(1).map((c) => c.verb))], ['edit'], 'no other comment is added');
  const last = tracker.calls.at(-1);
  assert.match(last.body, /This run used 18 turns, about \$1\.23, 1,500 tokens\./);
  assert.match(last.body, /local build run by @ana/);
  assert.match(last.body, /<!-- relevo:usage /);
});

test('Scenario: the Build report marker carries the progress of the build (#260)', async () => {
  const tracker = reportTracker();
  const t = scripted([snap({ group: { group: 1, of: 2 }, tasks: { done: 3, total: 8 } })], { stdout: ANSWER });
  await withTicks(t, { tracker });
  const first = tracker.calls[0].body;
  assert.match(first, /"progress":\{"phase":\{"phase":"development"[^\n]*"group":\{"group":1,"of":2\},"tasks":\{"done":3,"total":8\}/);
});

test('Scenario: the closing edit is made when the build fails, with no usage it says so and carries no marker', async () => {
  const tracker = reportTracker();
  const t = scripted([snap()], { streamStatus: 1 });
  const r = await withTicks(t, { tracker });
  assert.equal(r.status, 1);
  const last = tracker.calls.at(-1);
  assert.match(last.body, /The usage of this run is unknown/);
  assert.doesNotMatch(last.body, /relevo:usage/);
});

test('Scenario: A files project - nothing is published', async () => {
  const tracker = reportTracker();
  const t = scripted([snap()], { stdout: ANSWER });
  await run(t.runner, { config: filesConfig, tracker, state: t.state, sleep: t.sleep, now: t.now, print: t.print });
  assert.deepEqual(tracker.calls, []);
});

test('Scenario: GitHub refuses - the terminal says so once and the build ends as it would without the report', async () => {
  const tracker = reportTracker({ failCreate: true });
  const t = scripted([snap(), snap({ group: { group: 1, of: 2 } }), snap({ group: { group: 2, of: 2 } })], { stdout: ANSWER });
  const r = await withTicks(t, { tracker });
  assert.equal(r.status, 0);
  assert.equal(t.lines.filter((l) => /Build report could not be published/.test(l)).length, 1);
});

test('a tracker that throws everywhere never changes the status of the build', async () => {
  const tracker = { commentCreate: () => { throw new Error('boom'); }, commentEdit: () => { throw new Error('boom'); }, commentsList: () => { throw new Error('boom'); } };
  const t = scripted([snap()], { stdout: ANSWER, streamStatus: 1 });
  const r = await withTicks(t, { tracker, retry: true });
  assert.equal(r.status, 1);
});

test('Scenario: A retry - the same Build report is edited and lists both attempts', async () => {
  const first = reportTracker();
  const t1 = scripted([snap()], { stdout: ANSWER, streamStatus: 1 });
  await withTicks(t1, { tracker: first });
  const body = first.calls.at(-1).body;
  const tracker = reportTracker({ comments: [{ author: { login: 'ana' }, url: 'https://github.com/o/r/issues/42#issuecomment-900', body }] });
  const t2 = scripted([snap()], { stdout: ANSWER });
  await withTicks(t2, { tracker, retry: true });
  assert.ok(tracker.calls.every((c) => c.verb === 'edit' && c.id === '900'), 'no second comment');
  assert.match(tracker.calls.at(-1).body, /Attempts: attempt 1: failed \(status 1\); attempt 2: finished\./);
  assert.match(tracker.calls.at(-1).body, /All 2 attempts together: This run used 36 turns/);
});

// ---------- a local build cut by a limit keeps its work (#262)

const NAMES = resolveLabelNames(config.labels);
/** A tracker that holds the labels of the issue and records every `stateSet`. */
function labelTracker(labels = [NAMES.building, NAMES.local]) {
  const calls = [];
  return { calls, issueGet: () => ({ labels: labels.map((name) => ({ name })) }), stateSet: (n, change) => calls.push({ n, ...change }) };
}
/** The same, for an issue that the run itself claims: `ready` when go-local reads it before the agent, `building` and `local` after. */
function claimedTracker() {
  const tracker = labelTracker();
  const after = tracker.issueGet;
  let reads = 0;
  tracker.issueGet = () => (reads++ === 0 ? { labels: [{ name: NAMES.ready }] } : after());
  return tracker;
}
const recorder = (answer) => { const seen = []; const fn = (a) => { seen.push(a); return typeof answer === 'function' ? answer(a) : answer; }; fn.seen = seen; return fn; };
const FAILED = { add: [NAMES['build-failed']], remove: [NAMES.building, NAMES.local] };

test('Scenario: the runner ends with an error and the worktree has work - it is kept and the issue moves to build-failed with no comment', async () => {
  const tracker = claimedTracker();
  const rescue = recorder({ state: 'kept', commit: 'abc', detail: 'committed 3 file(s) as abc' });
  const r = await run(fakeRunner({ streamStatus: 1 }), { rescue, stateTracker: tracker, recovery: () => ({ line: 'Do this: /relevo:fix 42.' }) });
  assert.equal(rescue.seen.length, 1);
  assert.equal(rescue.seen[0].worktree, '/home/me/code/.relevo-worktrees/shop-42');
  assert.deepEqual(tracker.calls, [{ n: '42', ...FAILED }]);
  assert.equal(r.removed, false, 'the worktree stays for inspection');
  assert.match(r.messages.join('\n'), /The issue is build-failed\.\nDo this: \/relevo:fix 42\./);
  assert.doesNotMatch(r.messages.join('\n'), /relevo:go/);
});

test('Scenario: The message after a local rescue - with no recovery to read it names no command', async () => {
  const r = await run(fakeRunner({ streamStatus: 1 }), { rescue: () => ({ state: 'nothing', detail: '' }), stateTracker: claimedTracker(), recovery: () => { throw new Error('gh failed'); } });
  assert.match(r.messages.join('\n'), /The issue is build-failed\./);
  assert.doesNotMatch(r.messages.join('\n'), /relevo:/);
});

test('Scenario: the runner ends with an error and the worktree is clean - nothing is committed and the issue still moves to build-failed', async () => {
  const tracker = claimedTracker();
  const rescue = recorder({ state: 'nothing', detail: 'the working tree has nothing to keep' });
  await run(fakeRunner({ streamStatus: 1 }), { rescue, stateTracker: tracker });
  assert.deepEqual(tracker.calls, [{ n: '42', ...FAILED }]);
});

test('a rescue that is refused, behind the remote or fails to push changes no label and says why', async () => {
  for (const state of ['unsafe', 'existing', 'not_pushed']) {
    const tracker = claimedTracker();
    const r = await run(fakeRunner({ streamStatus: 1 }), { rescue: () => ({ state, commit: null, detail: `detail of ${state}` }), stateTracker: tracker });
    assert.deepEqual(tracker.calls, [], state);
    assert.match(r.messages.join('\n'), new RegExp(`NOT saved: detail of ${state}`));
    assert.equal(r.removed, false);
  }
});

test('an issue that was never claimed (the runner could not start) is not moved to build-failed', async () => {
  const tracker = labelTracker([NAMES.ready]);
  await run(fakeRunner({ streamStatus: 'ENOENT' }), { rescue: () => ({ state: 'nothing', detail: '' }), stateTracker: tracker });
  assert.deepEqual(tracker.calls, []);
});

test('a run that ends well never rescues', async () => {
  const rescue = recorder({ state: 'kept' });
  await run(fakeRunner(), { rescue, stateTracker: labelTracker() });
  assert.equal(rescue.seen.length, 0);
});

test('a files project: a commit made here with no remote is saved', async () => {
  const tracker = claimedTracker();
  await runLocal({ issue: '42', config: filesConfig, runner: fakeRunner({ streamStatus: 1 }), rescue: () => ({ state: 'not_pushed', commit: 'abc', detail: 'no remote' }), stateTracker: tracker });
  assert.deepEqual(tracker.calls, [{ n: '42', ...FAILED }]);
});

test('--resume touches no worktree when the labels cannot be read or the issue is neither build-failed nor a local build', async () => {
  const unreadable = { issueGet: () => { throw new Error('gh failed'); }, stateSet: () => {} };
  for (const tracker of [unreadable, labelTracker([NAMES.ready]), labelTracker([NAMES.building])]) {
    const runner = fakeRunner({ porcelain: ' M src/a.js\n' });
    const rescue = recorder({ state: 'kept' });
    const r = await run(runner, { resume: true, rescue, stateTracker: tracker, exists: () => true });
    assert.equal(r.status, 2);
    assert.equal(rescue.seen.length, 0);
    assert.ok(!runner.calls.some((c) => c.args?.[0] === 'worktree'), 'no worktree is removed or made');
  }
});

test('Scenario: --resume stops and deletes nothing when the work cannot be saved', async () => {
  for (const state of ['unsafe', 'existing', 'refused', 'not_pushed']) {
    const runner = fakeRunner({ porcelain: ' M src/a.js\n' });
    const r = await run(runner, { resume: true, rescue: () => ({ state, detail: `src/a.js:3 holds a possible credential (${state})` }), stateTracker: labelTracker([NAMES['build-failed']]), exists: () => true });
    assert.equal(r.status, 2, state);
    assert.match(r.messages.join('\n'), /src\/a\.js:3/);
    assert.ok(!runner.calls.some((c) => c.args?.[0] === 'worktree'), `${state}: no worktree is removed or made`);
    assert.ok(!runner.calls.some((c) => c.kind === 'stream'), `${state}: no agent starts`);
  }
});

// The abandoned build: building and local, with ended.json or a quiet state folder
const stateAt = (snapshot) => ({ ...NO_STATE, snapshot: () => snapshot });
const NOW = 5_000_000_000;
const resumeBuilding = (snapshot, tracker = labelTracker()) => run(fakeRunner(), { resume: true, rescue: () => ({ state: 'nothing' }), stateTracker: tracker, state: stateAt(snapshot), now: () => NOW });

test('Scenario: --resume takes a building and local issue whose build ended, as a build-failed one', async () => {
  const tracker = labelTracker();
  const r = await resumeBuilding({ ended: { status: 1, at: NOW - 1000 }, lastChange: NOW - 1000 }, tracker);
  assert.equal(r.status, 0);
  assert.deepEqual(tracker.calls, [{ n: '42', ...FAILED }]);
});

test('Scenario: --resume takes a building and local issue quiet for more than 15 minutes', async () => {
  const tracker = labelTracker();
  const r = await resumeBuilding({ ended: null, lastChange: NOW - 16 * 60000 }, tracker);
  assert.equal(r.status, 0);
  assert.deepEqual(tracker.calls, [{ n: '42', ...FAILED }]);
});

test('Scenario: --resume refuses a build that seems to be running, 15 minutes included, and changes nothing', async () => {
  for (const minutes of [0, 14, 15]) {
    const tracker = labelTracker();
    const runner = fakeRunner();
    const r = await run(runner, { resume: true, rescue: () => ({ state: 'nothing' }), stateTracker: tracker, state: stateAt({ ended: null, lastChange: NOW - minutes * 60000 }), now: () => NOW });
    assert.equal(r.status, 2, `${minutes} min`);
    assert.match(r.messages.join('\n'), new RegExp(`seems to be running \\(its last change was ${minutes} min ago\\)`));
    assert.deepEqual(tracker.calls, []);
    assert.equal(runner.calls.length === 0 || !runner.calls.some((c) => c.kind === 'stream'), true);
  }
});

test('--resume refuses a building and local issue that has no state on this machine', async () => {
  const tracker = labelTracker();
  const r = await resumeBuilding(null, tracker);
  assert.equal(r.status, 2);
  assert.match(r.messages.join('\n'), /no state on this machine/);
  assert.deepEqual(tracker.calls, []);
});

test('Scenario: go-local without --resume and a worktree with uncommitted changes points to --resume and never to remove --force', async () => {
  const r = await run(fakeRunner({ porcelain: ' M a.js\n' }), { exists: () => true, rescue: () => ({ state: 'nothing' }), stateTracker: labelTracker([NAMES['build-failed']]) });
  assert.equal(r.status, 2);
  assert.match(r.messages.join('\n'), /go-local\.mjs 42 --resume, which saves that work before it continues/);
  assert.doesNotMatch(r.messages.join('\n'), /worktree remove --force/);
});

test('Scenario: the worktree exists with no uncommitted changes - the message is the one it always was', async () => {
  const r = await run(fakeRunner(), { exists: () => true, rescue: () => ({ state: 'nothing' }), stateTracker: labelTracker([NAMES['build-failed']]) });
  assert.equal(r.status, 2);
  assert.match(r.messages.join('\n'), /already exists: finish or remove that run first \(git worktree remove --force/);
});

const rateEvent = (utilization) => JSON.stringify({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', rateLimitType: 'five_hour', utilization, resetsAt: 1900000000 } });
const resultEntry = JSON.stringify({ type: 'result', result: 'All done.', num_turns: 7, total_cost_usd: 1.5, usage: { input_tokens: 10, output_tokens: 5 } });

test('Scenario: The stream has rate-limit events - the answer is the final result and the usage keeps the quota', () => {
  const stream = [JSON.stringify({ type: 'system', subtype: 'init' }), rateEvent(0.1), rateEvent(0.3), resultEntry].join('\n');
  const answer = readAnswer(stream);
  assert.equal(answer.text, 'All done.');
  assert.equal(answer.usage.turns, 7);
  assert.deepEqual(answer.usage.quota, [{ window: 'five_hour', before: 10, after: 30, resets: 1900000000000 }]);
});

test('Scenario: The stream has no rate-limit events - the totals are kept and no quota', () => {
  const answer = readAnswer([JSON.stringify({ type: 'system' }), resultEntry].join('\n'));
  assert.equal(answer.text, 'All done.');
  assert.equal(answer.usage.turns, 7);
  assert.equal(answer.usage.quota, undefined);
});

test('Scenario: The output is not a stream - one object and plain text are read as before', () => {
  const object = readAnswer(resultEntry);
  assert.equal(object.text, 'All done.');
  assert.equal(object.usage.turns, 7);
  assert.deepEqual(readAnswer('just words\n'), { text: 'just words', usage: null });
});

// What the install left changed is recorded once the state folder exists, so the preflight does not take it for work.
test('Scenario: The install rewrote a lock file - the baseline is recorded after the state folder and before the agent', async () => {
  const runner = fakeRunner();
  const order = [];
  const r = await run(runner, {
    state: { ...NO_STATE, prepare: (d) => { order.push(`prepare ${d}`); return true; } },
    dependencies: () => ({ status: 'installed', messages: [] }),
    baseline: ({ worktree, dir }) => order.push(`baseline ${worktree} ${dir} agent-started=${runner.calls.some((c) => c.kind === 'stream')}`),
  });
  assert.equal(r.status, 0);
  assert.equal(order.length, 2);
  assert.match(order[0], /^prepare /);
  assert.equal(order[1], `baseline /home/me/code/.relevo-worktrees/shop-42 ${order[0].slice(8)} agent-started=false`);
});

test('Scenario: Nothing was installed - no baseline is recorded', async () => {
  const calls = [];
  await run(fakeRunner(), { dependencies: () => ({ status: 'none', messages: [] }), baseline: (a) => calls.push(a) });
  await run(fakeRunner(), { dependencies: () => ({ status: 'stop', messages: ['x'] }), baseline: (a) => calls.push(a) });
  assert.deepEqual(calls, []);
});

test('Scenario: The setup command wrote a file - the baseline is recorded with nothing to install, and not when the setup failed', async () => {
  const calls = [];
  const setup = (status) => () => ({ status, messages: [] });
  await run(fakeRunner(), { setup: setup('stop'), baseline: (a) => calls.push(a) });
  assert.deepEqual(calls, []);
  await run(fakeRunner(), { setup: setup('ok'), baseline: (a) => calls.push(a) });
  assert.equal(calls.length, 1);
});

test('Scenario: The baseline cannot be recorded - the build goes on', async () => {
  const runner = fakeRunner();
  const r = await run(runner, { dependencies: () => ({ status: 'installed', messages: [] }), baseline: () => { throw new Error('boom'); } });
  assert.equal(r.status, 0);
  assert.ok(runner.calls.some((c) => c.kind === 'stream'));
});

// ---------- no agent starts on an issue that is building (#311)

/** A runner and a tracker that note, in order, the label changes and the start of the agent. */
function ordered(labels) {
  const order = [];
  const runner = fakeRunner();
  const start = runner.run;
  runner.run = (...args) => { order.push('agent'); return start(...args); };
  const tracker = { issueGet: () => ({ labels: labels.map((name) => ({ name })) }), stateSet: (n, change) => order.push(change) };
  return { runner, tracker, order };
}

test('Scenario: A refused abandoned build - with no worktree it is build-failed before the agent starts, with any flag', async () => {
  for (const flags of [{}, { retry: true }]) {
    const { runner, tracker, order } = ordered([NAMES.building, NAMES.local]);
    const ends = [];
    const state = { ...stateAt({ ended: null, lastChange: NOW - 16 * 60000 }), end: (dir, { status }) => ends.push(status) };
    const r = await run(runner, { ...flags, stateTracker: tracker, state, now: () => NOW });
    assert.equal(r.status, 0, r.messages.join('\n'));
    assert.deepEqual(order, [FAILED, 'agent'], JSON.stringify(flags));
    assert.equal(ends[0], 1, 'the abandoned run is recorded as ended');
  }
});

test('Scenario: An abandoned local build - a comment records that its times are unknown, and a tracker that fails changes nothing', async () => {
  const state = () => ({ ...stateAt({ ended: null, lastChange: NOW - 16 * 60000 }), end: () => {} });
  const posted = [];
  const first = ordered([NAMES.building, NAMES.local]);
  first.tracker.commentAdd = (n, body) => posted.push(body);
  assert.equal((await run(first.runner, { stateTracker: first.tracker, state: state(), now: () => NOW })).status, 0);
  assert.match(posted[0], /^<!-- relevo:run-abandoned -->$/m);
  const second = ordered([NAMES.building, NAMES.local]);
  second.tracker.commentAdd = () => { throw new Error('no network'); };
  const r = await run(second.runner, { stateTracker: second.tracker, state: state(), now: () => NOW });
  assert.equal(r.status, 0, r.messages.join('\n'));
  assert.match(r.messages.join('\n'), /could not record on #\S+ that the build was abandoned: no network/);
});

test('Scenario: A refused abandoned build - no agent is started on an issue that is still building, and nothing changes', async () => {
  const cases = [
    [[NAMES.building, NAMES.local], { ended: null, lastChange: NOW - 60000 }, /is already being built[\s\S]*1 min ago/],
    [[NAMES.building, NAMES.local], null, /no state on this machine/],
    [[NAMES.building], null, /is already being built/],
  ];
  for (const [labels, snapshot, expected] of cases) {
    for (const flags of [{}, { retry: true }]) {
      const { runner, tracker, order } = ordered(labels);
      const r = await run(runner, { ...flags, stateTracker: tracker, state: stateAt(snapshot), now: () => NOW });
      assert.equal(r.status, 2, r.messages.join('\n'));
      assert.match(r.messages.join('\n'), expected);
      assert.deepEqual(order, []);
      assert.ok(!runner.calls.some((c) => c.args?.[0] === 'worktree' && c.args[1] !== 'list'), 'no worktree is made');
    }
  }
});

// ---------- a local resume cut at a limit with no task finished records the stall (#311)

const TASKS = '## 1. Work\n\n- [x] 1.1 a\n- [ ] 1.2 b\n';
const cutLine = (subtype) => JSON.stringify({ type: 'result', subtype });

/**
 * `go-local 42` (by default `--resume`) on a branch with one task done, whose run ends with `status` and `stdout`; `done` is what the
 * worktree holds then. `branch` is what the branch of the issue is where the project looks for it: the remote, or here with `files`.
 * `tasksFile` is what that branch holds of tasks.md: `written` or `absent`.
 */
async function resumedCut({ status = 1, stdout = cutLine('error_max_turns'), done = 1, resume = true, retry = false, agent = null, language = 'en', kept = false, labels = [NAMES['build-failed']], branch = 'resume', files = false, stalled = false, lenses = [], startedAt = 0, tasksFile = 'written' } = {}) {
  let now = labels;
  const runner = fakeRunner({ streamStatus: status, stdout, whenRun: async () => { now = [NAMES.building, NAMES.local]; } });
  const capture = runner.capture.bind(runner);
  const at = files ? '' : 'origin/';
  const base = config.branches.base;
  const hash = issueHash({ title: 'Counter', body: branch === 'changed' ? 'another text' : 'text' });
  const subject = branch === 'foreign' ? 'fix by hand' : 'wip: checkpoint 1/2 (#42)';
  runner.capture = (cmd, args, options) => {
    if (cmd === 'gh' && args[0] === 'issue') { capture(cmd, args, options); return 'Counter\n'; }
    if (cmd === 'node' && args[1] === 'issue-get') return '{"title":"Counter"}';
    // What the remote says of the branch. With `stale`, it is deleted there and the tracking ref is still here.
    if (cmd === 'git' && args[0] === 'ls-remote') {
      assert.deepEqual(args, ['ls-remote', '--heads', 'origin', 'refs/heads/feature/42-counter']);
      if (branch === 'unreachable') throw new Error('could not reach the remote');
      return ['absent', 'stale'].includes(branch) ? '' : 'abc\trefs/heads/feature/42-counter\n';
    }
    if (cmd === 'git' && branch === 'stale' && args.join(' ').includes('feature/42-counter') && ['fetch', 'rev-parse', 'log', 'diff', 'show'].includes(args[0])) assert.fail(`a ref of a deleted branch was read: ${args.join(' ')}`);
    // The branch is on the remote and cannot be fetched.
    if (cmd === 'git' && branch === 'unfetched' && args[0] === 'fetch' && args.includes('feature/42-counter')) throw new Error('could not fetch');
    // A kept worktree that a branch holds, so it can be moved to the base.
    if (cmd === 'git' && args[0] === 'for-each-ref' && args.includes('--contains')) return 'abc\n';
    if (cmd === 'git' && branch === 'absent' && (args[0] === 'fetch' && args.includes('feature/42-counter') || args.includes(`refs/${files ? 'heads' : 'remotes/origin'}/feature/42-counter`))) throw new Error('no such branch');
    if (cmd === 'git' && args[0] === 'log') { assert.equal(args[2], `${at}${base}..${at}feature/42-counter`); return `abc\x1f${subject}\x1fIssue-hash: ${hash}\x1e`; }
    if (cmd === 'git' && args[0] === 'diff' && args.at(-1).includes('feature/42-counter')) {
      assert.equal(args.at(-1), `${at}${base}...${at}feature/42-counter`);
      return ['README.md', ...(tasksFile === 'written' ? ['tasks.md'] : [])].map((name) => `openspec/changes/42-counter/${name}\0`).join('');
    }
    if (cmd === 'git' && args[0] === 'show') { assert.equal(args[1], `${at}feature/42-counter:openspec/changes/42-counter/tasks.md`); return TASKS; }
    return capture(cmd, args, options);
  };
  // The labels before the agent; `building` and `local` once the run has claimed the issue.
  const tracker = labelTracker();
  tracker.issueGet = () => ({ title: 'Counter', body: 'text', labels: now.map((name) => ({ name })) });
  tracker.stateSet = (n, { add, remove }) => { now = [...now.filter((label) => !remove.includes(label)), ...add]; };
  const comments = [];
  tracker.commentAdd = (n, body) => comments.push({ n, body });
  // `ended`: an issue that is still `building` and `local` when the run starts is an abandoned build.
  const state = { ...NO_STATE, claim: () => true, snapshot: () => ({ ended: { status: 1, at: 0 }, phase: { phase: 'development' }, tasks: done === null ? null : { done, total: 2 }, startedAt, lenses, agents: [], minutes: 1 }) };
  const antigravity = agent === 'antigravity';
  await runLocal({
    issue: '42', config: { ...config, ...(files ? { tracker: 'files' } : {}), language, limits: { ...config.limits, run_max_tokens: 1000000 } }, runner, resume, retry, agent, rescue: () => ({ state: 'kept', detail: 'committed' }),
    exists: () => kept, stateTracker: tracker, state, sleep: async () => {}, ...(stalled ? { recovery: () => ({ kind: 'none', stalled: { raise: [] }, branch: 'feature/42-counter' }) } : {}), ...(antigravity ? { prepareSettings: () => {}, removeSettings: () => {} } : {}),
  });
  return comments;
}
const MARKER = /<!-- relevo:stalled \{"turns":\d+,"minutes":\d+,"cost":(\d+|"none")\} -->/;

test('Scenario: A resumed run cut at a limit with no task finished - the comment records the limits, on a turn or cost limit of Claude and a turn limit of Antigravity', async () => {
  const cuts = [{ stdout: cutLine('error_max_turns') }, { stdout: cutLine('error_max_budget_usd') }, { agent: 'antigravity', status: 11, stdout: '' }, { done: null }];
  for (const cut of cuts) {
    const comments = await resumedCut(cut);
    assert.equal(comments.length, 1, JSON.stringify(cut));
    assert.equal(comments[0].n, '42');
    assert.match(comments[0].body, /resuming again will not help/, JSON.stringify(cut));
    assert.match(comments[0].body, MARKER, JSON.stringify(cut));
  }
  assert.match((await resumedCut({ language: 'es' }))[0].body, /reanudar de nuevo no ayudará/);
});

test('Scenario: A stop at a limit after a verdict of QA - a local run says that QA did not judge only when no lens report arrived in it', async () => {
  const lens = (event, at) => ({ lens: 'code', attempt: 1, at, event });
  const body = async (lenses, stalled) => (await resumedCut({ lenses, startedAt: 10, stalled, ...(stalled ? { done: 2 } : {}) }))[0].body;
  // Both comments a local run writes itself: the record of a stall, and the one that supersedes it.
  for (const stalled of [false, true]) {
    assert.doesNotMatch(await body([lens('start', 11), lens('end', 12)], stalled), /did not judge/);
    // A lens that only started, or a report of an earlier run that a kept worktree still holds, is no verdict of this run.
    for (const none of [[], [lens('start', 11)], [lens('end', 5)]]) assert.match(await body(none, stalled), /QA did not judge the work/);
  }
});

test('Scenario: A run cut while the specification is still being written - no stall is recorded', async () => {
  for (const files of [false, true]) {
    for (const resume of [true, false]) assert.deepEqual(await resumedCut({ files, resume, tasksFile: 'absent', done: null }), [], `files: ${files}, resume: ${resume}`);
  }
});

test('Scenario: A resumed run that ends with another error - no stall is recorded', async () => {
  const cases = {
    'another error': { stdout: cutLine('error_during_execution') },
    'no result': { stdout: '' },
    'a task finished': { done: 2 },
    'the run ended well': { status: 0 },
    'the guard failed': { agent: 'antigravity', status: 1, stdout: '' },
    'the token limit, that the record cannot hold': { agent: 'antigravity', status: 12, stdout: '' },
    'the fixed time of the guard, that is no limit of relevo.yml': { agent: 'antigravity', status: 13, stdout: '' },
  };
  for (const [name, cut] of Object.entries(cases)) assert.deepEqual(await resumedCut(cut), [], name);
});

test('Scenario: A later local run makes progress or starts over - only then is a stall on record superseded', async () => {
  const left = {
    'no task finished': { stdout: cutLine('error_during_execution') },
    'no tasks.md': { stdout: '', done: null },
    'the token limit': { agent: 'antigravity', status: 12, stdout: '' },
    'the fixed time of the guard': { agent: 'antigravity', status: 13, stdout: '' },
    'a branch that cannot be fetched': { stdout: '', branch: 'unfetched', done: 2 },
    'a remote that cannot be asked': { stdout: '', branch: 'unreachable', done: 2 },
  };
  for (const [name, cut] of Object.entries(left)) assert.deepEqual(await resumedCut({ ...cut, stalled: true }), [], name);
  const superseding = { 'a task finished': { done: 2 }, 'a retry': { resume: false, retry: true }, 'no branch': { resume: false, branch: 'absent' }, 'only a stale tracking ref': { resume: false, branch: 'stale' } };
  for (const [name, cut] of Object.entries(superseding)) {
    const comments = await resumedCut({ ...cut, stalled: true });
    assert.equal(comments.length, 1, name);
    assert.doesNotMatch(comments[0].body, /relevo:stalled|resuming again will not help/, name);
  }
});

// The entry paths: the flag, the labels, the kept worktree and where the branch is. `go` resumes what the resume check accepts.
test('Scenario: A ready issue that resumes from its branch - every entry path records the stall exactly when go would resume', async () => {
  const states = { ready: [NAMES.ready], queued: [NAMES.queued], 'build-failed': [NAMES['build-failed']], abandoned: [NAMES.building, NAMES.local] };
  for (const files of [false, true]) {
    for (const kept of [false, true]) {
      for (const [name, labels] of Object.entries(states)) {
        for (const flag of ['none', 'resume', 'retry']) {
          for (const branch of ['resume', 'absent', 'changed', 'foreign']) {
            const posted = await resumedCut({ files, kept, labels, resume: flag === 'resume', retry: flag === 'retry', branch });
            // The comment of an abandoned build is its own thing, not the record of a stall.
            const comments = posted.filter((c) => !c.body.includes('relevo:run-abandoned'));
            // `--resume` is refused on a ready or queued issue, and `--retry` builds from the beginning.
            const records = branch === 'resume' && flag !== 'retry' && !(flag === 'resume' && ['ready', 'queued'].includes(name));
            const path = `files: ${files}, kept: ${kept}, ${name}, flag: ${flag}, branch: ${branch}`;
            assert.equal(comments.length, records ? 1 : 0, path);
            if (records) assert.match(comments[0].body, MARKER, path);
          }
        }
      }
    }
  }
});

// ---------- --resume is named only where it is accepted (#311)

test('Scenario: No recovery applies - the message says to commit or move the work, and names neither --resume nor deleting the folder', async () => {
  for (const [language, expected] of [['en', /commit or move that work and run it again/], ['es', /commitea o mueve ese trabajo y ejecútalo de nuevo/]]) {
    for (const retry of [false, true]) {
      const r = await runLocal({ issue: '42', config: { ...config, language }, runner: fakeRunner({ porcelain: ' M a.js\n' }), retry, exists: () => true, rescue: () => ({ state: 'nothing' }), stateTracker: labelTracker([NAMES.ready]), recovery: () => ({ kind: 'none' }) });
      const text = r.messages.join('\n');
      assert.equal(r.status, 2);
      assert.match(text, expected);
      assert.match(text, /\.relevo-worktrees\/shop-42/);
      assert.doesNotMatch(text, /--resume|git worktree remove|--retry/);
    }
  }
});

test('A kept worktree of an issue that does not exist is left as it is, and only the line of the recovery is said', async () => {
  const stateTracker = { issueGet: () => { throw new Error('issue 42 not found'); }, stateSet: () => assert.fail('no label to move') };
  for (const flags of [{}, { retry: true }, { resume: true }]) {
    const runner = fakeRunner({ porcelain: ' M a.js\n' });
    const r = await run(runner, { ...flags, exists: () => true, rescue: () => assert.fail('nothing is saved'), stateTracker, recovery: () => ({ kind: 'none', line: '#42: there is no such issue' }) });
    assert.deepEqual([r.status, r.messages], [2, ['#42: there is no such issue']], JSON.stringify(flags));
    assert.equal(runner.calls.filter((c) => c.kind !== 'capture' || c.args[0] === 'worktree' && c.args[1] !== 'list').length, 0);
  }
});

test('With no kept worktree, an issue that does not exist gets no worktree and no agent; one that cannot be read for another reason runs as before', async () => {
  const stateTracker = { issueGet: () => { throw new Error('issue 42 not found'); }, stateSet: () => assert.fail('no label to move') };
  for (const flags of [{}, { retry: true }]) {
    const runner = fakeRunner();
    const r = await run(runner, { ...flags, stateTracker, recovery: () => ({ kind: 'none', line: '#42: there is no such issue' }) });
    assert.deepEqual([r.status, r.worktree, r.messages], [2, null, ['#42: there is no such issue']], JSON.stringify(flags));
    assert.equal(runner.calls.filter((c) => c.kind !== 'capture' || c.args[0] === 'worktree' && c.args[1] !== 'list').length, 0);
  }
  const runner = fakeRunner();
  await run(runner, { stateTracker, recovery: () => ({ kind: 'undecided', line: 'cannot decide' }) });
  assert.ok(runner.calls.some((c) => c.kind === 'stream'), 'the agent starts');
});

test('For uncommitted work on a failed build whose recovery refuses a resume, --resume is not named', async () => {
  const r = await run(fakeRunner({ porcelain: ' M a.js\n' }), { retry: true, exists: () => true, rescue: () => ({ state: 'nothing' }), stateTracker: labelTracker([NAMES['build-failed']]), recovery: () => ({ kind: 'retry', line: 'retry it' }) });
  assert.equal(r.status, 2);
  assert.doesNotMatch(r.messages.join('\n'), /--resume/);
  assert.match(r.messages.join('\n'), /To start over/);
});

/** A runner whose tracker answers `body` for the body of the issue (an Error is thrown); calls are recorded as in fakeRunner. */
function routeRunner(body) {
  const runner = fakeRunner();
  const capture = runner.capture.bind(runner);
  runner.capture = (cmd, args, options) => {
    const answer = capture(cmd, args, options);
    if (cmd !== 'node' || !args.includes('body')) return answer;
    if (body instanceof Error) throw body;
    return JSON.stringify({ body });
  };
  return runner;
}
const bodyReads = (runner) => runner.calls.filter((c) => c.cmd === 'node' && c.args.includes('body'));

test('Scenario: Override for one run - the prompt carries --route, the run says it and the text of the issue is not read', async () => {
  for (const [route, build] of [['pipeline', 'Pipeline build'], ['direct', 'Direct build']]) {
    const runner = routeRunner('Route: direct');
    const r = await run(runner, { route });
    assert.equal(r.status, 0);
    assert.equal(runner.calls.find((c) => c.kind === 'stream').args[1], `/relevo:go 42 --route ${route}`);
    assert.ok(r.messages.includes(`#42 gets a ${build} (route: ${route}, from --route, for this run only)`), r.messages.join('\n'));
    assert.equal(bodyReads(runner).length, 0);
  }
  const agy = planLocalRun({ issue: '42', repoRoot: REPO, config: { ...config, agent: { ...config.agent, build: 'antigravity' } }, route: 'direct' });
  assert.equal(agy.claude[1][agy.claude[1].indexOf('--prompt') + 1], '/relevo:go 42 --route direct');
});

test('Scenario: A build on a machine follows the line - the run says the route before the agent starts', async () => {
  const printed = [];
  const runner = routeRunner('Text.\n\nRoute: direct\n');
  const stream = runner.run.bind(runner);
  let before = null;
  runner.run = (...args) => {
    before = [...printed];
    return stream(...args);
  };
  const r = await run(runner, { print: (m) => printed.push(m) });
  assert.equal(r.status, 0);
  assert.ok(before.includes('#42 gets a Direct build (route: direct, from the line `Route:` of the issue)'), before.join('\n'));
  assert.equal(runner.calls.find((c) => c.kind === 'stream').args[1], '/relevo:go 42');
});

test('an issue with no route line is said to get a Pipeline build, and a line that is not valid is named', async () => {
  const plain = await run(routeRunner('Text.'));
  assert.ok(plain.messages.includes('#42 gets a Pipeline build (route: pipeline, the issue has no line `Route:`)'));
  const bad = await run(routeRunner('Route: fast'));
  assert.ok(bad.messages.includes('the route of #42 is not valid: Route: must be pipeline or direct (got "fast")'), bad.messages.join('\n'));
});

test('a body that cannot be read never stops the build', async () => {
  const r = await run(routeRunner(new Error('HTTP 502')));
  assert.equal(r.status, 0);
  assert.ok(r.messages.includes('the route of #42 could not be read here; the build follows the line `Route:` of the issue'), r.messages.join('\n'));
});

test('Scenario: A value that is not a route - go-local refuses before anything runs and names the two accepted values', async () => {
  const runner = fakeRunner();
  const r = await run(runner, { route: 'fast' });
  assert.equal(r.status, 2);
  assert.deepEqual(r.messages, ['--route must be pipeline or direct (got "fast")']);
  assert.equal(runner.calls.length, 0);
});

test('the command-line wrapper refuses a bad --route before it reads relevo.yml, and does not take its value for the issue', () => {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-gl-route-'));
  try {
    const script = join(root, 'scripts/go-local.mjs');
    for (const [args, got] of [[['42', '--route', 'fast'], ' (got "fast")'], [['42', '--route'], '']]) {
      const bad = spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8' });
      assert.equal(bad.status, 2);
      assert.equal(bad.stderr.trim(), `--route must be pipeline or direct${got}`);
    }
    writeFileSync(join(dir, 'relevo.yml'), readFileSync(`${root}templates/relevo.yml`, 'utf8'));
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir }).status, 0);
    const dry = spawnSync(process.execPath, [script, '--route', 'direct', '42', '--dry-run'], { cwd: dir, encoding: 'utf8' });
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /claude -p "\/relevo:go 42 --route direct"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
