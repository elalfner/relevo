// The real machine behind worktree-removal.mjs, shared by the scripts that remove a worktree (issue-folder.mjs remove, worktree-cleanup.mjs).
// Nothing here opens a restricted file: restricted files are found by name.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readFileSync } from './guarded-fs.mjs';
import { findRestrictedFiles, restrictedList } from './restricted-paths.mjs';
import { clearMarker } from './worktree-marker.mjs';

export const git = (gitArgs, cwd) => execFileSync('git', gitArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd, maxBuffer: 64 * 1024 * 1024 });

/** The images waiting in the evidence folder (not `previous/`) and whether a review is still open there. A state that cannot be read counts as open. */
export function evidenceOf(folder) {
  const walk = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'previous' ? [] : walk(join(dir, e.name))) : e.name.toLowerCase().endsWith('.png') ? [join(dir, e.name)] : [])) : []);
  let openReview = false;
  try {
    const file = join(folder, 'evidence', 'review-state.json');
    openReview = existsSync(file) && !JSON.parse(readFileSync(file, 'utf8')).ended;
  } catch {
    openReview = true;
  }
  return { images: walk(join(folder, 'evidence')).map((p) => p.slice(folder.length + 1)), openReview };
}

/** The deps of `inspectRemoval` / `removeIfSafe` for the worktree of `marker`, run from the main working tree `main`. */
export function removalDeps({ main, marker, config }) {
  const list = restrictedList(config);
  return {
    git,
    marker: () => marker,
    restricted: (folder) => findRestrictedFiles(folder, list),
    evidence: evidenceOf,
    // The heads of the merged pull requests of the branch; it throws without network, and the worktree is then kept.
    mergedHeads: (branch) => JSON.parse(execFileSync('gh', ['pr', 'list', '--head', branch, '--state', 'merged', '--json', 'headRefOid'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: main })).map((p) => p.headRefOid),
    clearMarker: () => clearMarker({ repoRoot: main, issue: marker.issue }),
  };
}
