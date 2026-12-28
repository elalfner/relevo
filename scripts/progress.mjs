#!/usr/bin/env node
// The progress of a cloud build, for the comment on the issue. Implements the progress requirements of the go specification.
//   node scripts/progress.mjs phase <planning|specification|development|qa|delivery> [--attempt n] [--of m]
//       announces the phase that `go` enters; used by the go skill
//   node scripts/progress.mjs change <change id>
//       records the id of the change in the state of the build (an interactive build says it when it plans; the lines of a local
//       build and `go-local.mjs status` count its tasks with it)
//   node scripts/progress.mjs lens <spec|security|code|interface|bugs> [--attempt n] [--end]
//       records that a QA lens starts now (or, with --end, that its report arrived), for the seconds of each lens in the usage
//       record; lenses run together, so each has its own start and end. It does not change the phase
//   node scripts/progress.mjs class <built|inputs|policy|qa-non-fixable|qa-fixable-after-retries|conflict|other>
//       records how the run ended, for the usage record; used by the go skill
//   node scripts/progress.mjs watch --issue n --decision <base64> --max-minutes n [--repo owner/name] [--config relevo.yml] [--job-start <epoch seconds>]
//       the loop of the workflow: every 30 seconds it edits the one progress comment; ends by itself
//   node scripts/progress.mjs stop [--wait seconds]
//       asks the loop to end and waits for it
//   node scripts/progress.mjs waiting --issue n [--repo owner/name] [--config relevo.yml]
//       the decision job, after it claims the issue: one comment says that the build waits for a runner
//   node scripts/progress.mjs started --issue n [--repo owner/name] [--config relevo.yml]
//       the first step of the build job: drops the waiting marker of that comment with one edit, and keeps the comment
//   node scripts/progress.mjs close --issue n [--outcome result|none] [--run-url url] [--repo owner/name] [--config relevo.yml]
//       replaces the progress comment by one line
// Everything is kept under $RELEVO_PROGRESS_DIR, outside the working tree (the agent needs it clean). Without that
// variable every command does nothing, which is also what a local run gets.
// It never fails: exit 0 always, so a step that reports progress cannot fail a run. Errors go to stderr.

import { progressDir } from './lib/worktree-path.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { realGh } from './lib/github.mjs';
import { resolveLabelNames } from './lib/labels.mjs';
import {
  INTERVAL_MS, PHASES, closeProgress, markStarted, markWaiting, minutesSince, progressClient, readAnnouncement, readTreeFacts, renderClosed, watch,
} from './lib/progress.mjs';
import { neverFails, readFileSync } from './lib/guarded-fs.mjs';
import { groupInProgress, readGroups } from './lib/group-progress.mjs';
import { writeChangeId } from './lib/build-state.mjs';
import { LENSES, OUTCOME_CLASSES, recordLens, recordPhase, writeClass } from './lib/phase-log.mjs';
import { buildTimeoutMinutes, jobDeadline, writeRunLimits } from './lib/time-limit.mjs';

neverFails();

const args = process.argv.slice(3);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const fail = (message) => process.stderr.write(`progress: ${message}\n`);

const dir = progressDir();
const statePath = dir ? join(dir, 'state.json') : null;

function writeFileAtomic(path, text) {
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, path);
}

function readState() {
  try {
    return statePath && existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {};
  } catch {
    return {};
  }
}

function language() {
  const path = resolve(arg('config') ?? 'relevo.yml');
  if (!existsSync(path)) return { language: 'en', config: null };
  const loaded = loadConfig(readFileSync(path, 'utf8'));
  return loaded.ok ? { language: loaded.config.language, config: loaded.config } : { language: 'en', config: null };
}

// The limit of the run and the moment its job leaves it, for the hard stop. The timeout is read from the installed
// workflow, so there is no second copy of it; what cannot be read is left out.
function keepRunLimits(dir, b64, jobStart) {
  let minutes = null;
  try {
    minutes = JSON.parse(Buffer.from(String(b64 ?? ''), 'base64').toString('utf8'))?.run_max_minutes ?? null;
  } catch {
    minutes = null;
  }
  let timeout = null;
  try {
    timeout = buildTimeoutMinutes(readFileSync('.github/workflows/relevo-go.yml', 'utf8'));
  } catch {
    timeout = null;
  }
  const start = /^\d{1,12}$/.test(String(jobStart ?? '')) ? Number(jobStart) * 1000 : null;
  writeRunLimits(dir, { run_max_minutes: minutes, job_deadline: jobDeadline(start, timeout) });
}

