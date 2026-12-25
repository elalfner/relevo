#!/usr/bin/env node
// Step 2 of `go`: switches to the branch of the issue, discarding no commit of one already here. A branch with no commit of its
// own (the base holds its tip) starts again from the base: one that is here is moved there without checking out its old commit, and
// beside an empty one on the remote, local commits are kept under `relevo-backup/`. One that is behind the remote is moved to its
// tip in the same way. A file that git ignores, or an untracked one still as the install step left it, that sits where the commit to
// check out tracks a path is first moved to a backup in the git folder (never a restricted one: then the run stops), and goes back
// when the step fails.
// A tracked file that is still as the install step left it and differs on that branch is put back, and the dependencies are installed
// again (and, in a linked worktree, `worktree.setup` runs again); not when the commit to check out holds a symbolic link that the base
// does not hold, which they could write through: then nothing is touched. After a switch that fails it only puts back what it had
// moved to the backup: the message names the files it had restored, and says to install and set up again.
// Usage: node scripts/start-branch.mjs <base> <branch>   exit 0: on it   1: stopped, the message says why   2: bad arguments
//   3: on it, but the dependencies could not be installed again, or `worktree.setup` failed

import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { baseRef, branchRef, readLocal } from './lib/base-ref.mjs';
import { loadConfig } from './lib/config.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { prepareDependencies } from './lib/install-deps.mjs';
import { isRestricted, restrictedListFromText } from './lib/restricted-paths.mjs';
import { quote } from './lib/resume-check.mjs';
import { withRunList } from './lib/run-list.mjs';
import { issueBranches, worktreeHolding } from './lib/retry-branch.mjs';
import { putBack, setAside } from './lib/set-aside.mjs';
import { rootOfWorktree } from './lib/stranded-work.mjs';
import { loadTracker } from './lib/tracker/load.mjs';
import { changedSince, fingerprints, heldPaths, leftoverPaths, loadBaseline, restoreLeftovers, saveBaseline, takeBaseline } from './lib/tree-baseline.mjs';
import { progressDir } from './lib/worktree-path.mjs';
import { setupWorktree } from './lib/worktree-setup.mjs';

