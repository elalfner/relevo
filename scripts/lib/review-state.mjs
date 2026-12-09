// State of one on-device review, and the rule that decides whether a pull request may be opened.
// Implements "Pull request only after verification" of openspec/specs/review/spec.md.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const STATUSES = ['pending', 'ok', 'fail'];

const same = (a, b) => a.class === b.class && a.excerpt === b.excerpt;

export const AUTOPILOT_MODES = ['off', 'precheck', 'verify'];

export const KINDS = ['device', 'browser', 'api'];

/**
 * `kind` is the kind of the review adapter. An api review also keeps `log` (the snapshot of the log files, or the
 * time a container's log is read from, when it started), `runs` (the test runs, by the person or by the agent) and the
 * `stack` it reviews; `declared` marks an adapter the repository's profile declares, audited with the common signals only. A Supabase review also records, as `started_stack`, that the agent started the local stack.
 */
export function newState(items, { autopilot = 'off', kind = 'device', log = null, stack = null, declared = false, expectedErrors = [], expectedFatals = [], change = null } = {}) {
  if (!AUTOPILOT_MODES.includes(autopilot)) throw new Error(`autopilot must be one of ${AUTOPILOT_MODES.join(', ')}`);
  if (!KINDS.includes(kind)) throw new Error(`kind must be one of ${KINDS.join(', ')}`);
  return {
    autopilot,
    kind,
    openedAt: new Date().toISOString(),
    ...(change ? { change } : {}),
    ...(kind === 'api' ? { log, runs: [], ...(stack ? { stack } : {}), ...(declared ? { declared: true } : {}), ...(declared && expectedErrors.length > 0 ? { expectedErrors } : {}), ...(declared && expectedFatals.length > 0 ? { expectedFatals } : {}) } : {}),
    envConfirmed: false,
    items: items.map((i) => ({ id: i.id, title: i.title, status: 'pending', note: null, precheck: null, auto: null })),
    captures: [],
    audit: null,
    waivers: [],
    agreed: false,
  };
}

/** The kind of review a state is for: `api`, `ios` (a device review that reads the simulator) or `device`. */
export const reviewKind = (state) => (state.kind === 'api' ? 'api' : state.source?.source === 'simulator' ? 'ios' : 'device');

const describeKind = (kind) => (kind === 'api' ? 'an api review' : `a${kind === 'ios' ? 'n' : ''} ${kind} review`);

/**
 * Does the state on disk belong to this change and this kind of review? { ok: true }, or { ok: false, reason } naming what differs.
 * A state that records no change (written before it did) is compared by content when `titles`, the titles of the scenarios of the
 * change, are given: with lines and none of them a scenario of the change it is the state of another review
 * ({ ok: false, foreign: true, lines, reason }); otherwise its owner is unknown ({ ok: false, unknown: true, reason }). A state that
 * records a change is decided by its name alone: after a specification edit its lines may differ, and `sync` reconciles them.
 */
export function ownerOf(state, { change, kind, titles = null }) {
  const differs = [];
  if (state.change && state.change !== change) differs.push(`it is for the change ${state.change}, not ${change}`);
  if (reviewKind(state) !== kind) differs.push(`it is for ${describeKind(reviewKind(state))}, not ${describeKind(kind)}`);
  if (differs.length > 0) return { ok: false, ...(state.ended ? { ended: true } : {}), reason: differs.join(' and ') };
  if (state.change) return { ok: true };
  const lines = (state.items ?? []).length;
  if (titles && lines > 0) {
    const known = new Set(titles);
    if (!state.items.some((i) => known.has(i.title))) {
      return { ok: false, foreign: true, lines, reason: `it is the state of another review: none of its ${lines} line${lines === 1 ? '' : 's'} is a scenario of ${change}` };
    }
  }
  return { ok: false, unknown: true, reason: 'it records no change, so its owner is unknown' };
}

export const END_REASONS = ['pr', 'passed', 'failed', 'closed'];

/** A review is open until it ends: a state with no `ended`, including one written before this field existed, is open. */
export const isOpen = (state) => !state.ended;

/** The review ended: its pull request was opened, its result recorded (a files project) or the person closed it. Keeps everything else. */
export function endReview(state, how, now = new Date()) {
  if (!END_REASONS.includes(how)) throw new Error(`a review ends as one of ${END_REASONS.join(', ')}`);
  state.ended = { how, at: now.toISOString() };
  return state;
}

