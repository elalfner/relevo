#!/usr/bin/env node
// Is the checkout occupied for an issue? `review` runs it before it changes anything. Usage:
//   node scripts/checkout-check.mjs --issue <n> --branch <name> [--json]
//   exit 0: free   1: occupied (what occupies it and how to review elsewhere are printed)   2: bad usage
//   node scripts/checkout-check.mjs --open --issue <n> [--json]
//   prints the open reviews of the issue in every worktree of the clone: { path, change, since, startedStack, servers }; exit 0 always
// It reads git and evidence/review-state.json and changes nothing.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checkCheckout, openReviewsOf } from './lib/checkout-check.mjs';
import { loadConfig } from './lib/config.mjs';
import { neverFails, readFileSync } from './lib/guarded-fs.mjs';

if (process.argv.includes('--open')) neverFails();

const args = process.argv.slice(2);
const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);
const git = (gitArgs, cwd) => execFileSync('git', gitArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd });

const stateAt = (folder) => {
  const file = join(folder, 'evidence', 'review-state.json');
  if (!existsSync(file)) return null;
  try {
    return { state: JSON.parse(readFileSync(file, 'utf8')), mtime: statSync(file).mtime.toISOString() };
  } catch {
    return null;
  }
};

// The images of the evidence folder of this checkout, not those kept apart in previous/.
const imagesIn = (folder) => {
  const walk = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'previous' ? [] : walk(join(dir, e.name))) : e.name.toLowerCase().endsWith('.png') ? [join(dir, e.name)] : [])) : []);
  return walk(join(folder, 'evidence')).map((p) => p.slice(folder.length + 1));
};

// The folders of the platforms; when relevo.yml cannot be read every untracked file counts, the cautious answer.
const platformPaths = (folder) => {
  try {
    const loaded = loadConfig(readFileSync(resolve(folder, 'relevo.yml'), 'utf8'));
    if (loaded.ok) return Object.values(loaded.config.platforms).map((p) => p.path || '.');
  } catch {
    // falls through
  }
  return ['.'];
};

let result;
try {
  if (args.includes('--open')) {
    const reviews = openReviewsOf({
      issue: value('--issue'),
      deps: { worktrees: () => git(['worktree', 'list', '--porcelain']), stateAt, hasServers: (p) => existsSync(join(p, 'evidence', 'servers.json')) },
    });
    if (args.includes('--json')) console.log(JSON.stringify(reviews));
    else reviews.forEach((r) => console.log(`${r.path}\t${r.change}\t${r.since ?? ''}`));
    process.exit(0);
  }
  const here = git(['rev-parse', '--show-toplevel']).trim();
  result = checkCheckout({
    issue: value('--issue'),
    branch: value('--branch'),
    platformPaths: platformPaths(here),
    deps: { git: (gitArgs) => git(gitArgs, here), readState: () => stateAt(here), images: () => imagesIn(here) },
  });
} catch (err) {
  console.error(String(err.stderr ?? err.message).trim() || 'not inside a git repository');
  process.exit(2);
}
if (args.includes('--json')) console.log(JSON.stringify({ status: result.status, occupied: result.occupied, reasons: result.reasons, holder: result.holder, command: result.command, openReview: result.openReview ?? null }));
else result.messages.forEach((m) => console.error(m));
process.exit(result.status);
