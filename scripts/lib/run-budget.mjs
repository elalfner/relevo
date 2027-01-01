// The budget of a run between its agents. `go` records what each agent used when it finishes (the tool calls and the
// time that end its report) and asks, before it launches the next one, whether a limit was reached. Implements "No agent
// starts after a limit of the run" and "The budget guard stops a run only on what it can read" of the go specification.
//
// The runner counts only the turns of the main agent against `--max-turns`; the subagents are counted here. A finished
// subagent reports its tool calls, and each call is followed by one more turn of the model, and the last turn gives the
// answer, so its turns are `tool_uses + 1` (the same estimate `run-usage.mjs` makes after the run).
//
// The guard decides only on figures it can read. Anything it cannot read is `known: false` and never stops a run.
//
// The same ledger keeps the duration of the phases that are not agents (`{ phase, duration_ms, at }`). They count no
// turns, so the limits never read them. `phaseSummary` sums both kinds by phase for the `built` comment.

import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LENSES, readPhaseLog } from './phase-log.mjs';
import { runClock } from './time-limit.mjs';

const LEDGER = 'budget.jsonl';
const AGENT_RE = /^[A-Za-z0-9:._-]{1,60}$/;
const LABEL_RE = /^[A-Za-z0-9 ._-]{1,40}$/;
const GROUP_RE = /^group (\d{1,4})$/;
// A developer launch of a group build is labelled with its first and last task: `tasks 1.1-2.4`.
const TASKS_RE = /^tasks ((\d{1,3})\.\d{1,3})-(\d{1,3}\.\d{1,3})$/;
const TIMED_PHASES = ['preflight', 'gate', 'ci'];

/** A non-negative whole number from a command-line value, or null: '12' counts, '1.5', '-3', '12abc' and '' do not. */
export function wholeNumber(value) {
  return /^\d{1,12}$/.test(String(value ?? '').trim()) ? Number(String(value).trim()) : null;
}

function appendLine(dir, line) {
  try {
    appendFileSync(join(dir, LEDGER), `${JSON.stringify(line)}\n`);
    return true;
  } catch {
    // Fail open: a figure that cannot be written is lost, and the run that was measured goes on.
    return false;
  }
}

/**
 * Appends what a finished agent used. Only whole numbers, a plain agent name and a short plain label (the tasks of a
 * developer launch, `tasks 1.1-2.4`, or its group, `group 2`) are written: the figures come from the report of an
 * agent, which is untrusted text, and nothing of that text is kept. Returns whether a line was written.
 */
export function recordAgent(dir, { agent, toolUses, durationMs = null, tokens = null, label = null }, now = Date.now()) {
  if (!dir || !AGENT_RE.test(String(agent ?? ''))) return false;
  const calls = wholeNumber(toolUses);
  if (calls === null) return false;
  const line = { agent, tool_uses: calls, duration_ms: wholeNumber(durationMs), tokens: wholeNumber(tokens), at: now };
  if (LABEL_RE.test(String(label ?? ''))) line.label = String(label);
  return appendLine(dir, line);
}

/** Appends how long a phase that is not an agent took (`preflight`, `gate`, `ci`). Returns whether a line was written. */
export function recordPhaseDuration(dir, { phase, durationMs }, now = Date.now()) {
  const ms = wholeNumber(durationMs);
  if (!dir || !TIMED_PHASES.includes(phase) || ms === null) return false;
  return appendLine(dir, { phase, duration_ms: ms, at: now });
}

// The lines of the ledger that are JSON objects, in order; any other line is skipped.
function ledgerLines(dir) {
  const file = dir ? join(dir, LEDGER) : null;
  if (!file || !existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').map((line) => {
    try {
      return JSON.parse(line);
    } catch {
      return null;
    }
  }).filter((e) => e !== null && typeof e === 'object');
}

const figure = (value) => (Number.isInteger(value) && value >= 0 ? value : null);
const moment = (value) => (Number.isFinite(value) ? value : null);

/** The recorded agents in order; a line that is not valid, or is of a phase that is not an agent, is skipped. */
export function readLedger(dir) {
  return ledgerLines(dir)
    .filter((e) => AGENT_RE.test(String(e.agent)) && figure(e.tool_uses) !== null)
    .map((e) => ({ agent: e.agent, tool_uses: e.tool_uses, duration_ms: figure(e.duration_ms), tokens: figure(e.tokens), at: moment(e.at), ...(LABEL_RE.test(String(e.label ?? '')) ? { label: String(e.label) } : {}) }));
}

/** The recorded durations of the phases that are not agents, in order. */
export function readPhaseDurations(dir) {
  return ledgerLines(dir)
    .filter((e) => TIMED_PHASES.includes(e.phase) && figure(e.duration_ms) !== null)
    .map((e) => ({ phase: e.phase, duration_ms: e.duration_ms, at: moment(e.at) }));
}

// The phase an agent line belongs to, or null for an agent that is no phase of a run. A launch labelled with its tasks
// counts under the section of the first one. A developer launched with neither label is a correction. Claude Code
// names an agent `relevo:dev` and Antigravity `relevo-dev`.
function phaseOfAgent({ agent, label }) {
  const name = /^relevo[:-](.+)$/.exec(agent)?.[1];
  if (name === 'dev') {
    const launch = TASKS_RE.exec(label ?? '');
    if (launch) return { phase: 'group', group: Number(launch[2]), tasks: [launch[1], launch[3]] };
    const group = GROUP_RE.exec(label ?? '');
    return group ? { phase: 'group', group: Number(group[1]) } : { phase: 'fix' };
  }
  const lens = LENSES.find((l) => name === `qa-${l}`);
  return lens ? { phase: lens } : null;
}