/** Resuming a review that ended opens it again. */
export function reopenReview(state, now = new Date()) {
  delete state.ended;
  state.openedAt = now.toISOString();
  return state;
}

/**
 * Waive the n-th finding of the audit (numbered from 1, as the audit prints them) with a written reason.
 * Only the person calls this; an inconclusive audit and an empty reason are refused.
 * Returns the state with the verdict recomputed.
 */
export function waiveFinding(state, number, reason) {
  const why = String(reason ?? '').trim();
  if (!state.audit) throw new Error('the log audit has not run: there is nothing to waive');
  if (state.audit.verdict === 'REVIEW INCONCLUSIVE') throw new Error('an inconclusive audit cannot be waived: restart the app and repeat the steps');
  if (!why) throw new Error('a waiver needs a written reason: waive <number> <reason>');
  const finding = state.audit.findings[Number(number) - 1];
  if (!finding) throw new Error(`there is no finding ${number} in the audit (it has ${state.audit.findings.length})`);
  state.waivers ??= [];
  if (!state.waivers.some((w) => same(w, finding))) state.waivers.push({ class: finding.class, excerpt: finding.excerpt, reason: why });
  return applyWaivers(state);
}

/** Mark the findings that match a waiver and recompute the verdict: all waived is "REVIEW PASSED (with waivers)". */
export function applyWaivers(state) {
  const audit = state.audit;
  if (!audit || audit.verdict === 'REVIEW INCONCLUSIVE') return state;
  audit.findings.forEach((f) => {
    const w = (state.waivers ?? []).find((x) => same(x, f));
    if (w) {
      f.waived = true;
      f.reason = w.reason;
    } else {
      delete f.waived;
      delete f.reason;
    }
  });
  if (audit.findings.length > 0) audit.verdict = audit.findings.every((f) => f.waived) ? 'REVIEW PASSED (with waivers)' : 'REVIEW REJECTED';
  return state;
}

/** The markdown section of the pull request body and the report for the waived findings; empty when there are none. */
export function waivedSection(state) {
  const waived = (state.audit?.findings ?? []).filter((f) => f.waived);
  if (waived.length === 0) return '';
  return ['## Waived findings', '', ...waived.map((f) => `- **${f.class}**: \`${f.excerpt.replace(/`/g, "'")}\` — waived by the reviewer: ${f.reason}`), ''].join('\n');
}

/**
 * Reconcile the checklist after a fix changed the specification and the code.
 * Lines that were confirmed stay confirmed; lines that failed go back to pending so they are tested again;
 * new scenarios are added as pending. The log audit and the person's agreement no longer apply to the new code.
 */
export function syncState(state, items) {
  const before = new Map(state.items.map((i) => [i.title, i]));
  state.items = items.map((i) => {
    const old = before.get(i.title);
    // A line confirmed by the person stays; one the agent verified automatically does not: the code under it changed.
    const keep = old && old.status === 'ok' && !old.auto;
    return { id: i.id, title: i.title, status: keep ? 'ok' : 'pending', note: null, precheck: null, auto: null };
  });
  state.audit = null;
  state.waivers = [];
  state.agreed = false;
  // The runs were of the old code: the tests must run again.
  if (state.kind === 'api') state.runs = [];
  // The code changed, so the review script must be read by QA again.
  state.qaScript = null;
  return state;
}

export function setItem(state, id, status, note = null) {
  if (!STATUSES.includes(status)) throw new Error(`status must be one of ${STATUSES.join(', ')}`);
  const item = state.items.find((i) => i.id === id);
  if (!item) throw new Error(`there is no checklist item ${id}`);
  item.status = status;
  item.note = note;
  // What the person decides replaces what the agent recorded: a confirmation is theirs, a failure or a retest starts again.
  item.auto = null;
  if (status !== 'ok') item.precheck = null;
  return state;
}

/**
 * Throws unless the agent may drive the review: autopilot is not off and the person confirmed the data.
 * With `open`, the review must also not be agreed yet (the browser runner asks for it).
 */
export function assertDriving(state, { open = false } = {}) {
  const mode = state.autopilot ?? 'off';
  if (mode === 'off') throw new Error('the agent does not drive the review: review.autopilot is "off"');
  if (!state.envConfirmed) throw new Error('the person has not confirmed in writing that the app points to non-production data: run "confirm-env" after they do');
  if (open && state.agreed) throw new Error('the review is closed: the person already agreed to open the pull request');
  return mode;
}

