// The dependencies of a new worktree. Implements "A new worktree of a local build gets the dependencies of its platform"
// and "A build whose dependencies cannot be installed stops before the developer" of the execution-modes specification.
//
// A worktree made for a local build has no installed dependencies, so analysis and tests cannot run. This module decides
// whether the platform of the issue needs an installation (`planInstall`, pure), runs it from the lock file with the
// install scripts disabled (`installDependencies`) and joins both to the issue (`prepareDependencies`).
// Everything that touches the machine is injected:
//   kind(path) -> 'missing' | 'link' | 'present'     readFile(path) -> text or null     unlink(path)
//   capture(cmd, args, { cwd }) -> stdout (throws when the command fails; `code` is ENOENT when the tool is missing)

import { join } from 'node:path';
import { isRemote } from './gh-web.mjs';
import { resolvePlatform } from './platform-of.mjs';
import { resolveProfile } from './stack-profile.mjs';

/**
 * The install of each lock file, first match wins. The commands of npm, pnpm, Yarn and Composer are frozen and skip the scripts of packages and
 * of the project. `pub get` has no scripts to skip and no frozen mode that survives a change of SDK: `--enforce-lockfile` refuses a lock made
 * with another Flutter SDK, because the packages that the SDK pins change with it, so Flutter keeps the versions of the lock with a plain `pub get`.
 */
const LOCKS = [
  { file: 'package-lock.json', cmd: 'npm', args: ['ci', '--ignore-scripts'] },
  { file: 'pnpm-lock.yaml', cmd: 'pnpm', args: ['install', '--frozen-lockfile', '--ignore-scripts'] },
  { file: 'yarn.lock', cmd: 'yarn', args: ['install', '--immutable', '--mode=skip-build'], classic: ['install', '--frozen-lockfile', '--ignore-scripts'] },
  { file: 'composer.lock', cmd: 'composer', args: ['install', '--no-scripts', '--no-interaction'] },
  { file: 'pubspec.lock', cmd: 'flutter', args: ['pub', 'get'], scripts: false },
];

/** The lock files that Relevo installs from, for the message of a folder that has none. */
export const LOCK_FILES = LOCKS.map((l) => l.file);

const show = (cmd, args) => [cmd, ...args].join(' ');

/**
 * What a folder of a platform needs. `installed` is the list of the profile (paths relative to the folder); `stale` says that the lock file changed.
 * Returns { action: 'none' } when the list is empty or every path is there and nothing is stale, { action: 'install', cmd, args, links, missing }
 * (`links` are the installed paths that are links and must be removed first), or { action: 'stop', reason }.
 */
export function planInstall({ installed = [], folder, kind, readFile, stale = false }) {
  const state = installed.map((path) => ({ path, kind: kind(join(folder, path)) }));
  const missing = state.filter((s) => s.kind !== 'present').map((s) => s.path);
  if (installed.length === 0 || (missing.length === 0 && !stale)) return { action: 'none' };
  const lock = LOCKS.find((l) => readFile(join(folder, l.file)) !== null);
  if (!lock) {
    return { action: 'stop', reason: `${folder} has no lock file (${LOCK_FILES.join(', ')}), so nothing is installed: dependencies are not installed without pinned versions` };
  }
  const berry = lock.classic && String(readFile(join(folder, lock.file))).includes('__metadata:');
  const args = lock.classic && !berry ? lock.classic : lock.args;
  return { action: 'install', cmd: lock.cmd, args, scriptsOff: lock.scripts !== false, links: state.filter((s) => s.kind === 'link').map((s) => join(folder, s.path)), missing };
}

// The tool prints its reason last; a long log is cut to its end.
function tail(err) {
  const text = `${err.stdout ?? ''}\n${err.stderr ?? ''}`.trim() || String(err.message);
  return text.split('\n').map((l) => l.trimEnd()).filter(Boolean).slice(-15).join('\n');
}

/** Run a plan of `planInstall`. Returns { ok, messages }; `messages` says what is installed and, on a failure, why it failed. Never throws. */
export function installDependencies({ plan, folder, capture, unlink }) {
  const command = show(plan.cmd, plan.args);
  const messages = [`installing the dependencies in ${folder} from its lock file${plan.scriptsOff === false ? '' : ', with install scripts disabled'}: ${command}`];
  try {
    // Only the link goes: its target is the main checkout, which is not changed.
    plan.links.forEach((link) => unlink(link));
  } catch (err) {
    return { ok: false, messages: [...messages, `could not replace the link to the main checkout: ${err.message}`] };
  }
  try {
    capture(plan.cmd, plan.args, { cwd: folder });
  } catch (err) {
    if (err.code === 'ENOENT') return { ok: false, messages: [...messages, `${plan.cmd} is not installed on this machine, and Relevo does not install tools: install ${plan.cmd} and build the issue again`] };
    return { ok: false, messages: [...messages, `\`${command}\` failed:\n${tail(err)}`] };
  }
  return { ok: true, messages };
}

/**
 * The step that both local builds run once the worktree exists and before any agent. Reads the platform of the issue from its
 * text, resolves its profile and installs what is missing. Returns { status: 'none' | 'installed' | 'stop', messages }.
 * An issue whose platform or profile cannot be resolved installs nothing: the planner of `go` refuses it later, with its own message.
 * `issueBody(issue)` -> text, `read(path)` for the profiles; `since`: the commit a moved worktree was at; `reinstall`: what an install
 * rewrote there was restored.
 */
export function prepareDependencies({ issue, worktree, since = null, reinstall = false, config, pluginRoot, issueBody, read, kind, readFile, capture, unlink, env = process.env }) {
  let body;
  try {
    body = issueBody(issue);
  } catch {
    return { status: 'none', messages: [] };
  }
  const platform = resolvePlatform({ platforms: config.platforms, body });
  if (!platform.ok) return { status: 'none', messages: [] };
  const resolved = resolveProfile({ platform: platform.entry, pluginRoot, read });
  if (!resolved.ok) return { status: 'none', messages: [] };
  const folder = join(worktree, platform.entry.path ?? '.');
  const locks = LOCK_FILES.map((f) => join(platform.entry.path ?? '.', f));
  const stale = reinstall || (since !== null && String(capture('git', ['diff', '--name-only', since, 'HEAD', '--', ...locks], { cwd: worktree })).trim() !== '');
  const plan = planInstall({ installed: resolved.profile.installed ?? [], folder, kind, readFile, stale });
  if (plan.action === 'none') return { status: 'none', messages: [] };
  // A session on the web builds only with --here, and this stop is the way out of a build that cannot run there: the cloud or a machine.
  const again = isRemote(env)
    ? `nothing was claimed: apply the \`go\` label to #${issue} so that the cloud builds it, or build it with /relevo:go ${issue} in a session on your own machine`
    : `build #${issue} again with /relevo:go ${issue}: with no flag it chooses how a failed build continues`;
  if (plan.action === 'stop') return { status: 'stop', messages: [`the build stops before the developer runs: ${plan.reason}`, again] };
  const done = installDependencies({ plan, folder, capture, unlink });
  if (!done.ok) return { status: 'stop', messages: [...done.messages, 'the build stops before the developer runs; nothing was spent on the model', again] };
  return { status: 'installed', messages: done.messages };
}
