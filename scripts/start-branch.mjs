#!/usr/bin/env node
// Step 2 of `go`: switches to the branch of the issue, discarding no commit of one already here.
// Usage: node scripts/start-branch.mjs <base> <branch>   exit 0: on it   1: stopped, the message says why   2: bad arguments

import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { baseRef, branchRef, readLocal } from './lib/base-ref.mjs';
import { quote } from './lib/resume-check.mjs';
import { issueBranches, worktreeHolding } from './lib/retry-branch.mjs';

const [base, branch] = process.argv.slice(2);
const issue = /^feature\/(\d+)-[A-Za-z0-9._-]+$/.exec(branch ?? '')?.[1];
if (!issue || !/^(?!-)[A-Za-z0-9._/-]+$/.test(base ?? '')) {
  console.error('usage: start-branch.mjs <base> feature/<issue>-<name>');
  process.exit(2);
}
const git = (args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const succeeds = (...args) => {
  try {
    git(args);
    return true;
  } catch {
    return false;
  }
};
const local = readLocal();
const config = { tracker: local ? 'files' : 'github' };
const from = baseRef(config, base);
const theirs = branchRef(config, branch);

const stop = (why) => {
  throw new Error(why);
};

function start() {
  // A switch would leave commits that only a detached HEAD holds.
  if (!succeeds('symbolic-ref', '-q', 'HEAD') && git(['for-each-ref', '--count=1', '--contains', 'HEAD', 'refs/heads', 'refs/remotes']).trim() === '') {
    stop('this folder is on no branch and has commits that no branch holds: give them a branch first');
  }
  const here = issueBranches({ issue, local: true, git }).includes(branch);
  // An unreadable remote throws: it is not a remote without the branch.
  const remote = !local && issueBranches({ issue, git }).includes(branch);
  if (remote) git(['fetch', '--quiet', 'origin', branch]);
  if (!here) {
    git(['switch', '-c', branch, remote ? theirs : from]);
    return `created ${branch} from ${remote ? theirs : from}`;
  }
  const folder = worktreeHolding({ branch, git });
  if (folder && resolve(folder) !== resolve(git(['rev-parse', '--show-toplevel']).trim())) {
    stop(`the worktree ${folder} holds it: switch that folder to another branch or remove it`);
  }
  if (local || remote) {
    if (remote && !succeeds('merge-base', '--is-ancestor', `refs/heads/${branch}`, theirs)) {
      stop(`the branch on this machine has commits that ${theirs} does not have: push them, or rename that branch`);
    }
    git(['switch', branch]);
    if (remote) git(['merge', '--ff-only', theirs]);
    return `switched to ${branch}`;
  }
  // Aside is outside `feature/<n>-*`, unseen by the issue's branch lookups.
  let aside = `relevo-backup/${branch}`;
  for (let n = 2; git(['branch', '--list', aside]).trim() !== ''; n += 1) aside = `relevo-backup/${branch}-${n}`;
  git(['branch', '-m', branch, aside]);
  try {
    git(['switch', '-c', branch, from]);
  } catch (error) {
    git(['branch', '-m', aside, branch]);
    throw error;
  }
  return `${branch} was not on the remote: it is now ${aside}, with its commits, and ${branch} starts again from ${from}`;
}

try {
  console.log(start());
} catch (error) {
  // git's words may hold repository names, so they are quoted.
  const why = error.stderr ? quote(String(error.stderr).trim().split('\n')[0], 200) : error.message;
  console.error(`the run cannot switch to ${branch}: ${why}. Nothing was discarded`);
  process.exit(1);
}