/** The sha256 of a review script, as `qa-pass` records it and the runner compares it. */
export const scriptHash = (text) => createHash('sha256').update(String(text)).digest('hex');

/** QA passed this exact script; any later change to it needs a new pass. */
export function qaPass(state, path, text) {
  state.qaScript = { path, sha256: scriptHash(text) };
  return state;
}

/** Record a screenshot that was taken. Captures belong to the open review, so one after the agreement is refused. */
export function recordCapture(state, path) {
  if (state.agreed) throw new Error('the review is closed: captures are taken while the person tests, before the agreement');
  state.captures ??= [];
  if (!state.captures.includes(path)) state.captures.push(path);
  return state;
}

/** The person confirmed that the app under review does not point to production data. */
export function confirmEnv(state) {
  state.envConfirmed = true;
  return state;
}

/**
 * Record a test run of an api review: { exit, by, filter, tests, line, failing }. A run by the agent needs the agent to be
 * driving (autopilot precheck or verify and the data confirmed); a run by the person is theirs and needs nothing.
 */
export function recordRun(state, run) {
  if (state.kind !== 'api') throw new Error('test runs are recorded only in an api review');
  const exit = Number(run.exit);
  if (!Number.isInteger(exit) || exit < 0) throw new Error('say the exit code of the run: ran <exit code> [--by person|agent] [--filter <f>] [--tests <n>] [--line <n>]');
  const by = run.by ?? 'person';
  if (!['person', 'agent'].includes(by)) throw new Error('a run is by "person" or "agent"');
  if (by === 'agent') assertDriving(state);
  if (run.line !== undefined && !state.items.some((i) => i.id === Number(run.line))) throw new Error(`there is no checklist item ${run.line}`);
  const tests = run.tests === undefined ? undefined : Number(run.tests);
  if (tests !== undefined && (!Number.isInteger(tests) || tests < 0)) throw new Error('--tests is the number of tests that ran');
  state.runs ??= [];
  // A pgTAP plan that was not completed is a failed run, whatever the exit code said.
  const incomplete = run.incomplete === true;
  state.runs.push({
    exit: incomplete && exit === 0 ? 1 : exit, by,
    ...(incomplete ? { incomplete: true } : {}),
    ...(run.filter ? { filter: run.filter } : {}),
    ...(tests !== undefined ? { tests } : {}),
    ...(run.line !== undefined ? { line: Number(run.line) } : {}),
    ...(run.failing?.length ? { failing: run.failing } : {}),
    ...(run.covers?.length ? { covers: run.covers } : {}),
  });
  return state;
}

/** The agent started the local Supabase stack for this review, so it is the one to stop it. */
export function markStackStarted(state) {
  if (state.kind !== 'api' || state.stack !== 'supabase') throw new Error('started-stack is for a Supabase review');
  assertDriving(state);
  state.started_stack = true;
  return state;
}

/** The latest run of the agent for a line, or undefined. */
const agentRunOf = (state, id) => [...(state.runs ?? [])].reverse().find((r) => r.by === 'agent' && r.line === id);

/** An api line is proved only by a run of the agent for that line that exited 0 and ran at least one test. */
function assertProvedByRun(state, id) {
  if (state.kind !== 'api') return;
  const run = agentRunOf(state, id);
  if (!run) throw new Error(`line ${id} has no test run of the agent: run its test and record it with "ran <exit code> --by agent --line ${id} --tests <n> --filter <name>"`);
  if (run.exit !== 0) throw new Error(`the last run for line ${id} exited ${run.exit}: it does not prove the line`);
  if (!(run.tests >= 1)) throw new Error(`the last run for line ${id} ran no test (${run.tests ?? 'count not given'}): a filter that matches nothing proves nothing`);
  if (state.stack === 'supabase') assertCoversThen(state, id, run);
}

/**
 * A Supabase line is proved only when the run names the assertions of the pgTAP file that cover its THEN, every name is in
 * the file and none of them failed. The check is mechanical: it cannot tell whether a name really asserts the THEN.
 */
