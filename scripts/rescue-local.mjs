#!/usr/bin/env node
// Keeps the work of a local build that was cut. Run from inside the worktree of the issue:
//   node scripts/rescue-local.mjs <issue> [--config relevo.yml]
// It assesses the uncommitted work with the rules of stranded work (only Relevo commits on the branch, no `wip: rejected by QA`, nothing
// the safe commit would refuse), commits it as `wip: stopped by limit (#N)` with the `Issue-hash:` trailer and pushes it to the branch of
// the issue without force, as `rescue-work.mjs` does for the cloud. It never deletes anything.
// Prints one line of JSON { state, branch, files, commit, detail }; `state` is `kept`, `nothing`, `unsafe`, `existing`, `not_pushed` or `refused`.
// Always exits 0: the caller reads the state.

import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { recordProblem } from './lib/run-list.mjs';
import { progressDir } from './lib/worktree-path.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { loadTracker } from './lib/tracker/load.mjs';
import { localDecision } from './lib/local-rescue.mjs';
import { runRescue } from './lib/rescue-run.mjs';
import { assessKept } from './lib/stranded-run.mjs';
import { mainRoot, rootOfWorktree } from './lib/stranded-work.mjs';
import { isWorktreeOf } from './lib/worktree-guard.mjs';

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
const damaged = recordProblem(progressDir());
if (damaged) failed(damaged);
const configPath = resolve(opt('config') ?? 'relevo.yml');
if (!existsSync(configPath)) failed(`relevo.yml not found at ${configPath}`);
const loaded = loadConfig(readFileSync(configPath, 'utf8'));
if (!loaded.ok) failed('relevo.yml does not validate');
const git = (a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
try {
  const worktree = resolve(git(['rev-parse', '--show-toplevel']).trim());
  // A kept folder that lost its link to the repository is answered for by the repository around it, which is never committed to:
  // the folder named after the issue that this runs in has to be the one git reads, and that one a worktree added to a repository.
  let named = process.cwd();
  while (!rootOfWorktree(named, issue) && dirname(named) !== named) named = dirname(named);
  const same = !rootOfWorktree(named, issue) || realpathSync(named) === realpathSync(worktree);
  if (!same || !isWorktreeOf({ git: (a, cwd) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), worktree, repoRoot: worktree })) {
    failed(`${process.cwd()} is not the worktree of #${issue}: nothing was committed`);
  }
  // The folder the worktree was made from, where `go-local` read the issue: a linked worktree, a submodule or a repository with its
  // git folder elsewhere is not the parent of the common git folder.
  const root = rootOfWorktree(worktree, issue) ?? mainRoot(git);
  // A files project keeps its issues there or in the main checkout, not in the worktree: the tracker is read from there.
  const here = process.cwd();
  const readFrom = (folder) => {
    process.chdir(folder);
    try {
      return loadTracker({ configPath }).tracker.issueGet(issue, 'title,body');
    } finally {
      process.chdir(here);
    }
  };
  let text;
  try {
    text = readFrom(root);
  } catch {
    text = readFrom(mainRoot(git));
  }
  const current = git(['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  const { decision, planner } = localDecision({ issue, title: text.title, body: text.body ?? '', config: loaded.config, current });
  const assessed = assessKept({ issue, config: loaded.config, found: { worktree, root }, decision: planner, configPath });
  if (assessed.state === 'refuse') emit({ state: 'refused', branch: decision.branch, files: 0, commit: null, detail: assessed.message });
  emit(runRescue({ decision, configPath }));
} catch (error) {
  failed(`the rescue failed: ${String(error?.message ?? error).split('\n')[0].slice(0, 200)}`);
}
