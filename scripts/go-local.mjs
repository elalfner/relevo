#!/usr/bin/env node
// Builds an issue on this machine, with your Claude or Antigravity session, as the cloud would. Usage:
//   node scripts/go-local.mjs <issue> [--config relevo.yml] [--agent claude|antigravity] [--dry-run] [--retry|--resume] [--route pipeline|direct]
//   node scripts/go-local.mjs status <issue> [--config relevo.yml]
// --agent overrides agent.build (default inside an Antigravity runtime: antigravity).
// --route builds with that route for this run, whatever the line `Route:` of the issue says; the issue does not change.
// --retry builds a `build-failed` issue again without `ready` (no cloud). `/relevo:go <n> --retry` confirms any deletion.
// --resume continues a `build-failed` or abandoned local build from its branch: it saves the uncommitted work of the kept worktree
//          (rescue-local.mjs), never removes it, and builds the pending tasks.
// It runs `claude -p "/relevo:go <issue>"` or `agent-guard.mjs run` in a separate git worktree (so your uncommitted changes do not matter),
// with the limits of relevo.yml and the closed tool lists of the workflow. A new worktree is removed when
// the run ends cleanly; otherwise, or when it was entered again, it is kept. While it runs it prints a line when the phase, the group, the tasks or an
// agent change, and at the end what it used; `status` prints the progress, kept beside the worktrees (read-only).
//   exit 0: done   exit 2: bad usage or something missing   other: the exit status of the run

import { execFileSync, spawn } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agySettings } from './lib/agent-guard.mjs';
import { loadConfig } from './lib/config.mjs';
import { realState } from './lib/build-state.mjs';
import { runLocal } from './lib/go-local.mjs';
import { routeFlagProblem } from './lib/issue-route.mjs';
import { prepareDependencies } from './lib/install-deps.mjs';
import { setupWorktree } from './lib/worktree-setup.mjs';
import { recordTreeBaseline } from './lib/tree-baseline.mjs';
import { loadTracker } from './lib/tracker/load.mjs';
import { localStatus } from './lib/local-status.mjs';
import { agyReadDenials, findRestrictedFiles, restrictedList } from './lib/restricted-paths.mjs';
import { resolveProfile } from './lib/stack-profile.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { findStranded } from './lib/stranded-run.mjs';
import { keptRecovery } from './lib/recovery-facts.mjs';
const RESCUE_LOCAL = fileURLToPath(new URL('./rescue-local.mjs', import.meta.url));

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const statusMode = args[0] === 'status';
const issue = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--config' && args[i - 1] !== '--agent' && args[i - 1] !== '--route' && !(statusMode && i === 0));
const fail = (message, code = 2) => {
  console.error(message);
  process.exit(code);
};
// Checked before anything is read: a run never starts with a route it cannot follow.
const route = flag('route') ? opt('route') : null;
if (flag('route') && routeFlagProblem(route)) fail(routeFlagProblem(route));

const configPath = resolve(opt('config') ?? 'relevo.yml');
if (!existsSync(configPath)) fail(`relevo.yml not found at ${configPath}. Run /relevo:init to create it.`);
const loaded = loadConfig(readFileSync(configPath, 'utf8'));
if (!loaded.ok) fail(loaded.errors.map((e) => `error: ${e.message}`).join('\n'));

const capture = (cmd, cmdArgs, options) => execFileSync(cmd, cmdArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: options.cwd, maxBuffer: 64 * 1024 * 1024 });

if (statusMode) {
  const result = localStatus({ issue, config: loaded.config, capture, state: realState, exists: existsSync });
  result.lines.forEach((l) => console.log(l));
  process.exit(result.status);
}

const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const prepareSettings = ({ out, worktree, config, env }) => {
  const list = restrictedList(config);
  const read = (p) => {
    const file = p.startsWith('/') ? p : resolve(worktree, p);
    return existsSync(file) ? readFileSync(file, 'utf8') : null;
  };
  const profiles = Object.values(config.platforms ?? {})
    .map((platform) => resolveProfile({ platform, pluginRoot, read }))
    .filter((r) => r.ok)
    .map((r) => r.profile);
  const restricted = agyReadDenials(findRestrictedFiles(worktree, list), list, worktree);
  const includeProvider = Boolean(env?.GEMINI_API_KEY);
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(resolve(out), `${JSON.stringify(agySettings({ profiles, restricted, includeProvider }), null, 2)}\n`);
};

const runner = {
  capture,
  // Does not block, so progress prints. The answer is captured; errors go to the terminal.
  run: (cmd, cmdArgs, options) => new Promise((done, reject) => {
    const child = spawn(cmd, cmdArgs, { stdio: ['ignore', 'pipe', 'inherit'], cwd: options.cwd, env: { ...process.env, ...options.env } });
    let stdout = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.on('error', reject);
    child.on('close', (status) => done({ status: status ?? 1, stdout }));
  }),
};
let printed = 0;
const result = await runLocal({
  issue,
  config: loaded.config,
  runner,
  dryRun: flag('dry-run'),
  retry: flag('retry'),
  resume: flag('resume'),
  route,
  agent: opt('agent') ?? null,
  env: process.env,
  prepareSettings,
  dependencies: ({ issue: n, worktree, since, reinstall }) => prepareDependencies({
    issue: n, worktree, since, reinstall, config: loaded.config, pluginRoot,
    read: (p) => {
      const file = p.startsWith('/') ? p : resolve(dirname(configPath), p);
      return existsSync(file) ? readFileSync(file, 'utf8') : null;
    },
    issueBody: (id) => loadTracker({ configPath }).tracker.issueGet(id, 'body').body ?? '',
    kind: (path) => { try { return lstatSync(path).isSymbolicLink() ? 'link' : 'present'; } catch { return 'missing'; } },
    readFile: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null),
    capture: (cmd, cmdArgs, options) => execFileSync(cmd, cmdArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: options.cwd, maxBuffer: 64 * 1024 * 1024 }),
    unlink: unlinkSync,
  }),
  setup: ({ worktree, mainPath }) => setupWorktree({ config: loaded.config, worktree, mainPath, runner: { capture }, exists: existsSync }),
  baseline: recordTreeBaseline,
  removeSettings: (p) => rmSync(p, { force: true }),
  exists: existsSync,
  stranded: ({ worktree }) => findStranded({ issue: Number(issue), configPath, worktree }),
  recovery: ({ abandoned, posting, worktree }) => keptRecovery({ issue, config: loaded.config, configPath, abandoned, posting, worktree }),
  // Keeps the work of a worktree (rescue-local.mjs runs inside it); labels go through the project's tracker.
  rescue: ({ issue: n, worktree }) => {
    try {
      return JSON.parse(execFileSync('node', [RESCUE_LOCAL, String(n), '--config', configPath], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: worktree, maxBuffer: 64 * 1024 * 1024 }));
    } catch (err) {
      return { state: 'not_pushed', detail: `the rescue failed: ${String(err?.message ?? err).split('\n')[0].slice(0, 200)}` };
    }
  },
  stateTracker: (() => { try { return loadTracker({ configPath }).tracker; } catch { return null; } })(),
  // The Build report goes through the tracker of the project; a files project has none to publish on.
  tracker: loaded.config.tracker === 'github' ? (() => { try { return loadTracker({ configPath }).tracker; } catch { return null; } })() : null,
  state: realState,
  print: (m) => { printed += 1; console.log(m); },
});
// All was printed as it came, except what a bad start returns.
result.messages.slice(printed).forEach((m) => console.log(m));
process.exit(result.status);
