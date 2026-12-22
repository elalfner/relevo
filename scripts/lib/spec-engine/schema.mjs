// Ported from OpenSpec 2.4.1, (c) 2025 Fission AI Inc, MIT License
// Whether OpenSpec can load the schema a change names, as far as openspec/ says: the built-in one, or one of
// openspec/schemas/. Schemas installed for a user are outside openspec/ and are never read.

import { join } from 'node:path';
import { Refusal, inside, lstatOrNull } from './files.mjs';
import { readYaml } from './yaml-block.mjs';

const BUILT_IN = 'spec-driven';
const MAX_ARTIFACTS = 1000;

const string = (value) => typeof value === 'string';
const text = (value) => string(value) && value !== '';
const texts = (value) => Array.isArray(value) && value.every(string);
const relativePath = (value) => text(value) && !/^([A-Za-z]:|[\\/])/.test(value) && !value.split(/[\\/]+/).includes('..') && !value.includes('\0');
const optional = (map, key, valid) => !map.has(key) || valid(map.get(key));

const artifact = (value) => value instanceof Map && text(value.get('id')) && relativePath(value.get('generates'))
  && string(value.get('description')) && relativePath(value.get('template'))
  && optional(value, 'instruction', string) && optional(value, 'requires', texts);

const apply = (value, ids) => value instanceof Map && texts(value.get('requires')) && value.get('requires').length > 0
  && value.get('requires').every((id) => ids.has(id))
  && optional(value, 'tracks', (tracks) => tracks === null || relativePath(tracks)) && optional(value, 'instruction', string);

function hasCycle(requires) {
  const state = new Map();
  const visit = (id) => {
    if (state.get(id) === 'done') return false;
    if (state.get(id) === 'open') return true;
    state.set(id, 'open');
    const found = requires.get(id).some(visit);
    state.set(id, 'done');
    return found;
  };
  return [...requires.keys()].some(visit);
}

function validSchema(document) {
  if (!(document instanceof Map) || !text(document.get('name'))) return false;
  const version = document.get('version');
  if (!Number.isSafeInteger(version) || version <= 0 || !optional(document, 'description', string)) return false;
  const artifacts = document.get('artifacts');
  if (!Array.isArray(artifacts) || artifacts.length === 0 || artifacts.length > MAX_ARTIFACTS || !artifacts.every(artifact)) return false;
  const requires = new Map(artifacts.map((a) => [a.get('id'), a.get('requires') ?? []]));
  if (requires.size !== artifacts.length || [...requires.values()].some((ids) => ids.some((id) => !requires.has(id)))) return false;
  return optional(document, 'apply', (value) => apply(value, requires)) && !hasCycle(requires);
}

/** Why OpenSpec, or this engine, cannot load the schema `name`; null when it can. */
export function schemaProblem(folder, name) {
  const unknown = `the schema "${name}" is not in openspec/schemas/, and this engine does not read the schemas installed for a user; archive the change with OpenSpec`;
  if (/^\.{0,2}$|[\\/]|^[A-Za-z]:|\.ya?ml$|\.(fork|init)-(backup|staging)-/.test(name)) return unknown;
  const schemas = join(folder.base, 'schemas');
  try {
    if (folder.entries(schemas).some((entry) => entry.name === name && (entry.isDirectory() || entry.isSymbolicLink()))) {
      const dir = folder.real(join(schemas, name));
      const file = join(dir, 'schema.yaml');
      // A schema.yaml that resolves outside its own folder is not the project's schema, for OpenSpec either.
      if (lstatOrNull(file) && inside(dir, folder.real(file))) {
        const { read, document, problem } = readYaml(folder.read(file));
        if (!read) return `the engine cannot read openspec/schemas/${name}/schema.yaml, at ${problem}; archive the change with OpenSpec`;
        return validSchema(document) ? null : `openspec/schemas/${name}/schema.yaml is not a valid schema`;
      }
    }
  } catch (err) {
    if (!(err instanceof Refusal)) throw err;
    return `the schema "${name}" cannot be read: ${err.message}`;
  }
  return name === BUILT_IN ? null : unknown;
}