// The decision of the workflow is data: only the change id, the base branch and the branch of the issue are read, and only when they look like names.
function decisionOf(b64) {
  try {
    const d = JSON.parse(Buffer.from(String(b64 ?? ''), 'base64').toString('utf8'));
    const name = (v) => (typeof v === 'string' && /^[A-Za-z0-9._/-]+$/.test(v) ? v : null);
    return { changeId: name(d.change_id), base: name(d.base), branch: name(d.branch) };
  } catch {
    return { changeId: null, base: null, branch: null };
  }
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function main(command) {
  // The comment of the wait is written by the decision job and the first step of the build job, before any progress folder exists.
  if (command === 'waiting' || command === 'started') {
    const repo = arg('repo') ?? process.env.GITHUB_REPOSITORY;
    const issue = arg('issue');
    if (!repo || !issue) return fail('give --issue and --repo (or GITHUB_REPOSITORY)');
    const client = progressClient({ gh: realGh, repo, issue });
    const { language: lang } = language();
    (command === 'waiting' ? markWaiting : markStarted)({ client, language: lang });
    return;
  }
  if (!dir) return;
  mkdirSync(dir, { recursive: true });

  if (command === 'phase') {
    const phase = args[0];
    if (!PHASES.includes(phase)) return fail(`unknown phase "${phase}"`);
    const whole = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : undefined);
    writeFileAtomic(join(dir, 'phase.json'), JSON.stringify({ phase, attempt: whole(arg('attempt')), of: whole(arg('of')) }));
    // The moment each phase begins, for the seconds of the usage record.
    recordPhase(dir, { phase, attempt: whole(arg('attempt')), of: whole(arg('of')) });
    return;
  }

  if (command === 'change') {
    if (!/^[A-Za-z0-9._-]+$/.test(String(args[0] ?? ''))) return fail(`not a change id "${args[0]}"`);
    writeChangeId(dir, args[0]);
    return;
  }

  if (command === 'lens') {
    if (!LENSES.includes(args[0])) return fail(`unknown lens "${args[0]}"`);
    const attempt = Number(arg('attempt'));
    recordLens(dir, { lens: args[0], attempt: Number.isInteger(attempt) && attempt > 0 ? attempt : null, end: args.includes('--end') });
    return;
  }

  if (command === 'class') {
    if (!OUTCOME_CLASSES.includes(args[0])) return fail(`unknown class "${args[0]}"`);
    writeClass(dir, args[0]);
    return;
  }

  if (command === 'stop') {
    writeFileSync(join(dir, 'stop'), '');
    const pidFile = join(dir, 'watch.pid');
    if (!existsSync(pidFile)) return;
    const pid = Number(readFileSync(pidFile, 'utf8'));
    const until = Date.now() + Number(arg('wait') ?? 20) * 1000;
    const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
    while (alive() && Date.now() < until) await sleep(200);
    return;
  }

  const repo = arg('repo') ?? process.env.GITHUB_REPOSITORY;
  const issue = arg('issue');
  if (!repo || !issue) return fail('give --issue and --repo (or GITHUB_REPOSITORY)');
  const client = progressClient({ gh: realGh, repo, issue });
  const { language: lang, config } = language();

  if (command === 'watch') {
    const { changeId, base, branch } = decisionOf(arg('decision'));
    // A new watch is a new run: what an earlier run left in a folder that persists (its comment, its start, its stop file) is dropped.
    // The announcement is kept: the workflow clears the folder before the agent starts, and the agent announces after this.
    const state = {};
    rmSync(join(dir, 'stop'), { force: true });
    writeFileAtomic(statePath, JSON.stringify(state));
    writeFileSync(join(dir, 'watch.pid'), String(process.pid));
    keepRunLimits(dir, arg('decision'), arg('job-start'));
    const building = resolveLabelNames(config?.labels ?? {}).building;
    const why = await watch({
      client, state, language: lang, maxMs: Number(arg('max-minutes') ?? 65) * 60 * 1000,
      intervalMs: arg('interval') ? Number(arg('interval')) * 1000 : INTERVAL_MS,
      readFacts: () => readTreeFacts({ cwd: process.cwd(), changeId, base, branch, git: (a) => execFileSync('git', a, { encoding: 'utf8' }) }),
      readAnnounced: () => readAnnouncement(dir),
      readGroup: () => groupInProgress(readGroups(dir)),
      stopRequested: () => existsSync(join(dir, 'stop')),
      stillBuilding: () => JSON.parse(realGh(['api', `repos/${repo}/issues/${issue}`])).labels
        .some((l) => (typeof l === 'string' ? l : l.name) === building),
      sleep, save: (s) => writeFileAtomic(statePath, JSON.stringify(s)), log: fail,
    });
    process.stderr.write(`progress: the check ended (${why})\n`);
    return;
  }

  if (command === 'close') {
    const state = readState();
    const text = renderClosed({
      minutes: state.startedAt != null ? minutesSince(state.startedAt, Date.now()) : null,
      runUrl: arg('run-url') || null, outcome: arg('outcome') === 'none' ? 'none' : 'result', language: lang,
    });
    const result = closeProgress({ client, state, text });
    if (result === 'done') writeFileAtomic(statePath, JSON.stringify(state));
    return;
  }

  fail(`unknown command "${command}"`);
}

try {
  await main(process.argv[2]);
} catch (err) {
  fail(String(err?.message ?? err).split('\n')[0]);
}
process.exit(0);
