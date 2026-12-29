// Run `go` on a person's machine. Implements "A local run uses the same limits and tools as the cloud" and
// "A local run has its own working tree" of the execution-modes specification.
//
// Processes go through an injected runner, so tests need no `claude`, `gh` or network:
//   capture(cmd, args, { cwd }) -> stdout (throws when the command fails)
//   run(cmd, args, { cwd, env }) -> Promise<{ status, stdout }> without blocking (the progress is printed while it runs);
//     rejects with code ENOENT when the command is missing
// `state`, `now`, `sleep` and `print` are injected too.

import { baseRef, branchRef, localRefs } from './base-ref.mjs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { changeId } from './branch.mjs';
import { EXIT as GUARD_EXIT } from './agent-guard.mjs';
import { agentsFor, extractEffortSuffix } from './config.mjs';
import { recordedStall, renderMessage } from './messages.mjs';
import { createReporter } from './build-report.mjs';
import { subagentTurns } from './run-budget.mjs';
import { readUsage, runnerCut, usageLine } from './run-usage.mjs';
import { madeNoProgress } from './stalled-marker.mjs';
import { countTasks } from './tasks-file.mjs';
import { runFlags } from './run-flags.mjs';
import { WORKTREES_FOLDER, stateDir, stateOf, worktreePath, writePlace } from './worktree-path.mjs';
import { abandonedBuild } from './build-state.mjs';
import { resolveLabelNames } from './labels.mjs';
import { isSaved } from './local-rescue.mjs';
import { staysPut } from './recovery.mjs';
import { goBack, leftAsItIs, prepared, startOver, takeable, toBase, heldBefore, unrecorded, notRecorded } from './go-worktree.mjs';
import { keptWorktree } from './stranded-work.mjs';
import { isWorktreeOf, keptBecause, notAWorktree, removal } from './worktree-guard.mjs';
import { foreignBranch, isRelevoBranch, retryableBranches, unwatchedRetry } from './retry-branch.mjs';
import { issueHash } from './issue-hash.mjs';
import { applyRoute, parseIssueRoute, routeFlagProblem } from './issue-route.mjs';
import { resumeState } from './resume-check.mjs';
import { clearMarker } from './worktree-marker.mjs';
import { restrictedList } from './restricted-paths.mjs';
import { recordProblem } from './run-list.mjs';
import { loadBaseline } from './tree-baseline.mjs';

export { WORKTREES_FOLDER };
// The guard is part of the plugin, not of the built project: found next to this file.
const GUARD = fileURLToPath(new URL('../agent-guard.mjs', import.meta.url));
const TRACKER = fileURLToPath(new URL('../tracker.mjs', import.meta.url));
// The time limit of the cloud step of Antigravity.
export const GUARD_TIMEOUT_MINUTES = 50;
// How often a change is printed.
export const PRINT_INTERVAL_MS = 15 * 1000;

const noop = () => {};

const ROUTE_SOURCES = { flag: 'from --route, for this run only', issue: 'from the line `Route:` of the issue', default: 'the issue has no line `Route:`' };

/** What the run says about its route before it starts. `readBody` is only called when no `--route` decides. */
function routeSentence({ issue, route, readBody }) {
  let body = '';
  if (!route) {
    try {
      body = readBody();
    } catch {
      return `the route of #${issue} could not be read here; the build follows the line \`Route:\` of the issue`;
    }
    const { problems } = parseIssueRoute(body);
    if (problems.length > 0) return `the route of #${issue} is not valid: ${problems.join('; ')}`;
  }
  const applied = applyRoute(body, route, 0);
  const build = applied.route === 'direct' ? 'Direct build' : 'Pipeline build';
  return `#${issue} gets a ${build} (route: ${applied.route}, ${ROUTE_SOURCES[applied.route_source]})`;
}
/** The state folder when none is injected: nothing happens, and it is "made". */
export const NO_STATE = { reopen: noop, live: () => null, claim: () => false, prepare: () => true, snapshot: () => null, start: noop, end: noop, totals: noop, save: noop, read: () => null };

