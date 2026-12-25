#!/usr/bin/env node
// Adopts the stranded work of a kept worktree: after a first checkpoint was refused, the work of the developer exists only as uncommitted
// files. `go --resume` calls this right after it claimed the issue (the planner already assessed the work and refused what cannot be
// adopted). Usage, from inside the kept worktree of the issue:
//   node scripts/adopt-stranded.mjs --decision <base64> [--config relevo.yml]
// It commits the work through the safe commit (`commit-change.mjs` applies the same scans as every commit) as one checkpoint,
// `wip: checkpoint 1/1 (#N)`, with the hash of the current issue text and the tasks that `tasks.md` shows as checked and no earlier commit
// names, and pushes the branch without force. Such a commit is one that `resume-check.mjs` accepts as a tip. The work is never deleted.
// Prints one line of JSON { state, branch, files, commit, detail }.
//   exit 0: adopted (`kept`, or `committed` in a files project, which has no remote), or there was nothing to adopt
//   exit 1: refused or not pushed: the detail says why and the worktree stays as it is
//   exit 2: bad arguments, or the current folder is not the kept worktree of the issue

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { localRefs } from './lib/base-ref.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { limitTasks, readDecision } from './lib/rescue-work.mjs';
import { runRescue } from './lib/rescue-run.mjs';
import { mainRoot, rootOfWorktree } from './lib/stranded-work.mjs';
import { checkpointSubject } from './lib/wip-commit.mjs';
import { isWorktreeOf } from './lib/worktree-guard.mjs';
import { worktreePath } from './lib/worktree-path.mjs';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const fail = (message) => {
  console.error(message);
  process.exit(2);
};

const decision = readDecision(arg('decision'));
if (!decision) fail('usage: adopt-stranded.mjs --decision <base64>');

const git = (args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
const gitIn = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
try {
  const here = resolve(git(['rev-parse', '--show-toplevel']).trim());
  // A linked worktree named as the one of the issue, whichever folder of the repository it was made from. A copy of one shares
  // its head and index with it, so it is not committed through.
  if (!rootOfWorktree(here, decision.issue) || !isWorktreeOf({ git: gitIn, worktree: here, repoRoot: here })) fail(`the current folder is not the kept worktree of #${decision.issue} (${worktreePath(mainRoot(git), decision.issue)}): the work is not adopted`);
} catch (error) {
  fail(`the worktree could not be read: ${String(error?.message ?? error).split('\n')[0].slice(0, 160)}`);
}

const configPath = arg('config') ?? 'relevo.yml';
const local = existsSync(resolve(configPath)) && (() => { const l = loadConfig(readFileSync(resolve(configPath), 'utf8')); return l.ok && localRefs(l.config); })();
let result;
try {
  const tasks = limitTasks({ git, decision, local });
  result = runRescue({ decision, configPath, subject: checkpointSubject(decision.issue, 1, 1), tasks });
} catch (error) {
  result = { state: 'not_pushed', branch: decision.branch, files: 0, commit: null, detail: `the adoption failed: ${String(error.message).slice(0, 200)}` };
}
// A files project keeps its commits here: a commit with no remote is the adoption done.
const done = result.state === 'kept' || result.state === 'nothing' || (local && result.state === 'not_pushed' && result.commit !== null);
console.log(JSON.stringify(done && result.state === 'not_pushed' ? { ...result, state: 'committed' } : result));
process.exit(done ? 0 : 1);
