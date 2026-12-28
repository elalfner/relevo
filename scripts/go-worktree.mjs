#!/usr/bin/env node
// The worktree of an interactive `go` in Claude Code. Usage:
//   node scripts/go-worktree.mjs create <issue> [--config relevo.yml]   prints {"worktree","base","state","run"} as JSON (`reused: true` for a kept one)
//   node scripts/go-worktree.mjs remove <issue>
//   node scripts/go-worktree.mjs abandon <issue> --run <run>   the session could not enter it: ends that run, removes nothing
//   exit 0: done   1: git failed   2: bad usage, or there is no such issue   3: the worktree of the issue already exists, or is left as it is   4: already in a linked worktree
//   5: the dependencies could not be installed   6: `worktree.setup` failed (both remove a new worktree and say why)
// The skill reads exit 3 and 5 as "stop" and exit 4 as "build where you are".
// An ended run's worktree may be entered again (createWorktree): at the base, or as is with `stranded: true`.
// A new worktree gets its platform's dependencies first (lib/install-deps.mjs).
// `remove` keeps a worktree that holds work, a commit on no branch, that `review` or `fix` made or that a run entered again
// (lib/worktree-guard.mjs): exit 3, with the reason.

import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './lib/config.mjs';
import { abandonWorktree, createWorktree, EXIT, removeWorktree } from './lib/go-worktree.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { prepareDependencies } from './lib/install-deps.mjs';
import { setupWorktree } from './lib/worktree-setup.mjs';
import { loadTracker } from './lib/tracker/load.mjs';
import { recordTreeBaseline } from './lib/tree-baseline.mjs';
import { resetStateDir } from './lib/worktree-path.mjs';
import { restrictedListFromText } from './lib/restricted-paths.mjs';
import { saveRunList } from './lib/run-list.mjs';
import { claimEndedRun, reopenRun, runId, writeBuildEnd, writeBuildStart } from './lib/build-state.mjs';
import { findStranded } from './lib/stranded-run.mjs';
import { keptRecovery } from './lib/recovery-facts.mjs';

const args = process.argv.slice(2);
const [command, issue] = args;
const configAt = args.indexOf('--config');
const runAt = args.indexOf('--run');
const fail = (message, code = EXIT.usage) => {
  console.error(message);
  process.exit(code);
};

const runner = {
  capture: (cmd, cmdArgs, options) => execFileSync(cmd, cmdArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: options.cwd, maxBuffer: 64 * 1024 * 1024 }),
};

let result;
if (command === 'create') {
  const configPath = resolve(configAt === -1 ? 'relevo.yml' : args[configAt + 1]);
  if (!existsSync(configPath)) fail(`relevo.yml not found at ${configPath}. Run /relevo:init to create it.`);
  const loaded = loadConfig(readFileSync(configPath, 'utf8'));
  if (!loaded.ok) fail(loaded.errors.map((e) => `error: ${e.message}`).join('\n'));
  const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const read = (p) => {
    const file = p.startsWith('/') ? p : resolve(dirname(configPath), p);
    return existsSync(file) ? readFileSync(file, 'utf8') : null;
  };
  // Only the session that is answered with it can abandon this run.
  const run = randomUUID();
  result = createWorktree({ issue, config: loaded.config, runner, exists: existsSync,
    claim: ({ state }) => claimEndedRun(state, { issue, run }),
    labelsOf: () => loadTracker({ configPath }).tracker.issueGet(issue, 'labels').labels,
    stranded: ({ worktree }) => findStranded({ issue: Number(issue), configPath, worktree }) !== null,
    recovery: ({ worktree }) => keptRecovery({ issue, config: loaded.config, configPath, worktree }),
    reopen: reopenRun,
    release: (state) => writeBuildEnd(state, { status: 1 }),
    dependencies: ({ worktree, since, reinstall }) => prepareDependencies({
      issue, worktree, since, reinstall, config: loaded.config, pluginRoot, read,
      issueBody: (n) => loadTracker({ configPath }).tracker.issueGet(n, 'body').body ?? '',
      kind: (path) => { try { return lstatSync(path).isSymbolicLink() ? 'link' : 'present'; } catch { return 'missing'; } },
      readFile: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null),
      capture: (cmd, cmdArgs, options) => execFileSync(cmd, cmdArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: options.cwd, maxBuffer: 64 * 1024 * 1024 }), unlink: unlinkSync,
    }),
    setup: ({ worktree, mainPath }) => setupWorktree({ config: loaded.config, worktree, mainPath, runner, exists: existsSync }),
    baseline: recordTreeBaseline,
    // The state folder of an interactive build starts here, with its issue and its start, as a local build's does.
    prepareState: (dir) => resetStateDir(dir) && writeBuildStart(dir, { issue, run }),
    restrict: saveRunList });
  if (result.status === EXIT.ok) console.log(JSON.stringify({ worktree: result.worktree, base: result.base, state: result.state, run, reused: result.reused, stranded: result.stranded }));
} else if (command === 'remove') {
  const own = resolve(configAt === -1 ? 'relevo.yml' : args[configAt + 1]);
  result = removeWorktree({ issue, runner, exists: existsSync, restricted: restrictedListFromText(existsSync(own) ? readFileSync(own, 'utf8') : '') });
} else if (command === 'abandon') {
  result = abandonWorktree({ issue, run: runAt === -1 ? null : args[runAt + 1], runner, exists: existsSync, holderOf: runId, release: (state) => writeBuildEnd(state, { status: 1 }) });
} else {
  fail('usage: go-worktree.mjs create|remove <issue>, or abandon <issue> --run <run>');
}
result.messages.forEach((m) => console.error(m));
process.exit(result.status);
