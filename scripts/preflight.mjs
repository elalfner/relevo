#!/usr/bin/env node
// The checks to make before building or fixing anything. Usage:
//   node scripts/preflight.mjs [--checks config,openspec,openspec-root,clean-tree,gh] [--config relevo.yml]
// Default checks: config, openspec, openspec-root, clean-tree. `gh` (signed in to GitHub) is asked for by the
// commands that need it. Prints one block per failure with its fix.
//   exit 0: all passed   exit 1: something failed   exit 2: unknown check

import { progressDir } from './lib/worktree-path.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { DEFAULT_CHECKS, formatPreflight, runPreflight } from './lib/preflight.mjs';
import { readFileSync, runList } from './lib/guarded-fs.mjs';
import { restrictedListFromText } from './lib/restricted-paths.mjs';
import { recordPhaseDuration } from './lib/run-budget.mjs';
import { changedSince, loadBaseline } from './lib/tree-baseline.mjs';

const started = Date.now();
const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const checks = arg('checks') ? arg('checks').split(',').map((c) => c.trim()).filter(Boolean) : DEFAULT_CHECKS;
const run = (command, args) => {
  // Every untracked file is a line of its own: the default of 1 MiB would read a large folder as a git that failed.
  const r = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status: r.error ? 127 : r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
};

// The files that the preparation (the install step, `worktree.setup`) left changed before the agent started, as the cloud job or a
// local build recorded them (tree-baseline.mjs): they do not count as uncommitted work. Without a record every change counts.
const baseline = loadBaseline(progressDir());
const git = (args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
// All of the record is compared at once, the first time one of its files is met.
let changed = null;
const readConfig = () => readFileSync(resolve(arg('config') ?? 'relevo.yml'), 'utf8');
// The list that the record was made with, so that a file that `restricted_paths_allow` names is compared and not counted unread.
const restricted = () => {
  let text = '';
  try {
    text = readConfig();
  } catch {
    // the base list, and that of the run
  }
  return runList(restrictedListFromText(text));
};
const installed = (path) => {
  if (!Object.hasOwn(baseline, path)) return false;
  changed ??= new Set(changedSince(Object.keys(baseline), baseline, git, restricted()));
  return !changed.has(path);
};

try {
  const result = runPreflight({ checks, readConfig, run, installed });
  // Kept in the progress folder when there is one. It fails open: the output and the exit code never depend on it.
  recordPhaseDuration(progressDir(), { phase: 'preflight', durationMs: Date.now() - started });
  const text = formatPreflight(result);
  if (result.ok) console.log(text);
  else console.error(text);
  process.exit(result.ok ? 0 : 1);
} catch (err) {
  console.error(err.message);
  process.exit(2);
}
