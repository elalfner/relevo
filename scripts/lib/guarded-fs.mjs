// `readFileSync` for the command-line scripts of Relevo: the same call, except that a restricted file is never opened.
// Implements "Scripts of Relevo do not read or publish restricted files" of the security specification. The check is by
// path name and runs before the file is touched; a script that was handed `.env` by mistake stops with exit 2 and a
// message that names the path, never its content. A recorded list that cannot be read ends the script too. Only the entry
// points in scripts/ import this module, because it ends the process: a library function that needs the check calls
// `assertNotRestricted` itself and lets its caller decide.

import { existsSync, readFileSync as nodeReadFileSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { RestrictedPathError, assertNotRestricted, restrictedListFromText } from './restricted-paths.mjs';
import { withRunList } from './run-list.mjs';
import { progressDir } from './worktree-path.mjs';

let cached = null;
let recordStatus = 2;
let recordAnswer = null;

/** The exit code for a record that cannot be read, for a script where 2 means something else than "could not run". */
export function refusesWith(status) {
  recordStatus = status;
}

/**
 * For a script whose contract is exit 0: a record that cannot be read still ends it and is said, but not as a failure.
 * `answer(reason)` prints what the script documents for a case it cannot decide; it must not read through this module.
 */
export function neverFails(answer = null) {
  recordStatus = 0;
  recordAnswer = answer;
}

/** `withRunList` for an entry point: a record that cannot be read ends the script with one message, never a stack trace. */
export function runList(list, dir) {
  try {
    return withRunList(list, dir);
  } catch (err) {
    // A caller's own `catch` must not go on without the list, so the process ends here.
    console.error(`error: ${err.message}`);
    recordAnswer?.(err.message);
    process.exit(recordStatus);
  }
}

/** The list in force here: the base plus `restricted_paths` of relevo.yml, valid or not as a whole, and that of the run. */
export function projectList(cwd = process.cwd()) {
  if (cached?.cwd === cwd) return cached.list;
  let text = '';
  const file = resolve(cwd, 'relevo.yml');
  if (existsSync(file)) {
    try {
      text = nodeReadFileSync(file, 'utf8');
    } catch { /* an unreadable relevo.yml leaves the base list */ }
  }
  const list = runList(restrictedListFromText(text), progressDir({ cwd }));
  cached = { cwd, list };
  return list;
}

/**
 * The path as the list sees it: resolved against the working folder (so `a/./b`, `a//b`, `a/../a/b` and `../<folder>/a/b`
 * are the same name) and relative to it when it is inside. The folders of the path are resolved through links (a temporary
 * folder is under /private on macOS) but the file itself is not: a symbolic link to a restricted file is not followed.
 */
function seen(path, cwd) {
  const real = (p) => {
    try {
      return realpathSync(p);
    } catch {
      return p;
    }
  };
  const absolute = resolve(cwd, path);
  const rel = relative(real(cwd), join(real(dirname(absolute)), basename(absolute)));
  return rel === '' || rel.startsWith('..') || isAbsolute(rel) ? absolute : rel;
}

/** Throws RestrictedPathError for a restricted path. File descriptors (0 for stdin) and non-strings pass. */
export function guardPath(path, cwd = process.cwd()) {
  if (typeof path !== 'string' && !(path instanceof URL)) return;
  const name = path instanceof URL ? path.pathname : path;
  assertNotRestricted(seen(name, cwd), projectList(cwd));
}

/** Same as `fs.readFileSync`, but a restricted file ends the script (exit 2) before it is opened, and so does a record that cannot be read. */
export function readFileSync(path, ...rest) {
  try {
    guardPath(path);
  } catch (err) {
    console.error(`error: ${err.message}`);
    process.exit(err instanceof RestrictedPathError ? 2 : recordStatus);
  }
  return nodeReadFileSync(path, ...rest);
}
