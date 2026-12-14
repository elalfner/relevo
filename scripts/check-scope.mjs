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
//   exit 0: printed   exit 2: bad arguments, not a git repository, or the base cannot be found

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { baseRef as refOf, readLocal } from './lib/base-ref.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i === -1 ? undefined : process.argv[i + 1]; };
const fail = (m) => { console.error(m); process.exit(2); };

const cwd = resolve(arg('cwd') ?? '.');
const git = (args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
const ok = (args) => { try { git(args); return true; } catch { return false; } };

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
  const lines = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean);
  const changed = lines(git(['diff', '--name-only', baseRef]));
  const untracked = lines(git(['ls-files', '--others', '--exclude-standard']));
  console.log(JSON.stringify({ branch, base, baseRef, onBase: branch === base, empty: changed.length === 0 && untracked.length === 0, changed, untracked }, null, 2));
} catch (err) {
  fail(String(err.stderr ?? err.message).trim());
}
