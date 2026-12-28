// Ported from OpenSpec 2.4.1, (c) 2025 Fission AI Inc, MIT License
// The markers of .openspec.yaml that change what an archive does. A marker in a file that cannot be read, or that
// holds a value OpenSpec rejects, is one that cannot be honored.

import { join } from 'node:path';
import { Refusal } from './files.mjs';
import { schemaProblem } from './schema.mjs';
import { readYaml } from './yaml-block.mjs';

const METADATA_FILENAME = '.openspec.yaml';

const text = (value) => typeof value === 'string' && value !== '';
const kebab = (value) => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
// What OpenSpec's schema of the file accepts for each key it knows; it ignores the others.
const VALID = {
  schema: text,
  created: (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value),
  goal: text,
  affected_areas: (value) => Array.isArray(value) && value.every(text),
  initiative: (value) => value instanceof Map && value.size === 2 && kebab(value.get('store')) && kebab(value.get('id')),
  skip_specs: (value) => typeof value === 'boolean',
  retire_capabilities: (value) => typeof value === 'boolean'
};

/** Why OpenSpec would not honor a marker of this metadata; null when it would. */
function flaw(folder, keys) {
  const rejected = [...keys].find(([key, value]) => Object.hasOwn(VALID, key) && !VALID[key](value));
  if (rejected) return `it holds a "${rejected[0]}" that OpenSpec rejects`;
  if (!keys.has('schema')) return 'it has no "schema:"';
  return schemaProblem(folder, keys.get('schema'));
}

/**
 * A marker is `declared`, not declared, or `unhonorable`: written but in metadata that cannot be trusted, with the
 * `reason`. `unreadable` says where and why when the engine cannot read the file at all.
 */
export function readMarkers(folder, changeDir) {
  const path = join(changeDir, METADATA_FILENAME);
  const raw = folder.readIfAny(path) ?? '';
  const { read, document, problem } = readYaml(raw);
  const keys = document instanceof Map ? document : new Map();
  // In a file that cannot be read, a key counts when it opens a line, as OpenSpec looks for it, or a flow mapping.
  const mentioned = (name) => new RegExp(`(^|[{,])\\s*(['"]?)${name}\\2\\s*:`, 'm').test(raw);
  if (read ? keys.has('preset') : mentioned('preset')) throw new Refusal(`${METADATA_FILENAME} names a preset, which this engine does not read; archive the change with OpenSpec`);
  const unreadable = read ? null : `the engine cannot read ${METADATA_FILENAME}, at ${problem}; correct it, or archive the change with OpenSpec`;
  const marker = (name) => {
    const plain = { declared: false, unhonorable: false };
    if (!read) return mentioned(name) ? { declared: false, unhonorable: true, reason: unreadable } : plain;
    if (!keys.has(name) || keys.get(name) === false) return plain;
    const reason = flaw(folder, keys);
    return reason === null ? { declared: keys.get(name) === true, unhonorable: false } : { declared: false, unhonorable: true, reason };
  };
  return { skipSpecs: marker('skip_specs'), retireCapabilities: marker('retire_capabilities'), unreadable };
}