const [base, branch] = process.argv.slice(2);
const issue = /^feature\/(\d+)-[A-Za-z0-9._-]+$/.exec(branch ?? '')?.[1];
if (!issue || !/^(?!-)[A-Za-z0-9._/-]+$/.test(base ?? '')) {
  console.error('usage: start-branch.mjs <base> feature/<issue>-<name>');
  process.exit(2);
}
const git = (args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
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
// The refs in full: a tag of the same name would be read instead.
const fromRef = `refs/${local ? 'heads' : 'remotes'}/${from}`;
const mineRef = `refs/heads/${branch}`;
const theirsRef = `refs/remotes/${theirs}`;
// git overwrites an ignored file without a word unless told not to: what `makeRoom` did not move stops the switch.
const KEEP = '--no-overwrite-ignore';

const stop = (why) => {
  throw new Error(why);
};

const text = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
// Read before the switch: what the branch says of itself changes nothing here.
const settings = text(resolve('relevo.yml')) ?? '';
// What the person's own configuration restricts holds too: that of the folder that names this worktree of the issue
// (not the first one git lists when that was a linked worktree or a submodule, or with `--separate-git-dir`), and that of the
// main checkout, also when the folder is gone or this worktree has another name.
const elsewhere = () => {
  try {
    const top = git(['rev-parse', '--show-toplevel']).trim();
    const main = git(['worktree', 'list', '--porcelain']).split('\n')[0].replace('worktree ', '');
    return [rootOfWorktree(top, issue), main].filter(Boolean).map((folder) => text(join(folder, 'relevo.yml')));
  } catch {
    return [];
  }
};
const state = progressDir();
// The list the run recorded at its start holds whatever folder it was started from; the files above also hold without one.
const restricted = withRunList([settings, ...elsewhere()].filter((yml) => yml !== null).flatMap(restrictedListFromText), state);
// The files still as the install left them before the first restore, and those restored that differ on the branch.
let leftovers = [];
let differed = [];
// The untracked files moved out of the way of the branch.
const moved = [];
const makeRoom = (ref) => setAside({ git, ref, moved, restricted, baseline: loadBaseline(state) });
const named = (entries) => {
  const shown = entries.slice(0, 20).map((entry) => quote(entry.path, 200)).join(', ');
  return entries.length > 20 ? `${shown} and ${entries.length - 20} more` : shown;
};
const backups = (entries) => [...new Set(entries.map((entry) => entry.backup))].join(' and ');
/** Whether a folder on the way is now a link or a file: what is behind it is not in this worktree. */
const replaced = (folder) => folder !== '.' && (replaced(dirname(folder)) || lstatSync(folder, { throwIfNoEntry: false })?.isDirectory() === false);
/** The symbolic links of a commit: path -> blob. */
const links = (ref) => new Map(git(['ls-tree', '-r', '-z', '--full-tree', ref]).split('\0').filter((entry) => entry.startsWith('120000 '))
  .map((entry) => [entry.slice(entry.indexOf('\t') + 1), entry.slice(0, entry.indexOf('\t')).split(' ')[2]]));
/**
 * Puts back what the install rewrote when one of those files differs on the ref the switch goes to: it would stop the switch.
 * The install and the setup command then run on that commit.
 */
function clearLeftovers(ref) {
  const baseline = loadBaseline(state);
  const changed = (...args) => git(['diff', '--name-only', '--no-renames', '-z', ...args]).split('\0').filter((path) => Object.hasOwn(baseline, path));
  const differing = Object.fromEntries(changed('HEAD', ref).map((path) => [path, baseline[path]]));
  if (Object.keys(differing).length === 0) return;
  const paths = changed('--diff-filter=a').filter((path) => !isRestricted(path, restricted));
  const behind = paths.find((path) => replaced(dirname(path)));
  if (behind) stop(`${behind} is behind a folder that was replaced by a link or a file: put the folder back first`);
  // Nothing to restore, so nothing is installed or set up again, and no link of the branch can be written through.
  if (leftoverPaths(git, differing, restricted).length === 0) return;
  const known = links(fromRef);
  const brought = [...links(ref)].filter(([path, blob]) => known.get(path) !== blob).map(([path]) => quote(path, 200));
  if (brought.length > 0) stop(`the branch holds a symbolic link that ${from} does not hold with the same target (${brought.join(', ')}), and the install or the setup command could write through it`);
  const now = fingerprints(git, paths, restricted);
  leftovers = paths.filter((path) => now.get(path) === baseline[path]);
  differed = restoreLeftovers(git, differing, restricted);
  if (differed.length > 0) restoreLeftovers(git, baseline, restricted);
}

/** Installs over the branch, and records what this install rewrote as the first one was recorded. Returns its outcome. */
function installAgain() {
  const loaded = loadConfig(settings);
  if (!loaded.ok) return { status: 'stop', messages: ['relevo.yml does not validate, so nothing was installed'] };
  // What a person wrote stays their work, also when this install changes it further.
  const held = new Set(heldPaths(git, loadBaseline(state), restricted));
  const capture = (cmd, args, options) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: options.cwd, maxBuffer: 64 * 1024 * 1024 });
  let outcome = prepareDependencies({
    issue, worktree: process.cwd(), reinstall: true, config: loaded.config,
    pluginRoot: resolve(dirname(fileURLToPath(import.meta.url)), '..'),
    read: (path) => text(resolve(path)),
    issueBody: (id) => {
      try {
        return loadTracker().tracker.issueGet(id, 'body').body ?? '';
      } catch {
        return ''; // a repository with one platform needs no text to tell it
      }
    },
    kind: (path) => { try { return lstatSync(path).isSymbolicLink() ? 'link' : 'present'; } catch { return 'missing'; } },
    readFile: text,
    capture,
    unlink: unlinkSync,
  });
  // What `worktree.setup` wrote was restored with the rest, so in a linked worktree it runs again, as for a new one.
  const [gitDir, commonDir] = git(['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir']).trim().split('\n');
  if (outcome.status !== 'stop' && gitDir !== commonDir) {
    const mainPath = git(['worktree', 'list', '--porcelain']).split('\n')[0].replace('worktree ', '');
    const set = setupWorktree({ config: loaded.config, worktree: process.cwd(), mainPath, runner: { capture }, exists: existsSync });
    outcome = { status: set.status === 'stop' ? 'stop' : outcome.status, messages: [...outcome.messages, ...set.messages] };
  }
  saveBaseline(state, Object.fromEntries(Object.entries(takeBaseline(git, restricted)).filter(([path]) => !held.has(path))));
  return outcome;
}

