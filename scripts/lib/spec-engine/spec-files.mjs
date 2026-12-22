// Ported from OpenSpec 2.4.1, (c) 2025 Fission AI Inc, MIT License
// Which files under the specs/ folder of a change are delta specifications, and which would be silently left behind.

import { join } from 'node:path';
import { fileAt } from './files.mjs';
import { parseDeltaSpec } from './requirement-blocks.mjs';

const byCodePoint = (key) => (a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0);

/** Every file and link under `dir`, dot entries left out; links to folders are not followed. */
function walk(folder, dir, segments = []) {
  return folder.entries(dir).filter((entry) => !entry.name.startsWith('.')).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(folder, path, [...segments, entry.name]);
    return entry.isFile() || entry.isSymbolicLink() ? [{ name: entry.name, path, segments }] : [];
  });
}

export const hasAnyFileUnder = (folder, dir) => walk(folder, dir).length > 0;

/** Each `<capability>/spec.md`, sorted by capability. A spec.md at the root of specs/ belongs to none. */
export function discoverSpecFiles(folder, specsDir) {
  return walk(folder, specsDir)
    .filter((file) => file.name === 'spec.md' && file.segments.length > 0 && fileAt(file.path))
    .map((file) => ({ id: file.segments.join('/'), path: file.path }))
    .sort(byCodePoint('id'));
}

/** Markdown files with delta sections that the archive never reads. */
export function findUnreadDeltaFiles(folder, specsDir) {
  return walk(folder, specsDir)
    .filter((file) => file.name !== 'spec.md' && file.name.toLowerCase().endsWith('.md') && fileAt(file.path))
    .filter((file) => Object.values(parseDeltaSpec(folder.read(file.path)).sectionPresence).some(Boolean))
    .map((file) => [...file.segments, file.name].join('/'))
    .sort();
}
