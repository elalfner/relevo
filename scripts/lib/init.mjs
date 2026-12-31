// `init`: builds the plan of everything that has to change, then applies it once the person confirms.
// Implements openspec/specs/init-doctor/spec.md.
//
// planInit is pure: it compares the facts `doctor` gathers with what a configured repository looks like, so
// running it again only lists what differs (idempotent). applyPlan carries items out through injected I/O.
// init never reads or writes the model API key.

import { ANTIGRAVITY_SUBAGENT_TIERS, antigravityAgentDiagnostics, loadConfig } from './config.mjs';
import { LEGACY_PLATFORMS } from './platforms.mjs';
import { labelDefinitions, resolveLabelNames } from './labels.mjs';
import { agentWorkflow, withRestricted } from './agent-workflow.mjs';
import { restrictedList } from './restricted-paths.mjs';
import { activeCredentialLine, credentialMode, SUBSCRIPTION_SECRET, API_KEY_SECRET } from './execution-mode.mjs';
import { claudeProposalText } from './restricted-settings.mjs';
import { activeTools, byVersion, isVueWeb, pluginInstallScope, variableRunners, OPENSPEC_INSTALL, REQUIRED_SKILLS, SKILL_INSTALL, WEB_HOOK_COMMAND, WEB_PLUGIN_HOOK_COMMAND, WORKFLOW_FILES, boostInstallCommands, recommendedInstallCommand } from './doctor.mjs';

export const REVIEW_MODES = ['none', 'peer', 'roles'];

export const RUNS = ['cloud', 'local', 'both'];
export const CREDENTIALS = ['api_key', 'subscription'];
export const AGENT_BUILDS = ['claude', 'antigravity'];
const API_KEY_LINE = '          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}';
const API_KEY_OFF = API_KEY_LINE.replace('anthropic_api_key', '# anthropic_api_key');
const TOKEN_ON = '          claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}';
const TOKEN_LINE = TOKEN_ON.replace('claude_code_oauth_token', '# claude_code_oauth_token');

/**
 * The go workflow with the credential line of the chosen mode: the API key is the template's default; for a
 * subscription token that line is commented out and the token line is switched on. Throws when the template no
 * longer has the lines (a test runs this on the real template).
 */
// The two official commands that install the plugin at the project scope; the person confirms this exact line.
export const PLUGIN_PROJECT_COMMAND = 'claude plugin marketplace add elalfner/relevo --scope project --sparse .claude-plugin && claude plugin install relevo@relevo --scope project';
const PLUGIN_PROJECT_DETAIL = 'It writes the marketplace and the enabled plugin into .claude/settings.json of this repository. It works even if the plugin is already installed for your machine, and nothing is committed for you.';

const RESTRICTED_DETAIL = 'It adds the entries shown to permissions.deny and sandbox.filesystem.denyRead of .claude/settings.json of this repository, after the ones the file already has, and switches nothing on: a Read rule stops the file tools and the file commands Claude Code recognizes in a shell, and the sandbox denial applies only where you enable the sandbox. A command that reads without naming the file (grep -r) is not covered. The file is left for you to commit. If you decline, /relevo:doctor keeps warning.';
const RESTRICTED_AGY_DETAIL = 'It adds the rules shown to permissions.deny in ~/.gemini/antigravity-cli/settings.json, after the ones the file already has. The tool matches no glob, so each rule is the exact path of a file that exists now; a file created later needs another run. A read_file rule stops its file tool and does not reach a command such as cat. If you decline, /relevo:doctor keeps warning.';

const WEB_HOOK_DETAIL = 'It adds a SessionStart hook to .claude/settings.json of this repository, keeping what the file already has. In a session of Claude Code on the web it installs OpenSpec when it is missing (npm install --global @fission-ai/openspec); on a terminal it does nothing. The file is left for you to commit.';

const WEB_PLUGIN_HOOK_DETAIL = 'It adds a SessionStart hook to .claude/settings.json of this repository, keeping what the file already has. In a session of Claude Code on the web it adds the Relevo marketplace and installs the plugin (claude plugin marketplace add, then claude plugin install, at the local scope, so that no file the repository tracks changes), because a cloud session does not load the plugins a repository only declares; on a terminal it does nothing. The file is left for you to commit.';
const WEB_PLUGIN_HOOK_UPDATE_DETAIL = 'The hook that installs the Relevo plugin in a web session installs it at the project scope, which rewrites the tracked .claude/settings.json (its keys in another order), so a web session sees a change to commit and may open a pull request for it. This replaces only that command with one that installs at the local scope, keeping every other setting and hook of the file. The file is left for you to commit.';

/** The command of a hook that installs the Relevo plugin, moved to the local scope: the flags of its two `claude plugin` commands, and nothing else of it. */
export function pluginCommandAtLocalScope(command) {
  if (pluginInstallScope(command) !== 'project') return command;
  const moved = command
    .replace(/(claude plugin marketplace add elalfner\/relevo[^&;|}\n]*?)--scope[ =]project/g, '$1--scope local')
    .replace(/(claude plugin install relevo@relevo)([^&;|}\n]*)/, (m, head, rest) => (/--scope[ =]/.test(rest) ? `${head}${rest.replace(/--scope[ =]project/, '--scope local')}` : `${head} --scope local${rest}`));
  return pluginInstallScope(moved) === 'local' ? moved : command;
}

const WEB_HOOKS = {
  openspec: { command: WEB_HOOK_COMMAND, marker: '@fission-ai/openspec' },
  plugin: { command: WEB_PLUGIN_HOOK_COMMAND, marker: 'claude plugin install relevo@relevo' },
};

/**
 * `.claude/settings.json` with a hook added to `SessionStart`, every other key and hook kept: the one that installs
 * OpenSpec (`kind` 'openspec', the default) or the one that installs the Relevo plugin (`kind` 'plugin'). Idempotent:
 * text that already has that hook is returned as it is. Throws on text that is not a JSON object, so a broken file is
 * never rewritten. `text` is null when the file does not exist.
 */
