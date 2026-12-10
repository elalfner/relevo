#!/usr/bin/env node
// In which folder does an issue live? `review`, `fix` and `ship` run it before they change anything. Usage:
//   node scripts/issue-folder.mjs resolve --issue <n> --branch <name> [--json]   read-only; prints { folder, how: current|holder|create, here, reasons }
//   node scripts/issue-folder.mjs create  --issue <n> --branch <name> [--config relevo.yml]   makes the worktree, installs its dependencies, runs worktree.setup
//   node scripts/issue-folder.mjs remove --issue <n> --branch <name>   removes the worktree that Relevo made for the issue when nothing in it would be lost; prints why it stays when it cannot
//     (run it from the folder the session came from, after leaving the worktree: it never removes the folder the session is in)
//   exit 0: done   1: git failed   2: bad usage   3: the path is taken by a folder that is not the issue's   5: dependencies could not be installed   6: the setup command failed
// On 5 and 6 the new worktree was removed and nothing else was changed. A worktree it makes is marked as made by Relevo, so only it is ever removed.

import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './lib/config.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { createIssueFolder, EXIT, resolveFolder } from './lib/issue-folder.mjs';
import { prepareDependencies } from './lib/install-deps.mjs';
import { setupWorktree } from './lib/worktree-setup.mjs';
import { clearMarker, readMarker, writeMarker } from './lib/worktree-marker.mjs';
import { removeIfSafe } from './lib/worktree-removal.mjs';
import { removalDeps } from './lib/worktree-removal-deps.mjs';
import { loadTracker } from './lib/tracker/load.mjs';

const args = process.argv.slice(2);
const command = args[0];
const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);
const fail = (message, code = EXIT.usage) => {
  console.error(message);
  process.exit(code);
};
const git = (gitArgs, cwd) => execFileSync('git', gitArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd, maxBuffer: 64 * 1024 * 1024 });
const configPath = resolve(value('--config') ?? 'relevo.yml');
if (!existsSync(configPath)) fail(`relevo.yml not found at ${configPath}. Run /relevo:init to create it.`);
const loaded = loadConfig(readFileSync(configPath, 'utf8'));
if (!loaded.ok) fail(loaded.errors.map((e) => `error: ${e.message}`).join('\n'));
const config = loaded.config;

const stateAt = (folder) => {
  const file = join(folder, 'evidence', 'review-state.json');
  if (!existsSync(file)) return null;
  try {
    return { state: JSON.parse(readFileSync(file, 'utf8')), mtime: statSync(file).mtime.toISOString() };
  } catch {
    return null;
  }
};
const imagesIn = (folder) => {
  const walk = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'previous' ? [] : walk(join(dir, e.name))) : e.name.toLowerCase().endsWith('.png') ? [join(dir, e.name)] : [])) : []);
  return walk(join(folder, 'evidence')).map((p) => p.slice(folder.length + 1));
};

let result;
if (command === 'resolve') {
  result = resolveFolder({
    issue: value('--issue'),
    branch: value('--branch'),
    platformPaths: Object.values(config.platforms).map((p) => p.path || '.'),
    deps: { git, stateAt, hasServers: (p) => existsSync(join(p, 'evidence', 'servers.json')), images: imagesIn },
  });
  if (result.status === EXIT.ok) {
    if (args.includes('--json')) console.log(JSON.stringify({ folder: result.folder, how: result.how, here: result.here, reasons: result.reasons }));
    else console.log(`${result.how}\t${result.folder}`);
  }
} else if (command === 'create') {
  const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const capture = (cmd, cmdArgs, options) => execFileSync(cmd, cmdArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: options.cwd, maxBuffer: 64 * 1024 * 1024 });
  const issue = value('--issue');
  result = createIssueFolder({
    issue,
    branch: value('--branch'),
    config,
    deps: {
      git,
      exists: existsSync,
      dependencies: ({ worktree }) => prepareDependencies({
        issue, worktree, config, pluginRoot,
        read: (p) => {
          const file = p.startsWith('/') ? p : resolve(dirname(configPath), p);
          return existsSync(file) ? readFileSync(file, 'utf8') : null;
        },
        issueBody: (n) => loadTracker({ configPath }).tracker.issueGet(n, 'body').body ?? '',
        kind: (path) => { try { return lstatSync(path).isSymbolicLink() ? 'link' : 'present'; } catch { return 'missing'; } },
        readFile: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null),
        capture, unlink: unlinkSync,
      }),
      setup: ({ worktree, mainPath }) => setupWorktree({ config, worktree, mainPath, runner: { capture }, exists: existsSync }),
      mark: writeMarker,
    },
  });
  if (result.status === EXIT.ok) console.log(JSON.stringify({ worktree: result.worktree }));
} else if (command === 'remove') {
  const issue = value('--issue');
  const branch = value('--branch');
  if (!/^\d+$/.test(String(issue ?? '')) || !branch) fail('usage: issue-folder.mjs remove --issue <n> --branch <name>');
  const session = git(['rev-parse', '--show-toplevel']).trim();
  const main = git(['worktree', 'list', '--porcelain'], session).split('\n')[0].replace(/^worktree /, '');
  const marker = readMarker({ repoRoot: main, issue });
  if (!marker) {
    // Nothing of Relevo's to remove: a worktree it did not create is never removed.
    console.log(JSON.stringify({ removed: false, worktree: null, reasons: [] }));
    process.exit(EXIT.ok);
  }
  if (!existsSync(marker.worktree)) {
    // The folder is already gone (a merge removed it): only the note of it is left.
    try { git(['worktree', 'prune'], main); } catch { /* the registration may be gone too */ }
    clearMarker({ repoRoot: main, issue });
    console.log(JSON.stringify({ removed: true, worktree: marker.worktree, reasons: [] }));
    process.exit(EXIT.ok);
  }
  const done = removeIfSafe({ path: marker.worktree, branch, config, session, deps: removalDeps({ main, marker, config }) });
  console.log(JSON.stringify({ removed: done.removed, worktree: marker.worktree, reasons: done.reasons }));
  result = { status: EXIT.ok, messages: done.removed ? [] : [`${marker.worktree} stays: ${done.reasons.join('; ')}`] };
} else {
  fail('usage: issue-folder.mjs resolve|create|remove --issue <n> --branch <name>');
}
(result.messages ?? []).forEach((m) => console.error(m));
process.exit(result.status);
