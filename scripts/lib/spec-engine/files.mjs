// Access to the openspec/ folder. Every path is checked with its links resolved before it is read or written, so
// nothing outside openspec/ is ever touched, and a restricted file is never opened.

import { lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { assertNotRestricted } from '../restricted-paths.mjs';

export class Refusal extends Error {
  constructor(message) {
    super(message);
    this.name = 'Refusal';
  }
}

/** A failure that left openspec/ changed: its message says what is left to do. */
export class Incomplete extends Error {
  constructor(message) {
    super(message);
    this.name = 'Incomplete';
  }
}

export const inside = (folder, path) => path === folder || path.startsWith(folder + sep);

const statOrNull = (stat, path) => {
  try {
    return stat(path);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return null;
    throw err;
  }
};
export const lstatOrNull = (path) => statOrNull(lstatSync, path);
export const fileAt = (path) => statOrNull(statSync, path)?.isFile() === true;

/** `root` is the folder that holds openspec/; `list` is the list of restricted files of the project. */
export function openFolder(root, list) {
  const nominal = join(resolve(root), 'openspec');
  if (statOrNull(statSync, nominal)?.isDirectory() !== true) throw new Refusal(`there is no openspec/ folder in ${resolve(root)}`);
  const base = realpathSync(nominal);

  /** The real location of a path, existing or not; refuses one that leaves openspec/. */
  const real = (path) => {
    let existing = resolve(path);
    const missing = [];
    while (!lstatOrNull(existing)) {
      missing.unshift(basename(existing));
      existing = dirname(existing);
    }
    let resolved;
    try {
      resolved = join(realpathSync(existing), ...missing);
    } catch (err) {
      if (err.code !== 'ENOENT' && err.code !== 'ELOOP') throw err;
      throw new Refusal(`${existing} is a link that cannot be followed`);
    }
    if (!inside(base, resolved)) throw new Refusal(`${path} leads outside openspec/`);
    return resolved;
  };

  const project = realpathSync(resolve(root));
  /** The names of a real path for the list of restricted files: under openspec/ and from the project root. */
  const namesOf = (path) => {
    const fromRoot = relative(project, path);
    return [join('openspec', relative(base, path)), fromRoot.startsWith('..') || isAbsolute(fromRoot) ? path : fromRoot];
  };

  /** Refuses a restricted file by every name it goes by, before it is touched; returns where it resolves. */
  const guard = (path, ...names) => {
    const target = real(path);
    for (const name of [...names, ...namesOf(resolve(path)), ...namesOf(target)]) assertNotRestricted(name, list);
    return target;
  };

  const read = (path) => readFileSync(guard(path), 'utf8');

  /** The text of a file, or undefined when there is none. */
  const readIfAny = (path) => {
    guard(path);
    return statOrNull(statSync, path) ? read(path) : undefined;
  };

  const entries = (dir) => {
    real(dir);
    try {
      return readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
  };

  return { base, real, guard, namesOf, read, readIfAny, entries };
}
