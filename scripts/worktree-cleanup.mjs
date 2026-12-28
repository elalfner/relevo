#!/usr/bin/env node
// Removes the worktrees that Relevo created for closed issues, when nothing in them would be lost. `status`, `go` and `review` run it. Usage:
//   node scripts/worktree-cleanup.mjs [--config relevo.yml] [--json]
//   exit 0 always: a cleanup never stops the command that runs it. It prints one line with the space freed, and why any other worktree of a closed issue stays.
// Run it from the main working tree or any worktree of the clone. Without network, or without a readable issue, a worktree is kept.

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { neverFails, readFileSync } from './lib/guarded-fs.mjs';
import { loadTracker } from './lib/tracker/load.mjs';
import { cleanupWorktrees } from './lib/worktree-cleanup.mjs';
import { clearMarker, listMarkers } from './lib/worktree-marker.mjs';
import { git, removalDeps } from './lib/worktree-removal-deps.mjs';

neverFails();

const args = process.argv.slice(2);
const configAt = args.indexOf('--config');
const configPath = resolve(configAt === -1 ? 'relevo.yml' : args[configAt + 1]);

try {
  const loaded = existsSync(configPath) ? loadConfig(readFileSync(configPath, 'utf8')) : { ok: false };
  if (!loaded.ok) process.exit(0);
  const config = loaded.config;
  const session = git(['rev-parse', '--show-toplevel']).trim();
  const main = git(['worktree', 'list', '--porcelain'], session).split('\n')[0].replace(/^worktree /, '');
  const tracker = loadTracker({ configPath }).tracker;
  const sizeOf = (path) => {
    try {
      return Number(execFileSync('du', ['-sk', path], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\t')[0]) * 1024;
    } catch {
      return 0;
    }
  };
  const result = cleanupWorktrees({
    config,
    session,
    deps: {
      markers: () => listMarkers({ repoRoot: main }),
      issueState: (n) => tracker.issueGet(n, 'state').state,
      exists: existsSync,
      sizeOf,
      forget: (m) => clearMarker({ repoRoot: main, issue: m.issue }),
      removal: (m) => removalDeps({ main, marker: m, config }),
    },
  });
  if (args.includes('--json')) console.log(JSON.stringify({ removed: result.removed, kept: result.kept, freed: result.freed }));
  else result.messages.forEach((m) => console.log(m));
} catch {
  // a cleanup never stops the command that runs it
}
process.exit(0);
