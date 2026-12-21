// Ported from OpenSpec 2.4.1, (c) 2025 Fission AI Inc, MIT License
// The markers of .openspec.yaml that change what an archive does. OpenSpec reads the file with a YAML library; this
// reads only the flat form OpenSpec writes, and treats a marker in any other form as one it cannot honor.

import { join } from 'node:path';
import { Refusal, lstatOrNull } from './files.mjs';

const METADATA_FILENAME = '.openspec.yaml';

const LINE = /^([A-Za-z][\w-]*):(?: +(?:'([^'\\]*)'|"([^"\\]*)"|([A-Za-z0-9](?:[\w./ -]*[\w./-])?)))?(?: +#.*)? *$/;
const BOOLEANS = { true: true, True: true, TRUE: true, false: false, False: false, FALSE: false };

/** The keys of a flat metadata file, or null when the file is more than that. */
function flatKeys(text) {
  const keys = new Map();
  let list = null;
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (/^\s*(#.*)?$/.test(line)) continue;
    if (list === 'affected_areas' && /^ {2}- [A-Za-z][\w./-]*$/.test(line)) continue;
    const found = LINE.exec(line);
    if (!found || keys.has(found[1])) return null;
    const [, key, single, double, plain] = found;
    const quoted = single ?? double;
    let value = quoted ?? (plain === undefined ? null : BOOLEANS[plain] ?? plain);
    if (typeof plain === 'string' && /^(null|Null|NULL|[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?|0x[\da-fA-F]+|0o[0-7]+)$/.test(plain)) value = Number.NaN;
    list = value === null ? key : null;
    if (list === 'affected_areas') value = [];
    keys.set(key, value);
  }
  return keys;
}

const text = (value) => typeof value === 'string' && value !== '';
const VALID = {
  schema: text,
  created: (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value),
  goal: text,
  affected_areas: Array.isArray,
  initiative: () => false,
  skip_specs: (value) => typeof value === 'boolean',
  retire_capabilities: (value) => typeof value === 'boolean'
};

/** A marker is `declared`, not declared, or `unhonorable`: written but in metadata that cannot be trusted. */
export function readMarkers(folder, changeDir) {
  const path = join(changeDir, METADATA_FILENAME);
  const raw = folder.readIfAny(path) ?? '';
  const keys = flatKeys(raw);
  const presetLine = /(^|[{,])\s*(['"]?)preset\2\s*:/m;
  if (keys ? keys.has('preset') : presetLine.test(raw)) throw new Refusal(`${METADATA_FILENAME} names a preset, which this engine does not read; archive the change with OpenSpec`);
  const honored = keys !== null && keys.get('schema') === 'spec-driven'
    && [...keys].every(([key, value]) => !VALID[key] || VALID[key](value))
    && !lstatOrNull(join(folder.base, 'schemas', 'spec-driven'));
  const marker = (name) => {
    if (keys && (keys.get(name) === false || !keys.has(name))) return { declared: false, unhonorable: false };
    if (!keys && !raw.includes(name)) return { declared: false, unhonorable: false };
    return { declared: honored && keys.get(name) === true, unhonorable: !honored };
  };
  return { skipSpecs: marker('skip_specs'), retireCapabilities: marker('retire_capabilities') };
}
