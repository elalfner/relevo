// Ported from OpenSpec 2.4.1, (c) 2025 Fission AI Inc, MIT License
// `archive <change> -y`: every check that makes OpenSpec stop runs first, then the specifications are written and the
// change folder moves to the archive. A refusal or a failed write leaves openspec/ as it was, or says what it changed.

import { closeSync, cpSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, rmdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { isRestricted } from '../restricted-paths.mjs';
import { SPEC_NO_REQUIREMENTS } from './constants.mjs';
import { Incomplete, Refusal, inside, lstatOrNull, openFolder } from './files.mjs';
import { matchLineEnding } from './line-endings.mjs';
import { buildUpdatedSpec } from './merge.mjs';
import { readMarkers } from './metadata.mjs';
import { discoverSpecFiles, hasAnyFileUnder } from './spec-files.mjs';
import { deltaErrors, specErrors, validatesDeltas } from './validate.mjs';
import { readYaml } from './yaml-block.mjs';

const CHANGE_MARKERS = ['.openspec.yaml', 'proposal.md', 'tasks.md', 'design.md'];

function localDate(date = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

function changeFolder(folder, changesDir, name) {
  if (!name || name === '.' || name === '..' || name === 'archive' || name.startsWith('-') || /[\\/]/.test(name)) {
    throw new Refusal(`"${name ?? ''}" is not the name of a change`);
  }
  const changeDir = join(changesDir, name);
  folder.real(changesDir);
  const stat = lstatOrNull(changeDir);
  if (stat?.isSymbolicLink()) throw new Refusal(`change "${name}" is a symbolic link; replace it with a real folder`);
  if (!stat?.isDirectory()) throw new Refusal(`change "${name}" not found (or already archived)`);
  return changeDir;
}

const projectConfig = (folder) => folder.readIfAny(join(folder.base, 'config.yaml')) ?? folder.readIfAny(join(folder.base, 'config.yml')) ?? '';

/** Whether a schema other than the built-in one can apply to a change of this project. */
function hasOwnSchema(folder) {
  const named = /^schema:[ \t]*['"]?([\w.-]+)/m.exec(projectConfig(folder))?.[1];
  return (named !== undefined && named !== 'spec-driven') || folder.entries(join(folder.base, 'schemas')).some((e) => e.isDirectory());
}

/** A folder that only wraps other changes would take them to the archive unfinished. */
function refuseWrapper(folder, changeDir, name) {
  const isChange = (dir) => CHANGE_MARKERS.some((file) => folder.entries(dir).some((e) => e.name === file && !e.isDirectory()))
    || hasAnyFileUnder(folder, join(dir, 'specs'));
  const folders = (dir) => folder.entries(dir).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => join(dir, e.name));
  const wraps = (dir, depth) => depth <= 3 && folders(dir).some((child) => isChange(child) || wraps(child, depth + 1));
  const ownFile = folder.entries(changeDir).some((e) => !e.isDirectory() && !e.name.startsWith('.'));
  if (isChange(changeDir) || ownFile) return;
  if (wraps(changeDir, 1)) throw new Refusal(`"${name}" is not a change: it is a folder that wraps other changes`);
  // What a schema of the project generates also makes a subfolder a change, and only OpenSpec reads those schemas.
  if (hasOwnSchema(folder) && folders(changeDir).some((child) => hasAnyFileUnder(folder, child))) {
    throw new Refusal(`"${name}" may be a folder that wraps other changes, and this engine does not read the project's schemas; archive the change with OpenSpec`);
  }
}

/** Refuses a change that holds a link out of openspec/. */
function checkLinks(folder, dir) {
  for (const entry of folder.entries(dir)) {
    const path = join(dir, entry.name);
    if (entry.isSymbolicLink()) folder.real(path);
    else if (entry.isDirectory()) checkLinks(folder, path);
  }
}

/** Preset links in the project's configuration can stop OpenSpec, and this engine cannot tell whether they would. */
function refusePresets(folder) {
  const raw = projectConfig(folder);
  const { read, document, problem } = readYaml(raw);
  if (!read) {
    if (!/(^|[{,])\s*(['"]?)presets\2\s*:/m.test(raw)) return;
    throw new Refusal(`openspec/config.yaml has a "presets" key and this engine cannot read the file, at ${problem}; archive the change with OpenSpec`);
  }
  // No key, an empty value and an empty list link nothing.
  const presets = document instanceof Map ? document.get('presets') ?? [] : [];
  if (!Array.isArray(presets) || presets.length > 0) throw new Refusal('openspec/config.yaml links presets, which this engine does not read; archive the change with OpenSpec');
}

const onlyNoRequirements = (errors) => errors.length > 0 && errors.every((message) => message === SPEC_NO_REQUIREMENTS);
const operations = ({ added, modified, removed, renamed }) => added + modified + removed + renamed;

/** What stands between an emptied specification and its retirement, never asking for a marker that is written. */
function retirementHint({ declared, unhonorable, reason, unreadable }, kept) {
  const lines = [];
  if (kept) lines.push(`to retire it, first move or delete: ${kept}`);
  if (unhonorable) lines.push(`.openspec.yaml sets retire_capabilities but it cannot be honored: ${reason}`);
  else if (unreadable) lines.push(`to retire it, retire_capabilities has to be read, but ${unreadable}`);
  else if (!declared && !kept) lines.push('to retire it, set retire_capabilities: true in the change\'s .openspec.yaml');
  return lines.map((line) => `\n  ${line}`).join('');
}

/** What the archive would do to each capability; throws every reason to refuse, of every capability. */
function plan(folder, changeDir, specsDir, name, retirement) {
  const planned = [];
  const problems = [];
  for (const { id, path } of discoverSpecFiles(folder, join(changeDir, 'specs'))) {
    const target = join(specsDir, ...id.split('/'), 'spec.md');
    // The folder that holds the file has to be inside openspec/ too: a write, a rename or a removal happens in it.
    folder.guard(join(folder.real(dirname(target)), 'spec.md'), join('openspec', 'specs', ...id.split('/'), 'spec.md'));
    const previous = folder.readIfAny(target);
    let built;
    try {
      built = buildUpdatedSpec({ id, source: folder.read(path), target: previous }, name);
    } catch (err) {
      problems.push(err.message);
      continue;
    }
    let outcome = 'write';
    if (retirement.declared && built.noRequirementBlocks && built.unaccountedContent.length === 0 && onlyNoRequirements(specErrors(id, built.rebuilt))) {
      if (previous === undefined) outcome = 'skip';
      else if (built.counts.removed > 0) outcome = 'retire';
    }
    if (outcome === 'write') {
      const errors = specErrors(id, built.rebuilt);
      if (errors.length > 0) {
        const kept = built.unaccountedContent.slice(0, 3).map((line) => `"${line}"`).join(', ');
        const hint = !built.noRequirementBlocks || previous === undefined ? '' : retirementHint(retirement, kept);
        problems.push(`the rebuilt specification of ${id} is not valid:\n  ${errors.join('\n  ')}${hint}`);
      }
    }
    planned.push({ id, target, previous, outcome, built });
  }
  if (problems.length > 0) throw new Refusal(problems.join('\n'));
  return planned;
}

/** The writes and deletions of a plan, each checked before the first one happens. */
function mutations(folder, specsDir, planned) {
  const specsReal = folder.real(specsDir);
  const owners = new Map();
  const list = planned.filter(({ outcome, built }) => outcome === 'retire' || (outcome === 'write' && operations(built.counts) > 0));
  for (const item of list) {
    const real = folder.real(item.target);
    const stat = lstatOrNull(real) && statSync(real);
    const identity = stat ? `${stat.dev}:${stat.ino}` : real;
    if (owners.has(identity)) throw new Refusal(`${owners.get(identity)} and ${item.id} resolve to the same specification file`);
    owners.set(identity, item.id);
    if (item.outcome === 'retire' && !lstatSync(item.target).isSymbolicLink() && !inside(specsReal, real)) {
      throw new Refusal(`cannot retire ${item.id}: its spec.md resolves outside openspec/specs/`);
    }
  }
  return list;
}

/** Removes the empty folders below `boundary`, never that one and never through a link; says which it could not. */
function prune(dir, boundary, warnings = []) {
  for (let current = dir; current !== boundary && current.startsWith(boundary + sep); current = dirname(current)) {
    try {
      if (lstatSync(current).isSymbolicLink() || !inside(boundary, realpathSync(current)) || readdirSync(current).length > 0) return;
      rmdirSync(current);
    } catch (err) {
      if (err.code !== 'ENOENT' && err.code !== 'ENOTEMPTY') warnings.push(`could not remove the empty folder ${current}; remove it by hand (${err.message})`);
      return;
    }
  }
}

/**
 * A file of the change that a copy may not open or write: restricted by its name or where it resolves, in the change or
 * in the archive. Links are entries of the change: they are copied as links and never followed.
 */
function restrictedFile(folder, from, to, list) {
  const roots = [from, folder.real(from), to, folder.real(to)];
  const search = (segments) => {
    for (const entry of folder.entries(join(from, ...segments))) {
      const inner = [...segments, entry.name];
      const found = roots.flatMap((root) => folder.namesOf(join(root, ...inner))).find((path) => isRestricted(path, list))
        ?? (entry.isDirectory() ? search(inner) : undefined);
      if (found) return found;
    }
    return undefined;
  };
  return search([]);
}

// Windows refuses to rename a folder that something is watching, and a mount can separate the two folders.
const needsCopy = (err) => err.code === 'EPERM' || err.code === 'EXDEV';

/** Moves the change to the archive. Returns what is left to remove when it was copied and could not be removed. */
function move(from, to) {
  try {
    renameSync(from, to);
    return undefined;
  } catch (err) {
    if (!needsCopy(err)) throw err;
  }
  // Made here, so that what is removed after a failure is only what this run wrote.
  mkdirSync(to);
  try {
    cpSync(from, to, { recursive: true, verbatimSymlinks: true, errorOnExist: true, force: false });
  } catch (err) {
    try {
      rmSync(to, { recursive: true, force: true });
    } catch (cleanup) {
      throw new Incomplete(`${err.message}\nthe specifications are as before, but the partial copy at ${to} could not be removed (${cleanup.message}); delete it before archiving again`);
    }
    throw err;
  }
  try {
    rmSync(from, { recursive: true });
    return undefined;
  } catch (err) {
    // Part of the source may be gone, so the complete copy and the specifications stay.
    return `${from}, which is complete in ${to} (${err.message})`;
  }
}

/** Moves a change that holds a restricted file, which only a rename may do: unlike a copy, it opens no file. */
function renameOnly(from, to, restricted) {
  try {
    renameSync(from, to);
  } catch (err) {
    if (!needsCopy(err)) throw err;
    throw new Refusal(`${restricted} is a restricted file, so the change cannot be copied to the archive, and it cannot be renamed (${err.message})`);
  }
}

/** Writes the specifications and moves the change. Returns what a cleanup after that could not remove. */
function apply(folder, specsDir, list, { changeDir, destination, restricted }) {
  const undo = [];
  const left = [];
  const warnings = [];
  const uncleaned = [];
  try {
    // A change that cannot be copied is renamed before the first write, so that a refusal changes nothing.
    if (restricted) {
      renameOnly(changeDir, destination, restricted);
      undo.push([`${changeDir} (now ${destination})`, () => renameSync(destination, changeDir)]);
    }
    // Every write comes before the first deletion, as in OpenSpec.
    for (const { target, previous, built } of list.filter((m) => m.outcome === 'write')) {
      const file = folder.real(target);
      const before = previous === undefined ? undefined : readFileSync(file);
      let existing = dirname(file);
      while (!lstatOrNull(existing)) existing = dirname(existing);
      undo.push([file, () => {
        if (before === undefined) {
          if (lstatOrNull(file)) rmSync(file);
          prune(dirname(file), existing, uncleaned);
        } else if (!readFileSync(file).equals(before)) writeFileSync(file, before);
      }]);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(file, previous === undefined ? built.rebuilt : matchLineEnding(built.rebuilt, previous));
    }
    for (const { target } of list.filter((m) => m.outcome === 'retire')) {
      const aside = `${target}.retiring-${process.pid}`;
      renameSync(target, aside);
      undo.push([`${target} (kept as ${aside})`, () => renameSync(aside, target)]);
    }
    const source = restricted ? undefined : move(changeDir, destination);
    if (source) left.push(source);
  } catch (err) {
    const stuck = [];
    for (const [path, step] of undo.reverse()) {
      try {
        step();
      } catch (cause) {
        stuck.push(`${path}: ${cause.message}`);
      }
    }
    if (stuck.length === 0 && uncleaned.length === 0) throw err;
    throw new Incomplete(`${err.message}\nopenspec/ was changed and could not be put back; restore by hand:\n  ${[...stuck, ...uncleaned].join('\n  ')}`);
  }
  for (const { target } of list.filter((m) => m.outcome === 'retire')) {
    const aside = `${target}.retiring-${process.pid}`;
    try {
      unlinkSync(aside);
    } catch (err) {
      left.push(`${aside}, the retired specification (${err.message})`);
      continue;
    }
    prune(dirname(target), specsDir, warnings);
  }
  return { left, warnings };
}

/** Everything the archive would do, or every reason to refuse it. Changes nothing. */
function prepare(folder, name, today, list) {
  const changesDir = join(folder.base, 'changes');
  const specsDir = folder.real(join(folder.base, 'specs'));
  const archiveDir = join(changesDir, 'archive');
  const changeDir = changeFolder(folder, changesDir, name);
  if (lstatOrNull(archiveDir) && !inside(folder.real(changesDir), folder.real(archiveDir))) throw new Refusal('openspec/changes/archive leads outside openspec/changes/');

  refuseWrapper(folder, changeDir, name);
  checkLinks(folder, changeDir);
  refusePresets(folder);
  const { skipSpecs, retireCapabilities, unreadable } = readMarkers(folder, changeDir);
  if (validatesDeltas(folder, changeDir, skipSpecs)) {
    const errors = deltaErrors(folder, changeDir, skipSpecs, unreadable);
    if (errors.length > 0) throw new Refusal(`the deltas of "${name}" are not valid:\n  ${errors.join('\n  ')}`);
  }

  const archiveName = /^\d{4}-\d{2}-\d{2}-/.test(name) ? name : `${today}-${name}`;
  const destination = join(archiveDir, archiveName);
  if (lstatOrNull(destination)) throw new Refusal(`archive "${archiveName}" already exists`);
  folder.guard(destination);
  const planned = plan(folder, changeDir, specsDir, name, { ...retireCapabilities, unreadable });
  const changes = mutations(folder, specsDir, planned);
  const restricted = restrictedFile(folder, changeDir, destination, list);
  return { specsDir, archiveDir, changeDir, destination, restricted, archiveName, planned, changes };
}

/**
 * Archives one change of the openspec/ folder in `root`. Returns the archive name, what changed, the warnings and, in
 * `left`, what has to be removed by hand because it could not be once the change was archived.
 */
export function archiveChange({ root, name, list, today = localDate() }) {
  const folder = openFolder(root, list);
  // A first pass refuses without touching anything. What is applied is read again under the lock, so that nothing
  // another archive wrote in between is lost.
  const { archiveDir } = prepare(folder, name, today, list);
  const made = mkdirSync(archiveDir, { recursive: true });
  const lock = join(archiveDir, '.openspec-archive.lock');
  let claim;
  try {
    claim = openSync(lock, 'wx');
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
    throw new Refusal(`another archive is running; if none is, remove ${lock}`);
  }
  let done;
  let failure;
  try {
    done = prepare(folder, name, today, list);
    done.after = apply(folder, done.specsDir, done.changes, done);
  } catch (err) {
    failure = err;
  }
  const notes = [];
  closeSync(claim);
  try {
    unlinkSync(lock);
  } catch (err) {
    notes.push(`could not remove ${lock}; remove it by hand (${err.message})`);
  }
  // An archive folder that was made for a change that did not get there goes again.
  if (made && !done?.after) prune(archiveDir, dirname(made), notes);
  if (failure) {
    if (notes.length === 0) throw failure;
    throw new Incomplete(`${failure.message}\n${notes.join('\n')}`);
  }
  const { archiveName, planned, changes, after } = done;
  return {
    archivedAs: archiveName,
    specs: changes.map(({ id, outcome, built }) => ({ id, outcome, counts: built.counts })),
    warnings: [...planned.flatMap(({ built }) => built.warnings), ...after.warnings, ...notes],
    left: after.left
  };
}