export function mergeWebHook(text, kind = 'openspec') {
  const hook = WEB_HOOKS[kind];
  if (!hook) throw new Error(`unknown hook: ${kind}`);
  const settings = text === null ? {} : JSON.parse(text);
  if (settings === null || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('.claude/settings.json is not a JSON object');
  const current = settings.hooks?.SessionStart;
  if (current !== undefined && !Array.isArray(current)) throw new Error('hooks.SessionStart in .claude/settings.json is not a list');
  if ((current ?? []).some((e) => (e?.hooks ?? []).some((h) => typeof h?.command === 'string' && h.command.includes(hook.marker)))) {
    // A plugin hook that installs at the project scope is moved to the local scope, in place; anything else is left as it is.
    if (kind !== 'plugin') return text;
    let changed = false;
    const updated = current.map((e) => ({ ...e, hooks: (e?.hooks ?? []).map((h) => {
      const moved = typeof h?.command === 'string' ? pluginCommandAtLocalScope(h.command) : h?.command;
      if (moved === h?.command) return h;
      changed = true;
      return { ...h, command: moved };
    }) }));
    return changed ? `${JSON.stringify({ ...settings, hooks: { ...settings.hooks, SessionStart: updated } }, null, 2)}\n` : text;
  }
  const hooks = { ...(settings.hooks ?? {}), SessionStart: [...(current ?? []), { hooks: [{ type: 'command', command: hook.command }] }] };
  return `${JSON.stringify({ ...settings, hooks }, null, 2)}\n`;
}

/** Does the text have the two credential lines of the template, each on or off? */
export const hasCredentialLines = (workflow) => (workflow.includes(API_KEY_LINE) || workflow.includes(API_KEY_OFF)) && (workflow.includes(TOKEN_LINE) || workflow.includes(TOKEN_ON));

/**
 * The go workflow with the credential line of the mode switched on and the other one commented out, from either
 * state. Throws when the text has no credential lines to switch.
 */
export function credentialLine(workflow, credential) {
  if (!hasCredentialLines(workflow)) throw new Error('the go workflow template has no credential lines to switch');
  return credential === 'subscription'
    ? workflow.replace(API_KEY_LINE, API_KEY_OFF).replace(TOKEN_LINE, TOKEN_ON)
    : workflow.replace(API_KEY_OFF, API_KEY_LINE).replace(TOKEN_ON, TOKEN_LINE);
}

/** The command that stores a subscription token whole: `claude setup-token` prints it over two lines. */
export const STORE_TOKEN_COMMAND = "pbpaste | tr -d '[:space:]' | gh secret set CLAUDE_CODE_OAUTH_TOKEN";

/**
 * The credential in force, in this order: the person's answer, the only model secret that exists, the credential line
 * the installed go workflow has active, the API key. `source` says which one decided. Reads secret names only.
 */
export function resolveCredential({ answer = null, secrets = null, installed = null } = {}) {
  if (answer !== null && answer !== undefined) {
    if (!CREDENTIALS.includes(answer)) throw new Error(`credential must be one of ${CREDENTIALS.join(', ')} (got "${answer}")`);
    return { credential: answer, source: 'answer' };
  }
  const { mode } = credentialMode(secrets ?? []);
  if (mode === 'api_key' || mode === 'subscription') return { credential: mode, source: 'secret' };
  const line = activeCredentialLine(installed ?? '');
  if (line !== null) return { credential: line, source: 'workflow' };
  return { credential: 'api_key', source: 'default' };
}

/**
 * What `init` suggests for the one question about limits: "without" for a subscription token, whose cost is notional,
 * and "with" for an API key and for any credential it cannot know. The person confirms or changes it.
 */
export function suggestedLimits(credential) {
  return credential === 'subscription' ? 'without' : 'with';
}

/**
 * The answers of the quick setup: nothing is asked but the stack, so every other value is a default. The credential is the one
 * the repository secrets say (an API key when they do not decide it), and it sets the limits: 100 turns and 5 USD with an API
 * key, `none` with one agent at a time with a subscription token.
 * `platforms` comes from the detection (or from the person, for a stack that was not detected); `secrets` from the repository.
 */
export function quickAnswers({ platforms, language = 'en', secrets = null, installedWorkflow = null }) {
  const { credential } = resolveCredential({ answer: undefined, secrets, installed: installedWorkflow });
  return {
    members: [], specWriter: null, reviewMode: 'none', language, platforms, runs: 'both', credential, agentBuild: 'claude',
    limits: suggestedLimits(credential), ...(credential === 'subscription' ? { concurrentAgents: 1 } : { runMaxCost: 5 }),
  };
}

export const DEFAULT_RUNNER = ['ubuntu-latest'];

const runsOnValue = (list) => (list.length === 1 ? list[0] : `[${list.join(', ')}]`);

/**
 * The workflow with the runner of `runner.labels` in every `runs-on`, except the job named `build`, which takes
 * `buildLabels` (`runner.build_labels`) when there are some. The templates run on `ubuntu-latest`, which is what an
 * empty or default list leaves alone; a list of one label is written as that label.
 */
export function runnerLine(workflow, labels, buildLabels = null) {
  const list = labels ?? DEFAULT_RUNNER;
  const isDefault = list.length === 1 && list[0] === DEFAULT_RUNNER[0];
  if (!buildLabels && isDefault) return workflow;
  if (!workflow.includes('runs-on: ubuntu-latest')) throw new Error('the workflow template has no runs-on line to switch');
  if (!buildLabels) return workflow.replaceAll('runs-on: ubuntu-latest', `runs-on: ${runsOnValue(list)}`);
  let inJobs = false;
  let job = null;
  return workflow.split('\n').map((line) => {
    if (/^jobs:/.test(line)) inJobs = true;
    const name = inJobs ? /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line) : null;
    if (name) job = name[1];
    if (!inJobs || !/^\s*runs-on: ubuntu-latest$/.test(line)) return line;
    const wanted = job === 'build' ? buildLabels : list;
    return wanted.length === 1 && wanted[0] === DEFAULT_RUNNER[0] ? line : line.replace('ubuntu-latest', runsOnValue(wanted));
  }).join('\n');
}

/**
 * The queue workflow with the effective names of the labels in its job conditions, from `labels` in relevo.yml: `building`,
 * `built` and `urgent` for the `requeue` job, `ready` for the `record` job. A text that does not name the default labels (an
 * older published template) is left as it is.
 */
export function queueLabels(workflow, overrides = {}) {
  const names = resolveLabelNames(overrides ?? {});
  return ['building', 'built', 'urgent', 'ready'].reduce((text, key) => {
    const def = `'relevo:${key}'`;
    return names[key] === `relevo:${key}` ? text : text.replaceAll(`github.event.label.name == ${def}`, `github.event.label.name == '${names[key].replaceAll("'", "''")}'`);
  }, workflow);
}

/** The text of a `platforms:` block for { name: { stack, path, targets } }. */
export function platformsBlock(platforms) {
  const lines = ['platforms:'];
  Object.entries(platforms).forEach(([name, p]) => {
    if (!p) throw new Error(`unknown platform "${name}"`);
    lines.push(`  ${name}:`, `    stack: ${p.stack}`, `    path: ${p.path ?? '.'}`);
    if (p.targets?.length) lines.push(`    targets: [${p.targets.join(', ')}]`);
  });
  return `${lines.join('\n')}\n`;
}

