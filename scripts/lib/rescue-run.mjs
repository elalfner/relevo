// What the command-line wrappers of the rescue and of the checkpoint share: the real git, the identity of the workflow
// when the repository has none, and the rules of relevo.yml that the safe commit applies.

import { progressDir } from './worktree-path.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from './config.mjs';
import { platformFolders } from './protected-paths.mjs';
import { restrictedListFromText } from './restricted-paths.mjs';
import { rescueWork } from './rescue-work.mjs';
import { localRefs } from './base-ref.mjs';
import { readFileSync } from './guarded-fs.mjs';
import { loadBaseline, restrictedIn } from './tree-baseline.mjs';

/** Runs `rescueWork` in the current repository. `decision` comes from `readDecision`; `subject` is the commit subject or null. */
export function runRescue({ decision, configPath = 'relevo.yml', subject = null, tasks = null, onRefused = null }) {
  // The work is committed under the identity of the workflow when the repository has none of its own.
  let identity = [];
  try {
    if (!execFileSync('git', ['config', 'user.email'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()) throw new Error('empty');
  } catch {
    identity = ['-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com'];
  }
  const git = (args) => execFileSync('git', [...identity, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  const path = resolve(configPath);
  let rulesFile = null;
  let platformPaths = [];
  let text = '';
  let local = false;
  if (existsSync(path)) {
    text = readFileSync(path, 'utf8');
    const loaded = loadConfig(text);
    if (loaded.ok) {
      rulesFile = loaded.config.qa.rules_from;
      platformPaths = platformFolders(loaded.config.platforms);
      local = localRefs(loaded.config);
    }
  }
  // The list is read from the text, so a relevo.yml that does not validate still restricts what it lists.
  // The worktree that is rescued may restrict more than the configuration given.
  const restricted = restrictedIn(git(['rev-parse', '--show-toplevel']).trim(), restrictedListFromText(text));
  return rescueWork({ git, decision, rulesFile, platformPaths, restricted, subject, tasks, baseline: loadBaseline(progressDir()), local, onRefused });
}
