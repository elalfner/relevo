// Run `go` on a person's machine. Implements "A local run uses the same limits and tools as the cloud" and
// "A local run has its own working tree" of the execution-modes specification.
//
// Every process goes through an injected runner so the logic is tested without `claude`, `gh` or a network:
//   capture(cmd, args, { cwd }) -> stdout (throws when the command fails)
//   run(cmd, args, { cwd, env }) -> Promise<{ status, stdout }> without blocking (the progress is printed while it runs);
//     rejects with code ENOENT when the command is missing
// The files of the state folder, the clock and the printing are injected as well (`state`, `now`, `sleep`, `print`).

import { baseRef, localRefs } from './base-ref.mjs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { changeId } from './branch.mjs';
import { agentsFor, extractEffortSuffix } from './config.mjs';
import { renderMessage } from './messages.mjs';
import { createReporter } from './build-report.mjs';
import { subagentTurns } from './run-budget.mjs';
import { readUsage, usageLine } from './run-usage.mjs';
import { runFlags } from './run-flags.mjs';
import { WORKTREES_FOLDER, stateDir, worktreePath } from './worktree-path.mjs';

export { WORKTREES_FOLDER };
// The guard is part of the plugin, not of the project that is built, so it is found next to this file.
const GUARD = fileURLToPath(new URL('../agent-guard.mjs', import.meta.url));
const TRACKER = fileURLToPath(new URL('../tracker.mjs', import.meta.url));
// The same time limit as the cloud step of the Antigravity agent.
export const GUARD_TIMEOUT_MINUTES = 50;
// How often a line is printed when something changed.
export const PRINT_INTERVAL_MS = 15 * 1000;

const noop = () => {};
/** What a run does to its state folder when nothing real is injected: nothing, and the folder is "made". */
export const NO_STATE = { prepare: () => true, snapshot: () => null, start: noop, end: noop, totals: noop, save: noop, read: () => null };

/** The part of a snapshot that decides whether a new line is printed: the phase, the group, the tasks and the newest lens or agent record. */
export function snapshotKey(s) {
  const last = (list) => (list.length ? list[list.length - 1] : null);
  return JSON.stringify([s.phase, s.group, s.tasks, s.lenses.length, last(s.lenses), s.agents.length, last(s.agents)]);
}

/** The line to print for a snapshot; `previous` (the snapshot of the last line) tells which lens or agent record is new. */
export function progressLine(s, previous, language = 'en') {
  const data = { phase: s.phase.phase, attempt: s.phase.attempt, of: s.phase.of, minutes: s.minutes, tasks_done: s.tasks?.done, tasks_total: s.tasks?.total, group: s.group?.group, groups: s.group?.of };
  const newLens = s.lenses.length > (previous?.lenses.length ?? 0) ? s.lenses[s.lenses.length - 1] : null;
  const newAgent = !newLens && s.agents.length > (previous?.agents.length ?? 0) ? s.agents[s.agents.length - 1] : null;
  if (newLens) Object.assign(data, { event_kind: newLens.event === 'end' ? 'lens_end' : 'lens_start', event_name: newLens.lens });
  else if (newAgent) Object.assign(data, { event_kind: 'agent', event_name: newAgent.agent });
  return renderMessage('local_progress', data, language);
}

/** What the final answer of the agent says: { text, usage }. An answer that is not the JSON object is printed as it came and has no usage. */
export function readAnswer(stdout, { antigravity = false, summary = null } = {}) {
  const raw = String(stdout ?? '');
  if (antigravity) return { text: raw.trim(), usage: summary ? readUsage(summary) : null };
  try {
    const object = JSON.parse(raw.trim());
    if (object && typeof object === 'object' && !Array.isArray(object)) {
      return { text: typeof object.result === 'string' ? object.result.trim() : '', usage: readUsage(raw) };
    }
  } catch {
    // not the object: the raw output is the answer
  }
  return { text: raw.trim(), usage: null };
}

