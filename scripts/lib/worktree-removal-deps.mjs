// The real machine behind worktree-removal.mjs, shared by the scripts that remove a worktree (issue-folder.mjs remove, worktree-cleanup.mjs).
// Nothing here opens a restricted file: restricted files are found by name.
import { findRepo, isRemote } from './gh-web.mjs';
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
    mergedHeads: (branch) => mergedHeadsOf({ branch, main }),
    clearMarker: () => clearMarker({ repoRoot: main, issue: marker.issue }),
  };
}

/**
 * The heads of the merged pull requests of `branch`. In a session on the web `gh pr list` fails (it asks GraphQL), so the pull requests of
 * the branch are read over REST. Both throw when they cannot answer, and the worktree is then kept. `run`, `env` are injectable.
 */
export function mergedHeadsOf({ branch, main, env = process.env, run = execFileSync }) {
  const opts = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: main };
  if (!isRemote(env)) return JSON.parse(run('gh', ['pr', 'list', '--head', branch, '--state', 'merged', '--json', 'headRefOid'], opts)).map((p) => p.headRefOid);
  const repo = findRepo({ env, git: (a) => run('git', a, opts) });
  if (!repo) throw new Error('no repository found to read the pull requests of the branch');
  const prs = JSON.parse(run('gh', ['api', '--paginate', '--slurp', `repos/${repo}/pulls?state=closed&head=${encodeURIComponent(`${repo.split('/')[0]}:${branch}`)}&per_page=100`], opts)).flat();
  return prs.filter((p) => p.merged_at).map((p) => p.head.sha);
}
