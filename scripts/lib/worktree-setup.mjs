// What a new worktree gets beyond its dependencies. Implements "A new worktree runs the setup command" of the issue-folder
// specification: the optional `worktree.setup` command of relevo.yml, read from the BASE branch (never from the branch of an
// issue, which someone else may have changed), and, when there is none, the names of the files the main checkout has and the
// worktree lacks. It reads no file content.
//
// Every process goes through an injected runner (capture(cmd, args, { cwd }) -> stdout, throws when the command fails).

import { baseRef, localRefs } from './base-ref.mjs';
import { loadConfig } from './config.mjs';

const MAX_NAMES = 20;

/** The setup command written on the base branch, or null. Never throws: a base without a readable relevo.yml has none. */
export function readSetupCommand({ config, runner, mainPath }) {
  try {
    const text = runner.capture('git', ['show', `${baseRef(config, config.branches.base)}:relevo.yml`], { cwd: mainPath });
    const loaded = loadConfig(text);
    return loaded.ok ? loaded.config.worktree.setup : null;
  } catch {
    return null;
  }
}

/** The files that git ignores in the main checkout and that the worktree does not have, by name (folders collapse into one name). */
export function missingFiles({ mainPath, worktree, runner, exists }) {
  try {
    const out = runner.capture('git', ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory'], { cwd: mainPath });
    return out.split('\n').map((l) => l.trim()).filter(Boolean).filter((name) => !exists(`${worktree}/${name}`));
  } catch {
    return [];
  }
}

const firstLines = (err) => String(err.stderr ?? '').trim() || String(err.stdout ?? '').trim() || err.message;

/**
 * Prepare a worktree that was just created. Returns { status: 'none' | 'ok' | 'stop', messages }.
 * `stop` means the setup command failed: the caller removes the worktree and changes no label or comment.
 */
export function setupWorktree({ config, worktree, mainPath, runner, exists }) {
  const command = readSetupCommand({ config, runner, mainPath });
  if (!command) {
    const names = missingFiles({ mainPath, worktree, runner, exists });
    if (names.length === 0) return { status: 'none', messages: [] };
    const shown = names.slice(0, MAX_NAMES).join(', ') + (names.length > MAX_NAMES ? ` and ${names.length - MAX_NAMES} more` : '');
    return { status: 'none', messages: [`the main checkout has files that this new worktree lacks (names only, none was read): ${shown}. Declare worktree.setup in relevo.yml to prepare them`] };
  }
  try {
    runner.capture('sh', ['-c', command], { cwd: worktree });
  } catch (err) {
    return { status: 'stop', messages: [`the setup command failed (${command}): ${firstLines(err)}`] };
  }
  return { status: 'ok', messages: [`ran the setup command in ${worktree}`] };
}

/** True when a project that works on local refs only has no remote base to read the command from. */
export const setupReadsLocal = (config) => localRefs(config);