/**
 * Resolves which local agent runner to use (`claude` or `antigravity`):
 * 1. Explicit `--agent` override (must be `claude` or `antigravity`).
 * 2. Runtime auto-detection when running inside Antigravity (`ANTIGRAVITY_AGENT` or `ANTIGRAVITY_CONVERSATION_ID`).
 * 3. `config.agent.build` (defaults to `claude`).
 */
export function resolveLocalAgent({ agent = null, config = null, env = {} } = {}) {
  if (agent !== null && agent !== undefined) {
    if (!['claude', 'antigravity'].includes(agent)) {
      return { ok: false, error: `--agent must be "claude" or "antigravity" (got ${JSON.stringify(agent)})` };
    }
    return { ok: true, agent };
  }
  const inAntigravity = Boolean(
    (typeof env?.ANTIGRAVITY_AGENT === 'string' && env.ANTIGRAVITY_AGENT.trim() !== '')
    || (typeof env?.ANTIGRAVITY_CONVERSATION_ID === 'string' && env.ANTIGRAVITY_CONVERSATION_ID.trim() !== '')
  );
  if (inAntigravity) return { ok: true, agent: 'antigravity' };
  return { ok: true, agent: config?.agent?.build ?? 'claude' };
}

/** What a local run will do, without doing it: the worktree and the `claude` or `agy` command. Pure. */
export function planLocalRun({ issue, repoRoot, config, retry = false, resume = false, agent = null, env = {} }) {
  const base = config.branches.base;
  const worktree = worktreePath(repoRoot, issue);
  const state = stateDir(repoRoot, issue);
  const resolved = resolveLocalAgent({ agent, config, env });
  const activeAgent = resolved.ok ? resolved.agent : (config.agent?.build ?? 'claude');
  const isAntigravity = activeAgent === 'antigravity';
  // A retry builds a `build-failed` issue again: `go` plans it with the planner's --retry and the issue never becomes `ready`.
  // A resume continues a `build-failed` issue from its branch: the same stand-in for `ready`, and the issue is claimed the same way.
  const prompt = `/relevo:go ${issue}${retry ? ' --retry' : ''}${resume ? ' --resume' : ''}`;
  const settings = isAntigravity ? join(tmpdir(), `relevo-agy-settings-${basename(repoRoot)}-${issue}.json`) : null;
  const main = isAntigravity ? (agentsFor(config, 'antigravity').main ?? { model: 'gemini-4-neon', effort: 'high' }) : null;
  const command = isAntigravity
    ? ['node', [
        GUARD,
        'run',
        '--prompt',
        prompt,
        '--config',
        'relevo.yml',
        '--timeout-minutes',
        String(GUARD_TIMEOUT_MINUTES),
        '--settings',
        settings,
        ...(main?.model ? ['--model', main.model] : []),
        ...(main?.effort && !extractEffortSuffix(main.model) ? ['--effort', main.effort] : []),
        // outside the worktree, so a clean end can remove it and the agent finds the tree clean
        '--summary',
        join(tmpdir(), `relevo-guard-${basename(repoRoot)}-${issue}.json`),
      ]]
    : ['claude', ['-p', prompt, ...runFlags(config, { json: true })]];
  return {
    issue,
    agent: activeAgent,
    base,
    worktree,
    state,
    git: [
      // A files project builds from its own base branch and has no remote to fetch from.
      ...(localRefs(config) ? [] : [['fetch', 'origin', base]]),
      ['worktree', 'add', '--detach', worktree, baseRef(config, base)],
    ],
    settings,
    summary: isAntigravity ? command[1][command[1].indexOf('--summary') + 1] : null,
    claude: command,
    // Without this Claude may start a subagent in the background and end the run before it finishes; for Antigravity
    // RELEVO_AGENT tells nested scripts (such as model-plan.mjs) to use agents.antigravity even on a claude repository.
    // RELEVO_UNATTENDED says that nobody watches this process, so it prints nothing meant for a conversation.
    env: { RELEVO_UNATTENDED: '1', ...(isAntigravity ? { RELEVO_AGENT: 'antigravity' } : { CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1' }) },
  };
}

/**
 * Run it. Resolves { status, worktree, removed, messages } and never rejects for an expected problem; `messages` is
 * what was printed (`print` prints each as it comes). While the agent runs, a line is printed when the phase, the group, the
 * tasks or the newest lens or agent record changes, from the state folder and not from the agent. `dryRun` returns the plan.
 * `dependencies({ issue, worktree }) -> { status: 'none' | 'installed' | 'stop', messages }` installs the dependencies of the platform of the issue
 * (install-deps.mjs) once the worktree exists; on `stop` no agent starts, the worktree is removed and nothing was spent.
 */
export async function runLocal({
  issue, config, runner, dryRun = false, retry = false, resume = false, agent = null, env: runtimeEnv = {}, exists = () => false, reuse = () => false,
  prepareSettings = null, removeSettings = null,
  dependencies = () => ({ status: 'none', messages: [] }), tracker = null,
  state = NO_STATE, now = Date.now, sleep = (ms) => new Promise((done) => setTimeout(done, ms)), intervalMs = PRINT_INTERVAL_MS, print = noop,
}) {
  const messages = [];
  const say = (m) => {
    messages.push(m);
    print(m);
  };
  if (resume && retry) return { status: 2, worktree: null, removed: false, messages: ['--resume and --retry cannot be given together: --resume continues from the branch, --retry builds from the beginning'] };
  if (!/^\d+$/.test(String(issue))) return { status: 2, worktree: null, removed: false, messages: ['give the issue number: go-local.mjs <issue>'] };
  const resolvedAgent = resolveLocalAgent({ agent, config, env: runtimeEnv });
  if (!resolvedAgent.ok) return { status: 2, worktree: null, removed: false, messages: [resolvedAgent.error] };
  const activeAgent = resolvedAgent.agent;
  const isAntigravity = activeAgent === 'antigravity';
  if (isAntigravity && !(Number.isInteger(config.limits?.run_max_tokens) && config.limits.run_max_tokens >= 1000)) {
    return { status: 2, worktree: null, removed: false, messages: ['limits.run_max_tokens is required to run locally with Antigravity: set limits.run_max_tokens (at least 1000) in relevo.yml'] };
  }

  let repoRoot;
  try {
    repoRoot = runner.capture('git', ['rev-parse', '--show-toplevel'], {}).trim();
  } catch {
    return { status: 2, worktree: null, removed: false, messages: ['not inside a git repository'] };
  }
  const plan = planLocalRun({ issue: String(issue), repoRoot, config, retry, resume, agent: activeAgent, env: runtimeEnv });
  const language = config.language ?? 'en';

  if (dryRun) {
    say(`worktree: ${plan.worktree} (from ${baseRef(config, plan.base)})`);
    say(`command: ${plan.claude[0]} ${plan.claude[1].map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' ')}`);
    return { status: 0, worktree: plan.worktree, removed: false, messages };
  }
  // `--resume` enters the kept worktree that holds stranded work instead of making a second one: nothing is made, installed or emptied.
  const reused = resume && exists(plan.worktree) && reuse({ worktree: plan.worktree });
  if (exists(plan.worktree) && !reused) {
    return { status: 2, worktree: plan.worktree, removed: false, messages: [`${plan.worktree} already exists: finish or remove that run first (git worktree remove --force "${plan.worktree}")`] };
  }

  // A files project has no GitHub: nothing here needs `gh`.
  if (!localRefs(config)) {
    try {
      runner.capture('gh', ['auth', 'status'], {});
    } catch (err) {
      return { status: 2, worktree: null, removed: false, messages: [err.code === 'ENOENT' ? 'the GitHub CLI (gh) is not installed' : 'the GitHub CLI is not signed in: run `gh auth login`'] };
    }
  }

  // Nothing a local build does starts the cloud: it applies no `go` label. So the cloud is not asked about and there is no warning.

  try {
    if (!reused) plan.git.forEach((args) => runner.capture('git', args, { cwd: repoRoot }));
  } catch (err) {
    return { status: 1, worktree: null, removed: false, messages: [...messages, `could not prepare the worktree: ${String(err.stderr ?? err.message).trim().split('\n')[0]}`] };
  }
  say(reused ? `resuming #${issue} in the kept worktree ${plan.worktree}: its stranded work is adopted` : `building #${issue} in ${plan.worktree}`);

  // Before the agent: a worktree with no dependencies cannot run the checks, and a build that stops there has already spent the model.
  const deps = reused ? { status: 'none', messages: [] } : dependencies({ issue: String(issue), worktree: plan.worktree });
  deps.messages.forEach(say);
  if (deps.status === 'stop') {
    let removed = true;
    try {
      runner.capture('git', ['worktree', 'remove', '--force', plan.worktree], { cwd: repoRoot });
    } catch {
      removed = false;
      say(`could not remove the worktree: git worktree remove --force "${plan.worktree}"`);
    }
    return { status: 1, worktree: plan.worktree, removed, messages };
  }

  // The id of the change comes from the title of the issue, as the planner derives it, so that the tasks can be counted.
  let id = null;
  try {
    id = changeId(Number(issue), (localRefs(config)
      ? JSON.parse(runner.capture('node', [TRACKER, 'issue-get', String(issue), '--fields', 'title'], { cwd: repoRoot })).title
      : runner.capture('gh', ['issue', 'view', String(issue), '--json', 'title', '--jq', '.title'], { cwd: repoRoot })).trim());
  } catch {
    id = null;
  }
  // The progress folder of the build: emptied here so that it replaces the last one, outside every working tree, kept when the worktree goes.
  // A kept worktree keeps its state folder: the baseline of the install, which tells the work from the leftovers, is there.
  const stateOk = reused && exists(plan.state) ? true : state.prepare(plan.state);
  // Who runs the build, from the same `gh` sign-in: left out when it cannot be read (a files project has no GitHub).
  let login = null;
  if (!localRefs(config)) {
    try {
      login = String(runner.capture('gh', ['api', 'user', '--jq', '.login'], { cwd: repoRoot })).trim() || null;
    } catch {
      login = null;
    }
  }
  if (stateOk) state.start(plan.state, { issue: Number(issue), changeId: id, login, now: now() });
  else say(renderMessage('local_progress_off', {}, language));
  const env = stateOk ? { ...plan.env, RELEVO_PROGRESS_DIR: plan.state } : plan.env;

  // The Build report on the issue: only with a github tracker (a files project has nobody else to tell). Reporting never stops the build.
  const reporter = tracker && !localRefs(config)
    ? createReporter({ tracker, issue: Number(issue), login, language, now, say, resumed: resume || retry })
    : null;
  const report = (snapshot) => {
    if (!reporter) return;
    try {
      const agents = snapshot?.agents ?? [];
      const tokens = agents.filter((a) => a.tokens !== null && a.tokens !== undefined);
      reporter.publish({
        key: snapshot ? snapshotKey(snapshot) : 'start',
        line: snapshot ? progressLine(snapshot, null, language) : '',
        progress: snapshot ? { phase: snapshot.phase, group: snapshot.group, tasks: snapshot.tasks, minutes: snapshot.minutes } : null,
        live: agents.length ? { turns: subagentTurns(agents), tokens: tokens.length ? tokens.reduce((sum, a) => sum + a.tokens, 0) : null } : null,
      });
    } catch {
      // reporting never stops the build
    }
  };

  let finished = false;
  let last = null;
  let lastKey = null;
  const tick = () => {
    if (!stateOk) return report(null);
    let snapshot = null;
    try {
      snapshot = state.snapshot({ dir: plan.state, worktree: plan.worktree, changeId: id, now: now() });
      if (snapshot) {
        const key = snapshotKey(snapshot);
        if (key !== lastKey) say(progressLine(snapshot, last, language));
        lastKey = key;
        last = snapshot;
      }
    } catch {
      // reporting never stops the build
    }
    return report(snapshot);
  };

  let status;
  let answer = { text: '', usage: null };
  try {
    if (isAntigravity && plan.settings && prepareSettings) {
      prepareSettings({ out: plan.settings, worktree: plan.worktree, config, env: runtimeEnv });
    }
    const running = runner.run(plan.claude[0], plan.claude[1], { cwd: plan.worktree, env }).then(
      (result) => ({ result }),
      (error) => ({ error }),
    );
    running.then(() => { finished = true; });
    tick();
    while (!finished) {
      await Promise.race([running, sleep(intervalMs)]);
      if (!finished) tick();
    }
    const outcome = await running;
    if (outcome.error) throw outcome.error;
    status = outcome.result.status;
    answer = readAnswer(outcome.result.stdout, { antigravity: isAntigravity, summary: isAntigravity && plan.summary ? state.read(plan.summary) : null });
  } catch (err) {
    status = err.code === 'ENOENT' ? 127 : 1;
    const missing = isAntigravity
      ? 'the agy or node command was not found: install the Antigravity CLI'
      : 'the claude command was not found: install Claude Code and the Relevo plugin';
    say(err.code === 'ENOENT' ? missing : `the run could not start: ${err.message}`);
  } finally {
    if (isAntigravity && plan.settings && removeSettings) {
      try { removeSettings(plan.settings); } catch { /* ignore cleanup failure */ }
    }
  }
  tick();

  // What the agent answered, and what the run used: printed and kept in the state; the Build report below is the only thing posted.
  if (answer.text) say(answer.text);
  if (answer.usage) {
    const totals = { turns: answer.usage.turns, cost: answer.usage.cost, tokens: answer.usage.tokens };
    const sentence = usageLine({ ...totals, cached: answer.usage.cached ?? null }, { language });
    if (sentence) say(sentence);
    // The state keeps everything the runner reported (agents, models, replicas, quota), not only the totals.
    if (stateOk) {
      try {
        state.totals(plan.state, { ...answer.usage });
      } catch {
        // the state is a report: failing to write it never fails the build
      }
    }
  }
  if (stateOk) {
    try {
      state.end(plan.state, { status, now: now() });
      state.save(plan.state, state.snapshot({ dir: plan.state, worktree: plan.worktree, changeId: id, now: now() }));
    } catch {
      // the state is a report: failing to write it never fails the build
    }
  }

  // The closing edit of the Build report: whatever the outcome, and without waiting for the minute.
  if (reporter) {
    try {
      reporter.close({ status, usage: answer.usage });
    } catch {
      // publishing never stops the build
    }
  }

  if (status === 0) {
    // A build that stopped can leave the developer's work uncommitted in the worktree; removing it would lose that work.
    let unsaved = false;
    try { unsaved = String(runner.capture('git', ['status', '--porcelain'], { cwd: plan.worktree })).trim() !== ''; } catch { unsaved = true; }
    if (unsaved) {
      say(`done, but the worktree is kept because it has changes that are not committed: ${plan.worktree}`);
      return { status: 0, worktree: plan.worktree, removed: false, messages };
    }
    try {
      runner.capture('git', ['worktree', 'remove', '--force', plan.worktree], { cwd: repoRoot });
      say('done; the worktree was removed. Look at the issue for the result.');
      return { status: 0, worktree: plan.worktree, removed: true, messages };
    } catch {
      say(`done, but the worktree could not be removed: git worktree remove --force "${plan.worktree}"`);
      return { status: 0, worktree: plan.worktree, removed: false, messages };
    }
  }
  if (isAntigravity && status === 2) say('the run guard refused to start (usage error): see its message above');
  say(`the run ended with status ${status}; the worktree is kept for inspection: ${plan.worktree}`);
  return { status, worktree: plan.worktree, removed: false, messages };
}