const SUMMARY_ORDER = ['preflight', 'group', 'fix', 'gate', ...LENSES, 'ci'];
// A sum that lacks one of its parts would read as less than it was: the figure is then not known.
const added = (a, b) => (a === null || b === null ? null : a + b);
// Task numbers compare by number: 1.2 comes before 1.10.
const inOrder = (a, b) => a.localeCompare(b, 'en', { numeric: true }) <= 0;
// The [first, last] tasks of two launches that count under one group: from the first of the two to the last.
const covering = (a, b) => (a && b ? [inOrder(a[0], b[0]) ? a[0] : b[0], inOrder(a[1], b[1]) ? b[1] : a[1]] : a ?? b);

/**
 * One entry per phase that ran, in the order preflight, developer groups, fix, gate, lenses, CI:
 * [{ phase, group?, tasks?, duration_ms, tokens }]. Attempts of one phase are summed, and `tasks` ('1.1-2.4') is the
 * range of the launches of a group. A figure that is not known is null (the tokens of a phase that is not an agent
 * always are), and a phase with neither figure has no entry. Pure.
 */
export function phaseSummary({ agents = [], phases = [] }) {
  const sums = new Map();
  const add = (of, duration, tokens) => {
    const key = `${of.phase}:${of.group ?? ''}`;
    const sum = sums.get(key);
    const tasks = covering(sum?.tasks, of.tasks);
    sums.set(key, { ...(sum ? { ...sum, duration_ms: added(sum.duration_ms, duration), tokens: added(sum.tokens, tokens) } : { ...of, duration_ms: duration, tokens }), ...(tasks && { tasks }) });
  };
  phases.forEach((p) => add({ phase: p.phase }, p.duration_ms, null));
  agents.forEach((a) => {
    const of = phaseOfAgent(a);
    if (of) add(of, a.duration_ms, a.tokens);
  });
  return [...sums.values()]
    .filter((e) => e.duration_ms !== null || e.tokens !== null)
    .sort((a, b) => SUMMARY_ORDER.indexOf(a.phase) - SUMMARY_ORDER.indexOf(b.phase) || (a.group ?? 0) - (b.group ?? 0))
    .map((e) => (e.tasks ? { ...e, tasks: e.tasks.join('-') } : e));
}

/** The turns the subagents took: each finished agent counts its tool calls plus the turn that gave the answer. */
export function subagentTurns(entries) {
  return entries.reduce((total, e) => total + e.tool_uses + 1, 0);
}

/**
 * Where the run stands against its limits.
 *   dir     the progress folder of the run (RELEVO_PROGRESS_DIR)
 *   limits  { run_max_turns, run_max_minutes }: a limit that is not a positive number is not checked
 * Returns { known, stop, reason, subagent_turns, max_turns, elapsed_minutes, max_minutes, soft_limit_at, hard_stop_at, agents }.
 * `soft_limit_at` and `hard_stop_at` are the UTC times (ISO 8601) the time guard enforces, or null when it has no clock. `reason` is `turns`
 * or `minutes` when `stop` is true. Without a folder nothing is known and nothing stops. The time starts when `go`
 * announced its first phase; without that moment only the turns are checked.
 */
export function budgetStatus({ dir, limits = {}, now = Date.now() }) {
  const maxTurns = Number.isFinite(limits.run_max_turns) && limits.run_max_turns > 0 ? limits.run_max_turns : null;
  const maxMinutes = Number.isFinite(limits.run_max_minutes) && limits.run_max_minutes > 0 ? limits.run_max_minutes : null;
  const base = { known: false, stop: false, reason: null, subagent_turns: null, max_turns: maxTurns, elapsed_minutes: null, max_minutes: maxMinutes, hard_stop_passed: false, soft_limit_at: null, hard_stop_at: null, agents: [] };
  if (!dir) return base;
  let entries;
  let phases;
  try {
    entries = readLedger(dir);
    phases = readPhaseLog(dir);
  } catch {
    return base;
  }
  const turns = subagentTurns(entries);
  const started = phases.length ? phases[0].at : null;
  const elapsed = started === null ? null : Math.max(0, (now - started) / 60000);
  // The hard stop can come before the limit itself, when the job leaves less than that: no agent starts past it either.
  const clock = runClock({ dir, fallbackMinutes: maxMinutes, now });
  const late = clock !== null && now >= clock.soft;
  const reason = maxTurns !== null && turns >= maxTurns ? 'turns' : late || (maxMinutes !== null && elapsed !== null && elapsed >= maxMinutes) ? 'minutes' : null;
  return {
    known: true,
    stop: reason !== null,
    reason,
    subagent_turns: turns,
    max_turns: maxTurns,
    elapsed_minutes: elapsed === null ? null : Math.round(elapsed * 10) / 10,
    max_minutes: maxMinutes,
    hard_stop_passed: clock !== null && now >= clock.hard,
    soft_limit_at: clock === null ? null : new Date(clock.soft).toISOString(),
    hard_stop_at: clock === null ? null : new Date(clock.hard).toISOString(),
    agents: entries.map((e) => e.agent),
  };
}
