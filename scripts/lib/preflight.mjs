// The checks `go` makes before it claims work or creates a branch, in one place.
// Implements "Go checks its environment before changing anything" of the go specification.
//
// Everything outside the process is injected, so the checks can be tested without OpenSpec, git or GitHub:
//   readConfig() -> the text of relevo.yml (throws when it cannot be read)
//   run(command, args) -> { status, stdout, stderr }
//   installed(path) -> true when the file is still as the preparation (the install step of the job, `worktree.setup`, a local
//                      build) left it before the agent started (see tree-baseline.mjs); optional, and without it every change counts

import { parseStatus } from './checkout-check.mjs';
import { loadConfig } from './config.mjs';
import { githubAccess, isRemote } from './gh-web.mjs';
import { OPENSPEC_MINIMUM, OPENSPEC_UPGRADE, openspecTooOld } from './openspec-version.mjs';

export const CHECKS = ['config', 'openspec', 'openspec-root', 'clean-tree', 'gh'];
export const DEFAULT_CHECKS = ['config', 'openspec', 'openspec-root', 'clean-tree'];

const pass = (check) => ({ check, ok: true });
const fail = (check, message, fix) => ({ check, ok: false, message, fix });

function checkConfig({ readConfig }) {
  let text;
  try {
    text = readConfig();
  } catch {
    return fail('config', 'relevo.yml was not found', 'run /relevo:init to create it');
  }
  const loaded = loadConfig(text);
  if (loaded.ok) return pass('config');
  return fail('config', `relevo.yml is not valid:\n${loaded.errors.map((e) => `  - ${e.message}`).join('\n')}`, 'fix it, and check it with node scripts/validate-config.mjs relevo.yml');
}

function checkOpenspec({ run }) {
  const r = run('openspec', ['--version']);
  if (r.status === 0) {
    const old = openspecTooOld(r.stdout);
    return old === null ? pass('openspec') : fail('openspec', `OpenSpec ${old} is older than ${OPENSPEC_MINIMUM}, the oldest version that Relevo works with. Stop here`, `upgrade it with \`${OPENSPEC_UPGRADE}\` (Node.js 20.19 or newer)`);
  }
  return fail('openspec', 'the OpenSpec command line does not run. Stop here: do not go on from memory and do not write anything under openspec/changes/ by hand', 'install it with `npm install --global @fission-ai/openspec` (Node.js 20.19 or newer), or run /relevo:doctor');
}

function checkOpenspecRoot({ run }) {
  const r = run('openspec', ['list', '--json']);
  let root = null;
  try {
    root = JSON.parse(r.stdout || '{}').root ?? null;
  } catch {
    root = null;
  }
  // `root: null` is OpenSpec's own answer for "no openspec/ directory here"; it also exits with an error.
  return root && typeof root === 'object' ? pass('openspec-root') : fail('openspec-root', 'OpenSpec finds no root for this repository', 'run /relevo:doctor (and openspec init if the project is not set up)');
}

function checkCleanTree({ run, installed }) {
  // `-z`: each name as it is, as it was recorded (git quotes some otherwise). Each new file by name: a new folder listed as one
  // line could not be matched with what was recorded.
  const r = run('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
  if (r.status !== 0) return fail('clean-tree', 'git could not read the working tree', 'run it inside the repository');
  // A file that the install step of the job rewrote before the agent started (a lockfile, `analysis_options.yaml`) is not
  // somebody's uncommitted work, so it does not stop the run; a file changed after that still does.
  const lines = parseStatus(r.stdout)
    .filter(({ path }) => !(installed && installed(path)))
    // A name with a line break would pass for a line of its own.
    .map(({ code, path }) => `${code} ${/[\u0000-\u001f\u007f]/.test(path) ? JSON.stringify(path) : path}`);
  if (lines.length === 0) return pass('clean-tree');
  const shown = lines.slice(0, 5).map((l) => `  ${l}`).join('\n');
  return fail('clean-tree', `the working tree has uncommitted changes:\n${shown}${lines.length > 5 ? `\n  ... and ${lines.length - 5} more` : ''}`, 'commit or stash them first');
}

// In a session on the web the sign-in status of `gh` fails with a token that works (it asks GraphQL), so access is judged by
// reading the repository over REST, as `gh-web.mjs --access` does.
function checkGh({ run, env }) {
  if (isRemote(env)) {
    const call = (command) => (args) => {
      const r = run(command, args);
      if (r.status !== 0) throw Object.assign(new Error(r.stderr || 'the command failed'), { stderr: r.stderr, stdout: r.stdout });
      return r.stdout;
    };
    const access = githubAccess({ env, api: call('gh'), git: call('git') });
    return access.ok ? pass('gh') : fail('gh', `this web session cannot reach GitHub: ${access.message}`, 'check that the session has a GitHub token that can read the repository');
  }
  return run('gh', ['auth', 'status']).status === 0 ? pass('gh') : fail('gh', 'the GitHub command line is not signed in', 'run gh auth login');
}

const IMPLEMENTATION = { config: checkConfig, openspec: checkOpenspec, 'openspec-root': checkOpenspecRoot, 'clean-tree': checkCleanTree, gh: checkGh };

/** Run the named checks, in order. Returns { ok, results: [{ check, ok, message?, fix? }] }. */
export function runPreflight({ checks = DEFAULT_CHECKS, readConfig, run, installed, env = process.env }) {
  const unknown = checks.filter((c) => !IMPLEMENTATION[c]);
  if (unknown.length > 0) throw new Error(`unknown check "${unknown[0]}": expected one of ${CHECKS.join(', ')}`);
  const results = checks.map((check) => IMPLEMENTATION[check]({ readConfig, run, installed, env }));
  return { ok: results.every((r) => r.ok), results };
}

export function formatPreflight({ ok, results }) {
  if (ok) return `preflight ok (${results.map((r) => r.check).join(', ')})`;
  return results.filter((r) => !r.ok).map((r) => `${r.check}: ${r.message}\n  fix: ${r.fix}`).join('\n');
}
