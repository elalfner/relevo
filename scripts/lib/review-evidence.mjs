// Keeps the evidence of a review that is over apart from the next one. Implements "Evidence of a review that is over is kept apart".
import { existsSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';

// What stays where it is: the earlier evidence itself and the record of the servers the agent started (they still run from here).
const STAYS = new Set(['previous', 'servers.json', 'servers']);

/** The folder under `<dir>/previous/` for `name`, never one that exists: `name`, then `name-2`, `name-3`... */
export function freeFolder(dir, name) {
  const base = join(dir, 'previous');
  let candidate = join(base, name);
  for (let n = 2; existsSync(candidate); n += 1) candidate = join(base, `${name}-${n}`);
  return candidate;
}

/** Moves every file of the evidence folder `dir`, except what stays, to a new folder of `previous/`. Nothing is overwritten or deleted. Returns that folder. */
export function moveAside(dir, name) {
  const target = freeFolder(dir, String(name).replace(/[^A-Za-z0-9._-]/g, '_'));
  mkdirSync(target, { recursive: true });
  readdirSync(dir).filter((f) => !STAYS.has(f)).forEach((f) => renameSync(join(dir, f), join(target, f)));
  return target;
}
