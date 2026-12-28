#!/usr/bin/env node
// The spec engine of Relevo, for the openspec/ folder of the repository, without the OpenSpec command-line tool.
//   node scripts/spec.mjs archive <change> -y
//   exit 0: archived   exit 1: refused, nothing changed   exit 2: wrong arguments or a restricted file
//   exit 3: openspec/ changed and something is left to do by hand; the message says what

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { projectList } from './lib/guarded-fs.mjs';
import { RestrictedPathError } from './lib/restricted-paths.mjs';
import { archiveChange } from './lib/spec-engine/archive.mjs';
import { Incomplete } from './lib/spec-engine/files.mjs';

const [command, ...rest] = process.argv.slice(2);
const names = rest.filter((arg) => arg !== '-y' && arg !== '--yes');
if (command !== 'archive' || names.length !== 1 || names.length === rest.length) {
  console.error('usage: spec.mjs archive <change> -y');
  process.exit(2);
}

// As OpenSpec does, the nearest folder at or above this one that holds openspec/.
let root = process.cwd();
while (!existsSync(join(root, 'openspec')) && dirname(root) !== root) root = dirname(root);

try {
  const { archivedAs, specs, warnings, left } = archiveChange({ root, name: names[0], list: projectList(root) });
  for (const warning of warnings) console.log(`warning: ${warning}`);
  for (const { id, outcome, counts } of specs) {
    console.log(`${outcome === 'retire' ? 'retired' : 'updated'} openspec/specs/${id}/spec.md (+${counts.added} ~${counts.modified} -${counts.removed} renamed ${counts.renamed})`);
  }
  console.log(`archived "${names[0]}" as openspec/changes/archive/${archivedAs}`);
  if (left.length > 0) {
    console.error(`error: the change was archived, but this is left to remove by hand:\n  ${left.join('\n  ')}`);
    process.exit(3);
  }
} catch (err) {
  if (err instanceof Incomplete) {
    console.error(`error: ${err.message}`);
    process.exit(3);
  }
  console.error(`error: ${err.message}\nnothing was archived`);
  process.exit(err instanceof RestrictedPathError ? 2 : 1);
}
