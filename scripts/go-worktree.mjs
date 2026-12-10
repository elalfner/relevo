#!/usr/bin/env node
// The worktree of an interactive `go` in Claude Code. Usage:
//   node scripts/go-worktree.mjs create <issue> [--resume] [--config relevo.yml]   prints {"worktree","base","state"} as JSON (`reused: true` too, with --resume, for a kept worktree with stranded work)
//   node scripts/go-worktree.mjs remove <issue>
//   exit 0: done   1: git failed   2: bad usage   3: the worktree of the issue already exists   4: already in a linked worktree
//   exit 5: the dependencies of the platform could not be installed (the worktree was removed; the message says why)
//   exit 6: the setup command of the project (`worktree.setup`) failed (the worktree was removed; the message shows its output)
// The skill reads exit 3 and 5 as "stop" and exit 4 as "build where you are".
// A new worktree gets the dependencies of the platform of the issue before anything else runs in it (lib/install-deps.mjs).

import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './lib/config.mjs';
import { createWorktree, EXIT, removeWorktree } from './lib/go-worktree.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { prepareDependencies } from './lib/install-deps.mjs';
import { setupWorktree } from './lib/worktree-setup.mjs';
import { loadTracker } from './lib/tracker/load.mjs';
import { recordTreeBaseline } from './lib/tree-baseline.mjs';
import { resetStateDir } from './lib/worktree-path.mjs';
import { writeBuildStart } from './lib/build-state.mjs';
import { findStranded } from './lib/stranded-run.mjs';

const args = process.argv.slice(2);
const [command, issue] = args;
const configAt = args.indexOf('--config');
const fail = (message, code = EXIT.usage) => {
  console.error(message);
  process.exit(code);
};

const runner = {
  capture: (cmd, cmdArgs, options) => execFileSync(cmd, cmdArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: options.cwd }),
};

const setupRunner = {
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
  result = createWorktree({ issue, config: loaded.config, runner, exists: existsSync,
    reuse: ({ worktree }) => args.includes('--resume') && findStranded({ issue: Number(issue), configPath })?.worktree === worktree,
    dependencies: ({ worktree }) => prepareDependencies({
      issue, worktree, config: loaded.config, pluginRoot, read,
      issueBody: (n) => loadTracker({ configPath }).tracker.issueGet(n, 'body').body ?? '',
      kind: (path) => { try { return lstatSync(path).isSymbolicLink() ? 'link' : 'present'; } catch { return 'missing'; } },
      readFile: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null),
      capture: (cmd, cmdArgs, options) => execFileSync(cmd, cmdArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: options.cwd, maxBuffer: 64 * 1024 * 1024 }), unlink: unlinkSync,
    }),
    setup: ({ worktree, mainPath }) => setupWorktree({ config: loaded.config, worktree, mainPath, runner: setupRunner, exists: existsSync }),
    baseline: recordTreeBaseline,
    // The state folder of an interactive build starts here, with its issue and its start, as a local build's does.
    prepareState: (dir) => resetStateDir(dir) && writeBuildStart(dir, { issue }) });
  if (result.status === EXIT.ok) console.log(JSON.stringify({ worktree: result.worktree, base: result.base, state: result.state, ...(result.reused ? { reused: true } : {}) }));
} else if (command === 'remove') {
  result = removeWorktree({ issue, runner, exists: existsSync });
} else {
  fail('usage: go-worktree.mjs create|remove <issue>');
}
result.messages.forEach((m) => console.error(m));
process.exit(result.status);