/** Replace the `platforms:` block of the template (up to the next blank line) with the person's platforms. */
function setPlatforms(text, platforms) {
  const re = /^platforms:[^\n]*\n(?:[ \t]+[^\n]*\n|[ \t]*#[^\n]*\n)*/m;
  if (!re.test(text)) throw new Error('the template has no "platforms" block');
  return text.replace(re, platformsBlock(platforms));
}

/**
 * A commented `.relevo/stacks/<stack>.md`. For a stack the plugin ships it adds to the plugin's profile and never
 * replaces it. For a stack the plugin does not ship (`own`) it is the whole profile: the commands are left commented
 * because one that passes without checking anything would be worse than none, and `doctor` warns until they exist.
 */
export function stackProfileTemplate(stack, { own = false } = {}) {
  if (!own) {
    return `---
stack: ${stack}
# Lists are added to the plugin's profile; a command that the plugin sets cannot be replaced here (use
# platforms.<name>.checks in relevo.yml for that).
# generated: ['coverage/**']
# tools: []
# skills:
#   dev: []
#   qa: []
---

<!-- Hygiene of this project for ${stack}, in plain sentences. The developer follows it and QA audits against it.
     It is added after the plugin's text for the stack. -->
`;
  }
  return `---
stack: ${stack}
# The plugin has no profile for ${stack}, so this file is the whole profile. Write the commands QA runs, from the
# folder of the platform. analyze and test must not rewrite your code; only format may. Until analyze and test are
# written (here or in platforms.<name>.checks of relevo.yml), /relevo:doctor warns.
# commands:
#   analyze: <a command that fails on a type, lint or vet error>
#   test: <a command that runs the tests once>
#   format: <a command that formats the code>
# The tools the job needs on the runner (each is checked with \`<tool> --version\`).
# tools: []
# Generated files that are left out of the diff QA reviews.
# generated: []
# skills:
#   dev: []
#   qa: []
---

# ${stack}

## Hygiene for the developer

<!-- What the developer does and avoids in ${stack} code, in plain sentences that can be checked by reading the diff. -->

## What the auditor looks for in the diff

<!-- The bugs of ${stack} that analyze and test do not catch, so QA looks for them by reading. -->
`;
}

/** relevo.yml from the template and the person's answers. Throws when the result does not validate. */
export function renderConfig(template, answers = {}) {
  const set = (text, key, value) => {
    const re = new RegExp(`^(\\s*${key}:)\\s*[^#\\n]*?(\\s*(#.*)?)$`, 'm');
    if (!re.test(text)) throw new Error(`the template has no "${key}" line`);
    return text.replace(re, (_, head, tail) => `${head} ${value}${tail.startsWith(' ') || tail === '' ? tail : ` ${tail}`}`);
  };
  let out = template;
  if (answers.base) out = set(out, 'base', answers.base);
  if (answers.release) out = set(out, 'release', answers.release);
  const platforms = answers.platforms ?? (answers.platform ? { app: LEGACY_PLATFORMS[answers.platform] } : null);
  if (platforms) out = setPlatforms(out, platforms);
  if (answers.links) out = set(out, 'links', `[${answers.links.join(', ')}]`);
  // A subscription's quota is shared by every run and by the interactive use of the account: one agent at a time.
  if (answers.credential === 'subscription') out = set(out, 'concurrent_agents', answers.concurrentAgents ?? 1);
  if (answers.members) out = set(out, 'members', `[${answers.members.join(', ')}]`);
  if (answers.specWriter !== undefined) out = set(out, 'spec_writer', answers.specWriter ?? 'null');
  if (answers.reviewMode) out = set(out, 'mode', answers.reviewMode);
  if (answers.merger) out = set(out, 'merger', answers.merger);
  if (answers.agentBuild === 'antigravity') {
    // The agent has no cost limit: the limit of the run is a number of tokens, and the agent is named in its own group.
    out = out.replace(/^(\s*)run_max_cost:[^\n]*$/m, '$1run_max_tokens: 2000000          # REQUIRED with agent.build antigravity: tokens per unattended run; choose your own');
    out = `${out.trimEnd()}\n\n# Which agent builds in the cloud: claude (the default) or antigravity.\nagent:\n  build: antigravity\n`;
    if (answers.runMaxTokens !== undefined) out = set(out, 'run_max_tokens', answers.runMaxTokens);
  } else if (answers.limits !== 'without' && answers.runMaxCost !== undefined) out = set(out, 'run_max_cost', answers.runMaxCost);
  // "Without limit" turns the turns and the cost off together: only the time limit (and, with Antigravity, the tokens) stop a run.
  if (answers.limits === 'without') {
    out = set(out, 'run_max_turns', 'none');
    if (answers.agentBuild !== 'antigravity') out = set(out, 'run_max_cost', 'none');
  }
  if (answers.language) out = set(out, 'language', answers.language);
  // The commented example of the template becomes the setting; the default runner leaves the template as it is.
  const ownLabels = answers.runnerLabels && !(answers.runnerLabels.length === 1 && answers.runnerLabels[0] === DEFAULT_RUNNER[0]) ? answers.runnerLabels : null;
  const buildLabels = answers.runnerBuildLabels ?? null;
  if (ownLabels || buildLabels) {
    const re = /^# runner:[^\n]*\n#   labels:[^\n]*\n(#   build_labels:[^\n]*\n)?/m;
    if (!re.test(out)) throw new Error('the template has no "runner" example to switch on');
    const lines = [];
    if (ownLabels) lines.push(`  labels: [${ownLabels.join(', ')}]`);
    if (buildLabels) lines.push(`  build_labels: [${buildLabels.join(', ')}]${ownLabels ? '' : '       # only the build job of go runs here; every other job stays on ubuntu-latest'}`);
    out = out.replace(re, `runner:                             # where the Relevo workflows run (docs/execution.md)\n${lines.join('\n')}\n`);
  }
  // A browser review is always driven by the agent, so a Vue web platform cannot keep the autopilot off.
  const autopilot = answers.autopilot ?? (Object.values(platforms ?? {}).some(isVueWeb) ? 'precheck' : null);
  if (autopilot) out = set(out, 'autopilot', autopilot);
  const check = loadConfig(out);
  if (!check.ok) throw new Error(`the answers produce an invalid relevo.yml: ${check.errors.map((e) => e.message).join('; ')}`);
  return out;
}

/** The repository ruleset that makes the invariants platform-enforced. */
export function rulesetBody({ base, release, reviewMode }) {
  return {
    name: 'relevo-protected-branches',
    target: 'branch',
    enforcement: 'active',
    conditions: { ref_name: { include: [`refs/heads/${base}`, `refs/heads/${release}`], exclude: [] } },
    bypass_actors: [],
    rules: [
      { type: 'deletion' },
      { type: 'non_fast_forward' },
      {
        type: 'pull_request',
        parameters: {
          required_approving_review_count: reviewMode === 'none' ? 0 : 1,
          // The archive commit is pushed after approval; dismissing approvals on push would undo it.
          dismiss_stale_reviews_on_push: false,
          require_code_owner_review: false,
          require_last_push_approval: false,
          required_review_thread_resolution: false,
        },
      },
    ],
  };
}

/**
 * The ruleset that keeps the unattended agent on `feature/*`: nobody but a maintainer or an administrator may
 * create any other branch. Updates to the base and release branches are already blocked by the other ruleset
 * (pull request required); existing branches are not touched, so merging and normal work keep working.
 */
export function pushScopeBody({ base, release }) {
  return {
    name: 'relevo-push-scope',
    target: 'branch',
    enforcement: 'active',
    conditions: { ref_name: { include: ['~ALL'], exclude: ['refs/heads/feature/*', `refs/heads/${base}`, `refs/heads/${release}`] } },
    // Repository role ids: 5 = admin, 2 = maintain.
    bypass_actors: [
      { actor_id: 5, actor_type: 'RepositoryRole', bypass_mode: 'always' },
      { actor_id: 2, actor_type: 'RepositoryRole', bypass_mode: 'always' },
    ],
    rules: [{ type: 'creation' }],
  };
}

/** What to change by hand when init cannot (not an administrator, or the feature needs a paid plan). */
export function manualChecklist({ base, release, reviewMode }) {
  return [
    `Settings > Rules > Rulesets: add a ruleset that targets \`${base}\` and \`${release}\`, with no bypass actors, that blocks deletion and force pushes and requires a pull request${reviewMode === 'none' ? '' : ' with at least 1 approval'}.`,
    'In that ruleset, leave "Dismiss stale pull request approvals when new commits are pushed" OFF (the spec archive commit is pushed after approval).',
    'Settings > Actions > General > Workflow permissions: choose "Read repository contents" and turn OFF "Allow GitHub Actions to create and approve pull requests".',
    'Settings > Code security: turn ON secret scanning and push protection.',
  ];
}

/** The extra setting that keeps the agent on feature branches, for the hand-made route. */
export function pushScopeChecklist({ base, release }) {
  return [`Settings > Rules > Rulesets: add a second ruleset on all branches except \`feature/*\`, \`${base}\` and \`${release}\` that restricts creation, with the Maintain and Admin roles allowed to bypass, so the agent can only create \`feature/*\` branches.`];
}

/** The name the failed-build label had before it became build-failed. */
const FORMER_BUILD_FAILED = 'relevo:qa-failed';

const item = (id, status, description, extra = {}) => ({ id, status, description, ...extra });

const OPTIONAL = 'It is optional: if you decline, nothing else changes and /relevo:doctor keeps a note about it.';
const MCP_ENTRY = '{ "mcpServers": { "dart": { "command": "dart", "args": ["mcp-server"] } } }';

/**
 * The optional installs and the manual steps for the default skills of a stack (see RECOMMENDED in doctor.mjs): one
 * install per platform folder that lacks them, run from that folder, because the installer writes where it runs.
 * Declining changes nothing else; init never runs them (the skill does, after a yes to each) and never writes the
 * project's rules file or an MCP configuration file.
 */
function recommendedSkillItems(rec) {
  const label = rec.stack === 'flutter' ? 'Dart and Flutter' : rec.stack;
  const items = [];
  const where = (path) => (path === '.' ? 'the root' : path);
  const installs = (agent, missing, writes) => missing.forEach((m) => {
    const id = `install.recommended.${rec.stack}.${agent === 'claude-code' ? 'claude' : 'antigravity'}.${m.path === '.' ? 'root' : m.path}`;
    const tool = agent === 'claude-code' ? 'Claude Code' : 'the Antigravity CLI';
    items.push(item(id, 'todo', `Optional: install the default ${label} skills (${m.skills.join(', ')}) for ${tool} into ${where(m.path)}; it writes ${writes} and skills-lock.json there: commit both`, { install: true, optional: true, command: recommendedInstallCommand({ stack: rec.stack, skills: m.skills, agent, path: m.path }), detail: OPTIONAL }));
  });
  if (rec.claude === 'present') items.push(item(`install.recommended.${rec.stack}.claude`, 'ok', `The default ${label} skills are committed to the repository (Claude Code)`));
  else installs('claude-code', rec.claudeMissing, '.claude/skills');
  if (rec.antigravity === 'present') items.push(item(`install.recommended.${rec.stack}.antigravity`, 'ok', `The default ${label} skills are in .agents/skills`));
  else if (rec.antigravity === 'missing') {
    installs('universal', rec.antigravityMissing, '.agents/skills');
    items.push(item(`manual.recommended.${rec.stack}.antigravity-ide`, 'manual', `Optional, Antigravity IDE: install "${label}" from Settings > Customizations > Build with Google Plugins`));
    items.push(item(`manual.recommended.${rec.stack}.mcp`, 'manual', `Optional, Antigravity CLI: add the ${label} MCP server to .agents/mcp_config.json (or ~/.gemini/config/mcp_config.json)`, { checklist: [MCP_ENTRY] }));
  }
  if (rec.claude === 'missing' || rec.antigravity === 'missing') {
    items.push(item(`manual.recommended.${rec.stack}.commit`, 'manual', `Commit the new skills folder and skills-lock.json with the other files Relevo wrote: the cloud runner reads only what is committed`));
    items.push(item(`manual.recommended.${rec.stack}.rules`, 'manual', `Optional: the official ${label} rules are not installed with the skills; copy the ones you want from https://github.com/flutter/agent-plugins/tree/main/rules into the rules file of the project`));
  }
  return items;
}

/**
 * The optional installs for Laravel Boost, one per Laravel platform that lacks it or lacks its skills committed. The
 * install runs from the folder of the platform (where `artisan` is). Boost may write the folders of other agents too,
 * so the person is told to commit what they use. `init` runs none of it and never writes the rules file.
 */
function laravelBoostItems(platforms) {
  if (platforms.length === 0) return [];
  const items = [];
  platforms.forEach((x) => {
    const [require, install] = boostInstallCommands(x.path);
    const where = x.path === '.' || x.path === '' ? 'the root' : x.path;
    if (!x.boost) items.push(item(`install.recommended.laravel.boost.${x.name}`, 'todo', `Optional: install Laravel Boost in ${where}, which installs skills for the packages the project uses (composer require laravel/boost --dev)`, { install: true, optional: true, command: require, detail: OPTIONAL }));
    if (!x.skillsCommitted) items.push(item(`install.recommended.laravel.skills.${x.name}`, 'todo', `Optional: install the skills of Laravel Boost in ${where} (boost:install --skills); it writes .claude/skills, boost.json and the folders of the other agents it finds`, { install: true, optional: true, command: install, detail: OPTIONAL }));
  });
  if (items.length === 0) return [item('install.recommended.laravel', 'ok', 'Laravel Boost is installed and its skills are committed to the repository')];
  items.push(item('manual.recommended.laravel.commit', 'manual', 'Commit .claude/skills, boost.json, composer.json and composer.lock (and the folders of the other agents you use, such as .agents/ or .kiro/): Boost may write them, Laravel says they can be kept out of git, and the cloud runner reads only what is committed'));
  return items;
}

/**
 * The optional install of the Vue skills of a community project. Offered, not recommended: they are not official and
 * their author calls them an early experiment, so `doctor` says nothing when they are absent.
 */
function offeredSkillItems(offered) {
  return offered.map((x) => {
    const where = x.path === '.' || x.path === '' ? 'the root' : x.path;
    if (x.missing.length === 0) return item(`install.offered.${x.stack}.${x.name}`, 'ok', `The ${x.stack} skills of the community project are committed in ${where}`);
    return item(`install.offered.${x.stack}.${x.name}`, 'todo', `Optional, not official: install ${x.skills.join(' and ')} for ${x.stack} into ${where}, from the community project vuejs-ai/skills, which calls itself an early experiment; it writes .claude/skills and skills-lock.json there: commit both`, { install: true, optional: true, command: recommendedInstallCommand({ stack: x.stack, skills: x.missing, path: x.path }), detail: OPTIONAL });
  });
}

/**
 * Plan every change. `ctx`:
 *   facts      from gatherFacts (doctor)
 *   answers    the person's answers (members, specWriter, reviewMode, language, platforms, links, runs, credential, runnerLabels, runnerBuildLabels, stackProfiles, base, release, merger)
 *   templates  { config: text, workflows: { file: text } }
 *   current    { workflows: { file: text|null }, gitignore: text|null, keepFiles: { path: boolean } }
 *   admin      true when the person has administrator permission on the repository
 *   upgrades   { file: state } or a function file -> state (asked only for a workflow that exists and differs), from
 *              `planUpgrades`: a clean merge becomes an
 *              update to confirm, a conflict or a missing base stays `differs` and says why
 * Items have status: ok (nothing to do), todo (init will do it), differs (exists but differs: reported, never
 * overwritten), manual (the person must do it).
 */
export function planInit({ facts, answers, templates, current, admin, upgrades = {} }) {
  const items = [];
  const base = facts.config?.branches?.base ?? answers.base ?? 'dev';
  const release = facts.config?.branches?.release ?? answers.release ?? 'main';
  const reviewMode = facts.config?.review?.mode ?? answers.reviewMode ?? 'peer';
  const names = labelDefinitions(facts.config?.labels ?? {});
  const { credential, source: credentialSource } = resolveCredential({ answer: answers.credential, secrets: facts.secrets, installed: current.workflows['relevo-go.yml'] });

  // dependencies: offered, never installed without confirmation
  if (!facts.openspec) items.push(item('install.openspec', 'todo', 'Install the OpenSpec command-line tool', { install: true, command: 'npm install --global @fission-ai/openspec', detail: OPENSPEC_INSTALL }));
  REQUIRED_SKILLS.filter((n) => !facts.skills[n]).forEach((n) => items.push(item(`install.skill.${n}`, 'todo', `Install the ${n} skill`, { install: true, command: n === 'openspec-explore' ? 'openspec init' : 'npx skills add mattpocock/skills', detail: SKILL_INSTALL[n] })));

  const configuredPlatforms = facts.config?.platforms ?? answers.platforms ?? (answers.platform ? { app: LEGACY_PLATFORMS[answers.platform] } : {});
  const hasSupabase = Object.values(configuredPlatforms).some((p) => p?.stack === 'supabase');
  if (hasSupabase) {
    ['supabase', 'supabase-postgres-best-practices'].forEach((skill) => {
      if (facts.skills?.[skill] === false) {
        items.push(item(`install.skill.${skill}`, 'todo', `Install the ${skill} skill`, {
          install: true,
          command: `npx skills add supabase/agent-skills --skill ${skill}`,
          detail: SKILL_INSTALL[skill] ?? `run \`npx skills add supabase/agent-skills --skill ${skill}\``,
        }));
      }
    });
  }

  // Skills a stack works better with: optional installs (declining changes nothing), and the steps init never does itself.
  const rec = facts.recommendedSkills;
  if (rec) items.push(...recommendedSkillItems(rec));
  items.push(...laravelBoostItems(facts.laravelBoost ?? []));
  items.push(...offeredSkillItems(facts.offeredSkills ?? []));

  // What a browser review of each Vue platform needs: Playwright in its development dependencies, and its Chromium.
  Object.entries(configuredPlatforms).filter(([, p]) => isVueWeb(p)).forEach(([name, p]) => {
    const found = facts.vueWeb?.[name];
    if (!found) return;
    const cd = p.path && p.path !== '.' ? `cd ${p.path} && ` : '';
    if (found.playwright) items.push(item(`install.playwright.${name}`, 'ok', `Playwright resolves from platform ${name}`));
    else items.push(item(`install.playwright.${name}`, 'todo', `Add Playwright to the development dependencies of platform ${name}, which its browser review needs (package.json and the lock file are left for you to commit)`, { install: true, command: `${cd}npm install -D playwright`, detail: 'It changes package.json and the lock file of the platform: commit them on the base branch, so that every review finds Playwright. If you decline, a browser review of this platform stops until it is installed.' }));
    if (found.playwright && found.chromium) items.push(item(`install.chromium.${name}`, 'ok', `The Chromium of Playwright is installed for platform ${name}`));
    else items.push(item(`install.chromium.${name}`, 'todo', `Install the Chromium of Playwright for platform ${name}`, { install: true, command: `${cd}npx playwright install chromium`, detail: 'It downloads the browser to the cache of your user, outside the repository. If you decline, a browser review of this platform stops until it is installed.' }));
  });
  if (facts.config && (facts.config.review?.autopilot ?? 'off') === 'off' && Object.values(configuredPlatforms).some(isVueWeb)) {
    items.push(item('review.autopilot', 'manual', 'A browser review of a Vue platform is driven by the agent: set review.autopilot to precheck (or verify) in relevo.yml'));
  }

  const tools = facts.tools ?? activeTools({
    claudeSettings: facts.claudeSettings ?? Boolean(facts.pluginDeclared?.declared || facts.pluginDeclared?.unreadable),
    agentBuild: facts.config?.agent?.build ?? answers?.agentBuild ?? 'claude',
    antigravityPlugins: [...(facts.adapters ?? []), ...(facts.rawAdapters ?? [])],
  });

  if (tools.claude) {
    // the plugin, declared in the project so that a teammate who clones the repository is offered it
    if (facts.pluginDeclared?.declared) items.push(item('install.plugin-project', 'ok', 'The repository declares the Relevo plugin (.claude/settings.json)'));
    else if (facts.pluginDeclared?.unreadable) items.push(item('install.plugin-project', 'manual', '.claude/settings.json is not valid JSON: fix it, then run init again to declare the Relevo plugin in the project'));
    else if (facts.pluginDeclared) items.push(item('install.plugin-project', 'todo', 'Declare the Relevo plugin in the project, so that a teammate who clones the repository is offered it (the new .claude/settings.json is left for you to commit)', { install: true, command: PLUGIN_PROJECT_COMMAND, detail: PLUGIN_PROJECT_DETAIL }));

    // OpenSpec in the sessions of Claude Code on the web, where every new container starts without it
    if (facts.webHook?.declared) items.push(item('install.web-hook', 'ok', 'The repository installs OpenSpec at the start of a web session (.claude/settings.json)'));
    else if (facts.webHook?.unreadable) items.push(item('install.web-hook', 'manual', '.claude/settings.json is not valid JSON: fix it, then run init again to add the hook that installs OpenSpec in web sessions'));
    else if (facts.webHook) items.push(item('install.web-hook', 'todo', 'Add a hook that installs OpenSpec at the start of a web session of Claude Code, where it is missing (the changed .claude/settings.json is left for you to commit)', { install: true, command: `node \${CLAUDE_PLUGIN_ROOT}/scripts/web-hook.mjs`, hook: WEB_HOOK_COMMAND, detail: WEB_HOOK_DETAIL }));

    // The Relevo plugin in the sessions of Claude Code on the web: a cloud session does not load the plugins a repository
    // declares, so it is installed from a hook at the start of the session.
    if (facts.webPluginHook?.declared && facts.webPluginHook.scope === 'project') items.push(item('install.web-plugin-hook', 'todo', 'Update the hook that installs the Relevo plugin in a web session so that it installs at the local scope and no longer rewrites .claude/settings.json (the changed file is left for you to commit)', { install: true, command: `node \${CLAUDE_PLUGIN_ROOT}/scripts/web-hook.mjs --hook plugin`, hook: WEB_PLUGIN_HOOK_COMMAND, current: facts.webPluginHook.command, detail: WEB_PLUGIN_HOOK_UPDATE_DETAIL }));
    else if (facts.webPluginHook?.declared) items.push(item('install.web-plugin-hook', 'ok', 'The repository installs the Relevo plugin at the start of a web session (.claude/settings.json)'));
    else if (facts.webPluginHook?.unreadable) items.push(item('install.web-plugin-hook', 'manual', '.claude/settings.json is not valid JSON: fix it, then run init again to add the hook that installs the Relevo plugin in web sessions'));
    else if (facts.webPluginHook) items.push(item('install.web-plugin-hook', 'todo', 'Add a hook that installs the Relevo plugin at the start of a web session of Claude Code, so that whoever opens the repository on the web finds the /relevo: commands (the changed .claude/settings.json is left for you to commit)', { install: true, command: `node \${CLAUDE_PLUGIN_ROOT}/scripts/web-hook.mjs --hook plugin`, hook: WEB_PLUGIN_HOOK_COMMAND, detail: WEB_PLUGIN_HOOK_DETAIL }));
  }

  // The read denials of restricted files, for a person's own agents: shown with their exact text, written only after a yes.
  const restricted = facts.restricted;
  if (restricted) {
    if (tools.claude) {
      const missing = restricted.claude.missing;
      if (restricted.claude.unreadable.includes('.claude/settings.json')) items.push(item('install.restricted-deny', 'manual', '.claude/settings.json is not valid JSON: fix it, then run init again to add the read denials for the restricted files'));
      else if (missing.deny.length === 0 && missing.denyRead.length === 0) items.push(item('install.restricted-deny', 'ok', 'The Claude Code settings of this repository deny the read of the restricted files (.claude/settings.json)'));
      else items.push(item('install.restricted-deny', 'todo', 'Optional: deny the read of the restricted files (environment files, private keys, credential files, secrets/ and restricted_paths) in .claude/settings.json, as Read rules and as sandbox read denials; your other entries are kept', { install: true, optional: true, command: 'node ${CLAUDE_PLUGIN_ROOT}/scripts/restricted-settings.mjs', entries: claudeProposalText(missing), detail: RESTRICTED_DETAIL }));
    }
    if (restricted.antigravity.used && restricted.antigravity.rules.length > 0) {
      items.push(item('install.restricted-deny.antigravity', 'todo', 'Optional: deny the read_file of the restricted files that exist in this folder in the Antigravity settings of your user, one rule for each, by exact path', { install: true, optional: true, command: 'node ${CLAUDE_PLUGIN_ROOT}/scripts/restricted-settings.mjs --agent antigravity', entries: JSON.stringify({ permissions: { deny: restricted.antigravity.rules } }, null, 2), detail: RESTRICTED_AGY_DETAIL }));
    }
  }

  // relevo.yml
  if (facts.configText !== null) items.push(item('config', facts.config ? 'ok' : 'differs', facts.config ? 'relevo.yml exists and is valid' : `relevo.yml exists but is invalid: ${facts.configErrors.join('; ')}`));
  else items.push(item('config', 'todo', 'Create relevo.yml from the answers', { content: renderConfig(templates.config, { base, release, ...answers, credential }) }));

  // profile files of the repository (init never commits them, the person does): the ones asked for, and one for each
  // stack the plugin does not ship, where the file is the whole profile, unless the person declined it
  const shipped = templates.shippedStacks ?? null;
  const isOwn = (stack) => shipped !== null && !shipped.includes(stack);
  const declined = answers.declinedStackProfiles ?? [];
  const ownStacks = [...new Set(Object.values(configuredPlatforms).map((p) => p?.stack).filter((stack) => stack && isOwn(stack) && !declined.includes(stack)))];
  [...new Set([...(answers.stackProfiles ?? []), ...ownStacks])].forEach((stack) => {
    const path = `.relevo/stacks/${stack}.md`;
    const own = isOwn(stack);
    if ((current.stackProfiles ?? {})[stack]) items.push(item(`stack-profile.${stack}`, 'ok', `${path} exists`));
    else items.push(item(`stack-profile.${stack}`, 'todo', own ? `Create ${path}, the profile of ${stack}, which the plugin does not ship: write its commands, then commit it (left for you to commit; /relevo:doctor warns until analyze and test exist)` : `Create ${path}, a commented profile that adds to the plugin's (left for you to commit)`, { path, content: stackProfileTemplate(stack, { own }) }));
  });

  // labels
  // The label of a failed build was `relevo:qa-failed`. With only that one, it is renamed (the issues that carry it keep it);
  // with both, nothing is touched and the issues that still carry the former one are named.
  const buildFailed = names.find((l) => l.key === 'build-failed');
  const hasFormer = Array.isArray(facts.labels) && facts.labels.includes(FORMER_BUILD_FAILED);
  const renaming = hasFormer && !facts.labels.includes(buildFailed.name);
  if (renaming) items.push(item('labels.rename', 'todo', `Rename the label ${FORMER_BUILD_FAILED} to ${buildFailed.name}; it is renamed, not replaced, so the issues that carry it keep it`, { from: FORMER_BUILD_FAILED, to: buildFailed.name }));
  else if (hasFormer) {
    const issues = facts.formerLabelIssues ?? [];
    items.push(item('labels.former', 'manual', `Both ${FORMER_BUILD_FAILED} and ${buildFailed.name} exist, so init renames and deletes nothing. ${issues.length ? `Still carrying the former one: ${issues.map((n) => `#${n}`).join(', ')}. ` : ''}Move those issues to ${buildFailed.name} and delete ${FORMER_BUILD_FAILED} yourself`));
  }
  const missing = (facts.labels ?? null) === null ? names : names.filter((l) => (renaming && l.key === 'build-failed') || !facts.labels.includes(l.name));
  items.push(missing.length === 0 ? item('labels', 'ok', 'All lifecycle labels exist') : item('labels', 'todo', `Create ${missing.length} label(s): ${missing.map((l) => l.name).join(', ')}`, { labels: missing }));
  // The labels that exist keep the description they were created with: offer the current one, and change nothing else.
  // Only the labels that say a next step; a files project has no labels, and unreadable ones give no map.
  const stale = facts.config?.tracker === 'files' ? [] : names
    .filter((l) => l.kind !== 'overlay' || l.key === 'needs-reviewer')
    .map((l) => ({ name: l.name, from: facts.labelDescriptions?.[l.name], to: l.description }))
    .filter((c) => c.from !== undefined && c.from !== c.to);
  if (stale.length > 0) items.push(item('labels.describe', 'todo', `Update the description of ${stale.length} label(s), keeping name and color: ${stale.map((c) => c.name).join(', ')}`, { changes: stale }));

  // base branch
  items.push(facts.branches?.base ? item('branch.base', 'ok', `Base branch ${base} exists`) : item('branch.base', 'todo', `Create branch ${base} from ${release}`, { base, release }));

  // repository protection
  const protectionOk = ['base', 'release'].every((k) => facts.protection?.[k]?.pullRequestRequired && !facts.protection[k].dismissStale);
  const checklist = manualChecklist({ base, release, reviewMode });
  if (protectionOk) items.push(item('protection', 'ok', 'Branch protection is in place'));
  else if (!admin || facts.protectionUnavailable) items.push(item('protection', 'manual', admin ? 'Branch protection is not available on this repository; set it by hand when you can' : 'You are not an administrator: ask one to set the branch protection', { checklist }));
  else items.push(item('protection', 'todo', `Add a ruleset: pull request required on ${base} and ${release}, no deletion, no force push, approvals not dismissed on push`, { ruleset: rulesetBody({ base, release, reviewMode }), checklist }));

  if (facts.pushScope === true) items.push(item('push-scope', 'ok', 'The agent can only create feature/* branches'));
  else if (!admin || facts.protectionUnavailable) items.push(item('push-scope', 'manual', admin ? 'Rulesets are not available on this repository: keep the agent on feature/* branches by hand when you can' : 'Ask an administrator to keep the agent on feature/* branches', { checklist: pushScopeChecklist({ base, release }) }));
  else items.push(item('push-scope', 'todo', 'Add a ruleset so that only maintainers and administrators can create branches other than feature/* (the agent pushes only feature/*)', { ruleset: pushScopeBody({ base, release }), checklist: pushScopeChecklist({ base, release }) }));

  items.push(facts.canApprove === false ? item('workflow-permissions', 'ok', 'Workflows cannot approve pull requests')
    : admin ? item('workflow-permissions', 'todo', 'Stop workflows from approving pull requests and make their token read-only by default')
      : item('workflow-permissions', 'manual', 'Ask an administrator to stop workflows from approving pull requests', { checklist: [checklist[2]] }));
  const scanOn = facts.secretScanning?.scanning === true && facts.secretScanning?.pushProtection === true;
  if (scanOn) items.push(item('secret-scanning', 'ok', 'Secret scanning and push protection are on'));
  else items.push(admin ? item('secret-scanning', 'todo', 'Turn on secret scanning and push protection (may need a public repository or a paid plan; if GitHub refuses, it is reported)', { checklist: [checklist[3]] })
    : item('secret-scanning', 'manual', 'Ask an administrator to turn on secret scanning and push protection', { checklist: [checklist[3]] }));

  // workflows: where go builds decides which ones are added (default: both the cloud and machines)
  const runs = answers.runs ?? 'both';
  if (!RUNS.includes(runs)) throw new Error(`runs must be one of ${RUNS.join(', ')} (got "${runs}")`);
  const build = answers.agentBuild ?? 'claude';
  if (!AGENT_BUILDS.includes(build)) throw new Error(`agentBuild must be one of ${AGENT_BUILDS.join(', ')} (got "${build}")`);
  // The runner of the workflows: the setting of the repository, else the person's answer, else GitHub's.
  const runnerLabels = facts.config?.runner?.labels ?? answers.runnerLabels ?? DEFAULT_RUNNER;
  // The build job alone may run elsewhere: the setting of the repository, else the answer, else it follows runner.labels.
  const runnerBuildLabels = facts.config ? facts.config.runner?.build_labels ?? null : answers.runnerBuildLabels ?? null;
  const cloudFiles = ['relevo-go.yml', 'relevo-queue.yml'];
  WORKFLOW_FILES.forEach((file) => {
    if (runs === 'local' && cloudFiles.includes(file)) return;
    // The digest has nowhere to post without digest.issue and then fails on every working day that something is waiting:
    // it is added only with the key, and one that exists without it is reported, never deleted.
    if (file === 'relevo-digest.yml' && !facts.config?.digest?.issue) {
      if (current.workflows[file] != null) items.push(item(`workflow.${file}`, 'manual', `.github/workflows/${file} is not needed without digest.issue in relevo.yml, so init does not update it and deletes nothing: delete the file, or set digest.issue to the issue where the digest is posted to keep it`));
      return;
    }
    const shared = file === 'relevo-go.yml' ? credentialLine(templates.workflows[file], credential) : templates.workflows[file];
    const rendered = runnerLine(withRestricted(agentWorkflow(shared, build, templates.agentBlocks), restrictedList(facts.config)), runnerLabels, runnerBuildLabels);
    const wanted = file === 'relevo-queue.yml' ? queueLabels(rendered, facts.config?.labels) : rendered;
    const have = current.workflows[file] ?? null;
    // The state of the update is asked for only when the file exists and differs: it may need the network.
    const upgrade = () => (typeof upgrades === 'function' ? upgrades(file) : upgrades[file]);
    const up = have !== null && have !== wanted ? upgrade() : undefined;
    if (have === null) items.push(item(`workflow.${file}`, 'todo', `Add .github/workflows/${file}`, { path: `.github/workflows/${file}`, content: wanted }));
    else if (have === wanted) items.push(item(`workflow.${file}`, 'ok', `.github/workflows/${file} is up to date`));
    else if (up?.status === 'update') {
      items.push(item(`workflow.${file}`, 'todo', `Update .github/workflows/${file} from ${up.from} to ${up.to}, keeping your own changes`, { path: `.github/workflows/${file}`, content: up.text, diff: up.diff }));
    } else if (up?.status === 'current') items.push(item(`workflow.${file}`, 'ok', `.github/workflows/${file} is up to date (with your own changes)`));
    else if (up?.status === 'conflict') {
      const where = up.conflicts.length > 0 ? `${up.conflicts.length} place(s) changed by you and by the new template` : up.message;
      items.push(item(`workflow.${file}`, 'differs', `.github/workflows/${file} differs from the template and cannot be updated without a conflict (${where}); it is left as it is`, { conflicts: up.conflicts }));
    } else if (up?.status === 'nobase') {
      items.push(item(`workflow.${file}`, 'differs', `.github/workflows/${file} differs from the template and no published version is close to it; it is left as it is (name the version it came from with --from <version>)`));
    } else if (up?.status === 'error') {
      items.push(item(`workflow.${file}`, 'differs', `.github/workflows/${file} differs from the template and could not be checked for an update (${up.message}); it is left as it is`));
    } else {
      // The cloud build only passes QA when the build job installs the toolchain of the stack, which the template does.
      const toolchain = file === 'relevo-go.yml' ? '; check that its build job installs the toolchain of your stacks, as the template does for Flutter, Laravel and Supabase' : '';
      items.push(item(`workflow.${file}`, 'differs', `.github/workflows/${file} exists and differs from the template; it is left as it is (compare it by hand${toolchain})`));
    }
  });
  if (runs === 'local') items.push(item('execution', 'ok', 'go builds on each person\'s machine: the go and queue workflows are not added. Run /relevo:go <n>, or node scripts/go-local.mjs <n> to build in a separate worktree'));

  // local files
  const ignored = current.gitignore !== null && /^\/?evidence\/?\s*$/m.test(current.gitignore);
  items.push(ignored ? item('gitignore', 'ok', 'evidence/ is ignored') : item('gitignore', 'todo', 'Add evidence/ to .gitignore', { path: '.gitignore', line: 'evidence/' }));

  if (!facts.openspecRoot) items.push(item('openspec-root', 'manual', 'There is no OpenSpec root: run `openspec init` (init never creates openspec/ files by hand), then run init again'));
  else {
    const keeps = Object.entries(current.keepFiles).filter(([, present]) => !present).map(([path]) => path);
    items.push(keeps.length === 0 ? item('openspec-root', 'ok', 'The OpenSpec folders are tracked-ready') : item('openspec-root', 'todo', `Add ${keeps.join(', ')} so git keeps the empty OpenSpec folders (a clean checkout would otherwise have no root)`, { paths: keeps }));
  }

  // always manual
  const hasCredential = (facts.secrets ?? []).some((n) => [API_KEY_SECRET, SUBSCRIPTION_SECRET].includes(n));
  const secretName = credential === 'subscription' ? SUBSCRIPTION_SECRET : API_KEY_SECRET;
  const onlySecret = credentialMode(facts.secrets ?? []).mode;
  const contradicts = credentialSource === 'answer' && (onlySecret === 'api_key' || onlySecret === 'subscription') && onlySecret !== credential;
  if (runs !== 'local') {
    if (credentialSource === 'secret') items.push(item('credential', 'ok', `The credential is ${credential}: no answer was given, so it was taken from the secret ${secretName} that exists`));
    else if (credentialSource === 'default') items.push(item('credential', 'warning', 'The credential was not answered and no secret decides it, so an API key is assumed (the go workflow passes anthropic_api_key); answer subscription to use a Claude subscription token'));
  }
  if (runs === 'local') items.push(item('manual.api-key', 'ok', 'No model secret is needed in the repository: each person builds with their own Claude session'));
  else if (contradicts) {
    const present = onlySecret === 'subscription' ? SUBSCRIPTION_SECRET : API_KEY_SECRET;
    items.push(item('manual.api-key', 'manual', `The credential answer is ${credential}, so the workflow passes ${secretName}, but the only model secret that exists is ${present}: a cloud build would stop with no credential. Either answer ${onlySecret} so that the workflow passes ${present}, or store ${secretName} yourself (init never reads or writes it)`));
  }
  else if (hasCredential) items.push(item('manual.api-key', 'ok', 'A model credential secret exists (init never reads it)'));
  else if (credential === 'subscription') items.push(item('manual.api-key', 'manual', `Create a token with \`claude setup-token\` (it prints it over two lines: remove all whitespace, for example by storing it with \`${STORE_TOKEN_COMMAND}\`; an incomplete token fails with the same authentication error as a missing one) and store it yourself as the secret ${secretName}; init never reads or writes it. Read the current Anthropic terms on automated use of a subscription first; the quota is shared with the interactive use of that account, which is why concurrent_agents is 1`));
  else items.push(item('manual.api-key', 'manual', `Create an API key in the Anthropic Console (a spending limit on its workspace is advisable) and store it yourself as the secret ${secretName}; init never reads or writes it`));
  const links = facts.config?.links ?? answers.links ?? [];
  if (links.length > 0) {
    if ((facts.secrets ?? []).includes('RELEVO_LINKS_TOKEN')) items.push(item('manual.links-token', 'ok', 'The RELEVO_LINKS_TOKEN secret exists (init never reads it)'));
    else items.push(item('manual.links-token', 'manual', `If ${links.join(', ')} ${links.length > 1 ? 'are' : 'is'} private, create a fine-grained token with read access to issues, pull requests and contents and store it yourself as the secret RELEVO_LINKS_TOKEN (init never reads or writes it; Relevo only reads with it, and public repositories need none)`));
  }
  // What `doctor` reports about the environment, as steps for the person. None of them is applied here: a token, a
  // repository variable and the rules of a branch are the person's to change.
  const unreadable = (facts.links ?? []).filter((l) => l.reachable === false).map((l) => l.repo);
  if (unreadable.length > 0) items.push(item('manual.links-unreadable', 'manual', `${unreadable.join(', ')} cannot be read with your sign-in, so a file or dependency in ${unreadable.length > 1 ? 'them' : 'it'} would answer 404 to the automation: grant read access to issues, pull requests and contents on ${unreadable.length > 1 ? 'them' : 'it'} to the token stored as RELEVO_LINKS_TOKEN (init never reads or writes it), or copy the file the issue points to into this repository`));
  variableRunners(facts).overrides.forEach(({ name, labels, wanted, value, setting }) => {
    items.push(item(`manual.runner-variable.${name}`, 'manual', `The runner the workflows use comes from the repository variable ${name} (${value === null ? 'not set, so the workflow fallback applies' : JSON.stringify(value)}), which wins over ${setting}: it runs on [${labels.join(', ')}] while relevo.yml says [${wanted.join(', ')}]. Set the variable to match relevo.yml, delete it, or change ${setting} yourself; init changes no variable`));
  });
  const baseProtection = facts.protection?.base;
  if (!facts.protectionUnavailable && !facts.protectionError && baseProtection && typeof baseProtection.requiredChecks === 'boolean' && !baseProtection.requiredChecks) {
    items.push(item('manual.branch-checks', 'manual', `${base} does not require status checks, and \`ship\` relies on them: add the rule "Require status checks to pass" with the checks of your CI to the ruleset of ${base} yourself (init does not change it)`));
  }
  if (facts.publishedVersion && facts.pluginVersion && byVersion(facts.publishedVersion, facts.pluginVersion) > 0) {
    items.push(item('manual.plugin-update', 'manual', `The published Relevo is ${facts.publishedVersion} and the plugin installed here is ${facts.pluginVersion}; the workflows pin the version of the installed plugin, so update it first (claude plugin update relevo@relevo --scope user) and run init again to move the pins`));
  }
  if (hasSupabase) {
    items.push(item('manual.supabase-mcp', 'manual', 'To explore your Supabase database in Claude Code or Antigravity during /relevo:think, consider connecting the Supabase MCP server (see https://supabase.com/docs/guides/ai-tools)'));
  }
  // With Antigravity, agents.main and native invoke_subagent tiers are applied; warn specifically on unapplied fields or effort-suffix conflicts.
  if (facts.config?.agent?.build === 'antigravity') {
    const diag = antigravityAgentDiagnostics(facts.config);
    if (diag.unapplied.length > 0) {
      const paths = diag.unapplied.map((u) => u.path);
      items.push(item('warn.agent-settings', 'warning', `Not applied with this agent: ${paths.join(', ')} (agent.build is antigravity, which applies agents.main and native invoke_subagent tiers ${ANTIGRAVITY_SUBAGENT_TIERS.join(', ')}, not per-subagent effort or custom subagent model IDs)`));
    }
    diag.conflicts.forEach((c) => {
      items.push(item('warn.agent-main-effort-conflict', 'warning', c.message));
    });
  }
  items.push(item('manual.push', 'manual', 'Commit and push the new files to the default branch: a workflow only runs from there'));

  return items;
}

/** Plain-text plan, shown before anything is changed. */
export function renderPlan(items) {
  const tag = { ok: 'ok     ', todo: 'will do', differs: 'differs', manual: 'by hand', warning: 'warning' };
  const todo = items.filter((i) => i.status === 'todo').length;
  const indent = (text) => text.split('\n').map((l) => `          ${l}`);
  const lines = items.flatMap((i) => [
    `[${tag[i.status]}] ${i.description}${i.install ? ` (${i.command})` : ''}`,
    ...(i.diff ? indent(i.diff.trimEnd()) : []),
    ...(i.changes ?? []).flatMap((c) => indent(`${c.name}\n  old: ${c.from || '""'}\n  new: ${c.to}`)),
    ...(i.conflicts ?? []).flatMap((c) => [indent('yours:'), indent(c.yours), indent('the new template:'), indent(c.theirs)].flat()),
  ]);
  lines.push('', todo === 0 ? 'Nothing to do.' : `${todo} change(s) to make.`);
  return lines.join('\n');
}

/** Mark the items named in `ids` as skipped, so `applyPlan` leaves them for a later run. */
export function skipItems(items, ids) {
  const skip = new Set(ids);
  return items.map((i) => (skip.has(i.id) && i.status === 'todo' ? { ...i, status: 'skipped' } : i));
}

/**
 * Carry out the `todo` items that are not installs. `io`: gh(args, input?) -> stdout, write(path, text),
 * append(path, line), mkdir(path). Returns [{ id, ok, message, checklist? }]; a refused GitHub change becomes a
 * manual checklist instead of a silent failure.
 */
export function applyPlan(items, { repo, io }) {
  const results = [];
  const refused = (it, err) => {
    const m = String(err.stderr ?? err.message ?? err).trim().split('\n')[0];
    results.push({ id: it.id, ok: false, message: `GitHub refused: ${m}`, checklist: it.checklist ?? [] });
  };
  items.filter((i) => i.status === 'todo' && !i.install).forEach((it) => {
    try {
      switch (it.id) {
        case 'config':
          io.write('relevo.yml', it.content);
          break;
        case 'labels.rename':
          io.gh(['api', '-X', 'PATCH', `repos/${repo}/labels/${encodeURIComponent(it.from)}`, '-f', `new_name=${it.to}`]);
          break;
        case 'labels':
          it.labels.forEach((l) => io.gh(['label', 'create', l.name, '--repo', repo, '--color', l.color, '--description', l.description, '--force']));
          break;
        case 'labels.describe':
          // `label edit`, not `label create --force`, which rewrites the color too.
          it.changes.forEach((c) => io.gh(['label', 'edit', c.name, '--repo', repo, '--description', c.to]));
          break;
        case 'branch.base': {
          const sha = JSON.parse(io.gh(['api', `repos/${repo}/branches/${it.release}`])).commit.sha;
          io.gh(['api', '-X', 'POST', `repos/${repo}/git/refs`, '-f', `ref=refs/heads/${it.base}`, '-f', `sha=${sha}`]);
          break;
        }
        case 'protection':
        case 'push-scope':
          io.gh(['api', '-X', 'POST', `repos/${repo}/rulesets`, '--input', '-'], JSON.stringify(it.ruleset));
          break;
        case 'workflow-permissions':
          io.gh(['api', '-X', 'PUT', `repos/${repo}/actions/permissions/workflow`, '-f', 'default_workflow_permissions=read', '-F', 'can_approve_pull_request_reviews=false']);
          break;
        case 'secret-scanning':
          io.gh(['api', '-X', 'PATCH', `repos/${repo}`, '--input', '-'], JSON.stringify({ security_and_analysis: { secret_scanning: { status: 'enabled' }, secret_scanning_push_protection: { status: 'enabled' } } }));
          break;
        case 'gitignore':
          io.append(it.path, it.line);
          break;
        case 'openspec-root':
          it.paths.forEach((p) => io.write(p, ''));
          break;
        default:
          // A workflow is written only under .github/workflows/, whatever the item says.
          if (it.id.startsWith('workflow.') && !/^\.github\/workflows\/[\w.-]+\.yml$/.test(it.path)) throw new Error(`refusing to write ${it.path}: a workflow goes under .github/workflows/`);
          if (it.id.startsWith('workflow.') || it.id.startsWith('stack-profile.')) io.write(it.path, it.content);
          else throw new Error(`no way to apply "${it.id}"`);
      }
      results.push({ id: it.id, ok: true, message: it.description });
    } catch (err) {
      if (['protection', 'push-scope', 'workflow-permissions', 'secret-scanning'].includes(it.id)) refused(it, err);
      else results.push({ id: it.id, ok: false, message: String(err.message ?? err) });
    }
  });
  return results;
}
