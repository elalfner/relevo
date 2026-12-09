// The marker of a worktree that Relevo created for an issue (`review`, `fix`, `ship`). Implements "Created by Relevo is recorded" of the
// design of one-folder-per-issue: only a worktree with a marker is ever removed by Relevo; one that someone else made, even at the same
// path, has none. The marker holds names and a time, nothing from the worktree.

import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { CREATED_FOLDER, WORKTREES_FOLDER, createdPath } from './worktree-path.mjs';

/** Record that Relevo created `worktree` for `issue` on `branch`. Throws when it cannot be written. */
export function writeMarker({ repoRoot, issue, branch, worktree, now = () => new Date().toISOString() }) {
  const file = createdPath(repoRoot, issue);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ issue: Number(issue), branch, worktree, createdAt: now() })}\n`);
}

/** The marker of the issue, or null when there is none or it cannot be read. */
export function readMarker({ repoRoot, issue }) {
  try {
    const marker = JSON.parse(readFileSync(createdPath(repoRoot, issue), 'utf8'));
    return marker && typeof marker.worktree === 'string' ? marker : null;
  } catch {
    return null;
  }
}

/** Forget the marker. Never throws. */
export function clearMarker({ repoRoot, issue }) {
  try {
    rmSync(createdPath(repoRoot, issue), { force: true });
  } catch {
    // nothing to forget
  }
}

/** Every marker of this repository (a file named `<repository>-<issue>.json`): [{ issue, branch, worktree, createdAt }]. */
export function listMarkers({ repoRoot }) {
  const dir = dirname(createdPath(repoRoot, 0));
  try {
    return readdirSync(dir)
      .filter((name) => name.startsWith(`${basename(repoRoot)}-`) && /^\d+\.json$/.test(name.slice(basename(repoRoot).length + 1)))
      .map((name) => { try { return JSON.parse(readFileSync(join(dir, name), 'utf8')); } catch { return null; } })
      .filter((m) => m && Number.isInteger(m.issue) && typeof m.worktree === 'string');
  } catch {
    return [];
  }
}

export { CREATED_FOLDER, WORKTREES_FOLDER };