function assertCoversThen(state, id, run) {
  const names = run.covers ?? [];
  if (names.length === 0) throw new Error(`the last run for line ${id} names no covering assertion: record it with "ran <exit code> --by agent --line ${id} --filter <file> --tap <output> --covers \"<assertion name>\""`);
  const failed = names.filter((n) => (run.failing ?? []).includes(n));
  if (failed.length > 0) throw new Error(`the assertion "${failed[0]}" that covers line ${id} failed: it does not prove the line`);
  let text;
  try {
    text = readFileSync(resolve(state.cwd ?? '.', run.filter ?? ''), 'utf8');
  } catch {
    throw new Error(`the pgTAP file of line ${id} (${run.filter ?? 'none recorded'}) cannot be read: the covering assertion cannot be checked`);
  }
  const body = text.replace(/''/g, "'");
  const missing = names.find((n) => !body.includes(n));
  if (missing !== undefined) throw new Error(`the assertion "${missing}" is not in ${run.filter}: name an assertion the file has`);
}

/** The "Test runs" section of the pull request body: which runs were the person's and which the agent's; empty with none. */
export function runsSection(state) {
  const runs = state.runs ?? [];
  if (runs.length === 0) return '';
  const pg = state.stack === 'supabase';
  const what = (r) => (r.tests !== undefined ? `, ${r.tests} ${pg ? 'assertion(s)' : 'test(s)'}` : (pg && r.by === 'person' ? ', no assertions counted' : ''));
  return ['## Test runs', '', ...runs.map((r) => `- by the ${r.by}${r.line ? ` for line ${r.line}` : ''}${r.filter ? `, ${pg ? 'file' : 'filter'} \`${String(r.filter).replace(/`/g, "'")}\`` : ''}: exit ${r.exit}${what(r)}${r.covers?.length ? `, covers ${r.covers.map((n) => `\`${String(n).replace(/`/g, "'")}\``).join(', ')}` : ''}${r.incomplete ? ' (the plan was not completed)' : ''}`), ''].join('\n');
}

/** The agent's own result for a line, apart from the person's confirmation. Modes precheck and verify only. */
export function precheckItem(state, id, result, note = null) {
  assertDriving(state);
  if (!['ok', 'fail'].includes(result)) throw new Error('a pre-check result is ok or fail');
  const item = state.items.find((i) => i.id === id);
  if (!item) throw new Error(`there is no checklist item ${id}`);
  if (result === 'ok') assertProvedByRun(state, id);
  item.precheck = result;
  if (note) item.note = note;
  return state;
}

/** The agent marks a line as verified automatically, saying how. Mode verify only; the line becomes ok but stays labelled. */
export function autoItem(state, id, how) {
  const mode = assertDriving(state);
  if (mode !== 'verify') throw new Error(`a line can be verified automatically only when review.autopilot is "verify" (it is "${mode}")`);
  const why = String(how ?? '').trim();
  if (!why) throw new Error('say how the line was verified: auto <number> <the assertion, finder or log that proved it>');
  const item = state.items.find((i) => i.id === id);
  if (!item) throw new Error(`there is no checklist item ${id}`);
  assertProvedByRun(state, id);
  item.status = 'ok';
  item.precheck = 'ok';
  item.auto = why;
  return state;
}

/** The "Verified automatically" section of the pull request body; empty when no line was. */
export function autoSection(state) {
  const lines = state.items.filter((i) => i.auto);
  if (lines.length === 0) return '';
  return ['## Verified automatically', '', ...lines.map((i) => `- ${i.id}. ${i.title}: ${i.auto}`), ''].join('\n');
}

/**
 * May the pull request be opened? Only when the log audit passed, every checklist line is confirmed
 * working by the person, and the person agrees. Returns { open, reasons }.
 */
export function decidePr(state, owner = null) {
  const reasons = [];
  // `owner` is the result of ownerOf for the change being shipped: a state of another change, kind or review proves nothing about it.
  if (owner && !owner.ok && !owner.unknown) reasons.push(`the state is not the review of this change: ${owner.reason}`);
  if (!state.audit) reasons.push('the log audit has not run');
  else if (state.audit.verdict === 'REVIEW INCONCLUSIVE') reasons.push('the log audit was inconclusive: it had no log of the app to judge, so it proves nothing');
  else if (!['REVIEW PASSED', 'REVIEW PASSED (with waivers)'].includes(state.audit.verdict)) reasons.push('the log audit found problems');
  state.items.forEach((i) => {
    if (i.status === 'pending') reasons.push(`checklist item ${i.id} ("${i.title}") is not confirmed yet`);
    if (i.status === 'fail') reasons.push(`checklist item ${i.id} ("${i.title}") failed${i.note ? `: ${i.note}` : ''}`);
  });
  if (state.items.length === 0) reasons.push('there are no scenarios to verify');
  if (!state.agreed) reasons.push('the person has not agreed to open the pull request');
  return { open: reasons.length === 0, reasons };
}
