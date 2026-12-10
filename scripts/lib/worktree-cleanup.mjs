// The cleanup of the worktrees that Relevo created. Implements "The worktrees of closed issues are cleaned up" of the issue-folder
// specification: a worktree whose issue is closed and in which nothing would be lost is removed, and one line says how much space it freed.
// It never throws and never stops the command that ran it: what it cannot read it keeps, what it cannot remove it reports.
//
// Injected: deps.markers() -> [{ issue, branch, worktree }]   deps.issueState(n) -> 'OPEN' | 'CLOSED' (throws when it cannot be read)
//   deps.exists(path)   deps.sizeOf(path) -> bytes   deps.removal(marker) -> deps for removal.mjs   deps.forget(marker)
import { removeIfSafe } from './worktree-removal.mjs';

/** "about 1.2 GB": the space freed, in the unit that reads best. Pure. */
export function formatSize(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = Math.max(0, bytes);
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `about ${i === 0 ? Math.round(value) : value.toFixed(value >= 10 ? 0 : 1)} ${units[i]}`;
}

/**
 * { removed, kept, freed, messages }. `messages` is the one line of space freed (when something went) plus one line for each
 * worktree of a closed issue that stays and why. Worktrees of open issues, and those whose issue cannot be read, say nothing.
 */
export function cleanupWorktrees({ config, session, deps }) {
  const removed = [];
  const kept = [];
  let freed = 0;
  for (const marker of deps.markers()) {
    try {
      if (!deps.exists(marker.worktree)) {
        deps.forget(marker); // the folder is gone: only the note of it was left
        continue;
      }
      let state;
      try {
        state = deps.issueState(marker.issue);
      } catch {
        continue; // no network, or the issue cannot be read: the worktree is kept
      }
      if (String(state).toUpperCase() !== 'CLOSED') continue;
      const size = deps.sizeOf(marker.worktree);
      const result = removeIfSafe({ path: marker.worktree, branch: marker.branch, config, session, deps: deps.removal(marker) });
      if (result.removed) {
        removed.push({ issue: marker.issue, path: marker.worktree });
        freed += size;
      } else {
        kept.push({ issue: marker.issue, path: marker.worktree, reasons: result.reasons });
      }
    } catch (err) {
      kept.push({ issue: marker.issue, path: marker.worktree, reasons: [String(err?.message ?? err).split('\n')[0]] });
    }
  }
  const messages = [];
  if (removed.length > 0) messages.push(`removed ${removed.length} worktree${removed.length === 1 ? '' : 's'} of closed issues (${removed.map((r) => `#${r.issue}`).join(', ')}), freed ${formatSize(freed)}`);
  kept.forEach((k) => messages.push(`kept ${k.path}, the worktree of closed issue #${k.issue}: ${k.reasons.join('; ')}`));
  return { removed, kept, freed, messages };
}