function start() {
  // A switch would leave commits that only a detached HEAD holds.
  if (!succeeds('symbolic-ref', '-q', 'HEAD') && git(['for-each-ref', '--count=1', '--contains', 'HEAD', 'refs/heads', 'refs/remotes']).trim() === '') {
    stop('this folder is on no branch and has commits that no branch holds: give them a branch first');
  }
  const here = issueBranches({ issue, local: true, git }).includes(branch);
  // An unreadable remote throws: it is not a remote without the branch.
  const remote = !local && issueBranches({ issue, git }).includes(branch);
  if (remote) git(['fetch', '--quiet', 'origin', branch]);
  /** No commit of its own: the base holds its tip, so moving it to the base loses nothing. */
  const empty = (ref) => succeeds('merge-base', '--is-ancestor', ref, fromRef);
  const work = remote && !empty(theirsRef);
  if (!here) {
    clearLeftovers(work ? theirsRef : fromRef);
    makeRoom(work ? theirsRef : fromRef);
    git(['switch', KEEP, '-c', branch, work ? theirsRef : fromRef]);
    return `created ${branch} from ${work ? theirs : from}`;
  }
  const folder = worktreeHolding({ branch, git });
  if (folder && resolve(folder) !== resolve(git(['rev-parse', '--show-toplevel']).trim())) {
    stop(`the worktree ${folder} holds it: switch that folder to another branch or remove it`);
  }
  if (!work && empty(mineRef)) {
    // Not a switch and then a fast-forward: the old commit may track a file that the person now holds as their own.
    clearLeftovers(fromRef);
    makeRoom(fromRef);
    git(['switch', KEEP, '-C', branch, fromRef]);
    return `switched to ${branch}, which had no commit of its own: it is at ${from}`;
  }
  // An empty remote branch beside local commits is as none: the base holds it, so the push from the base is a fast-forward.
  if (local || work) {
    if (work && !succeeds('merge-base', '--is-ancestor', mineRef, theirsRef)) {
      stop(`the branch on this machine has commits that ${theirs} does not have: push them, or rename that branch`);
    }
    const target = work ? theirsRef : mineRef;
    clearLeftovers(target);
    makeRoom(target);
    // Behind the remote, its old commit is not checked out on the way: it may track a file that the person now holds as their
    // own. The remote tip holds every commit of the branch, so none is lost.
    git(work ? ['switch', KEEP, '-C', branch, theirsRef] : ['switch', KEEP, branch]);
    return `switched to ${branch}`;
  }
  // Aside is outside `feature/<n>-*`, unseen by the issue's branch lookups.
  clearLeftovers(fromRef);
  let aside = `relevo-backup/${branch}`;
  for (let n = 2; git(['branch', '--list', aside]).trim() !== ''; n += 1) aside = `relevo-backup/${branch}-${n}`;
  makeRoom(fromRef);
  git(['branch', '-m', branch, aside]);
  try {
    git(['switch', KEEP, '-c', branch, fromRef]);
  } catch (error) {
    git(['branch', '-m', aside, branch]);
    throw error;
  }
  const why = remote ? `${theirs} has no commit over ${from}: the ${branch} of this machine` : `${branch} was not on the remote: it`;
  return `${why} is now ${aside}, with its commits, and ${branch} starts again from ${from}`;
}

/**
 * What a run that failed says of the files the install rewrote. None of them is written back: a switch that git left half applied may have turned a
 * folder into a link, and a write through it would reach outside the worktree.
 */
function aftermath() {
  const touched = changedSince(leftovers, loadBaseline(state), git, restricted);
  if (touched.length === 0) return 'Nothing was discarded';
  const gone = touched.filter((path) => replaced(dirname(path)) || !lstatSync(path, { throwIfNoEntry: false }));
  const committed = touched.filter((path) => !gone.includes(path));
  const says = [
    ...(committed.length > 0 ? [`${committed.join(', ')} is as committed now`] : []),
    ...(gone.length > 0 ? [`${gone.join(', ')} is missing or behind a link now (see git status)`] : []),
  ];
  return `${says.join('; ')}: install the dependencies again and run the setup command (\`worktree.setup\`) again`;
}

/** git's first line and the files it lists under it. They hold repository names, so they are quoted. */
function refusal(stderr) {
  const [first, ...rest] = String(stderr).trim().split('\n');
  const files = rest.filter((line) => line.startsWith('\t')).map((line) => ({ path: line }));
  return files.length > 0 ? `${quote(first, 200)} ${named(files)}` : quote(first, 200);
}

try {
  console.log(start());
} catch (error) {
  let why = error.message;
  if (error.stderr) why = refusal(error.stderr);
  else if (error.code) why = quote(why, 400); // a file system error names paths
  const kept = putBack(moved);
  const left = kept.length > 0 ? `. Not put back, because something else is in the way: ${named(kept)}, in ${backups(kept)}` : '';
  console.error(`the run cannot switch to ${branch}: ${why}. ${aftermath()}${left}`);
  process.exit(1);
}
if (moved.length > 0) {
  // The branch tracks these paths now: what is written there afterwards is work, whatever it holds.
  const gone = new Set(moved.map((entry) => entry.path));
  saveBaseline(state, Object.fromEntries(Object.entries(loadBaseline(state)).filter(([path]) => !gone.has(path))));
  console.log(`In the way of the branch (ignored by git, or still as the install or the setup command left it), moved aside and not deleted: ${named(moved)}. The backup is in ${backups(moved)}`);
}
if (differed.length > 0) {
  console.log(`${differed.join(', ')} was as the install left it and differs on the branch: restored, and the dependencies are installed again`);
  let outcome;
  try {
    outcome = installAgain();
  } catch (error) {
    outcome = { status: 'stop', messages: [`the install could not run: ${String(error.message).split('\n')[0].slice(0, 200)}`] };
  }
  outcome.messages.forEach((message) => (outcome.status === 'stop' ? console.error : console.log)(message));
  if (outcome.status === 'stop') process.exit(3);
}