/** What of a snapshot, when it changes, prints a new line. */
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

/**
 * What the final answer of the agent says: { text, usage }. Claude prints a stream (one JSON entry per line, with its rate-limit
 * events); the text is the result of the last `result` entry and the usage, with the quota windows, comes from the whole stream.
 * One JSON object is the same with a single entry. An answer that is not JSON is printed as it came and has no usage.
 */
export function readAnswer(stdout, { antigravity = false, summary = null } = {}) {
  const raw = String(stdout ?? '');
  if (antigravity) return { text: raw.trim(), usage: summary ? readUsage(summary) : null };
  const lines = raw.trim().split('\n').map((line) => {
    try { return JSON.parse(line); } catch { return null; }
  }).filter((e) => e && typeof e === 'object' && !Array.isArray(e));
  let all = lines;
  if (!all.length) {
    try {
      const whole = JSON.parse(raw.trim());
      if (whole && typeof whole === 'object' && !Array.isArray(whole)) all = [whole];
    } catch {
      // not JSON: the raw output is the answer
    }
  }
  if (all.length) {
    const result = [...all].reverse().find((e) => e.type === 'result') ?? all[all.length - 1];
    return { text: typeof result.result === 'string' ? result.result.trim() : '', usage: readUsage(raw) };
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

/** What a local run will do, without doing it: the worktree and the `claude` or `agy` command. Pure. `home` names the worktree. */
export function planLocalRun({ issue, repoRoot, config, retry = false, resume = false, route = null, agent = null, env = {}, home = repoRoot }) {
  const base = config.branches.base;
  const worktree = worktreePath(home, issue);
  const state = stateDir(home, issue);
  const resolved = resolveLocalAgent({ agent, config, env });
  const activeAgent = resolved.ok ? resolved.agent : (config.agent?.build ?? 'claude');
  const isAntigravity = activeAgent === 'antigravity';
  // A retry builds a `build-failed` issue again and a resume continues it from its branch: neither makes it `ready`.
  const prompt = `/relevo:go ${issue}${retry ? ' --retry' : ''}${resume ? ' --resume' : ''}${route ? ` --route ${route}` : ''}`;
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
    // Else Claude may end the run before a background subagent finishes. RELEVO_AGENT: nested scripts use
    // agents.antigravity even on a claude repository. RELEVO_UNATTENDED: print nothing meant for a conversation.
    env: { RELEVO_UNATTENDED: '1', ...(isAntigravity ? { RELEVO_AGENT: 'antigravity' } : { CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1' }) },
  };
}

/**
 * Run it. Resolves { status, worktree, removed, messages }, never rejecting for an expected problem; `messages` is
 * what `print` printed: a line when the phase, group, tasks or newest lens or agent record changes. `dryRun` returns the plan.
 * `dependencies({ issue, worktree }) -> { status: 'none' | 'installed' | 'stop', messages }` installs what the platform of the issue needs
 * (install-deps.mjs) once the worktree exists; on `stop` no agent starts, the worktree is removed and nothing was spent.
 * `setup({ worktree, mainPath }) -> { status: 'none' | 'ok' | 'stop', messages }` runs the setup command of the project (worktree-setup.mjs) after the install; on `stop` the worktree is removed.
 * `baseline({ worktree, dir })` records what the preparation left changed (tree-baseline.mjs), so the preflight and the
 * rescue do not take it for work; its failure never stops the build.
 * `rescue({ issue, worktree }) -> { state, commit, detail }` keeps the uncommitted work of a worktree (rescue-local.mjs); `stateTracker` moves the labels of the
 * issue. With a rescue, a failed run keeps its work, leaves the issue `build-failed` and says the line of `recovery({ abandoned, posting }) -> { kind, line }`, which also rules a kept worktree; `--resume` saves
 * a kept worktree's work. An abandoned `building` and `local` issue is marked `build-failed` before a command is named or an agent starts,
 * and no agent starts on one that is still building.
 */
export async function runLocal({
  issue, config, runner, dryRun = false, retry = false, resume = false, route = null, agent = null, env: runtimeEnv = {}, exists = () => false, reuse = () => false, stranded = null,
  prepareSettings = null, removeSettings = null, rescue = null, stateTracker = null, setup = () => ({ status: 'none', messages: [] }),
  dependencies = () => ({ status: 'none', messages: [] }), baseline = null, tracker = null, recovery = () => null,
  state = NO_STATE, now = Date.now, sleep = (ms) => new Promise((done) => setTimeout(done, ms)), intervalMs = PRINT_INTERVAL_MS, print = noop,
}) {
  const messages = [];
  const say = (m) => {
    messages.push(m);
    print(m);
  };
  const badRoute = route === null ? null : routeFlagProblem(route);
  if (badRoute) return { status: 2, worktree: null, removed: false, messages: [badRoute] };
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
  // A kept worktree that another folder of the repository made is the one of the issue: every check looks at it.
  let home = repoRoot;
  try {
    if (!exists(worktreePath(repoRoot, issue))) home = keptWorktree({ git: (args) => runner.capture('git', args, { cwd: repoRoot }), issue, exists })?.root ?? repoRoot;
  } catch {
    // git cannot list: the one of this folder
  }
  const plan = planLocalRun({ issue: String(issue), repoRoot, home, config, retry, resume, route, agent: activeAgent, env: runtimeEnv });
  // The one written for a kept worktree, whatever folder it is found from.
  plan.state = stateOf(home, String(issue));
  const language = config.language ?? 'en';

  if (dryRun) {
    say(`worktree: ${plan.worktree} (from ${baseRef(config, plan.base)})`);
    say(`command: ${plan.claude[0]} ${plan.claude[1].map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' ')}`);
    return { status: 0, worktree: plan.worktree, removed: false, messages };
  }
  const git = (args, cwd) => runner.capture('git', args, { cwd });
  // Before anything reads through it: git would answer with the repository around a folder that lost its link.
  if (exists(plan.worktree) && !isWorktreeOf({ git, worktree: plan.worktree, repoRoot })) {
    return { status: 2, worktree: plan.worktree, removed: false, messages: [notAWorktree(plan.worktree)] };
  }
  // Before anything is judged by the list: without its record it would be judged by less.
  const damaged = exists(plan.worktree) ? recordProblem(plan.state) : null;
  if (damaged) return { status: 2, worktree: plan.worktree, removed: false, messages: [`${plan.worktree} is left as it is: ${damaged}`] };
  // Before the rescue reads it from inside the worktree.
  const unplaced = exists(plan.worktree) ? writePlace(plan.worktree, plan.state) : null;
  if (unplaced) return { status: 2, worktree: plan.worktree, removed: false, messages: [unplaced] };
  const names = resolveLabelNames(config.labels);
  const filesProject = localRefs(config);
  const labelsOf = () => {
    try {
      return (stateTracker.issueGet(String(issue), 'labels').labels ?? []).map((l) => l.name ?? l);
    } catch {
      return null;
    }
  };
  const isLocalBuilding = (labels) => Boolean(labels) && labels.includes(names.building) && labels.includes(names.local);
  const moveToFailed = () => stateTracker.stateSet(String(issue), { add: [names['build-failed']], remove: [names.building, names.local] });
  const rescueOf = () => {
    try {
      return rescue({ issue: String(issue), worktree: plan.worktree });
    } catch (err) {
      return { state: 'not_pushed', detail: `the rescue failed: ${String(err?.message ?? err).split('\n')[0].slice(0, 200)}` };
    }
  };
  const dirty = () => {
    try {
      return String(runner.capture('git', ['status', '--porcelain'], { cwd: plan.worktree })).trim() !== '';
    } catch {
      return true;
    }
  };

  // `building` and `local`, ended or quiet for over 15 minutes: abandoned, with the recovery of `build-failed`.
  let abandoned = false;
  // `--resume` needs labels that say `build-failed`, or `building` and `local`: else the planner refuses after the
  // work was moved.
  const labels = stateTracker ? labelsOf() : null;
  // Nothing is made, saved, moved or built for an issue that does not exist: the recovery says there is none.
  if (stateTracker && !labels) {
    const found = recovery({ worktree: plan.worktree });
    if (found?.kind === 'none' && found.line) return { status: 2, worktree: exists(plan.worktree) ? plan.worktree : null, removed: false, messages: [found.line] };
  }
  if (resume && stateTracker && (!labels || !(labels.includes(names['build-failed']) || isLocalBuilding(labels)))) {
    return { status: 2, worktree: null, removed: false, messages: [renderMessage('local_resume_unknown', { issue }, language)] };
  }
  let verdict = null;
  if (isLocalBuilding(labels)) {
    let snapshot = null;
    try {
      snapshot = state.snapshot({ dir: plan.state, worktree: plan.worktree, changeId: null, now: now() });
    } catch {
      snapshot = null;
    }
    // What a failed or cut preparation left is no build, with or without a worktree: the one that is building is elsewhere.
    const unbuilt = state.onlyPrepared?.(plan.state);
    verdict = abandonedBuild({ ended: snapshot?.ended ?? null, lastChange: unbuilt ? null : snapshot?.lastChange ?? null, now: now() });
    if (resume && !verdict.known) return { status: 2, worktree: null, removed: false, messages: [renderMessage('local_resume_no_state', { issue }, language)] };
    if (resume && !verdict.abandoned) return { status: 2, worktree: null, removed: false, messages: [renderMessage('local_resume_running', { issue, minutes: verdict.minutes }, language)] };
    abandoned = Boolean(verdict.abandoned);
  }
  // No agent starts on an issue that is building: `go` would skip it.
  if (!abandoned && labels?.includes(names.building)) {
    const message = verdict && !verdict.known ? renderMessage('local_resume_no_state', { issue }, language) : renderMessage('local_building', { issue, minutes: verdict?.minutes }, language);
    return { status: 2, worktree: null, removed: false, messages: [message] };
  }

  const refuse = (message) => ({ status: 2, worktree: exists(plan.worktree) ? plan.worktree : null, removed: false, messages: [...messages, message] });
  // A kept worktree is saved, moved or built in only if the recovery says so. `--resume` reads it with no worktree too: a branch
  // that has nothing to continue starts no agent.
  const next = exists(plan.worktree) || resume ? recovery({ abandoned, worktree: plan.worktree }) : null;
  // With no worktree the other kinds are for the planner of the run to say.
  const kind = next && (exists(plan.worktree) || next.kind === 'retry') ? next.kind : undefined;
  // Nobody can confirm here: with a branch, `--retry` moves nothing.
  let branch;
  if (retry && next && kind !== 'none' && !(stranded ?? dirty)({ worktree: plan.worktree })) {
    try {
      [branch] = retryableBranches({ issue, local: filesProject, git: (args) => runner.capture('git', args, { cwd: repoRoot }) });
    } catch {
      return refuse('could not look for the branch of the issue: check the connection and run it again');
    }
  }
  const barred = kind && (resume ? !['resume', 'none'].includes(kind) : staysPut(kind) || (!retry && kind === 'retry'));
  let line = barred ? `${next.line}${retry ? startOver(plan.worktree) : ''}` : null;
  if (branch) line = (isRelevoBranch(issue, branch) ? unwatchedRetry : foreignBranch)({ issue, branch });
  // With no command to run, nothing changes. An abandoned build is marked failed for one, or for `--retry`.
  if (line && !(abandoned && (branch || retry || next.command))) return refuse(line);
  // `--resume` saves uncommitted work, then enters the kept worktree.
  if (!line && resume && rescue && exists(plan.worktree)) {
    const minutes = state.live?.(plan.state, now()) ?? null;
    if (minutes !== null) return refuse(renderMessage('local_resume_running', { issue, minutes }, language));
    if (!takeable({ repoRoot: home, issue, config })) return refuse(`${plan.worktree} was left as it is: review or fix made it`);
    // What the install rewrote is not work to save.
    if ((stranded ?? dirty)({ worktree: plan.worktree })) {
      const saved = rescueOf();
      if (!isSaved(saved, { files: filesProject })) return refuse(renderMessage('local_rescue_failed', { issue, detail: saved?.detail || saved?.state || 'unknown' }, language));
      if (saved.detail) say(saved.detail);
    }
  }
  // From here on a command is named or an agent starts, and neither is for a building issue: the abandoned build has ended.
  if (abandoned) {
    try {
      moveToFailed();
    } catch (err) {
      say(`could not move #${issue} to build-failed: ${String(err?.message ?? err).split('\n')[0].slice(0, 160)}`);
      return { status: 2, worktree: null, removed: false, messages };
    }
    // The label is dated now and not when the build died: the comment tells the reader of the times. It never fails a build.
    if (!filesProject) {
      try {
        stateTracker.commentAdd(String(issue), renderMessage('build_abandoned', { issue }, language));
      } catch (err) {
        say(`could not record on #${issue} that the build was abandoned: ${String(err?.message ?? err).split('\n')[0].slice(0, 160)}`);
      }
    }
    state.end(plan.state, { status: 1, now: now() });
  }
  if (line) return refuse(line);

  // Without a rescue, `--resume` enters the kept worktree with stranded work: nothing is made, installed or emptied.
  const reused = !rescue && resume && exists(plan.worktree) && reuse({ worktree: plan.worktree });
  // A files project has no GitHub: nothing here needs `gh`.
  if (!localRefs(config)) {
    try {
      runner.capture('gh', ['auth', 'status'], {});
    } catch (err) {
      return { status: 2, worktree: null, removed: false, messages: [err.code === 'ENOENT' ? 'the GitHub CLI (gh) is not installed' : 'the GitHub CLI is not signed in: run `gh auth login`'] };
    }
  }

  // An ended run's worktree is entered again; `moved` while unprepared.
  let entered = reused;
  let moved = null;
  // What the person holds in an entered worktree before it is prepared; nothing in a new one.
  let held = [];
  if (exists(plan.worktree) && !reused) {
    const saving = resume && Boolean(rescue);
    if (rescue && !resume && (stranded ?? dirty)({ worktree: plan.worktree })) {
      // `--resume` is named only where it is accepted.
      const failedBuild = !stateTracker || abandoned || Boolean(labels?.includes(names['build-failed']));
      // An unfinished specification is only started over: a commit of it by the person would leave the branch undecided.
      if (failedBuild && kind === 'retry') return refuse(`${next.line}${startOver(plan.worktree)}`);
      const message = renderMessage(failedBuild && ['resume', 'none', undefined].includes(kind) ? 'local_worktree_has_work' : 'local_worktree_has_other_work', { worktree: plan.worktree, issue }, language);
      return refuse(`${message}${retry && failedBuild ? startOver(plan.worktree) : ''}`);
    }
    // A resume read the labels above.
    const mine = saving || takeable({ repoRoot: home, issue, config, labelsOf: stateTracker && (() => stateTracker.issueGet(String(issue), 'labels').labels) });
    if (!mine || !state.claim?.(plan.state, { issue, quiet: saving, now: now() })) {
      const blocked = keptBecause({ git, worktree: plan.worktree, repoRoot: home, here: repoRoot, issue, restricted: restrictedList(config) });
      return refuse(`${plan.worktree} already exists: finish or remove that run first (${removal(plan.worktree, blocked)})`);
    }
    try {
      held = heldBefore({ config, git, home, worktree: plan.worktree, issue });
      moved = toBase({ config, git, repoRoot, home, worktree: plan.worktree, issue });
    } catch (err) {
      state.end(plan.state, { status: 2, now: now() });
      return refuse(leftAsItIs(plan.worktree, err));
    }
    entered = true;
  }

  // A local build applies no `go` label, so it never starts the cloud: no warning.

  // So that an interactive run cannot take this worktree while it is prepared.
  state.reopen?.(plan.state);
  // Before anything slow, so that a run cut while it is prepared leaves it too; whether it holds is judged below.
  state.restrict?.(plan.state, restrictedList(config));

  try {
    if (!entered) {
      plan.git.forEach((args) => runner.capture('git', args, { cwd: repoRoot }));
      clearMarker({ repoRoot: home, issue });
    }
  } catch (err) {
    // A failing `post-checkout` hook leaves the new worktree: it gets its place too. Nothing is written when there is none.
    const unplaced = writePlace(plan.worktree, plan.state);
    return { status: 1, worktree: null, removed: false, messages: [...messages, `could not prepare the worktree: ${String(err.stderr ?? err.message).trim().split('\n')[0]}`, ...(unplaced ? [unplaced] : [])] };
  }
  // Right after the add, so that a run cut from here on leaves the place; a new state folder keeps it. A failure is told below.
  writePlace(plan.worktree, plan.state);
  say(reused ? `resuming #${issue} in the kept worktree ${plan.worktree}: its stranded work is adopted` : entered ? `building #${issue} again in the kept worktree ${plan.worktree}` : `building #${issue} in ${plan.worktree}`);

  const keep = () => {
    try {
      baseline?.({ worktree: plan.worktree, dir: plan.state, restricted: restrictedList(config), held });
    } catch {
      // best effort
    }
  };
  // A new worktree is removed when it cannot be prepared; an entered one is kept.
  const stop = () => {
    if (entered) {
      keep();
      say(goBack({ config, git, repoRoot, home, worktree: plan.worktree, issue, back: moved.back }));
      state.end(plan.state, { status: 1, now: now() });
      return { status: 1, worktree: plan.worktree, removed: false, messages };
    }
    let removed = true;
    try {
      runner.capture('git', ['worktree', 'remove', '--force', plan.worktree], { cwd: repoRoot });
    } catch {
      removed = false;
      say(`could not remove the worktree: git worktree remove --force "${plan.worktree}"`);
    }
    return { status: 1, worktree: plan.worktree, removed, messages };
  };
  const prepare = !entered || moved;
  const none = { status: 'none', messages: [] };
  moved?.notes.forEach(say);
  // Before the agent: without dependencies the checks cannot run.
  const deps = prepare ? dependencies({ issue: String(issue), worktree: plan.worktree, since: moved?.since, reinstall: moved?.reinstall }) : none;
  deps.messages.forEach(say);
  if (deps.status === 'stop') return stop();

  const set = prepare ? setup({ worktree: plan.worktree, mainPath: repoRoot }) : none;
  set.messages.forEach(say);
  if (set.status === 'stop') return stop();

  // The route, said before the agent starts; a preparation that stops has read nothing of the issue.
  say(routeSentence({
    issue,
    route,
    readBody: () => JSON.parse(runner.capture('node', [TRACKER, 'issue-get', String(issue), '--fields', 'body'], { cwd: repoRoot })).body ?? '',
  }));

  // The change id, from the title as the planner derives it, to count the tasks.
  let id = null;
  let title = null;
  try {
    title = (localRefs(config)
      ? JSON.parse(runner.capture('node', [TRACKER, 'issue-get', String(issue), '--fields', 'title'], { cwd: repoRoot })).title
      : runner.capture('gh', ['issue', 'view', String(issue), '--json', 'title', '--jq', '.title'], { cwd: repoRoot })).trim();
    id = changeId(Number(issue), title);
  } catch {
    id = null;
  }
  // The branch a resume continues and the tasks done on it before the run; false when the run does not resume, null when that cannot
  // be told.
  let resumed = retry ? false : null;
  if (!retry && rescue && stateTracker && id) {
    try {
      const inRepo = (args) => runner.capture('git', args, { cwd: repoRoot });
      const branch = `feature/${id}`;
      // The remote is asked before any ref is read: a tracking ref outlives the branch that was deleted there.
      if (!filesProject && String(inRepo(['ls-remote', '--heads', 'origin', `refs/heads/${branch}`])).trim() === '') resumed = false;
      else {
        if (!filesProject) inRepo(['fetch', '--quiet', 'origin', plan.base, branch]);
        // The rule of `go`, whatever the flag and the labels: it continues what the resume check accepts.
        const issueNow = stateTracker.issueGet(String(issue), 'title,body');
        const check = resumeState({ git: inRepo, base: plan.base, branch, issue: Number(issue), issueHash: issueHash(issueNow), local: filesProject });
        resumed = check.state === 'resume' && { branch, done: countTasks(inRepo(['show', `${branchRef(config, branch)}:openspec/changes/${id}/tasks.md`])).done };
      }
    } catch {
      resumed = null;
    }
  }
  // The progress folder is emptied, but a kept worktree keeps its own: its baseline tells work from leftovers.
  const stateOk = entered && exists(plan.state) ? true : state.prepare(plan.state);
  // Written before the agent reads anything inside the worktree.
  const unwritten = unrecorded(state.restrict, plan.state, restrictedList(config), plan.worktree) ? notRecorded(plan.state) : writePlace(plan.worktree, plan.state);
  if (unwritten) {
    say(unwritten);
    if (!entered || moved) return stop();
    state.end(plan.state, { status: 1, now: now() });
    return { status: 1, worktree: plan.worktree, removed: false, messages };
  }
  // Who runs the build, from `gh`: left out when unreadable (and in a files project).
  let login = null;
  if (!localRefs(config)) {
    try {
      login = String(runner.capture('gh', ['api', 'user', '--jq', '.login'], { cwd: repoRoot })).trim() || null;
    } catch {
      login = null;
    }
  }
  if (stateOk && (moved || deps.status === 'installed' || set.status === 'ok')) keep();
  if (moved) prepared(git, plan.worktree);
  if (stateOk) state.start(plan.state, { issue: Number(issue), changeId: id, login, process: true, now: now() });
  else say(renderMessage('local_progress_off', {}, language));
  const env = stateOk ? { ...plan.env, RELEVO_PROGRESS_DIR: plan.state } : plan.env;

  // The Build report, only with a github tracker. Reporting never stops the build.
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
  let output = '';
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
    output = outcome.result.stdout;
    answer = readAnswer(output, { antigravity: isAntigravity, summary: isAntigravity && plan.summary ? state.read(plan.summary) : null });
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

  // The answer and the usage are printed and kept in the state; only the Build report is posted.
  if (answer.text) say(answer.text);
  if (answer.usage) {
    const totals = { turns: answer.usage.turns, cost: answer.usage.cost, tokens: answer.usage.tokens };
    const sentence = usageLine({ ...totals, cached: answer.usage.cached ?? null }, { language });
    if (sentence) say(sentence);
    // The state keeps all that the runner reported, not only the totals.
    if (stateOk) {
      try {
        state.totals(plan.state, { ...answer.usage });
      } catch {
        // the state is a report: failing to write it never fails the build
      }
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

  // Read while the worktree is there; written with the end, when a run may enter.
  let lastSnapshot = null;
  try {
    if (stateOk) lastSnapshot = state.snapshot({ dir: plan.state, worktree: plan.worktree, changeId: id, now: now() });
  } catch {
    // the state is a report: failing to read it never fails the build
  }

  // Of Antigravity only the turns: the record holds no tokens, and the time of the guard is GUARD_TIMEOUT_MINUTES.
  const limitCut = () => (isAntigravity ? status === GUARD_EXIT.turns : Boolean(runnerCut(output)));
  const failureData = (reason, branch, done) => ({
    assignee: login, local: filesProject || !login, remote: !filesProject, issue: Number(issue), title, finding: reason, reason,
    branch, branch_state: 'kept', tasks_done: done, tasks_total: lastSnapshot?.tasks?.total,
    // The QA record is in the run of the agent, which was cut: a lens report that arrived is what tells that QA gave a verdict.
    // A kept worktree may still hold the reports of an earlier run.
    lens_verdict: Boolean(lastSnapshot?.lenses?.some((l) => l.event === 'end' && !(l.at < lastSnapshot.startedAt))),
  });

  // A resume that a limit of relevo.yml cut with no task finished says so in a comment, as `go` does: the record of the stall
  // lives there.
  const recordStall = () => {
    if (!limitCut() || !resumed || !lastSnapshot) return;
    // With no tasks.md in the worktree the run never reached the branch, so it finished nothing.
    const done = lastSnapshot.tasks?.done ?? resumed.done;
    if (!madeNoProgress({ resumed: true, reason: 'run limit reached', doneAtStart: resumed.done, doneAtEnd: done })) return;
    try {
      const { run_max_turns: turns, run_max_minutes: minutes, run_max_cost: cost } = config.limits;
      const data = { ...failureData('run limit reached', resumed.branch, done), stalled: true, limit_turns: turns ?? 'none', limit_minutes: minutes, limit_cost: cost ?? 'none' };
      data.decided = recovery({ posting: recordedStall(data), worktree: plan.worktree });
      stateTracker.commentAdd(String(issue), renderMessage('build_failed', data, language));
    } catch (err) {
      say(`could not record on #${issue} that the resume finished no task: ${String(err?.message ?? err).split('\n')[0].slice(0, 160)}`);
    }
  };

  // A stall on record no longer holds once a later run finished a task or did not resume: a failure comment without the record
  // supersedes it. A count that cannot be told is no progress.
  const supersedeStall = () => {
    const done = lastSnapshot?.tasks?.done;
    if (!(resumed === false || (resumed && done > resumed.done))) return;
    try {
      const held = recovery({ worktree: plan.worktree });
      if (!held?.stalled) return;
      // With no branch left there is nothing kept to name as such.
      const data = { ...failureData(limitCut() ? 'run limit reached' : 'tasks left unfinished', held.branch ?? `feature/${id}`, done), ...(held.branch ? {} : { branch_state: 'not_pushed' }) };
      data.decided = recovery({ posting: null, worktree: plan.worktree });
      stateTracker.commentAdd(String(issue), renderMessage('build_failed', data, language));
    } catch (err) {
      say(`could not record on #${issue} that resuming it can help again: ${String(err?.message ?? err).split('\n')[0].slice(0, 160)}`);
    }
  };

  // A failed run keeps its work (`wip: stopped by limit`, pushed without force), and a `building` and `local` issue becomes
  // `build-failed` with no comment, but to record a stalled resume or to supersede that record. Work that cannot be saved changes
  // nothing.
  if (status !== 0 && rescue) {
    const saved = rescueOf();
    if (isSaved(saved, { files: filesProject })) {
      if (stateTracker && isLocalBuilding(labelsOf())) {
        try {
          moveToFailed();
          recordStall();
          supersedeStall();
          let next = '';
          try { next = recovery({ worktree: plan.worktree })?.line ?? ''; } catch { /* the message then names no command */ }
          say(renderMessage('local_rescued', { issue, detail: saved.detail || 'nothing was left to save', next_line: next }, language));
        } catch (err) {
          say(`the work was saved but #${issue} could not be moved to build-failed: ${String(err?.message ?? err).split('\n')[0].slice(0, 160)}`);
        }
      }
    } else {
      say(renderMessage('local_rescue_failed', { issue, detail: saved?.detail || saved?.state || 'unknown' }, language));
    }
  }

  try {
    if (status === 0) {
      // A stopped build can leave work that removing the worktree would lose. The worktree this run built in is read, with its own
      // record: what is still as the preparation left it is not work. What cannot be told keeps it.
      const blocked = keptBecause({ git, worktree: plan.worktree, repoRoot: home, here: repoRoot, issue, restricted: restrictedList(config), baseline: stateOk ? loadBaseline(plan.state) : {} });
      // An entered worktree stays: git does not show the ignored files that it may hold.
      const why = blocked && blocked.code !== 'reused' ? blocked.reason : (entered ? 'this run entered it again' : blocked?.reason);
      if (why) {
        say(`done, but the worktree is kept because ${why}: ${plan.worktree}`);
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
  } finally {
    if (stateOk) {
      try {
        const at = now();
        state.end(plan.state, { status, now: at });
        state.save(plan.state, lastSnapshot && { ...lastSnapshot, ended: { status, at } });
      } catch {
        // nor does failing to write it
      }
    }
  }
}
