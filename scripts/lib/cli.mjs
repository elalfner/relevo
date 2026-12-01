// The commands behind `relevo`. For Claude Code they only drive `claude plugin`, so it stays the one place that installs
// and updates a plugin; nothing here writes a file. `run` and `has` are injected so a test can use a fake `claude`.
// Which tools `install` is for is decided here; init-tools.mjs installs the ones that are not Claude Code.
import { TOOLS } from './init-tools.mjs';

export const MARKETPLACE = 'elalfner/relevo';
export const MARKETPLACE_NAME = 'relevo';
export const PLUGIN_ID = 'relevo@relevo';
export const SCOPES = ['user', 'project', 'local'];

export const USAGE = [
  'usage: relevo <command> [--scope user|project|local]',
  '',
  '  init      set up Relevo for the tools your team uses (Claude Code, Antigravity), in the project or on the machine',
  '            relevo init [--tools claude,antigravity] [--scope project|machine] [--yes] [--force]',
  '  install   install the plugin for Claude Code, Antigravity or both (the ones on the path); asks where in a terminal (project by default)',
  '            relevo install [--tools claude,antigravity] [--scope user|project|local]    (local is Claude Code only)',
  '  update    update the marketplace and the plugin (without --scope, the installation of this project), and render again the plugins that init made; --force overwrites files edited by hand',
  '  doctor    check this repository (the same as /relevo:doctor); --all lists the checks that passed too',
  '  qa-report add up what QA stopped, from the comments of the repository (reads only)',
  '            relevo qa-report [--repo owner/name] [--since YYYY-MM-DD] [--list]',
  '  version   print the version of this package',
  '',
  'user: every project of this machine. project: this repository, shared through .claude/settings.json. local: this repository, only you.'
].join('\n');

/** Parses the arguments; { error } when they are not valid. */
export function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h' || command === 'help') return { command: 'help' };
  if (command === 'qa-report') return parseReportArgs(rest);
  if (!['install', 'update', 'doctor', 'version'].includes(command)) return { error: `unknown command "${command}"` };
  let scope = null;
  let force = false;
  let all = false;
  let tools = null;
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--force' && command === 'update') force = true;
    else if (arg === '--all' && command === 'doctor') all = true;
    else if (command === 'install' && (arg === '--tools' || arg.startsWith('--tools='))) {
      const value = arg === '--tools' ? rest[++i] : arg.slice(8);
      const named = String(value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      const unknown = named.find((t) => !TOOLS.some((x) => x.value === t));
      if (unknown) return { error: `unknown tool "${unknown}"; the tools are ${TOOLS.map((t) => t.value).join(', ')}` };
      if (named.length === 0) return { error: '--tools needs at least one tool' };
      tools = TOOLS.map((t) => t.value).filter((t) => named.includes(t));
    } else if (arg === '--scope') { scope = rest[i + 1]; i += 1; } else if (arg.startsWith('--scope=')) scope = arg.slice(8);
    else return { error: `unknown option "${arg}"` };
  }
  if (scope !== null && !SCOPES.includes(scope)) return { error: `the scope must be one of ${SCOPES.join(', ')}` };
  return { command, scope, ...(tools ? { tools } : {}), ...(force ? { force } : {}), ...(all ? { all } : {}) };
}

function parseReportArgs(rest) {
  const out = { command: 'qa-report', repo: null, since: null, list: false };
  for (let i = 0; i < rest.length; i += 1) {
    const [name, ...inline] = rest[i].split('=');
    if (rest[i] === '--list') { out.list = true; continue; }
    if (name !== '--repo' && name !== '--since') return { error: `unknown option "${rest[i]}"` };
    let value = inline.join('=');
    if (!rest[i].includes('=')) { value = rest[i + 1]; i += 1; }
    if (!value || value.startsWith('--')) return { error: `${name} needs a value` };
    out[name.slice(2)] = value;
  }
  if (out.repo !== null && !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(out.repo)) return { error: '--repo must be owner/name' };
  if (out.since !== null && !(/^\d{4}-\d{2}-\d{2}$/.test(out.since) && new Date(`${out.since}T00:00:00Z`).toJSON()?.startsWith(out.since))) return { error: '--since must be a date as YYYY-MM-DD' };
  return out;
}

const NEEDS = {
  claude: { command: 'claude', name: 'Claude Code', url: 'https://code.claude.com/docs' },
  antigravity: { command: 'agy', name: 'Antigravity CLI', url: 'https://antigravity.google/docs/getting-started?tab=cli' }
};

/**
 * Which tools `install` is for: { tools, reason? }, { ask, preselected } or { error: lines }. Named tools win and all
 * of them must be on the path; otherwise the ones found are used, and with both a terminal is asked. Nothing waits
 * without a terminal.
 */
