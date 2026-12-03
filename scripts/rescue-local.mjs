#!/usr/bin/env node
// Keeps the work of a local build that was cut. Run from inside the worktree of the issue:
//   node scripts/rescue-local.mjs <issue> [--config relevo.yml]
// It assesses the uncommitted work with the rules of stranded work (only Relevo commits on the branch, no `wip: rejected by QA`, nothing
// the safe commit would refuse), commits it as `wip: stopped by limit (#N)` with the `Issue-hash:` trailer and pushes it to the branch of
// the issue without force, as `rescue-work.mjs` does for the cloud. It never deletes anything.
// Prints one line of JSON { state, branch, files, commit, detail }; `state` is `kept`, `nothing`, `unsafe`, `existing`, `not_pushed` or `refused`.
// Always exits 0: the caller reads the state.

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { loadTracker } from './lib/tracker/load.mjs';
import { localDecision } from './lib/local-rescue.mjs';
import { runRescue } from './lib/rescue-run.mjs';
import { assessKept } from './lib/stranded-run.mjs';
import { mainRoot } from './lib/stranded-work.mjs';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const issue = Number(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--config'));
const emit = (result) => {
  console.log(JSON.stringify(result));
  process.exit(0);
};
const failed = (detail) => emit({ state: 'not_pushed', branch: null, files: 0, commit: null, detail });

if (!Number.isInteger(issue) || issue <= 0) failed('give the issue number: rescue-local.mjs <issue>');
const configPath = resolve(opt('config') ?? 'relevo.yml');
if (!existsSync(configPath)) failed(`relevo.yml not found at ${configPath}`);
const loaded = loadConfig(readFileSync(configPath, 'utf8'));
if (!loaded.ok) failed('relevo.yml does not validate');
const git = (a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
try {
  // A files project keeps its issues in the main checkout, not in the worktree: the tracker is read from there.
  const here = process.cwd();
  process.chdir(mainRoot(git));
  let text;
  try {
    text = loadTracker({ configPath }).tracker.issueGet(issue, 'title,body');
  } finally {
    process.chdir(here);
  }
  const current = git(['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  const { decision, planner } = localDecision({ issue, title: text.title, body: text.body ?? '', config: loaded.config, current });
  const worktree = resolve(git(['rev-parse', '--show-toplevel']).trim());
  const assessed = assessKept({ issue, config: loaded.config, found: { worktree, root: mainRoot(git) }, decision: planner, configPath });
  if (assessed.state === 'refuse') emit({ state: 'refused', branch: decision.branch, files: 0, commit: null, detail: assessed.message });
  emit(runRescue({ decision, configPath }));
} catch (error) {
  failed(`the rescue failed: ${String(error?.message ?? error).split('\n')[0].slice(0, 200)}`);
}
