// What the command-line wrappers of the adoption share: the real git, the rules of relevo.yml that the safe commit applies, and the
// kept worktree of an issue. See stranded-work.mjs for the assessment itself.

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { baseRef, localRefs } from './base-ref.mjs';
import { loadConfig } from './config.mjs';
import { readFileSync } from './guarded-fs.mjs';
import { platformFolders } from './protected-paths.mjs';
import { restrictedListFromText } from './restricted-paths.mjs';
import { changedPaths } from './rescue-work.mjs';
import { onlyUnfinishedSpec } from './resume-check.mjs';
import { assessStranded, baselineOf, homeOf, keptWorktree } from './stranded-work.mjs';
import { changedSince, restrictedIn } from './tree-baseline.mjs';
import { isWorktreeOf, notAWorktree } from './worktree-guard.mjs';

const real = (cwd) => (args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });

/** The rules the safe commit applies, from relevo.yml (a file that does not validate still restricts what it lists). */
function rulesOf(configPath) {
  const path = resolve(configPath);
  const text = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const loaded = text ? loadConfig(text) : { ok: false };
  return {
    restricted: restrictedListFromText(text),
    rulesFile: loaded.ok ? loaded.config.qa.rules_from : null,
    platformPaths: loaded.ok ? platformFolders(loaded.config.platforms) : [],
    base: loaded.ok ? baseRef(loaded.config, loaded.config.branches.base) : null,
  };
}

/**
 * The kept worktree of the issue when it holds uncommitted work: { worktree, root, draft, unfinished? }, or null (no worktree, or a clean one).
 * `worktree` is the folder to look at, for a caller that knows which one it uses; else it is searched from `cwd` (`keptWorktree`).
 * `draft`: only an uncommitted specification, not work to resume. `unfinished`: only change-folder files, with no tasks.md.
 * A worktree whose state cannot be read counts as found, so the assessment refuses it with the reason instead of hiding it; so does
 * a folder that is no longer a worktree of this repository (`foreign`), which is not read.
 */
export function findStranded({ issue, cwd = process.cwd(), configPath = 'relevo.yml', exists = existsSync, worktree: used = null }) {
  let found;
  try {
    if (used) found = exists(used) ? { worktree: used, root: homeOf(used, issue) } : null;
    else found = keptWorktree({ git: real(cwd), issue, exists });
  } catch {
    return null;
  }
  if (!found) return null;
  const { worktree, root } = found;
  if (!isWorktreeOf({ git: (args, folder) => real(folder)(args), worktree, repoRoot: cwd })) return { worktree, root, foreign: true };
  try {
    const git = real(worktree);
    const { restricted, base } = rulesOf(configPath);
    const paths = changedSince(changedPaths(git(['status', '--porcelain=v1', '-z', '--untracked-files=all'])), baselineOf(root, issue, worktree), git, restrictedIn(worktree, restricted));
    if (paths.length === 0) return null;
    const draft = paths.every((p) => p.startsWith(`openspec/changes/${issue}-`)) && git(['rev-list', '--count', `${base}..HEAD`]).trim() === '0';
    return { worktree, root, draft, ...(onlyUnfinishedSpec(paths, issue) ? { unfinished: true } : {}) };
  } catch {
    return { worktree, root };
  }
}

/** The assessment of the kept worktree with the decision of the planner (`allow_paths`, `path`, `change_id`). */
export function assessKept({ issue, config, found, decision, configPath = 'relevo.yml' }) {
  if (found.foreign) return { state: 'refuse', message: `#${issue} cannot be resumed: ${notAWorktree(found.worktree)}` };
  const { restricted, rulesFile, platformPaths } = rulesOf(configPath);
  let list;
  try {
    list = restrictedIn(found.worktree, restricted);
  } catch (error) {
    return { state: 'refuse', message: `#${issue} cannot be resumed: ${error.message}` };
  }
  return assessStranded({
    git: real(found.worktree), issue, base: config.branches.base, local: localRefs(config),
    allow: decision?.allow_paths ?? [], within: decision?.path ?? null, change: decision?.change_id ?? null,
    rulesFile, platformPaths, restricted: list, baseline: baselineOf(found.root, issue, found.worktree),
  });
}
