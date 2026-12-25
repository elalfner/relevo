#!/usr/bin/env node
// Says what `/relevo:check` has to review, and whether it can: the base ref, the paths that changed against it and the files git
// does not track yet. It only reads: it never stages, commits or writes. Usage:
//   node scripts/check-scope.mjs [--base <branch>] [--config relevo.yml] [--cwd dir]
// --base defaults to `branches.base` of relevo.yml. Prints JSON:
//   { branch, base, baseRef, onBase, empty, changed: [paths], untracked: [paths] }
// `baseRef` is the ref that a build compares with (scripts/lib/base-ref.mjs: the remote base of a github project, the local base of
// a files project), and the local `<base>` when that ref does not exist (a project with no remote).
// `onBase` is true when the current branch is the base branch. `empty` is true when nothing differs from the base ref.
// `untracked` are files that git neither tracks nor ignores: the diff of the gate and of the lenses does not show them, so
// `check` stops and asks the person to commit them or mark them with `git add -N`, and never does it itself.
//   node scripts/check-scope.mjs --snapshot <file> [--cwd dir]     records what the work tree and the index hold
//   node scripts/check-scope.mjs --against <file> [--cwd dir]      compares the tree with that record
// `check` takes the snapshot before the gate and compares after the lenses: a check that rewrites a file of the project (an
// `analyze` that upgrades a config) would otherwise leave changes that the person did not make. --against prints
// { same, changed: [paths], indexChanged } and never reverts anything; the snapshot goes in the scratch folder, not the project.
//   exit 0: printed (--against: the tree is as recorded)   exit 1: --against found a difference
//   exit 2: bad arguments, not a git repository, or the base cannot be found

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { baseRef as refOf, readLocal } from './lib/base-ref.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i === -1 ? undefined : process.argv[i + 1]; };
const fail = (m) => { console.error(m); process.exit(2); };

const cwd = resolve(arg('cwd') ?? '.');
const git = (args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
const ok = (args) => { try { git(args); return true; } catch { return false; } };
/** The paths of a `-z` list, as they are: a quoted name would be read as a file that is not there. */
const names = (args) => git(args).split('\0').filter(Boolean);

/** What the work tree and the index hold: the hash of every file that differs from HEAD or is not tracked yet, and of the index. */
function snapshot() {
  const paths = [...new Set([...names(['diff', '--name-only', '--no-renames', '-z', 'HEAD']), ...names(['ls-files', '--others', '--exclude-standard', '-z'])])].sort();
  const files = Object.fromEntries(paths.map((p) => [p, existsSync(resolve(cwd, p)) ? git(['hash-object', '--', p]).trim() : 'deleted']));
  const index = createHash('sha256').update(git(['ls-files', '-s'])).digest('hex');
  return { files, index };
}

if (arg('snapshot') || arg('against')) {
  try {
    git(['rev-parse', '--git-dir']);
    const now = snapshot();
    if (arg('snapshot')) {
      writeFileSync(resolve(arg('snapshot')), `${JSON.stringify(now)}\n`);
      console.log(JSON.stringify({ recorded: Object.keys(now.files).length }));
      process.exit(0);
    }
    let before;
    try { before = JSON.parse(readFileSync(resolve(arg('against')), 'utf8')); } catch (err) { fail(`cannot read the snapshot ${arg('against')}: ${err.message}`); }
    const changed = [...new Set([...Object.keys(before.files), ...Object.keys(now.files)])].filter((p) => before.files[p] !== now.files[p]).sort();
    const out = { same: changed.length === 0 && before.index === now.index, changed, indexChanged: before.index !== now.index };
    console.log(JSON.stringify(out, null, 2));
    process.exit(out.same ? 0 : 1);
  } catch (err) {
    fail(String(err.stderr ?? err.message).trim());
  }
}

let base = arg('base');
if (!base) {
  const configPath = resolve(cwd, arg('config') ?? 'relevo.yml');
  if (!existsSync(configPath)) fail(`relevo.yml not found at ${configPath}. Run /relevo:init, or give --base.`);
  const loaded = loadConfig(readFileSync(configPath, 'utf8'));
  if (!loaded.ok) fail(`relevo.yml is invalid:\n${loaded.errors.map((e) => `  ${e.message}`).join('\n')}`);
  base = loaded.config.branches.base;
}

try {
  git(['rev-parse', '--git-dir']);
  const branch = git(['branch', '--show-current']).trim();
  const wanted = refOf({ tracker: readLocal(resolve(cwd, arg('config') ?? 'relevo.yml')) ? 'files' : 'github' }, base);
  const baseRef = ok(['rev-parse', '--verify', '--quiet', wanted]) ? wanted : base;
  if (!ok(['rev-parse', '--verify', '--quiet', baseRef])) fail(`the base branch ${base} was not found, locally or on the remote`);
  const changed = names(['diff', '--name-only', '--no-renames', '-z', baseRef]);
  const untracked = names(['ls-files', '--others', '--exclude-standard', '-z']);
  console.log(JSON.stringify({ branch, base, baseRef, onBase: branch === base, empty: changed.length === 0 && untracked.length === 0, changed, untracked }, null, 2));
} catch (err) {
  fail(String(err.stderr ?? err.message).trim());
}