export function resolveInstallTools({ given = null, has, interactive = false }) {
  const found = Object.keys(NEEDS).filter((t) => has(NEEDS[t].command));
  if (given) {
    const missing = given.filter((t) => !found.includes(t));
    if (missing.length === 0) return { tools: given };
    return { error: [...missing.map((t) => `${NEEDS[t].name} is required and "${NEEDS[t].command}" was not found on the path. Install it: ${NEEDS[t].url}`), 'Run this command again afterwards; nothing was changed.'] };
  }
  if (found.length === 1) return { tools: found };
  if (found.length === 0) {
    return { error: ['Relevo needs Claude Code or Antigravity CLI, and neither "claude" nor "agy" was found on the path.', ...Object.values(NEEDS).map((n) => `Install ${n.name}: ${n.url}`), 'Run this command again afterwards; nothing was changed.'] };
  }
  if (interactive) return { ask: true, preselected: found };
  return { tools: found, reason: 'no --tools given and no terminal: "claude" and "agy" are both on the path, so Relevo is installed for Claude Code and Antigravity (--tools picks one)' };
}

/** Whether the folder is inside a git work tree; `run` is the injected runner. A missing git counts as no. */
export function isInsideGitRepo(run) {
  const r = run('git', ['rev-parse', '--is-inside-work-tree']);
  return r.code === 0 && r.output.trim() === 'true';
}

/**
 * Which scope an install uses. A given scope wins. In a terminal the person is asked, with the project preselected
 * inside a git repository and the machine outside one; without a terminal nothing waits: the same default is used and
 * `reason` says why, to be printed.
 */
export function resolveScope({ given = null, interactive = false, inRepo = false }) {
  if (given) return { scope: given };
  const preferred = inRepo ? 'project' : 'user';
  if (interactive) return { ask: true, preferred };
  const why = inRepo ? 'this folder is inside a git repository, so the project scope is used' : 'this folder is not inside a git repository, so the machine scope is used';
  return { scope: preferred, reason: `no --scope given and no terminal: ${why}` };
}

/** The choices of the list; the project says what is written there. Only Claude Code has the `local` scope. */
export function scopeChoices({ cwd, inRepo, tools = ['claude'] }) {
  const antigravity = tools.includes('antigravity');
  const wrote = antigravity ? 'files in the repository' : 'declared in .claude/settings.json';
  return [
    { value: 'project', label: `Project (${cwd})${inRepo ? '' : ' [not a git repository]'}: ${wrote}, shared with your team` },
    { value: 'user', label: 'Machine: every project of this machine' },
    ...(antigravity ? [] : [{ value: 'local', label: 'Only me, in this project: not shared' }])
  ];
}

/** The `claude` invocations of a command, in order. */
export function steps(command, scope) {
  if (command === 'install') {
    return [
      { label: 'add the marketplace (only .claude-plugin/ is downloaded)', args: ['plugin', 'marketplace', 'add', MARKETPLACE, '--scope', scope, '--sparse', '.claude-plugin'] },
      { label: 'install the plugin', args: ['plugin', 'install', PLUGIN_ID, '--scope', scope] }
    ];
  }
  if (command === 'update') {
    return [
      { label: 'update the marketplace', args: ['plugin', 'marketplace', 'update', MARKETPLACE_NAME] },
      { label: 'update the plugin', args: ['plugin', 'update', PLUGIN_ID, ...(scope ? ['--scope', scope] : [])] }
    ];
  }
  return [];
}

/**
 * Runs a command. Returns { code, lines }: the lines to print and the exit code. Stops at the first failing step
 * and says which one, so the person knows what was already done.
 */
export function execute({ command, scope, all = false }, { run, has, version, doctorScript, cwd = process.cwd() }) {
  const lines = [];
  if (command === 'version') return { code: 0, lines: [version] };
  if (command === 'doctor') {
    const r = run(process.execPath, all ? [doctorScript, '--all'] : [doctorScript]);
    return { code: r.code, lines: [r.output.trimEnd()] };
  }
  if (!has('claude')) {
    return { code: 1, lines: ['Claude Code is required and "claude" was not found on the path.', 'Install it (https://code.claude.com/docs) and run this command again; nothing was changed.'] };
  }
  const list = steps(command, scope);
  for (let i = 0; i < list.length; i += 1) {
    const step = list[i];
    lines.push(`[${i + 1}/${list.length}] ${step.label}`);
    const r = run('claude', step.args);
    if (r.output.trim()) lines.push(r.output.trimEnd());
    if (r.code !== 0) {
      lines.push(`The step "${step.label}" failed${i > 0 ? `; the steps before it were done (${list.slice(0, i).map((s) => s.label).join(', ')})` : ''}. Fix the cause and run the command again: it is safe to repeat.`);
      return { code: r.code || 1, lines };
    }
  }
  const where = { user: 'for this machine', project: 'for this repository', local: 'for this repository, only for you' }[scope];
  const wrote = { user: 'your user settings', project: `.claude/settings.json of ${cwd}, so commit it to share it`, local: `.claude/settings.local.json of ${cwd}` }[scope];
  if (command === 'install') lines.push(`Scope: ${scope} (${wrote}).`, `Relevo is installed ${where}. Restart Claude Code and run /relevo:doctor.`);
  else lines.push('Relevo is up to date. Restart Claude Code to apply it.');
  return { code: 0, lines };
}
