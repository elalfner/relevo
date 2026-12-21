import test from 'node:test';
import assert from 'node:assert/strict';
import { SHIP_APP_SECRETS, activeTools, buildTimeoutMinutes, defaultSkillDirs, RECOMMENDED, REQUIRED_SKILLS, boostInstallCommands, recommendedInstallCommand, WORKFLOW_FILES, recommendedSkillFacts, exitCode, gatherFacts, isVueWeb, reportHeader, playwrightFacts, pluginDeclaration, readOnlyGh, webHookDeclaration, webPluginHookDeclaration, pluginInstallScope, WEB_HOOK_COMMAND, WEB_PLUGIN_HOOK_COMMAND, refMatches, renderReport, runChecks, summarizeProtection, versionAtLeast } from '../scripts/lib/doctor.mjs';
import { labelDefinitions } from '../scripts/lib/labels.mjs';
import { loadConfig } from '../scripts/lib/config.mjs';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveProfile } from '../scripts/lib/stack-profile.mjs';
import { RECORD, installAntigravity, pluginDirFor, rawInstallFacts } from '../scripts/lib/adapters/install.mjs';

const PLUGIN_ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const FLUTTER = resolveProfile({ platform: { stack: 'flutter' }, pluginRoot: PLUGIN_ROOT, read: (path) => { try { return readFileSync(path, 'utf8'); } catch { return null; } } }).profile;
/** The facts `doctor` gathers for one Flutter platform; `over` changes the tool and target-tool results. */
function flutterPlatform({ flutter = true, targets = { android: 'adb' }, available = { adb: true }, name = 'app', profile = FLUTTER } = {}) {
  return {
    name, stack: 'flutter', path: '.', targets: Object.keys(targets), profile, errors: [],
    tools: [{ tool: 'flutter', ok: flutter }],
    targetTools: Object.entries(targets).map(([target, tool]) => ({ target, tool, ok: tool === '' ? true : Boolean(available[tool]) })),
  };
}

const CONFIG_TEXT = 'limits:\n  run_max_cost: 5\nteam:\n  spec_writer: persona-a\n  members: [persona-a, persona-b]\nplatform: flutter-android\n';
const config = loadConfig(CONFIG_TEXT).config;
const allLabels = labelDefinitions({}).map((l) => l.name);
const PROTECTED = { protected: true, pullRequestRequired: true, approvals: 1, dismissStale: false, blocksDeletion: true, blocksForcePush: true };

function healthy(over = {}) {
  return {
    repo: 'o/r', node: '22.1.0', openspec: '1.14.1', git: true, gh: true, ghAuth: true, platformFacts: [flutterPlatform()], macos: false, roleSkills: null,
    skills: Object.fromEntries(REQUIRED_SKILLS.map((n) => [n, true])),
    configText: CONFIG_TEXT, config, configErrors: [], rulesFileMissing: false,
    openspecRoot: true, openspecRootTracked: true, evidenceIgnored: true,
    workflows: Object.fromEntries(WORKFLOW_FILES.map((f) => [f, { present: true, enabled: true }])),
    pluginMarketplace: 'https://github.com/o/relevo.git', pluginRepoPrivate: false, pluginCheckouts: [], hasCi: true,
    defaultBranch: 'main', labels: allLabels, branches: { base: true, release: true },
    protectionUnavailable: null, protection: { base: { ...PROTECTED, requiredChecks: true }, release: PROTECTED }, pushScope: true, secretScanning: { scanning: true, pushProtection: true }, canApprove: false, secrets: ['ANTHROPIC_API_KEY', 'RELEVO_SHIP_APP_ID', 'RELEVO_SHIP_APP_KEY'],
    ...over,
  };
}
const byId = (results, id) => results.find((r) => r.id === id);
const failing = (results) => results.filter((r) => r.status === 'fail').map((r) => r.id);

test('Scenario: Healthy repository - every check passes', () => {
  const results = runChecks(healthy());
  assert.deepEqual(failing(results), []);
  assert.deepEqual(results.filter((r) => r.status === 'warn'), []);
  assert.match(renderReport(results), /All green\./);
});

test('Scenario: A failing check - the report shows it as failed with the fix next to it', () => {
  const results = runChecks(healthy({ git: false }));
  const git = byId(results, 'tools.git');
  assert.equal(git.status, 'fail');
  assert.ok(git.fix);
  const text = renderReport(results);
  assert.match(text, /\[FAIL\] git is not installed\n {7}fix: /);
  assert.match(text, /1 check\(s\) failed\./);
});

test('Scenario: Invalid configuration - the check fails and shows the validation messages', () => {
  const results = runChecks(healthy({ config: null, configErrors: ['limits.run_max_cost is required'] }));
  assert.equal(byId(results, 'config.valid').status, 'fail');
  assert.match(byId(results, 'config.valid').message, /limits\.run_max_cost is required/);
  assert.equal(byId(runChecks(healthy({ configText: null, config: null })), 'config.valid').fix, 'run /relevo:init');
});

test('Scenario: OpenSpec missing - the install command and the Node.js requirement are shown', () => {
  const r = byId(runChecks(healthy({ openspec: null })), 'tools.openspec');
  assert.equal(r.status, 'fail');
  assert.match(r.fix, /npm install --global @fission-ai\/openspec/);
  assert.match(r.fix, /20\.19/);
  assert.equal(byId(runChecks(healthy({ node: '18.0.0' })), 'tools.node').status, 'fail');
  assert.ok(versionAtLeast('20.19.0', '20.19') && versionAtLeast('22.1.0', '20.19') && !versionAtLeast('20.18.9', '20.19'));
});

test('Scenario: Too old - OpenSpec below the minimum fails with both versions and the install command', () => {
  const r = byId(runChecks(healthy({ openspec: '1.13.1' })), 'tools.openspec');
  assert.equal(r.status, 'fail');
  assert.match(r.message, /OpenSpec 1\.13\.1 is older than 1\.13\.2/);
  assert.match(r.fix, /npm install --global @fission-ai\/openspec@latest/);
});

test('Scenario: Supported - the minimum and newer pass', () => {
  for (const openspec of ['1.13.2', '1.14.3', '2.2.0']) assert.equal(byId(runChecks(healthy({ openspec })), 'tools.openspec').status, 'pass', openspec);
});

test('Scenario: Skill missing - think needs openspec-explore, grilling and domain-modeling', () => {
  const skills = { ...healthy().skills, 'domain-modeling': false };
  const r = byId(runChecks(healthy({ skills })), 'skills.domain-modeling');
  assert.equal(r.status, 'fail');
  assert.match(r.fix, /npx skills add mattpocock\/skills/);
  assert.match(byId(runChecks(healthy({ skills: { ...skills, 'openspec-explore': false } })), 'skills.openspec-explore').fix, /openspec init/);
});

test('Scenario: The OpenSpec skill is missing - the fix says where each OpenSpec version writes it', () => {
  const r = byId(runChecks(healthy({ skills: { ...healthy().skills, 'openspec-explore': false } })), 'skills.openspec-explore');
  assert.equal(r.status, 'fail');
  assert.match(r.fix, /openspec init/);
  assert.match(r.fix, /OpenSpec 1\.x writes the skill into the project's `\.claude\/skills`/);
  assert.match(r.fix, /OpenSpec 2\.x writes it into `~\/\.agents\/skills`, for every project on this machine/);
  assert.match(r.fix, /--scope project/);
});

test('the device bridge is only a warning, because only review needs it', () => {
  const bridge = (available) => byId(runChecks(healthy({ platformFacts: [flutterPlatform({ available })] })), 'tools.target.app.android');
  assert.equal(bridge({ adb: false }).status, 'warn');
  assert.match(bridge({ adb: false }).fix, /Android platform tools/);
  assert.equal(bridge({ adb: true }).status, 'pass');
});

test('Scenario: Flutter with Android and web - doctor checks flutter and adb, reports both targets and does not require xcrun', () => {
  const results = runChecks(healthy({ platformFacts: [flutterPlatform({ targets: { android: 'adb', web: '' }, available: { adb: true } })] }));
  assert.equal(byId(results, 'tools.flutter').status, 'pass');
  assert.equal(byId(results, 'tools.target.app.android').status, 'pass');
  assert.match(byId(results, 'tools.target.app.web').message, /needs no extra tool/);
  assert.equal(results.some((r) => /xcrun/.test(r.message)), false);
  assert.match(byId(results, 'platform.app.profile').message, /profile = default of the plugin/);
});

test('the toolchain of a stack is a failure with its install hint', () => {
  const r = byId(runChecks(healthy({ platformFacts: [flutterPlatform({ flutter: false })] })), 'tools.flutter');
  assert.equal(r.status, 'fail');
  assert.match(r.fix, /docs\.flutter\.dev/);
});

test('Scenario: iOS on Linux - a notice that iOS needs macOS, not a failure; on macOS the tool is checked', () => {
  const ios = (macos, available) => byId(runChecks(healthy({ macos, platformFacts: [flutterPlatform({ targets: { ios: 'xcrun' }, available })] })), 'tools.target.app.ios');
  assert.equal(ios(false, {}).status, 'note');
  assert.match(ios(false, {}).message, /only be built and reviewed on macOS/);
  assert.equal(ios(true, {}).status, 'warn');
  assert.equal(ios(true, { xcrun: true }).status, 'pass');
});

test('Scenario: Missing stack profile - doctor fails that check and says where to define one', () => {
  const missing = { name: 'api', stack: 'laravel', path: 'apps/api', targets: [], profile: null, errors: ['no profile for stack "laravel": define one'], tools: [], targetTools: [] };
  const r = byId(runChecks(healthy({ platformFacts: [missing] })), 'platform.api.profile');
  assert.equal(r.status, 'fail');
  assert.match(r.fix, /stacks\/laravel\.md in the plugin or \.relevo\/stacks\/laravel\.md in the repository/);
});

test('Scenario: A repository tries to remove a check - doctor warns that the value is ignored', () => {
  const profile = { ...FLUTTER, layers: ['plugin', 'repository'], ignored: [{ key: 'commands.test', value: 'echo skipped', kept: 'flutter test' }] };
  const results = runChecks(healthy({ platformFacts: [flutterPlatform({ profile })] }));
  assert.match(byId(results, 'platform.app.profile').message, /default of the plugin \+ \.relevo\/stacks\/flutter\.md/);
  const w = byId(results, 'platform.app.ignored.commands.test');
  assert.equal(w.status, 'warn');
  assert.match(w.fix, /platforms\.app\.checks/);
});

test('Scenario: Skill left out - doctor shows it with the reason; a skill with allowed scripts is a notice', () => {
  const roleSkills = { app: { dev: [{ name: 'a', left_out: true, reason: 'not on the base branch' }, { name: 'b', path: '.agents/skills/b/SKILL.md', scripts: true, bytes: 100 }], qa: [], issue: [], review: [] } };
  const results = runChecks(healthy({ roleSkills }));
  assert.match(byId(results, 'skills.role.app.dev.a').message, /left out: not on the base branch/);
  assert.equal(byId(results, 'skills.role.app.dev.a').status, 'warn');
  assert.equal(byId(results, 'skills.scripts.app.dev.b').status, 'pass');
});

test('Scenario: Large skill set - 30 KB warns, 10 KB does not', () => {
  const skills = (bytes) => ({ app: { dev: [{ name: 'a', path: 'p', scripts: false, bytes }], qa: [], issue: [], review: [] } });
  const big = byId(runChecks(healthy({ roleSkills: skills(30 * 1024) })), 'skills.size.app.dev');
  assert.equal(big.status, 'warn');
  assert.match(big.message, /30 KB/);
  assert.equal(byId(runChecks(healthy({ roleSkills: skills(10 * 1024) })), 'skills.size.app.dev'), undefined);
});

test('Scenario: Missing file in the list - doctor warns and names it', () => {
  const r = byId(runChecks(healthy({ rulesFileMissing: true, rulesFilesMissing: ['docs/backend.md'] })), 'config.rules-file');
  assert.match(r.message, /"docs\/backend\.md"/);
});

test('Scenario: Approvals dismissed on push - a failure explaining that the archive commit would dismiss the approval', () => {
  const results = runChecks(healthy({ protection: { base: { ...PROTECTED, dismissStale: true }, release: PROTECTED } }));
  const r = byId(results, 'repo.dismiss-stale.base');
  assert.equal(r.status, 'fail');
  assert.match(r.message, /archive commit/);
});

test('Scenario: Misconfigured repository - automation allowed to approve pull requests', () => {
  const r = byId(runChecks(healthy({ canApprove: true })), 'repo.automation-approve');
  assert.equal(r.status, 'fail');
  assert.match(r.fix, /Allow GitHub Actions to create and approve pull requests/);
});

test('a branch without a required pull request fails; review.mode none does not need an approval', () => {
  const open = { ...PROTECTED, pullRequestRequired: false };
  assert.equal(byId(runChecks(healthy({ protection: { base: open, release: PROTECTED } })), 'repo.protection.base').status, 'fail');
  const noApprovals = { ...PROTECTED, approvals: 0 };
  assert.equal(byId(runChecks(healthy({ protection: { base: noApprovals, release: PROTECTED } })), 'repo.protection.base').status, 'fail');
  const solo = loadConfig(`${CONFIG_TEXT}review:\n  mode: none\n`).config;
  assert.equal(byId(runChecks(healthy({ config: solo, protection: { base: noApprovals, release: PROTECTED } })), 'repo.protection.base').status, 'pass');
});

test('Scenario: Branch protection unavailable - a note that says what enforces approval meanwhile', () => {
  const results = runChecks(healthy({ protectionUnavailable: 'Upgrade to GitHub Pro', protection: {} }));
  const r = byId(results, 'repo.protection');
  assert.equal(r.status, 'note');
  assert.match(r.message, /written confirmation in `ship`/);
  assert.equal(byId(results, 'repo.protection.base'), undefined);
  assert.deepEqual(results.filter((x) => x.id.startsWith('repo.protection') && x.status !== 'note'), []);
});

test('Scenario: Branch rules unreadable for another reason - a warning', () => {
  const r = byId(runChecks(healthy({ protectionError: 'HTTP 500', protection: {} })), 'repo.protection');
  assert.equal(r.status, 'warn');
});

test('automation readiness: secret, workflows, objective CI and the private plugin repository', () => {
  assert.equal(byId(runChecks(healthy({ secrets: [] })), 'automation.secret').status, 'warn');
  assert.equal(byId(runChecks(healthy({ secrets: ['CLAUDE_CODE_OAUTH_TOKEN'] })), 'automation.secret').status, 'pass');
  assert.equal(byId(runChecks(healthy({ secrets: null })), 'automation.secret').status, 'warn');
  const wf = healthy().workflows;
  assert.equal(byId(runChecks(healthy({ workflows: { ...wf, 'relevo-go.yml': { present: false } } })), 'automation.workflow.relevo-go.yml').status, 'fail');
  assert.equal(byId(runChecks(healthy({ workflows: { ...wf, 'relevo-sla.yml': { present: false } } })), 'automation.workflow.relevo-sla.yml').status, 'warn');
  assert.equal(byId(runChecks(healthy({ workflows: { ...wf, 'relevo-go.yml': { present: true, enabled: false } } })), 'automation.workflow.relevo-go.yml').status, 'fail');
  assert.equal(byId(runChecks(healthy({ hasCi: false })), 'automation.ci').status, 'fail');
  const priv = byId(runChecks(healthy({ pluginRepoPrivate: true })), 'automation.plugin-clone');
  assert.equal(priv.status, 'fail');
  assert.match(priv.fix, /RELEVO_PLUGIN_TOKEN/);
});

test('missing labels, a missing base branch, an untracked OpenSpec root and a missing ignore line are failures with fixes', () => {
  const results = runChecks(healthy({ labels: allLabels.slice(2), branches: { base: false, release: true }, openspecRootTracked: false, evidenceIgnored: false }));
  assert.deepEqual(failing(results).sort(), ['evidence.ignored', 'openspec.root', 'repo.base-branch', 'repo.labels']);
  assert.match(byId(results, 'repo.labels').message, new RegExp(allLabels[0]));
});

test('Scenario: Repository set up earlier - doctor fails the labels check naming relevo:urgent and says init creates it', () => {
  const results = runChecks(healthy({ labels: allLabels.filter((n) => n !== 'relevo:urgent') }));
  assert.deepEqual(failing(results), ['repo.labels']);
  const labels = byId(results, 'repo.labels');
  assert.match(labels.message, /relevo:urgent/);
  assert.doesNotMatch(labels.message, /relevo:ready|relevo:ship/);
  assert.match(labels.fix, /\/relevo:init/);
});

test('Scenario: Renamed label - doctor checks for the name given in labels.urgent', () => {
  const text = `${CONFIG_TEXT}labels:\n  urgent: prio:now\n`;
  const renamed = loadConfig(text).config;
  const missing = runChecks(healthy({ configText: text, config: renamed, labels: allLabels }));
  assert.match(byId(missing, 'repo.labels').message, /prio:now/);
  const present = runChecks(healthy({ configText: text, config: renamed, labels: [...allLabels.filter((n) => n !== 'relevo:urgent'), 'prio:now'] }));
  assert.equal(byId(present, 'repo.labels').status, 'pass');
});

test('without a repository or a sign-in, the GitHub checks are skipped with a warning', () => {
  const results = runChecks(healthy({ repo: null }));
  assert.equal(byId(results, 'repo.checks').status, 'warn');
  assert.equal(byId(results, 'repo.labels'), undefined);
});

test('ruleset patterns: exact branch, default branch, all branches and globs', () => {
  assert.ok(refMatches('refs/heads/dev', 'dev', 'main'));
  assert.ok(!refMatches('refs/heads/dev', 'main', 'main'));
  assert.ok(refMatches('~DEFAULT_BRANCH', 'main', 'main') && !refMatches('~DEFAULT_BRANCH', 'dev', 'main'));
  assert.ok(refMatches('~ALL', 'x', 'main'));
  assert.ok(refMatches('refs/heads/release/*', 'release/1.0', 'main'));
});

test('protection comes from active rulesets and from classic branch protection', () => {
  const ruleset = {
    target: 'branch', enforcement: 'active', conditions: { ref_name: { include: ['refs/heads/dev'], exclude: [] } },
    rules: [{ type: 'pull_request', parameters: { required_approving_review_count: 2, dismiss_stale_reviews_on_push: true } }, { type: 'deletion' }, { type: 'non_fast_forward' }],
  };
  const a = summarizeProtection({ rulesets: [ruleset], branch: 'dev', defaultBranch: 'main' });
  assert.deepEqual(a, { protected: true, pullRequestRequired: true, approvals: 2, dismissStale: true, lastPushApproval: false, requiredChecks: false, blocksDeletion: true, blocksForcePush: true });
  assert.equal(summarizeProtection({ rulesets: [ruleset], branch: 'main', defaultBranch: 'main' }).protected, false);
  assert.equal(summarizeProtection({ rulesets: [{ ...ruleset, enforcement: 'disabled' }], branch: 'dev', defaultBranch: 'main' }).protected, false);
  const classic = summarizeProtection({ classic: { required_pull_request_reviews: { required_approving_review_count: 1, dismiss_stale_reviews: false } }, branch: 'dev', defaultBranch: 'main' });
  assert.equal(classic.pullRequestRequired, true);
  assert.equal(classic.approvals, 1);
});

test('Scenario: Running doctor - no write operation is performed', () => {
  const calls = [];
  const gh = readOnlyGh((args) => { calls.push(args); return '{}'; });
  gh(['api', 'repos/o/r']);
  gh(['api', '--paginate', '--slurp', 'repos/o/r/labels']);
  gh(['api', '-X', 'GET', 'repos/o/r']);
  assert.equal(calls.length, 3);
  for (const bad of [['api', '-X', 'POST', 'repos/o/r/labels'], ['api', '--method', 'DELETE', 'repos/o/r'], ['api', 'repos/o/r/labels', '-f', 'name=x'], ['api', 'repos/o/r', '--input', '-'], ['issue', 'edit', '1'], ['label', 'create', 'x']]) {
    assert.throws(() => gh(bad), /doctor is read-only/, bad.join(' '));
  }
  assert.equal(calls.length, 3);
});

test('gatherFacts reads tools, skills, files and the GitHub state through the injected probes', () => {
  const files = { 'relevo.yml': CONFIG_TEXT, 'openspec/config.yaml': 'schema: spec-driven\n', '.gitignore': 'node_modules\nevidence/\n',
    '.github/workflows/relevo-go.yml': '      plugin_marketplaces: https://github.com/o/relevo.git\n', '.github/workflows/ci.yml': 'name: ci\n', 'CLAUDE.md': '' };
  const dirs = new Set(['.claude/skills/openspec-explore', '.agents/skills/grilling']);
  const api = {
    'repos/o/r': { default_branch: 'main' },
    'repos/o/r/labels?per_page=100': [allLabels.map((name) => ({ name }))],
    'repos/o/r/branches/dev': {}, 'repos/o/r/branches/main': {},
    'repos/o/r/rulesets': [{ id: 7 }],
    'repos/o/r/rulesets/7': { target: 'branch', enforcement: 'active', conditions: { ref_name: { include: ['~ALL'], exclude: [] } }, rules: [{ type: 'pull_request', parameters: { required_approving_review_count: 1 } }] },
    'repos/o/r/actions/permissions/workflow': { can_approve_pull_request_reviews: false },
    'repos/o/r/actions/secrets': { secrets: [{ name: 'ANTHROPIC_API_KEY' }] },
    'repos/o/r/actions/workflows': { workflows: [{ path: '.github/workflows/relevo-go.yml', state: 'active' }] },
    'repos/o/relevo': { private: true },
    'repos/o/r/contents/.github/workflows?ref=main': [{ name: 'relevo-go.yml' }, { name: 'ci.yml' }],
    'repos/o/r/contents/.github/workflows/relevo-go.yml?ref=main': { content: Buffer.from(files['.github/workflows/relevo-go.yml']).toString('base64') },
  };
  const f = gatherFacts({
    tool: (name, args) => { if (name === 'openspec') return '1.14.1\n'; if (name === 'adb') throw new Error('not found'); return name === 'git' && args[0] === 'ls-files' ? 'openspec/config.yaml\n' : 'ok'; },
    gh: (args) => { const path = args[args.length - 1]; if (!(path in api)) throw new Error(`HTTP 404 ${path}`); return JSON.stringify(api[path]); },
    exists: (p) => p in files || dirs.has(p), read: (p) => files[p], listDir: () => ['relevo-go.yml', 'ci.yml'],
    skillDirs: ['.claude/skills', '.agents/skills'], repo: 'o/r',
  });
  assert.equal(f.openspec, '1.14.1');
  assert.deepEqual(f.platformFacts[0].tools, [{ tool: 'flutter', ok: true }]);
  assert.deepEqual(f.platformFacts[0].targetTools, [{ target: 'android', tool: 'adb', ok: false }], 'adb is missing in this machine');
  assert.deepEqual(f.platformFacts[0].profile.layers, ['plugin']);
  assert.deepEqual(f.skills, { 'openspec-explore': true, grilling: true, 'domain-modeling': false });
  assert.equal(f.evidenceIgnored, true);
  assert.equal(f.hasCi, true);
  assert.equal(f.protection.base.approvals, 1);
  assert.equal(f.workflows['relevo-go.yml'].enabled, true);
  assert.equal(f.workflows['relevo-sla.yml'].present, false);
  assert.equal(f.pluginMarketplace, 'https://github.com/o/relevo.git');
  assert.equal(f.pluginRepoPrivate, true);
  assert.equal(f.openspecRootTracked, true);
});

test('gatherFacts keeps the description of each label, empty when it has none, and none at all when the labels cannot be read', () => {
  const read = (labels) => gatherFacts({
    tool: () => 'ok',
    gh: (args) => {
      if (args[args.length - 1] !== 'repos/o/r/labels?per_page=100' || labels === null) throw new Error('HTTP 404');
      return JSON.stringify([labels]);
    },
    exists: () => false, read: () => null, listDir: () => [], skillDirs: [], repo: 'o/r',
  });
  const f = read([{ name: 'relevo:ready', description: 'old text' }, { name: 'bug', description: null }]);
  assert.deepEqual(f.labels, ['relevo:ready', 'bug']);
  assert.deepEqual(f.labelDescriptions, { 'relevo:ready': 'old text', bug: '' });
  const unreadable = read(null);
  assert.equal(unreadable.labels, null);
  assert.equal(unreadable.labelDescriptions, null);
});

test('Scenario: Agent tries to push outside feature branches - doctor warns when the push-scope ruleset is missing', () => {
  const r = byId(runChecks(healthy({ pushScope: false })), 'repo.push-scope');
  assert.equal(r.status, 'warn');
  assert.match(r.fix, /relevo-push-scope/);
  assert.equal(byId(runChecks(healthy()), 'repo.push-scope').status, 'pass');
  assert.equal(byId(runChecks(healthy({ protectionUnavailable: 'Upgrade', protection: {} })), 'repo.push-scope'), undefined);
});

test('secret scanning and push protection are checked by reading them back, as a warning', () => {
  assert.equal(byId(runChecks(healthy()), 'repo.secret-scanning').status, 'pass');
  const off = byId(runChecks(healthy({ secretScanning: { scanning: false, pushProtection: false } })), 'repo.secret-scanning');
  assert.equal(off.status, 'warn');
  assert.match(off.message, /off/);
  assert.equal(byId(runChecks(healthy({ secretScanning: null })), 'repo.secret-scanning'), undefined);
});

test('Scenario: Workflows from before the package - the ones that clone the plugin repository are told to be replaced', () => {
  const bad = byId(runChecks(healthy({ pluginCheckouts: [{ file: 'relevo-queue.yml', repo: 'o/relevo', hasToken: false }, { file: 'relevo-sla.yml', repo: 'o/relevo', hasToken: true }] })), 'automation.plugin-layout');
  assert.equal(bad.status, 'fail');
  assert.match(bad.message, /relevo-queue\.yml, relevo-sla\.yml clone the plugin repository/);
  assert.match(bad.fix, /published package at a pinned version/);
  assert.equal(byId(runChecks(healthy({ pluginCheckouts: [] })), 'automation.plugin-layout'), undefined);
});

test('Scenario: Pinned version - a workflow without a pin fails, a different pin only warns, the same pin is silent', () => {
  const run = (pluginPins, pluginVersion = '0.3.0') => runChecks(healthy({ pluginPins, pluginVersion, pluginCheckouts: [] }));
  const none = byId(run({ 'relevo-go.yml': null, 'relevo-sla.yml': '0.3.0' }), 'automation.plugin-pin');
  assert.equal(none.status, 'fail');
  assert.match(none.message, /relevo-go\.yml/);
  assert.ok(!none.message.includes('relevo-sla.yml'));
  const old = byId(run({ 'relevo-go.yml': '0.2.0' }), 'automation.plugin-version');
  assert.equal(old.status, 'warn');
  assert.match(old.message, /relevo-go\.yml \(0\.2\.0\).*0\.3\.0/);
  assert.equal(byId(run({ 'relevo-go.yml': '0.3.0' }), 'automation.plugin-version'), undefined);
  assert.equal(byId(run({ 'relevo-go.yml': '0.3.0' }), 'automation.plugin-pin'), undefined);
});

test('Scenario: Incomplete installation - a plugin that lost a folder fails and says how to reinstall', () => {
  const bad = byId(runChecks(healthy({ pluginFolders: ['scripts', 'stacks'] })), 'plugin.install');
  assert.equal(bad.status, 'fail');
  assert.match(bad.message, /lacks scripts, stacks/);
  assert.match(bad.fix, /relevo install/);
  assert.equal(byId(runChecks(healthy({ pluginFolders: [], pluginVersion: '0.3.0' })), 'plugin.install').status, 'pass');
});

test('Scenario: Private plugin repository and no secret - the credential secret must exist', () => {
  const missing = byId(runChecks(healthy({ pluginRepoPrivate: true, secrets: ['ANTHROPIC_API_KEY'] })), 'automation.plugin-secret');
  assert.equal(missing.status, 'fail');
  assert.match(missing.fix, /RELEVO_PLUGIN_TOKEN/);
  assert.match(missing.fix, /read-only/);
  assert.match(missing.fix, /organization/);
});

test('Scenario: Private plugin repository and the secret exists', () => {
  const ok = byId(runChecks(healthy({ pluginRepoPrivate: true, secrets: ['ANTHROPIC_API_KEY', 'RELEVO_PLUGIN_TOKEN'] })), 'automation.plugin-secret');
  assert.equal(ok.status, 'pass');
});

test('Scenario: Public plugin repository - no plugin-secret check, with or without the secret', () => {
  assert.equal(byId(runChecks(healthy({ pluginRepoPrivate: false, secrets: ['ANTHROPIC_API_KEY'] })), 'automation.plugin-secret'), undefined);
  assert.equal(byId(runChecks(healthy({ pluginRepoPrivate: false, secrets: ['ANTHROPIC_API_KEY', 'RELEVO_PLUGIN_TOKEN'] })), 'automation.plugin-secret'), undefined);
});

test('Scenario: Visibility or secrets cannot be read - no plugin-secret check, the unreadable-secrets warning stays', () => {
  assert.equal(byId(runChecks(healthy({ pluginRepoPrivate: null, secrets: ['ANTHROPIC_API_KEY'] })), 'automation.plugin-secret'), undefined);
  const results = runChecks(healthy({ pluginRepoPrivate: true, secrets: null }));
  assert.equal(byId(results, 'automation.plugin-secret'), undefined);
  assert.equal(byId(results, 'automation.secret').status, 'warn');
});

test('a failed read of the branch rules is a warning, never a false failure', () => {
  const results = runChecks(healthy({ protectionError: 'gh: HTTP 502', protection: { base: { pullRequestRequired: false }, release: { pullRequestRequired: false } } }));
  assert.equal(byId(results, 'repo.protection').status, 'warn');
  assert.match(byId(results, 'repo.protection').message, /HTTP 502/);
  assert.deepEqual(failing(results), []);
  assert.equal(byId(results, 'repo.push-scope'), undefined);
});

test('a plugin_marketplaces URL that carries a credential is not reported as unreachable, and its repository is still found', () => {
  const files = { 'relevo.yml': CONFIG_TEXT, '.github/workflows/relevo-go.yml': '          plugin_marketplaces: https://x-access-token:${{ secrets.RELEVO_PLUGIN_TOKEN }}@github.com/o/relevo.git\n' };
  const api = {
    'repos/o/r': { default_branch: 'main' }, 'repos/o/relevo': { private: true },
    'repos/o/r/contents/.github/workflows?ref=main': [{ name: 'relevo-go.yml' }],
    'repos/o/r/contents/.github/workflows/relevo-go.yml?ref=main': { content: Buffer.from(files['.github/workflows/relevo-go.yml']).toString('base64') },
  };
  const f = gatherFacts({
    tool: () => 'ok', gh: (args) => { const path = args[args.length - 1]; if (!(path in api)) throw new Error(`HTTP 404 ${path}`); return JSON.stringify(api[path]); },
    exists: (p) => p in files, read: (p) => files[p], listDir: () => [], skillDirs: [], repo: 'o/r',
  });
  assert.equal(f.pluginMarketplaceHasToken, true);
  assert.equal(f.pluginRepoPrivate, true);
  assert.equal(byId(runChecks({ ...healthy(), ...f, config: healthy().config }), 'automation.plugin-clone'), undefined);
});

function probes({ localFiles, remote, files = {}, defaultBranch = 'main', configs = {}, calls = [] }) {
  const api = {
    'repos/o/r': { default_branch: defaultBranch },
    // relevo.yml on each branch: a text, or an Error to throw for that read.
    ...Object.fromEntries(Object.entries(configs).map(([b, t]) => [`repos/o/r/contents/relevo.yml?ref=${b}`, t instanceof Error ? t : { content: Buffer.from(t).toString('base64') }])),
    'repos/o/r/contents/.github/workflows?ref=main': remote === null ? null : Object.keys(remote).map((name) => ({ name })),
    ...Object.fromEntries(Object.entries(remote ?? {}).map(([n, t]) => [`repos/o/r/contents/.github/workflows/${n}?ref=main`, { content: Buffer.from(t).toString('base64') }])),
    'repos/o/relevo': { private: true },
  };
  const all = { 'relevo.yml': CONFIG_TEXT, ...files, ...Object.fromEntries(Object.entries(localFiles).map(([n, t]) => [`.github/workflows/${n}`, t])) };
  return {
    tool: () => 'ok',
    gh: (args) => {
      const path = args[args.length - 1];
      calls.push(path);
      if (!(path in api) || api[path] === null) throw new Error(`HTTP 404 ${path}`);
      if (api[path] instanceof Error) throw api[path];
      return JSON.stringify(api[path]);
    },
    exists: (p) => p in all, read: (p) => all[p], listDir: () => Object.keys(localFiles), skillDirs: [], repo: 'o/r',
  };
}
const BASE_CONFIG = '# the base branch\nbranches:\n  base: dev\nlimits:\n  run_max_turns: 100\n';

test('Scenario: Only a comment differs - the copies on the default and the base branch give the same settings', () => {
  const f = gatherFacts(probes({ localFiles: {}, remote: {}, configs: { dev: BASE_CONFIG, main: 'branches:\n    base: dev   # promoted\nlimits:\n    run_max_turns: 100\n' } }));
  assert.deepEqual(f.configOnBranches, { defaultBranch: 'main', base: 'dev', same: true, missingOnDefault: false });
});

test('Scenario: A limit changed only on the base branch - the copies differ', () => {
  const f = gatherFacts(probes({ localFiles: {}, remote: {}, configs: { dev: BASE_CONFIG, main: BASE_CONFIG.replace('100', '60') } }));
  assert.deepEqual(f.configOnBranches, { defaultBranch: 'main', base: 'dev', same: false, missingOnDefault: false });
});

test('Scenario: No configuration on the default branch - a missing file is reported as missing', () => {
  const f = gatherFacts(probes({ localFiles: {}, remote: {}, configs: { dev: BASE_CONFIG } }));
  assert.deepEqual(f.configOnBranches, { defaultBranch: 'main', base: 'dev', same: false, missingOnDefault: true });
});

test('Scenario: A branch cannot be read - nothing to compare', () => {
  assert.equal(gatherFacts(probes({ localFiles: {}, remote: {}, configs: { dev: BASE_CONFIG, main: new Error('HTTP 502 Bad Gateway') } })).configOnBranches, null);
  assert.equal(gatherFacts(probes({ localFiles: {}, remote: {}, configs: { main: BASE_CONFIG } })).configOnBranches, null);
});

test('Scenario: The base branch is the default branch - no comparison and no read of relevo.yml', () => {
  const calls = [];
  const f = gatherFacts(probes({ localFiles: {}, remote: {}, defaultBranch: 'dev', configs: { dev: BASE_CONFIG }, calls }));
  assert.equal(f.configOnBranches, null);
  assert.deepEqual(calls.filter((c) => c.includes('contents/relevo.yml')), []);
});

test('the comparison of relevo.yml between branches: nothing without the fact, a pass when the same, a warning with the fix otherwise', () => {
  assert.equal(byId(runChecks(healthy()), 'repo.config-default-branch'), undefined);
  const check = (over) => byId(runChecks(healthy({ configOnBranches: { defaultBranch: 'main', base: 'dev', same: false, missingOnDefault: false, ...over } })), 'repo.config-default-branch');
  assert.equal(check({ same: true }).status, 'pass');
  const differs = check({});
  assert.equal(differs.status, 'warn');
  assert.match(differs.message, /the cloud reads relevo\.yml from the default branch main, and it differs from the one on dev/);
  assert.equal(differs.fix, 'promote dev to main through a pull request, or make dev the default branch');
  const missing = check({ missingOnDefault: true });
  assert.equal(missing.status, 'warn');
  assert.match(missing.message, /main, which has none while dev has one/);
  assert.equal(missing.fix, differs.fix);
  assert.equal(exitCode(runChecks(healthy({ configOnBranches: { defaultBranch: 'main', base: 'dev', same: false, missingOnDefault: false } }))), 0);
});

const CHECKOUT = (token) => `      - uses: actions/checkout@v4\n        with:\n          repository: o/relevo\n          ref: main\n          path: .relevo-plugin\n${token ? '          token: ${{ secrets.RELEVO_PLUGIN_TOKEN }}\n' : ''}\n`;

test('Scenario: Workflow fixed only in the working copy - doctor judges what is on the default branch, not the local file (the old layout is judged by the checkout)', () => {
  const f = gatherFacts(probes({ localFiles: { 'relevo-queue.yml': CHECKOUT(true) }, remote: { 'relevo-queue.yml': CHECKOUT(false) } }));
  assert.equal(f.workflowSource, 'default branch (main)');
  assert.deepEqual(f.pluginCheckouts, [{ file: 'relevo-queue.yml', repo: 'o/relevo', hasToken: false }]);
  const bad = byId(runChecks({ ...healthy(), ...f, config }), 'automation.plugin-layout');
  assert.equal(bad.status, 'fail');
  assert.match(bad.message, /relevo-queue\.yml/);
});

test('Scenario: Workflow only in the working copy - a failure that says it must be pushed to the default branch', () => {
  const f = gatherFacts(probes({ localFiles: { 'relevo-go.yml': 'name: go\n', 'relevo-sla.yml': 'name: sla\n' }, remote: {} }));
  assert.equal(f.workflows['relevo-go.yml'].present, false);
  assert.equal(f.workflows['relevo-go.yml'].local, true);
  assert.equal(f.workflows['relevo-go.yml'].remote, false);
  const results = runChecks({ ...healthy(), ...f, config });
  const go = byId(results, 'automation.workflow.relevo-go.yml');
  assert.equal(go.status, 'fail');
  assert.match(go.message, /only in your working copy, not on the default branch/);
  assert.match(go.fix, /through a pull request if the branch is protected/);
  assert.equal(byId(results, 'automation.workflow.relevo-sla.yml').status, 'warn');
});

test('a workflow on the default branch counts even when the working copy does not have it', () => {
  const f = gatherFacts(probes({ localFiles: {}, remote: { 'relevo-go.yml': 'name: go\n', 'ci.yml': 'name: ci\n' } }));
  assert.equal(f.workflows['relevo-go.yml'].present, true);
  assert.equal(f.workflows['relevo-go.yml'].local, false);
  assert.equal(f.hasCi, true);
});

test('when the default branch cannot be read, doctor falls back to the working copy', () => {
  const p = probes({ localFiles: { 'relevo-go.yml': 'name: go\n' }, remote: null });
  const failing = { ...p, gh: (args) => { const path = args[args.length - 1]; if (path.includes('/contents/')) throw new Error('HTTP 502'); return p.gh(args); } };
  const f = gatherFacts(failing);
  assert.equal(f.workflowSource, 'working copy');
  assert.equal(f.workflows['relevo-go.yml'].present, true);
});

// ---------- skills that only the person can launch

const FM_RESERVED = '---\nname: grilling\ndescription: Grill the user\ndisable-model-invocation: true\n---\n\n# body\n';
const FM_OPEN = '---\nname: domain-modeling\ndescription: Grill the user\n---\n\n# disable-model-invocation: true in the body does not count\n';
function skillFacts(files, dirs = ['.claude/skills', '.agents/skills']) {
  return gatherFacts({
    tool: () => 'ok', gh: () => '{}', exists: (p) => p in files, read: (p) => { if (!(p in files)) throw new Error('ENOENT'); return files[p]; }, listDir: () => [],
    skillDirs: dirs, repo: null,
  });
}

test('Scenario: The old skill is not required - doctor does not report grill-with-docs', () => {
  const results = runChecks(healthy());
  assert.equal(byId(results, 'skills.grill-with-docs'), undefined);
  assert.ok(!REQUIRED_SKILLS.includes('grill-with-docs'));
});

test('Scenario: Skill reserved for the person - doctor passes the check with a notice that it is launched by hand', () => {
  const f = skillFacts({
    '.claude/skills/grilling': true, '.claude/skills/grilling/SKILL.md': FM_RESERVED,
    '.claude/skills/domain-modeling': true, '.claude/skills/domain-modeling/SKILL.md': FM_OPEN,
    '.claude/skills/openspec-explore': true, '.claude/skills/openspec-explore/SKILL.md': FM_OPEN,
  });
  assert.deepEqual(f.manualOnlySkills, ['grilling']);
  const results = runChecks({ ...healthy(), skills: f.skills, manualOnlySkills: f.manualOnlySkills });
  const r = byId(results, 'skills.grilling');
  assert.equal(r.status, 'note');
  assert.match(r.message, /reserved for you, so run \/grilling by hand/);
  assert.equal(byId(results, 'skills.domain-modeling').message, 'skill domain-modeling is installed');
  assert.deepEqual(failing(results), []);
});

test('only the frontmatter counts, an unreadable file counts as invocable, and a missing skill still fails', () => {
  const f = skillFacts({ '.agents/skills/grilling': true }); // folder with no readable SKILL.md
  assert.equal(f.skills['grilling'], true);
  assert.deepEqual(f.manualOnlySkills, []);
  const only = skillFacts({ '.claude/skills/domain-modeling': true, '.claude/skills/domain-modeling/SKILL.md': FM_OPEN });
  assert.deepEqual(only.manualOnlySkills, [], 'a line in the body is not the frontmatter');
  const results = runChecks({ ...healthy(), skills: { ...healthy().skills, 'domain-modeling': false }, manualOnlySkills: ['grilling'] });
  assert.equal(byId(results, 'skills.domain-modeling').status, 'fail');
  assert.equal(byId(results, 'skills.grilling').status, 'note');
});

test('a skill found in the second folder is read from that folder', () => {
  const f = skillFacts({ '.agents/skills/grilling': true, '.agents/skills/grilling/SKILL.md': FM_RESERVED });
  assert.deepEqual(f.manualOnlySkills, ['grilling']);
});

test('gatherFacts resolves the role skills from the base branch', () => {
  const files = {
    'relevo.yml': 'limits:\n  run_max_cost: 5\nplatforms:\n  app:\n    stack: flutter\n    targets: [android, web]\n',
    '.relevo/stacks/flutter.md': '---\nstack: flutter\nskills:\n  dev: [good, mine]\n---\nOur rule.\n',
    '.agents/skills/good/SKILL.md': '---\nname: good\n---\nbody of the skill\n',
  };
  const tree = { '.agents/skills/good': '100644 blob abc\t.agents/skills/good/SKILL.md' };
  const f = gatherFacts({
    tool: () => 'ok',
    gh: () => { throw new Error('no network'); },
    exists: (p) => p in files || p === '.agents/skills/good',
    read: (p) => files[p], listDir: () => [], skillDirs: [],
    git: (args) => {
      if (args[0] === 'rev-parse') return 'abc\n';
      if (args[0] === 'ls-tree') return tree[args[4]] ?? '';
      if (args[0] === 'show') return files['.agents/skills/good/SKILL.md'];
      throw new Error(`unexpected ${args.join(' ')}`);
    },
    repo: 'o/r',
  });
  assert.deepEqual(f.platformFacts[0].profile.layers, ['plugin', 'repository']);
  assert.deepEqual(f.platformFacts[0].targetTools.map((t) => t.target), ['android', 'web']);
  const dev = Object.fromEntries(f.roleSkills.app.dev.map((s) => [s.name, s]));
  assert.equal(dev.good.path, '.agents/skills/good/SKILL.md');
  assert.ok(dev.good.bytes > 0);
  assert.deepEqual(dev.mine, { name: 'mine', left_out: true, reason: 'not on the base branch' });
  assert.deepEqual(dev['dart-add-unit-test'], { name: 'dart-add-unit-test', left_out: true, reason: 'not on the base branch', default: true }, 'a default skill of the plugin that is not installed');
});

/** The facts of a repository whose Flutter platform lives in `app`, with `files` on disk and on the base branch. */
function platformFolderFacts(files) {
  const config = 'limits:\n  run_max_cost: 5\nplatforms:\n  app:\n    stack: flutter\n    path: app\n    targets: [web]\n';
  const all = { 'relevo.yml': config, ...files };
  const folders = Object.keys(all).filter((n) => /\/skills\/[^/]+\/SKILL\.md$/.test(n)).map((n) => n.replace(/\/SKILL\.md$/, ''));
  return gatherFacts({
    tool: () => 'ok',
    gh: () => { throw new Error('no network'); },
    exists: (p) => p in all || folders.includes(p),
    read: (p) => all[p], listDir: () => [], skillDirs: [],
    git: (args) => {
      if (args[0] === 'rev-parse') return 'abc\n';
      if (args[0] === 'ls-tree') { const f = args[4]; return folders.includes(f) ? Object.keys(all).filter((n) => n.startsWith(`${f}/`)).map((n) => `100644 blob abc\t${n}`).join('\n') : ''; }
      if (args[0] === 'show') return all[args[1].split(':')[1]];
      throw new Error(`unexpected ${args.join(' ')}`);
    },
    repo: 'o/r',
  });
}

test('Scenario: Altered skill - hashes that differ in the lock at the root or of a platform are not reported', () => {
  const lock = (name) => JSON.stringify({ version: 1, skills: { [name]: { computedHash: 'not-the-real-hash' } } });
  const f = platformFolderFacts({
    '.claude/skills/mine/SKILL.md': 'body\n',
    'skills-lock.json': lock('mine'),
    'app/.claude/skills/dart-add-unit-test/SKILL.md': 'body\n',
    'app/skills-lock.json': lock('dart-add-unit-test'),
  });
  const found = f.roleSkills.app.dev.find((s) => s.name === 'dart-add-unit-test');
  assert.equal(found.path, 'app/.claude/skills/dart-add-unit-test/SKILL.md', 'doctor resolves the skills of a platform the way go does');
  const results = runChecks(healthy({ ...f }));
  assert.deepEqual(results.filter((r) => r.id.startsWith('skills.lock.')), []);
  assert.deepEqual(results.filter((r) => /differs from the hash|hash in .*skills-lock/.test(`${r.message} ${r.fix ?? ''}`)), []);
});

const checksOf = (files, { stackNote = true } = {}) => {
  const f = platformFolderFacts(files);
  return runChecks(healthy({ platformFacts: f.platformFacts, roleSkills: f.roleSkills, recommendedSkills: stackNote ? f.recommendedSkills : null }));
};
const SKILL_FILE = 'body\n';

test('Scenario: Default skill missing - no warning and no note of its own: the note of the stack names the skill with its command', () => {
  const r = checksOf({ 'app/.claude/skills/flutter-add-widget-test/SKILL.md': SKILL_FILE });
  assert.deepEqual(r.filter((x) => x.id.startsWith('skills.default.')), [], 'the one missing skill is not reported a second time');
  assert.deepEqual(r.filter((x) => x.id.startsWith('skills.role.')), [], 'no warning for a default skill');
  const stack = byId(r, 'recommended.flutter.claude');
  assert.equal(stack.status, 'note');
  assert.match(stack.message, /\(dart-add-unit-test\)/);
  assert.match(stack.message, /cd app && npx skills add flutter\/agent-plugins --skill dart-add-unit-test --agent claude-code --copy --yes/);
  assert.equal(exitCode(r), 0, 'a missing default skill does not change the exit status');
});

test('Scenario: One note for a monorepo - the Flutter platform is in app/ and nothing is installed: one note for the stack that names both, and none for each skill', () => {
  const r = checksOf({});
  assert.deepEqual(r.filter((x) => x.id.startsWith('skills.default.')), []);
  const notes = r.filter((x) => x.status === 'note' && /flutter-add-widget-test|dart-add-unit-test/.test(x.message));
  assert.deepEqual(notes.map((x) => x.id), ['recommended.flutter.claude']);
  assert.match(notes[0].message, /flutter-add-widget-test, dart-add-unit-test/);
  assert.equal(exitCode(r), 0);
});

test('Scenario: Stack with no note of its own - one note for each missing skill with its install command, and no warning', () => {
  const r = checksOf({}, { stackNote: false });
  ['flutter-add-widget-test', 'dart-add-unit-test'].forEach((name) => {
    const n = r.filter((x) => x.id === `skills.default.app.${name}`);
    assert.equal(n.length, 1, `${name}: once, not once per role`);
    assert.equal(n[0].status, 'note');
    assert.match(n[0].message, new RegExp(`cd app && npx skills add flutter/agent-plugins --skill ${name} --agent claude-code --copy --yes`));
  });
  assert.deepEqual(r.filter((x) => x.id.startsWith('skills.role.')), []);
  assert.equal(exitCode(r), 0);
});

test('a skill that is present in the working tree but not on the base branch is still reported once, because the note of the stack does not name it', () => {
  const f = platformFolderFacts({ 'app/.claude/skills/flutter-add-widget-test/SKILL.md': SKILL_FILE, 'app/.claude/skills/dart-add-unit-test/SKILL.md': SKILL_FILE });
  const r = runChecks(healthy({ platformFacts: f.platformFacts, roleSkills: { app: { dev: [{ name: 'dart-add-unit-test', left_out: true, reason: 'not on the base branch', default: true }], qa: [] } }, recommendedSkills: f.recommendedSkills }));
  assert.equal(byId(r, 'recommended.flutter.claude').status, 'pass');
  assert.equal(byId(r, 'skills.default.app.dart-add-unit-test').status, 'note');
});

test('Scenario: Skill the repository listed is missing - a warning, as before', () => {
  const r = checksOf({ '.relevo/stacks/flutter.md': '---\nstack: flutter\nskills:\n  dev: [mine]\n---\n' });
  const w = r.find((x) => x.id === 'skills.role.app.dev.mine');
  assert.equal(w.status, 'warn');
  assert.match(w.message, /not on the base branch/);
});

test('Scenario: Default skill switched off - no note and no warning, and doctor says it was switched off', () => {
  const r = checksOf({
    '.relevo/stacks/flutter.md': '---\nstack: flutter\nskills:\n  disable: [dart-add-unit-test]\n---\n',
    'app/.claude/skills/flutter-add-widget-test/SKILL.md': SKILL_FILE,
  });
  assert.equal(r.find((x) => x.id === 'skills.default.app.dart-add-unit-test'), undefined);
  assert.equal(r.find((x) => x.id === 'skills.default.app.flutter-add-widget-test'), undefined, 'installed: nothing to say');
  assert.equal(r.find((x) => x.id === 'skills.disabled.app.dart-add-unit-test').status, 'pass');
  assert.match(r.find((x) => x.id === 'skills.disabled.app.dart-add-unit-test').message, /switched off by \.relevo\/stacks\/flutter\.md/);
});

test('an entry of skills.disable that the profile cannot honour is reported: a note when it matches nothing, a warning when it is required', () => {
  const r = checksOf({ '.relevo/stacks/flutter.md': '---\nstack: flutter\nskills:\n  disable: [nothing]\n---\n' });
  assert.equal(r.find((x) => x.id === 'skills.disable.app.nothing').status, 'note');
});

test('Scenario: Absent - a skill used only when installed gives no note and no warning', () => {
  const r = checksOf({ '.relevo/stacks/flutter.md': '---\nstack: flutter\nskills_when_installed:\n  dev: [laravel-best-practices]\n---\n' });
  assert.deepEqual(r.filter((x) => /laravel-best-practices/.test(x.id) || /laravel-best-practices/.test(x.message ?? '')), []);
});

test('Scenario: Present with scripts - a skill used only when installed is warned about as any skill left out for that reason', () => {
  const r = checksOf({
    '.relevo/stacks/flutter.md': '---\nstack: flutter\nskills_when_installed:\n  dev: [x]\n---\n',
    'app/.claude/skills/x/SKILL.md': SKILL_FILE,
    'app/.claude/skills/x/scripts/run.sh': 'x',
  });
  const w = r.find((x) => x.id === 'skills.role.app.dev.x');
  assert.equal(w?.status, 'warn');
  assert.match(w.message, /has scripts and is not allowed/);
});

test('the install command names each skill, runs from the platform folder, and copies real files', () => {
  assert.equal(recommendedInstallCommand({ stack: 'flutter', skills: ['a', 'b'], path: 'app' }), 'cd app && npx skills add flutter/agent-plugins --skill a --skill b --agent claude-code --copy --yes');
  assert.equal(recommendedInstallCommand({ stack: 'flutter', skills: ['a'], path: '.' }), 'npx skills add flutter/agent-plugins --skill a --agent claude-code --copy --yes');
  assert.match(recommendedInstallCommand({ stack: 'flutter', skills: ['a'], agent: 'universal' }), /--agent universal --copy --yes$/);
});

test('gatherFacts reports an invalid target of the profile and skips the skills when the base branch is unknown', () => {
  const files = { 'relevo.yml': 'limits:\n  run_max_cost: 5\nplatforms:\n  app:\n    stack: flutter\n    targets: [tv]\n' };
  const f = gatherFacts({ tool: () => 'ok', gh: () => { throw new Error('x'); }, exists: (p) => p in files, read: (p) => files[p], listDir: () => [], skillDirs: [], repo: null });
  assert.equal(f.config, null);
  assert.match(f.configErrors.join(' '), /unknown target "tv"/);
  assert.deepEqual(f.platformFacts, []);
  assert.equal(f.roleSkills, null);
});

// ---------- linked repositories

const link = (repo, over = {}) => ({ repo, reachable: true, private: false, ...over });

test('Scenario: Private linked repository without the secret - doctor fails and says what token to create', () => {
  const results = runChecks(healthy({ links: [link('acme/api', { private: true })], secrets: ['ANTHROPIC_API_KEY'] }));
  const r = byId(results, 'links.secret');
  assert.equal(r.status, 'fail');
  assert.match(r.message, /acme\/api is private and there is no RELEVO_LINKS_TOKEN/);
  assert.match(r.fix, /read access to issues, pull requests and contents.*RELEVO_LINKS_TOKEN/);
  assert.equal(byId(results, 'links.acme/api').status, 'pass');
});

test('Scenario: Public linked repositories - doctor warns that no secret is needed yet', () => {
  const r = byId(runChecks(healthy({ links: [link('acme/api'), link('acme/design')], secrets: ['ANTHROPIC_API_KEY'] })), 'links.secret');
  assert.equal(r.status, 'warn');
  assert.match(r.message, /every linked repository is public/);
});

test('the secret present passes, whether the linked repositories are private or not', () => {
  assert.equal(byId(runChecks(healthy({ links: [link('acme/api', { private: true })], secrets: ['RELEVO_LINKS_TOKEN'] })), 'links.secret').status, 'pass');
  assert.equal(byId(runChecks(healthy({ links: [link('acme/api')], secrets: ['RELEVO_LINKS_TOKEN'] })), 'links.secret').status, 'pass');
});

test('Scenario: No links - doctor does not mention the secret or any link', () => {
  const results = runChecks(healthy({ links: [] }));
  assert.equal(results.some((r) => r.id.startsWith('links.')), false);
  assert.equal(results.some((r) => /RELEVO_LINKS_TOKEN/.test(r.message)), false);
});

test('an unreachable link fails with the name to check; an unreadable secrets list is a warning', () => {
  const results = runChecks(healthy({ links: [link('acme/typo', { reachable: false, private: null })], secrets: ['RELEVO_LINKS_TOKEN'] }));
  assert.equal(byId(results, 'links.acme/typo').status, 'fail');
  assert.match(byId(results, 'links.acme/typo').fix, /check the name in links/);
  assert.equal(byId(runChecks(healthy({ links: [link('acme/api')], secrets: null })), 'links.secret').status, 'warn');
});

test('gatherFacts reads each linked repository once: reachable or not, private or public', () => {
  const files = { 'relevo.yml': 'limits:\n  run_max_cost: 5\nlinks: [acme/api, acme/design, acme/typo]\n' };
  const api = {
    'repos/o/r': { default_branch: 'main' },
    'repos/o/r/actions/secrets': { secrets: [{ name: 'RELEVO_LINKS_TOKEN' }] },
    'repos/acme/api': { private: true },
    'repos/acme/design': { private: false },
  };
  const asked = [];
  const f = gatherFacts({
    tool: () => 'ok',
    gh: (args) => { const path = args[args.length - 1]; asked.push(path); if (!(path in api)) throw new Error('HTTP 404'); return JSON.stringify(api[path]); },
    exists: (p) => p in files, read: (p) => files[p], listDir: () => [], skillDirs: [], repo: 'o/r',
  });
  assert.deepEqual(f.links, [{ repo: 'acme/api', reachable: true, private: true }, { repo: 'acme/design', reachable: true, private: false }, { repo: 'acme/typo', reachable: false, private: null }]);
  assert.equal(asked.filter((p) => p === 'repos/acme/api').length, 1);
});

// ---------- where go builds

test('Scenario: Subscription with several agents - doctor warns that the quota is shared and suggests 1', () => {
  const many = { ...config, limits: { ...config.limits, concurrent_agents: 3 } };
  const results = runChecks(healthy({ secrets: ['CLAUDE_CODE_OAUTH_TOKEN'], config: many }));
  assert.match(byId(results, 'execution.credential').message, /subscription token: run_max_cost is only a notional ceiling/);
  assert.equal(byId(results, 'execution.concurrency').status, 'warn');
  assert.match(byId(results, 'execution.concurrency').fix, /set limits\.concurrent_agents to 1/);
  assert.match(byId(results, 'execution.policy').message, /read the current Anthropic terms on automated use of a subscription token/);
  const one = { ...config, limits: { ...config.limits, concurrent_agents: 1 } };
  assert.equal(byId(runChecks(healthy({ secrets: ['CLAUDE_CODE_OAUTH_TOKEN'], config: one })), 'execution.concurrency'), undefined);
});

test('Scenario: None with an API key - doctor warns that a run has no ceiling on spending', () => {
  const off = { ...config, limits: { ...config.limits, run_max_cost: null } };
  const results = runChecks(healthy({ secrets: ['ANTHROPIC_API_KEY'], config: off }));
  const r = byId(results, 'execution.credential');
  assert.equal(r.status, 'warn');
  assert.match(r.message, /limits\.run_max_cost is none: a run has no ceiling on spending/);
  const turnsOnly = { ...config, limits: { ...config.limits, run_max_turns: null } };
  assert.equal(byId(runChecks(healthy({ secrets: ['ANTHROPIC_API_KEY'], config: turnsOnly })), 'execution.credential').status, 'pass');
});

test('Scenario: None with a subscription token - doctor does not warn about spending', () => {
  const off = { ...config, limits: { ...config.limits, run_max_cost: null, concurrent_agents: 1 } };
  const results = runChecks(healthy({ secrets: ['CLAUDE_CODE_OAUTH_TOKEN'], config: off }));
  assert.notEqual(byId(results, 'execution.credential').status, 'warn');
  assert.doesNotMatch(JSON.stringify(results), /no ceiling on spending/);
});

test('API key - run_max_cost is a real ceiling, and neither the policy reminder nor the quota warning appears', () => {
  const results = runChecks(healthy({ secrets: ['ANTHROPIC_API_KEY'] }));
  assert.match(byId(results, 'execution.credential').message, /API key: run_max_cost is a real ceiling/);
  assert.equal(byId(results, 'execution.policy'), undefined);
  assert.equal(byId(results, 'execution.concurrency'), undefined);
});

test('Both credentials - a warning that says which one the workflow uses when its text is known', () => {
  const workflows = Object.fromEntries(WORKFLOW_FILES.map((f) => [f, { present: true, enabled: true }]));
  workflows['relevo-go.yml'].text = 'with:\n  claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}\n  # anthropic_api_key: x\n';
  const r = byId(runChecks(healthy({ secrets: ['ANTHROPIC_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN'], workflows })), 'execution.credential');
  assert.equal(r.status, 'warn');
  assert.match(r.message, /both ANTHROPIC_API_KEY and CLAUDE_CODE_OAUTH_TOKEN exist; the workflow uses the subscription token/);
  assert.equal(byId(runChecks(healthy({ secrets: ['ANTHROPIC_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN'] })), 'execution.credential').status, 'warn');
});

const withLine = (line) => {
  const workflows = Object.fromEntries(WORKFLOW_FILES.map((f) => [f, { present: true, enabled: true }]));
  workflows['relevo-go.yml'].text = `with:\n  ${line}\n`;
  return workflows;
};
const API_LINE = 'anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}';
const TOKEN_LINE = 'claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}';

test('Scenario: Subscription secret, API key line - doctor warns and says which line to put', () => {
  const results = runChecks(healthy({ secrets: ['CLAUDE_CODE_OAUTH_TOKEN'], workflows: withLine(API_LINE) }));
  const r = byId(results, 'execution.credential-line');
  assert.equal(r.status, 'warn');
  assert.match(r.message, /only CLAUDE_CODE_OAUTH_TOKEN exists, but the workflow passes anthropic_api_key/);
  assert.ok(r.fix.includes(`replace the line \`${API_LINE}\` with \`${TOKEN_LINE}\``));
  assert.match(byId(results, 'automation.secret').message, /workflow does not use it: see execution\.credential-line/);
});

test('Scenario: API key secret, subscription line - doctor warns the other way', () => {
  const r = byId(runChecks(healthy({ secrets: ['ANTHROPIC_API_KEY'], workflows: withLine(TOKEN_LINE) })), 'execution.credential-line');
  assert.equal(r.status, 'warn');
  assert.ok(r.fix.includes(`replace the line \`${TOKEN_LINE}\` with \`${API_LINE}\``));
});

test('Scenario: Secret and line agree, both secrets, no secret, or no active line - no mismatch warning', () => {
  const none = (secrets, workflows) => byId(runChecks(healthy(workflows ? { secrets, workflows } : { secrets })), 'execution.credential-line');
  assert.equal(none(['CLAUDE_CODE_OAUTH_TOKEN'], withLine(TOKEN_LINE)), undefined);
  assert.equal(none(['ANTHROPIC_API_KEY'], withLine(API_LINE)), undefined);
  assert.equal(none(['ANTHROPIC_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN'], withLine(TOKEN_LINE)), undefined);
  assert.equal(none([], withLine(API_LINE)), undefined);
  assert.equal(none(['CLAUDE_CODE_OAUTH_TOKEN'], withLine('# anthropic_api_key: x')), undefined, 'an edited workflow with no active line is not judged');
  assert.equal(none(['CLAUDE_CODE_OAUTH_TOKEN'], undefined), undefined, 'the text of the workflow is unknown');
});

test('Scenario: No credential - the go workflow is installed, so doctor warns that a go label only leaves a comment', () => {
  const results = runChecks(healthy({ secrets: [] }));
  const secret = byId(results, 'automation.secret');
  assert.equal(secret.status, 'warn');
  assert.match(secret.message, /the cloud cannot build: a go label only leaves a comment that says to run \/relevo:go/);
  assert.match(byId(results, 'execution.credential').message, /no model credential: the cloud cannot build/);
  const noWorkflow = healthy({ secrets: [], workflows: Object.fromEntries(WORKFLOW_FILES.map((f) => [f, { present: false, enabled: null }])) });
  assert.match(byId(runChecks(noWorkflow), 'execution.credential').message, /no go workflow: go builds on machines only/);
});

test('Scenario: Cloud paused - the variable off is reported, and the other states are described', () => {
  assert.match(byId(runChecks(healthy({ cloudVariable: 'off' })), 'execution.cloud').message, /the cloud is paused \(RELEVO_CLOUD_GO is off\): builds run locally with \/relevo:go <n>, and a go label waits on the issue until the cloud resumes/);
  assert.match(byId(runChecks(healthy({ cloudVariable: ' OFF ' })), 'execution.cloud').message, /paused/);
  assert.match(byId(runChecks(healthy({ cloudVariable: null })), 'execution.cloud').message, /a go label on a ready issue starts a cloud build \(set the repository variable RELEVO_CLOUD_GO to off to pause it\)/);
  const noWorkflow = healthy({ workflows: Object.fromEntries(WORKFLOW_FILES.map((f) => [f, { present: false, enabled: null }])) });
  assert.match(byId(runChecks(noWorkflow), 'execution.cloud').message, /the go workflow is not installed: the go label has no effect, and approved issues are built with \/relevo:go <n>/);
});

test('a healthy repository with an API key and no variable has no new warning, and an unreadable secrets list adds nothing', () => {
  assert.deepEqual(runChecks(healthy()).filter((r) => r.status === 'warn'), []);
  assert.equal(runChecks(healthy({ secrets: null })).some((r) => r.id.startsWith('execution.')), false);
});

test('gatherFacts reads the variable that pauses the cloud, and keeps the text of the workflows for the credential line', () => {
  const files = { 'relevo.yml': 'limits:\n  run_max_cost: 5\n', '.github/workflows/relevo-go.yml': 'x: 1\n  anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}\n' };
  const api = {
    'repos/o/r': { default_branch: 'main' },
    'repos/o/r/actions/variables/RELEVO_CLOUD_GO': { name: 'RELEVO_CLOUD_GO', value: 'off' },
    'repos/o/r/contents/.github/workflows?ref=main': [{ name: 'relevo-go.yml' }],
    'repos/o/r/contents/.github/workflows/relevo-go.yml?ref=main': { content: Buffer.from(files['.github/workflows/relevo-go.yml']).toString('base64') },
  };
  const f = gatherFacts({
    tool: () => 'ok',
    gh: (args) => { const path = args[args.length - 1]; if (!(path in api)) throw new Error('HTTP 404'); return JSON.stringify(api[path]); },
    exists: (p) => p in files, read: (p) => files[p], listDir: () => ['relevo-go.yml'], skillDirs: [], repo: 'o/r',
  });
  assert.equal(f.cloudVariable, 'off');
  assert.match(f.workflows['relevo-go.yml'].text, /anthropic_api_key/);
});

// ---------- review autopilot

function autopilotFacts({ mode, platforms, files = {}, playwright = true }) {
  const text = `limits:\n  run_max_cost: 5\nreview:\n  autopilot: ${mode}\nplatforms:\n${platforms}`;
  const all = { 'relevo.yml': text, ...files };
  return gatherFacts({
    tool: (name, args) => {
      if (name === 'node' && args[0] === '-e' && /playwright/.test(args[1]) && !playwright) throw new Error('Cannot find module');
      return 'ok';
    },
    gh: () => { throw new Error('no network'); },
    exists: (p) => p in all, read: (p) => all[p], listDir: () => [], skillDirs: [], repo: null,
  });
}
const AP_FLUTTER = '  app:\n    stack: flutter\n    targets: [android]\n';
const AP_VUE = '  site:\n    stack: vue\n    path: apps/site\n    targets: [web]\n';
const autopilotChecks = (f) => runChecks({ ...healthy(), ...f, config: f.config }).filter((r) => r.id.startsWith('autopilot.'));

test('Scenario: Flutter without the driver entry point - doctor warns and says to add it with enableFlutterDriverExtension()', () => {
  const f = autopilotFacts({ mode: 'precheck', platforms: AP_FLUTTER, files: { 'pubspec.yaml': 'dev_dependencies:\n  flutter_driver:\n    sdk: flutter\n' } });
  const results = autopilotChecks(f);
  const entry = results.find((r) => r.id === 'autopilot.app.entrypoint');
  assert.equal(entry.status, 'warn');
  assert.match(entry.fix, /enableFlutterDriverExtension\(\)/);
  assert.equal(results.find((r) => r.id === 'autopilot.app.dependency').status, 'pass');
});

test('a Flutter platform with the entry point and the dependency passes both, and a missing dependency warns', () => {
  const ok = autopilotChecks(autopilotFacts({ mode: 'verify', platforms: AP_FLUTTER, files: { 'lib/main_driver.dart': '', 'pubspec.yaml': 'dev_dependencies:\n  flutter_driver:\n    sdk: flutter\n' } }));
  assert.deepEqual(ok.map((r) => r.status), ['pass', 'pass']);
  const missing = autopilotChecks(autopilotFacts({ mode: 'verify', platforms: AP_FLUTTER, files: { 'lib/main_driver.dart': '', 'pubspec.yaml': 'dependencies:\n  flutter:\n    sdk: flutter\n' } }));
  const dep = missing.find((r) => r.id === 'autopilot.app.dependency');
  assert.equal(dep.status, 'warn');
  assert.match(dep.fix, /flutter_driver/);
});

test('the entry point is looked for inside the folder of the platform', () => {
  const platforms = '  app:\n    stack: flutter\n    path: apps/mobile\n    targets: [android]\n';
  const f = autopilotFacts({ mode: 'precheck', platforms, files: { 'apps/mobile/lib/main_driver.dart': '', 'apps/mobile/pubspec.yaml': 'dev_dependencies:\n  flutter_driver:\n    sdk: flutter\n' } });
  assert.deepEqual(autopilotChecks(f).map((r) => r.status), ['pass', 'pass']);
});

test('Scenario: Vue without Playwright - doctor warns, names /relevo:init and gives the install command of the platform folder', () => {
  const results = autopilotChecks(autopilotFacts({ mode: 'verify', platforms: AP_VUE, playwright: false }));
  assert.equal(results.length, 1);
  assert.equal(results[0].status, 'warn');
  assert.match(results[0].fix, /run \/relevo:init/);
  assert.match(results[0].fix, /`cd apps\/site && npm install -D playwright && npx playwright install chromium`/);
  assert.equal(autopilotChecks(autopilotFacts({ mode: 'verify', platforms: AP_VUE, playwright: true }))[0].status, 'pass');
});

test('a stack without a driven review says so instead of staying silent', () => {
  const go = '---\nstack: go\ncommands:\n  analyze: go vet ./...\n  test: go test ./...\n  format: gofmt -w .\ntools: [go]\n---\n';
  const r = autopilotChecks(autopilotFacts({ mode: 'precheck', platforms: '  svc:\n    stack: go\n    path: svc\n', files: { '.relevo/stacks/go.md': go } }));
  assert.equal(r[0].status, 'warn');
  assert.match(r[0].message, /driven review of the stack go .* is not available/);
});

test('Supabase has an api adapter: with an autopilot doctor says the agent runs the pgTAP file, and does not warn', () => {
  const r = autopilotChecks(autopilotFacts({ mode: 'verify', platforms: '  db:\n    stack: supabase\n    path: supabase\n' }));
  assert.equal(r[0].status, 'pass');
  assert.match(r[0].message, /running the test that covers it/);
});

test('Laravel has an api adapter: with an autopilot doctor says the agent runs the tests, and does not warn', () => {
  const r = autopilotChecks(autopilotFacts({ mode: 'precheck', platforms: '  api:\n    stack: laravel\n    path: apps/api\n' }));
  assert.equal(r[0].status, 'pass');
  assert.match(r[0].message, /running the test that covers it/);
});

test('Scenario: Autopilot off - doctor adds no autopilot check', () => {
  const f = autopilotFacts({ mode: 'off', platforms: `${AP_FLUTTER}${AP_VUE}` });
  assert.equal(f.autopilot, null);
  assert.deepEqual(autopilotChecks(f), []);
});

// ---------- Vue and Laravel profiles

function stackFacts(platforms, missing = []) {
  const text = `limits:\n  run_max_cost: 5\nplatforms:\n${platforms}`;
  return gatherFacts({
    tool: (name) => {
      if (missing.includes(name)) throw new Error(`${name}: not found`);
      return 'ok';
    },
    gh: () => { throw new Error('no network'); },
    exists: (p) => p === 'relevo.yml', read: (p) => text, listDir: () => [], skillDirs: [], repo: null,
  });
}
const stackChecks = (f) => runChecks({ ...healthy(), ...f, config: f.config });
const TW = '  web:\n    stack: vue\n    path: apps/web\n    targets: [web]\n';
const TA = '  api:\n    stack: laravel\n    path: apps/api\n';

test('Scenario: Vue and Laravel - the shipped profiles resolve, their tools are probed and all pass when present', () => {
  const f = stackFacts(`${TW}${TA}`);
  assert.deepEqual(f.platformFacts.map((e) => [e.name, e.profile !== null]), [['web', true], ['api', true]]);
  assert.deepEqual(f.platformFacts[0].tools.map((t) => t.tool), ['node', 'npm']);
  assert.deepEqual(f.platformFacts[1].tools.map((t) => t.tool), ['php', 'composer']);
  const results = stackChecks(f);
  assert.equal(byId(results, 'platform.web.profile').status, 'pass');
  assert.match(byId(results, 'platform.api.profile').message, /default of the plugin/);
  ['tools.node', 'tools.npm', 'tools.php', 'tools.composer'].forEach((id) => assert.equal(byId(results, id).status, 'pass', id));
  assert.equal(byId(results, 'tools.target.web.web').status, 'pass', 'the web target needs no extra tool');
});

test('a missing npm or composer fails naming the platform and the install hint', () => {
  const npm = byId(stackChecks(stackFacts(TW, ['npm'])), 'tools.npm');
  assert.equal(npm.status, 'fail');
  assert.match(npm.message, /npm is not installed \(platform web, stack vue\)/);
  assert.match(npm.fix, /Node\.js, which includes npm/);
  const composer = byId(stackChecks(stackFacts(TA, ['composer'])), 'tools.composer');
  assert.equal(composer.status, 'fail');
  assert.match(composer.fix, /getcomposer\.org/);
  assert.equal(byId(stackChecks(stackFacts(TA, ['composer'])), 'tools.php').status, 'pass');
});

test('a Laravel platform with a target is refused by validation, so doctor never probes one', () => {
  const f = stackFacts('  api:\n    stack: laravel\n    path: apps/api\n    targets: [web]\n');
  assert.equal(f.config, null);
});

const TS = '  backend:\n    stack: supabase\n    path: supabase\n';

test('Scenario: Supabase platform - tools supabase and docker are probed and pass when present and engine running', () => {
  const f = stackFacts(TS);
  assert.equal(f.platformFacts[0].profile !== null, true);
  assert.deepEqual(f.platformFacts[0].tools.map((t) => t.tool), ['supabase', 'docker']);
  const results = stackChecks(f);
  assert.equal(byId(results, 'tools.supabase').status, 'pass');
  assert.equal(byId(results, 'tools.docker').status, 'pass');
});

test('Supabase CLI missing fails naming the platform and the install hint', () => {
  const results = stackChecks(stackFacts(TS, ['supabase']));
  const sb = byId(results, 'tools.supabase');
  assert.equal(sb.status, 'fail');
  assert.match(sb.message, /supabase is not installed \(platform backend, stack supabase\)/);
  assert.match(sb.fix, /brew install supabase/);
});

test('Docker CLI missing fails naming the platform and the install hint', () => {
  const results = stackChecks(stackFacts(TS, ['docker']));
  const dk = byId(results, 'tools.docker');
  assert.equal(dk.status, 'fail');
  assert.match(dk.message, /docker is not installed \(platform backend, stack supabase\)/);
  assert.match(dk.fix, /install Docker/);
});

test('Docker CLI present but engine stopped warns and instructs to start Docker Desktop or OrbStack', () => {
  const text = `limits:\n  run_max_cost: 5\nplatforms:\n${TS}`;
  const f = gatherFacts({
    tool: (name, args) => {
      if (name === 'docker' && args && args[0] === 'info') throw new Error('Cannot connect to daemon');
      return 'ok';
    },
    gh: () => { throw new Error('no network'); },
    exists: (p) => p === 'relevo.yml', read: () => text, listDir: () => [], skillDirs: [], repo: null,
  });
  const results = stackChecks(f);
  const dk = byId(results, 'tools.docker');
  assert.equal(dk.status, 'warn');
  assert.match(dk.message, /docker is installed but the engine is stopped/);
  assert.match(dk.fix, /start Docker Desktop or OrbStack/);
});

test('Supabase required skills are reported by doctor when missing or present', () => {
  const text = `limits:\n  run_max_cost: 5\nplatforms:\n${TS}`;
  const fMissing = gatherFacts({
    tool: () => 'ok',
    gh: () => { throw new Error('no network'); },
    exists: (p) => p === 'relevo.yml', read: () => text, listDir: () => [], skillDirs: ['.agents/skills'], repo: null,
  });
  const resMissing = stackChecks(fMissing);
  const skillWarn = byId(resMissing, 'skills.supabase');
  assert.equal(skillWarn.status, 'warn');
  assert.match(skillWarn.message, /platform backend requires the skill supabase/);
  assert.match(skillWarn.fix, /npx skills add supabase\/agent-skills/);

  const fPresent = gatherFacts({
    tool: () => 'ok',
    gh: () => { throw new Error('no network'); },
    exists: (p) => p === 'relevo.yml' || p === '.agents/skills/supabase' || p === '.agents/skills/supabase-postgres-best-practices',
    read: () => text, listDir: () => [], skillDirs: ['.agents/skills'], repo: null,
  });
  const resPresent = stackChecks(fPresent);
  assert.equal(byId(resPresent, 'skills.supabase').status, 'pass');
  assert.equal(byId(resPresent, 'skills.supabase-postgres-best-practices').status, 'pass');
});

test('the version a workflow pins is read from RELEVO_VERSION, and null when there is none', () => {
  const f = gatherFacts(probes({ localFiles: {}, remote: { 'relevo-queue.yml': "env:\n  RELEVO_VERSION: '0.2.0'\n", 'relevo-sla.yml': 'name: sla\n' } }));
  assert.equal(f.pluginPins['relevo-queue.yml'], '0.2.0');
  assert.equal(f.pluginPins['relevo-sla.yml'], null);
});

const GO_TEMPLATE = readFileSync(new URL('../templates/workflows/relevo-go.yml', import.meta.url), 'utf8');
const withGo = (text, platformFacts = [flutterPlatform()]) => healthy({ platformFacts, workflows: { ...healthy().workflows, 'relevo-go.yml': { present: true, enabled: true, text } } });
const toolchain = (over, name = 'app') => byId(runChecks(over), `automation.toolchain.${name}`);

test('Scenario: A Flutter project whose workflow installs nothing - a failure that names the platform and the step', () => {
  const commented = GO_TEMPLATE.replace(/^( {6})- if: needs\.decide\.outputs\.stack == 'flutter'\n {8}uses: subosito\/flutter-action@v2\n {8}with:\n {10}channel: stable\n {10}cache: true\n/m, (m) => m.split('\n').map((l) => (l ? `${l.slice(0, 6)}# ${l.slice(6)}` : l)).join('\n'));
  assert.notEqual(commented, GO_TEMPLATE, 'the fixture comments the Flutter step out');
  const bad = toolchain(withGo(commented));
  assert.equal(bad.status, 'fail');
  assert.match(bad.message, /platform app \(flutter\).*every cloud build would fail QA/);
  assert.match(bad.fix, /enable the Flutter step of the build job in relevo-go\.yml/);
});

test('Scenario: A toolchain that is only a comment - it counts as missing; the current template passes', () => {
  assert.equal(toolchain(withGo('jobs:\n  build:\n    steps:\n      # - uses: subosito/flutter-action@v2\n')).status, 'fail');
  assert.equal(toolchain(withGo(GO_TEMPLATE)).status, 'pass');
  assert.equal(toolchain(withGo('steps:\n  - uses: subosito/flutter-action@v2\n')).status, 'pass', 'a project that installs it its own way, unguarded, passes');
});

// --- the install step (spec: init-doctor, "`doctor` warns when the dependencies are never installed")
const readPlugin = (path) => { try { return readFileSync(path, 'utf8'); } catch { return null; } };
const vuePlatform = (name = 'web') => ({ ...flutterPlatform({ name }), stack: 'vue', profile: resolveProfile({ platform: { stack: 'vue' }, pluginRoot: PLUGIN_ROOT, read: readPlugin }).profile });
const installWarning = (over, name = 'app') => runChecks(over).find((r) => r.id === `automation.install.${name}`);

test('Scenario: A workflow without an install step - a Vue platform gets a warning that names the platform and the step', () => {
  assert.deepEqual(vuePlatform().profile.installed, ['node_modules']);
  const warning = installWarning(withGo(GO_TEMPLATE, [vuePlatform()]), 'web');
  assert.equal(warning.status, 'warn');
  assert.match(warning.message, /no active step that installs the dependencies of platform web \(vue\).*node_modules.*every cloud build would stop there/);
  assert.match(warning.fix, /guarded by needs\.decide\.outputs\.stack == 'vue'.*npm ci --ignore-scripts/);
});

test('Scenario: A workflow with the step - doctor says nothing about it, and a commented example does not count', () => {
  const active = GO_TEMPLATE.replace('      # Install dependencies without package scripts', "      - if: needs.decide.outputs.stack == 'vue'\n        run: npm ci --ignore-scripts\n      # Install dependencies without package scripts");
  assert.equal(installWarning(withGo(active, [vuePlatform()]), 'web'), undefined);
  assert.equal(installWarning(withGo(GO_TEMPLATE, [vuePlatform()]), 'web').status, 'warn', 'the commented example in the template installs nothing');
});

test('the template leaves the install step to the project, shows how for each stack, and doctor warns until it is enabled', () => {
  assert.equal(installWarning(withGo(GO_TEMPLATE)).status, 'warn', 'a Flutter platform is warned about until the step is active');
  assert.match(GO_TEMPLATE, /#\s+run: flutter pub get/);
  assert.match(GO_TEMPLATE, /#\s+run: composer install --no-scripts/);
  const active = GO_TEMPLATE.replace(/^ {6}# {3}(- if: needs\.decide\.outputs\.stack == 'flutter')\n {6}# {5}(working-directory[^\n]*)\n {6}# {5}(run: flutter pub get)/m, '      $1\n        $2\n        $3');
  assert.notEqual(active, GO_TEMPLATE, 'the fixture activates the Flutter example');
  assert.equal(installWarning(withGo(active)), undefined);
});

test('Scenario: A stack that lists no paths - doctor makes no check', () => {
  const noPaths = { ...vuePlatform(), profile: { ...vuePlatform().profile, installed: [] } };
  assert.equal(installWarning(withGo(GO_TEMPLATE, [noPaths]), 'web'), undefined);
});

test('a global install is not an install of the dependencies of the platform', () => {
  assert.equal(installWarning(withGo('steps:\n  - run: npm install --global @fission-ai/openspec\n', [vuePlatform()]), 'web').status, 'warn');
  assert.equal(installWarning(withGo('steps:\n  - run: npm ci --ignore-scripts\n', [vuePlatform()]), 'web'), undefined);
});

test('a project that builds on machines only, or has no workflow text, gets no install warning', () => {
  const none = healthy({ platformFacts: [vuePlatform()], workflows: { ...healthy().workflows, 'relevo-go.yml': { present: false, enabled: null } } });
  assert.equal(installWarning(none, 'web'), undefined);
  assert.equal(installWarning(healthy({ platformFacts: [vuePlatform()] }), 'web'), undefined);
});

test('Scenario: A project that builds on machines only - nothing is said about the toolchain', () => {
  const none = healthy({ workflows: { ...healthy().workflows, 'relevo-go.yml': { present: false, enabled: null } } });
  assert.deepEqual(runChecks(none).filter((r) => r.id.startsWith('automation.toolchain')), []);
  assert.deepEqual(runChecks(healthy()).filter((r) => r.id.startsWith('automation.toolchain')), [], 'no text, no judgement');
});

test('Scenario: A Supabase platform whose workflow installs nothing - a failure that names the platform and the step; the template passes', () => {
  const backend = { name: 'backend', stack: 'supabase', path: 'backend', targets: [], profile: null, errors: [], tools: [], targetTools: [] };
  const facts = [backend];
  assert.equal(toolchain(withGo(GO_TEMPLATE, facts), 'backend').status, 'pass');
  const missing = toolchain(withGo('name: go\n', facts), 'backend');
  assert.equal(missing.status, 'fail');
  assert.match(missing.message, /platform backend \(supabase\).*every cloud build would fail QA/);
  assert.match(missing.fix, /enable the Supabase step of the build job in relevo-go\.yml/);
  assert.equal(toolchain(withGo('steps:\n  # - uses: supabase/setup-cli@v1\n', facts), 'backend').status, 'fail', 'a commented step counts as missing');
});

test('the Laravel step is judged, Vue and unknown stacks are not', () => {
  const laravel = { name: 'api', stack: 'laravel', path: 'api', targets: [], profile: null, errors: [], tools: [], targetTools: [] };
  const vue = { ...laravel, name: 'web', stack: 'vue', path: 'web' };
  const custom = { ...laravel, name: 'x', stack: 'cobol' };
  const facts = [laravel, vue, custom];
  assert.equal(toolchain(withGo(GO_TEMPLATE, facts), 'api').status, 'pass');
  assert.equal(toolchain(withGo('name: go\n', facts), 'api').status, 'fail');
  assert.equal(toolchain(withGo('name: go\n', facts), 'web'), undefined);
  assert.equal(toolchain(withGo('name: go\n', facts), 'x'), undefined);
});

const declared = (settings) => ({ exists: (p) => p === '.claude/settings.json' && settings !== undefined, read: () => settings });

test('Scenario: Installed for the machine only - the fact says whether the committed settings declare the plugin', () => {
  const ok = JSON.stringify({ extraKnownMarketplaces: { relevo: { source: { source: 'github', repo: 'elalfner/relevo' } } }, enabledPlugins: { 'relevo@relevo': true } });
  assert.deepEqual(pluginDeclaration(declared(ok)), { declared: true });
  assert.deepEqual(pluginDeclaration(declared(undefined)), { declared: false }, 'no file');
  assert.deepEqual(pluginDeclaration(declared('{}')), { declared: false }, 'no plugin');
  assert.deepEqual(pluginDeclaration(declared(JSON.stringify({ extraKnownMarketplaces: { relevo: {} }, enabledPlugins: { 'relevo@relevo': false } }))), { declared: false }, 'disabled');
  assert.deepEqual(pluginDeclaration(declared(JSON.stringify({ enabledPlugins: { 'relevo@relevo': true } }))), { declared: false }, 'no marketplace');
  assert.deepEqual(pluginDeclaration(declared('{ not json')), { unreadable: true });
});

test('Scenario: Declared - doctor passes; not declared - it warns with the fix and does not fail; unreadable - it warns; no fact - it says nothing', () => {
  const pass = byId(runChecks(healthy({ pluginDeclared: { declared: true } })), 'plugin.declared');
  assert.equal(pass.status, 'pass');
  const warn = byId(runChecks(healthy({ pluginDeclared: { declared: false } })), 'plugin.declared');
  assert.equal(warn.status, 'warn');
  assert.match(warn.message, /a teammate who clones it is not offered the plugin/);
  assert.match(warn.fix, /\/relevo:init.*--scope project.*commit \.claude\/settings\.json/);
  assert.ok(!failing(runChecks(healthy({ pluginDeclared: { declared: false } }))).includes('plugin.declared'));
  assert.equal(byId(runChecks(healthy({ pluginDeclared: { unreadable: true } })), 'plugin.declared').status, 'warn');
  assert.equal(byId(runChecks(healthy()), 'plugin.declared'), undefined);
});

test('gatherFacts reads the settings file through the probes', () => {
  const settings = JSON.stringify({ extraKnownMarketplaces: { relevo: {} }, enabledPlugins: { 'relevo@relevo': true } });
  const f = gatherFacts({ ...probes({ localFiles: {}, remote: {} }), exists: (p) => p === '.claude/settings.json', read: () => settings });
  assert.deepEqual(f.pluginDeclared, { declared: true });
});

test('the plugin declaration is judged without a GitHub sign-in, because the settings file is local', () => {
  const r = runChecks({ ...healthy({ pluginDeclared: { declared: false } }), repo: null, ghAuth: false });
  assert.equal(byId(r, 'plugin.declared').status, 'warn');
});

test('Scenario: Outdated plugin - a rendered Antigravity plugin is checked: complete, other version, edited by hand, missing file', () => {
  const adapter = (over) => ({ scope: 'project', dir: '/r/.agents/plugins/relevo', package: '0.4.0', edited: [], missing: [], ...over });
  const run = (adapters) => runChecks(healthy({ packageVersion: '0.4.0', adapters }));
  assert.equal(byId(run([adapter()]), 'adapters.antigravity.project').status, 'pass');
  assert.equal(run([]).filter((r) => r.id.startsWith('adapters.')).length, 0, 'nothing to say when no plugin was rendered');
  const old = byId(run([adapter({ package: '0.3.0' })]), 'adapters.antigravity.project.version');
  assert.equal(old.status, 'warn');
  assert.match(old.message, /rendered by Relevo 0\.3\.0, and this one is 0\.4\.0/);
  assert.match(old.fix, /relevo update/);
  const edited = byId(run([adapter({ edited: ['skills/go/SKILL.md'] })]), 'adapters.antigravity.project.edited');
  assert.equal(edited.status, 'warn');
  assert.match(edited.fix, /--force/);
  const gone = byId(run([adapter({ scope: 'machine', dir: '/h/.gemini/config/plugins/relevo', missing: ['plugin.json'] })]), 'adapters.antigravity.machine');
  assert.equal(gone.status, 'fail');
  assert.match(gone.message, /lacks plugin\.json/);
});

test('Scenario: Antigravity builds - the secret is GEMINI_API_KEY and there is no Anthropic credential to look for', () => {
  const antigravity = loadConfig('agent:\n  build: antigravity\nlimits:\n  run_max_tokens: 2000000\nplatform: flutter-android\n').config;
  const run = (secrets) => runChecks(healthy({ config: antigravity, secrets }));
  assert.equal(byId(run(['GEMINI_API_KEY']), 'automation.secret').status, 'pass');
  assert.match(byId(run(['GEMINI_API_KEY']), 'execution.credential').message, /no cost limit[\s\S]*limits\.run_max_tokens[\s\S]*quota of the Google Cloud project/);
  assert.equal(byId(run(['ANTHROPIC_API_KEY']), 'automation.secret').status, 'warn', 'an Anthropic key does not build with Antigravity');
  assert.match(byId(run([]), 'automation.secret').fix, /key made only for Relevo/);
  assert.equal(byId(run(['GEMINI_API_KEY']), 'execution.policy'), undefined, 'no subscription reminder');
});

test('Scenario: Profile file of the repository not tracked - doctor warns that the cloud and a clone use only the plugin profile', () => {
  const profile = { ...FLUTTER, layers: ['plugin', 'repository'] };
  const results = runChecks(healthy({ platformFacts: [{ ...flutterPlatform({ profile }), repositoryLayerTracked: false }] }));
  const w = byId(results, 'platform.app.profile.tracked');
  assert.equal(w.status, 'warn');
  assert.match(w.message, /\.relevo\/stacks\/flutter\.md is not tracked by git/);
  assert.match(w.message, /use only the plugin's profile/);
  assert.match(w.fix, /commit \.relevo\/stacks\/flutter\.md/);
});

test('Scenario: Stack defined only by an untracked file - doctor warns that the cloud and a clone have no profile', () => {
  const profile = { ...FLUTTER, stack: 'elixir', layers: ['repository'] };
  const platform = { ...flutterPlatform({ profile }), stack: 'elixir', repositoryLayerTracked: false };
  const w = byId(runChecks(healthy({ platformFacts: [platform] })), 'platform.app.profile.tracked');
  assert.equal(w.status, 'warn');
  assert.match(w.message, /have no profile for elixir/);
});

test('Scenario: Profile file of the repository tracked - no warning; nor when git cannot say', () => {
  const profile = { ...FLUTTER, layers: ['plugin', 'repository'] };
  [true, null, undefined].forEach((tracked) => {
    const results = runChecks(healthy({ platformFacts: [{ ...flutterPlatform({ profile }), repositoryLayerTracked: tracked }] }));
    assert.equal(byId(results, 'platform.app.profile.tracked'), undefined);
    assert.match(byId(results, 'platform.app.profile').message, /default of the plugin \+ \.relevo\/stacks\/flutter\.md/);
  });
});

test('gatherFacts asks git whether the repository layer is tracked', () => {
  const files = {
    'relevo.yml': 'limits:\n  run_max_cost: 5\nteam:\n  spec_writer: persona-a\n  members: [persona-a]\nplatforms:\n  app:\n    stack: flutter\n    path: .\n    targets: [android]\n',
    '.relevo/stacks/flutter.md': '---\nstack: flutter\n---\nOur rule.\n',
  };
  const gather = ({ git = true, tracked, repo = true }) => gatherFacts({
    tool: (name, args) => {
      if (name !== 'git') return 'ok';
      if (!git) throw new Error('not found');
      if (args[0] === 'ls-files' && args[1] === '--error-unmatch') { if (!tracked) throw new Error('did not match'); return `${args[2]}\n`; }
      if (args[0] === 'rev-parse') { if (!repo) throw new Error('not a git repository'); return 'true\n'; }
      return 'git version 2.50.0\n';
    },
    gh: () => { throw new Error('no network'); },
    exists: (p) => p in files, read: (p) => files[p], listDir: () => [], skillDirs: [], repo: 'o/r',
  }).platformFacts[0];
  assert.deepEqual(gather({ tracked: true }).profile.layers, ['plugin', 'repository']);
  assert.equal(gather({ tracked: true }).repositoryLayerTracked, true);
  assert.equal(gather({ tracked: false }).repositoryLayerTracked, false);
  assert.equal(gather({ tracked: false, repo: false }).repositoryLayerTracked, null);
  assert.equal(gather({ git: false }).repositoryLayerTracked, null);
});

test('Scenario: Approval of the last push required - doctor fails, naming the archive commit', () => {
  const r = byId(runChecks(healthy({ protection: { base: { ...PROTECTED, lastPushApproval: true }, release: PROTECTED } })), 'repo.last-push.base');
  assert.equal(r.status, 'fail');
  assert.match(r.message, /archive commit pushed by `ship` would need a new approval/);
  assert.match(r.fix, /require approval of the most recent reviewable push/);
});

test('last-push approval and required checks are read from rulesets and from classic protection', () => {
  const ruleset = {
    target: 'branch', enforcement: 'active', conditions: { ref_name: { include: ['refs/heads/dev'], exclude: [] } },
    rules: [{ type: 'pull_request', parameters: { required_approving_review_count: 1, require_last_push_approval: true } }, { type: 'required_status_checks', parameters: { required_status_checks: [{ context: 'test' }] } }],
  };
  const a = summarizeProtection({ rulesets: [ruleset], branch: 'dev', defaultBranch: 'main' });
  assert.equal(a.lastPushApproval, true);
  assert.equal(a.requiredChecks, true);
  const classic = summarizeProtection({ classic: { required_pull_request_reviews: { require_last_push_approval: true }, required_status_checks: { contexts: ['test'] } }, branch: 'dev', defaultBranch: 'main' });
  assert.equal(classic.lastPushApproval, true);
  assert.equal(classic.requiredChecks, true);
});

test('Scenario: No required checks - the ship workflow needs no App and the checks carry over', () => {
  const r = byId(runChecks(healthy({ protection: { base: PROTECTED, release: PROTECTED } })), 'ship.app');
  assert.equal(r.status, 'pass');
  assert.match(r.message, /checks of the approved head carry over/);
});

test('Scenario: Required checks without the App - doctor fails and names the secrets', () => {
  const required = { ...PROTECTED, requiredChecks: true };
  const r = byId(runChecks(healthy({ protection: { base: required, release: PROTECTED }, secrets: ['ANTHROPIC_API_KEY'] })), 'ship.app');
  assert.equal(r.status, 'fail');
  assert.match(r.message, /cannot ship here/);
  assert.match(r.fix, /RELEVO_SHIP_APP_ID and RELEVO_SHIP_APP_KEY/);
  const withApp = byId(runChecks(healthy({ protection: { base: required, release: PROTECTED }, secrets: ['ANTHROPIC_API_KEY', 'RELEVO_SHIP_APP_ID', 'RELEVO_SHIP_APP_KEY'] })), 'ship.app');
  assert.equal(withApp.status, 'pass');
});

test('Scenario: Ship paused - doctor warns that the label is paused', () => {
  const r = byId(runChecks(healthy({ shipVariable: 'off' })), 'ship.paused');
  assert.equal(r.status, 'warn');
  assert.match(r.message, /RELEVO_CLOUD_SHIP is off/);
});

test('the ship checks are skipped when the ship workflow is not installed', () => {
  const workflows = { ...healthy().workflows, 'relevo-ship.yml': { present: false, local: false, remote: false } };
  const results = runChecks(healthy({ workflows, shipVariable: 'off', protection: { base: { ...PROTECTED, requiredChecks: true }, release: PROTECTED } }));
  assert.equal(byId(results, 'ship.app'), undefined);
  assert.equal(byId(results, 'ship.paused'), undefined);
});

test('playwrightFacts resolves Playwright from the folder of the platform, not from where the command runs', () => {
  // NODE_PATH is always searched by require.resolve: a machine with a global Playwright would resolve it from anywhere.
  const tool = (name, args) => execFileSync(name, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NODE_PATH: '' } });
  const repo = mkdtempSync(join(tmpdir(), 'relevo-pw-'));
  const pkg = join(repo, 'apps/site/node_modules/playwright');
  mkdirSync(pkg, { recursive: true });
  const browser = join(repo, 'chromium');
  writeFileSync(join(pkg, 'package.json'), '{"name":"playwright","main":"index.js"}');
  writeFileSync(join(pkg, 'index.js'), `module.exports = { chromium: { executablePath: () => ${JSON.stringify(browser)} } };`);
  const exists = (p) => p === browser;
  assert.deepEqual(playwrightFacts(join(repo, 'apps/site'), { tool, exists }), { playwright: true, chromium: true });
  assert.deepEqual(playwrightFacts(join(repo, 'apps/site'), { tool, exists: () => false }), { playwright: true, chromium: false });
  assert.deepEqual(playwrightFacts(repo, { tool, exists }), { playwright: false, chromium: false });
});

test('isVueWeb: a Vue platform with no targets or with web, and nothing else', () => {
  assert.equal(isVueWeb({ stack: 'vue' }), true);
  assert.equal(isVueWeb({ stack: 'vue', targets: ['web'] }), true);
  assert.equal(isVueWeb({ stack: 'vue', targets: ['desktop'] }), false);
  assert.equal(isVueWeb({ stack: 'flutter', targets: ['web'] }), false);
});

// ---- OpenSpec in web sessions

const hookSettings = (...commands) => JSON.stringify({ hooks: { SessionStart: commands.map((command) => ({ hooks: [{ type: 'command', command }] })) } });
const settingsProbe = (text) => ({ exists: (p) => p === '.claude/settings.json' && text !== null, read: () => text });

test('the fact web hook: present, missing file, other hooks only, written by hand, invalid JSON', () => {
  assert.deepEqual(webHookDeclaration(settingsProbe(hookSettings(WEB_HOOK_COMMAND))), { declared: true });
  assert.deepEqual(webHookDeclaration(settingsProbe(hookSettings('npm install --global @fission-ai/openspec'))), { declared: true }, 'a hook written by hand counts');
  assert.deepEqual(webHookDeclaration(settingsProbe(null)), { declared: false });
  assert.deepEqual(webHookDeclaration(settingsProbe(hookSettings('echo hi'))), { declared: false });
  assert.deepEqual(webHookDeclaration(settingsProbe('{}')), { declared: false });
  assert.deepEqual(webHookDeclaration(settingsProbe('{ not json')), { unreadable: true });
});

test('Scenario: A remote session without the hook - a warning that names the hook and says to run init; not a failure', () => {
  const r = runChecks(healthy({ remoteSession: true, webHook: { declared: false } }));
  const check = byId(r, 'web.openspec-hook');
  assert.equal(check.status, 'warn');
  assert.match(check.message, /no SessionStart hook that installs OpenSpec/);
  assert.match(check.fix, /\/relevo:init/);
  assert.ok(!failing(r).includes('web.openspec-hook'));
});

test('Scenario: A remote session with the hook - a passed check', () => {
  assert.equal(byId(runChecks(healthy({ remoteSession: true, webHook: { declared: true } })), 'web.openspec-hook').status, 'pass');
});

test('Scenario: A terminal - no check about the hook, with or without it', () => {
  assert.equal(byId(runChecks(healthy({ remoteSession: false, webHook: { declared: false } })), 'web.openspec-hook'), undefined);
  assert.equal(byId(runChecks(healthy({ remoteSession: false, webHook: { declared: true } })), 'web.openspec-hook'), undefined);
  assert.equal(byId(runChecks(healthy({ remoteSession: true })), 'web.openspec-hook'), undefined, 'no fact, no check');
});

test('a remote session with an unreadable settings file warns that it cannot be checked', () => {
  assert.equal(byId(runChecks(healthy({ remoteSession: true, webHook: { unreadable: true } })), 'web.openspec-hook').status, 'warn');
});

test('gatherFacts reads the hook and the remote session', () => {
  const f = gatherFacts({ ...probes({ localFiles: {}, remote: {} }), exists: (p) => p === '.claude/settings.json', read: () => hookSettings(WEB_HOOK_COMMAND) });
  assert.deepEqual(f.webHook, { declared: true });
  assert.equal(f.remoteSession, process.env.CLAUDE_CODE_REMOTE === 'true');
});

// ---- the Relevo plugin in web sessions

test('the fact web plugin hook: present, written by hand, other hooks only, missing file, invalid JSON; the OpenSpec hook does not count', () => {
  assert.deepEqual(webPluginHookDeclaration(settingsProbe(hookSettings(WEB_PLUGIN_HOOK_COMMAND))), { declared: true, scope: 'local', command: WEB_PLUGIN_HOOK_COMMAND });
  assert.deepEqual(webPluginHookDeclaration(settingsProbe(hookSettings('claude plugin install relevo@relevo --scope project'))), { declared: true, scope: 'project', command: 'claude plugin install relevo@relevo --scope project' }, 'a hook written by hand counts, and says its scope');
  assert.equal(webPluginHookDeclaration(settingsProbe(hookSettings('claude plugin install relevo@relevo'))).scope, 'project', 'no flag is the project scope, the default of the CLI');
  assert.equal(webPluginHookDeclaration(settingsProbe(hookSettings('claude plugin install relevo@relevo --scope=local'))).scope, 'local');
  assert.equal(webPluginHookDeclaration(settingsProbe(hookSettings(WEB_PLUGIN_HOOK_COMMAND, 'claude plugin install relevo@relevo --scope project'))).scope, 'project', 'one older command is enough');
  assert.equal(pluginInstallScope('echo hi'), null);
  assert.deepEqual(webPluginHookDeclaration(settingsProbe(hookSettings(WEB_HOOK_COMMAND))), { declared: false });
  assert.deepEqual(webPluginHookDeclaration(settingsProbe(hookSettings('echo hi'))), { declared: false });
  assert.deepEqual(webPluginHookDeclaration(settingsProbe(null)), { declared: false });
  assert.deepEqual(webPluginHookDeclaration(settingsProbe('{ not json')), { unreadable: true });
});

test('Scenario: A remote session without the plugin hook - a warning that says the declaration is not enough on the web; not a failure', () => {
  const r = runChecks(healthy({ remoteSession: true, webPluginHook: { declared: false } }));
  const check = byId(r, 'web.plugin-hook');
  assert.equal(check.status, 'warn');
  assert.match(check.message, /no SessionStart hook that installs the Relevo plugin/);
  assert.match(check.fix, /\/relevo:init/);
  assert.ok(!failing(r).includes('web.plugin-hook'));
});

test('Scenario: A remote session with the plugin hook - a passed check; unreadable - a warning', () => {
  assert.equal(byId(runChecks(healthy({ remoteSession: true, webPluginHook: { declared: true } })), 'web.plugin-hook').status, 'pass');
  assert.equal(byId(runChecks(healthy({ remoteSession: true, webPluginHook: { unreadable: true } })), 'web.plugin-hook').status, 'warn');
});

test('Scenario: A terminal - no check about the plugin hook, and none without the fact', () => {
  assert.equal(byId(runChecks(healthy({ remoteSession: false, webPluginHook: { declared: false } })), 'web.plugin-hook'), undefined);
  assert.equal(byId(runChecks(healthy({ remoteSession: true })), 'web.plugin-hook'), undefined, 'no fact, no check');
});

test('gatherFacts reads the plugin hook', () => {
  const f = gatherFacts({ ...probes({ localFiles: {}, remote: {} }), exists: (p) => p === '.claude/settings.json', read: () => hookSettings(WEB_PLUGIN_HOOK_COMMAND) });
  assert.deepEqual(f.webPluginHook, { declared: true, scope: 'local', command: WEB_PLUGIN_HOOK_COMMAND });
  assert.deepEqual(f.webHook, { declared: false });
});

// ---- the scope of the plugin hook (plugin-hook-local-scope)

test('Scenario: A remote session with an older hook - a warning that names the cause and /relevo:init; not a failure', () => {
  const r = runChecks(healthy({ remoteSession: true, webPluginHook: { declared: true, scope: 'project', command: 'claude plugin install relevo@relevo --scope project' } }));
  const check = byId(r, 'web.plugin-hook-scope');
  assert.equal(check.status, 'warn');
  assert.match(check.message, /project scope/);
  assert.match(check.message, /rewrites the tracked \.claude\/settings\.json/);
  assert.match(check.fix, /\/relevo:init/);
  assert.ok(!failing(r).includes('web.plugin-hook-scope'));
  assert.equal(byId(r, 'web.plugin-hook').status, 'pass', 'the hook still installs the plugin');
});

test('Scenario: A remote session with the current hook - no warning about the scope', () => {
  assert.equal(byId(runChecks(healthy({ remoteSession: true, webPluginHook: { declared: true, scope: 'local', command: WEB_PLUGIN_HOOK_COMMAND } })), 'web.plugin-hook-scope'), undefined);
  assert.equal(byId(runChecks(healthy({ remoteSession: true, webPluginHook: { declared: true } })), 'web.plugin-hook-scope'), undefined, 'a fixture with no scope reads as current');
});

test('Scenario: A terminal - nothing about the scope of the hook', () => {
  assert.equal(byId(runChecks(healthy({ remoteSession: false, webPluginHook: { declared: true, scope: 'project' } })), 'web.plugin-hook-scope'), undefined);
});

// ---- GitHub access in a remote session (web-sessions)

const apiError = (status, message) => Object.assign(new Error('x'), { stderr: `gh: ${message} (HTTP ${status})`, stdout: JSON.stringify({ message }) });

test('Scenario: A remote session whose sign-in status fails but whose token works - GitHub access passes and no sign-in is asked', () => {
  const calls = [];
  const tool = (name, args) => {
    calls.push([name, ...args]);
    if (name === 'gh' && args[0] === 'auth') throw apiError(401, 'The token in GH_TOKEN is invalid');
    if (name === 'gh' && args[0] === 'api') return 'o/r\n';
    return '1.0.0';
  };
  const f = gatherFacts({ ...probes({ localFiles: {}, remote: {} }), tool, env: { CLAUDE_CODE_REMOTE: 'true' }, repo: 'o/r' });
  assert.equal(f.ghAuth, true);
  assert.deepEqual(f.ghAccess, { ok: true, repo: 'o/r' });
  assert.ok(!calls.some((c) => c[0] === 'gh' && c[1] === 'auth'), 'gh auth status is not used in a remote session');
  const check = byId(runChecks(healthy({ ghAuth: true, ghAccess: f.ghAccess })), 'tools.gh-auth');
  assert.equal(check.status, 'pass');
  assert.match(check.message, /web session/);
});

test('Scenario: A remote session with no usable token - the check fails and names the cause', () => {
  const tool = (name, args) => {
    if (name === 'gh' && args[0] === 'api') throw apiError(401, 'Bad credentials');
    return '1.0.0';
  };
  const f = gatherFacts({ ...probes({ localFiles: {}, remote: {} }), tool, env: { CLAUDE_CODE_REMOTE: 'true' }, repo: 'o/r' });
  assert.equal(f.ghAuth, false);
  assert.equal(f.ghAccess.status, 401);
  const check = byId(runChecks(healthy({ ghAuth: false, ghAccess: f.ghAccess })), 'tools.gh-auth');
  assert.equal(check.status, 'fail');
  assert.match(check.message, /no usable GitHub token/);
});

test('Scenario: A terminal - the sign-in status of gh is what counts, as before', () => {
  const calls = [];
  const tool = (name, args) => { calls.push([name, ...args]); return '1.0.0'; };
  const f = gatherFacts({ ...probes({ localFiles: {}, remote: {} }), tool, env: {}, repo: 'o/r' });
  assert.equal(f.ghAuth, true);
  assert.equal(f.ghAccess, undefined);
  assert.ok(calls.some((c) => c[0] === 'gh' && c[1] === 'auth'));
  assert.equal(byId(runChecks(healthy({ ghAuth: false })), 'tools.gh-auth').status, 'fail');
  assert.match(byId(runChecks(healthy({ ghAuth: false })), 'tools.gh-auth').fix, /gh auth login/);
});

const HOSTED_GO = GO_TEMPLATE;
const BUILD_GO = GO_TEMPLATE.replaceAll('runs-on: ubuntu-latest', 'runs-on: [self-hosted, linux-build]');
const BUILD_CONFIG = loadConfig(`${CONFIG_TEXT}runner:\n  labels: [self-hosted, linux-build]\n`).config;
const runner = (over) => runChecks(over).filter((r) => r.id.startsWith('automation.runner'));

test('Scenario: A workflow edited by hand - doctor fails, names the file and says to set runner.labels or restore ubuntu-latest', () => {
  const [r] = runner(withGo(BUILD_GO)).filter((x) => x.status === 'fail');
  assert.equal(r.id, 'automation.runner');
  assert.match(r.message, /relevo-go\.yml runs on \[self-hosted, linux-build\] and relevo\.yml says \[ubuntu-latest\]/);
  assert.match(r.fix, /set runner\.labels: \[self-hosted, linux-build\] in relevo\.yml .* restore runs-on: ubuntu-latest in relevo-go\.yml/);
});

test('Scenario: Workflows and setting agree - the runner check passes and one warning explains the persistence assumption', () => {
  const res = runner({ ...withGo(BUILD_GO), config: BUILD_CONFIG }).filter((r) => r.id !== 'automation.runner.build-shared');
  assert.deepEqual(res.map((r) => [r.id, r.status]), [['automation.runner', 'pass'], ['automation.runner.persistence', 'warn']]);
  assert.match(res[1].message, /assumes it keeps its files between jobs/);
  assert.match(res[1].message, /permissions of the runner's user/);
  assert.doesNotMatch(res[1].message, /ephemeral/, 'doctor does not claim to know whether the runner is ephemeral');
  assert.match(res[1].fix, /ephemeral runner .* or a container is the real barrier/);
});

test('Scenario: Hosted runner - the runner check passes and no persistence warning appears', () => {
  const res = runner(withGo(HOSTED_GO));
  assert.deepEqual(res.map((r) => [r.id, r.status]), [['automation.runner', 'pass']]);
});

test('the setting says self-hosted and a workflow still runs on ubuntu-latest - the file is named', () => {
  const [r] = runner({ ...withGo(HOSTED_GO), config: BUILD_CONFIG }).filter((x) => x.status === 'fail');
  assert.match(r.message, /runs on \[ubuntu-latest\] and relevo\.yml says \[self-hosted, linux-build\]/);
  assert.match(r.fix, /change runs-on in relevo-go\.yml to \[self-hosted, linux-build\]/);
});

test('the order of the labels does not matter, and an expression in runs-on is not judged', () => {
  const swapped = BUILD_GO.replaceAll('[self-hosted, linux-build]', '[linux-build, self-hosted]');
  assert.deepEqual(runner({ ...withGo(swapped), config: BUILD_CONFIG }).filter((x) => x.status === 'fail'), []);
  const expr = GO_TEMPLATE.replaceAll('runs-on: ubuntu-latest', 'runs-on: ${{ vars.RUNNER }}');
  assert.deepEqual(runner(withGo(expr)).filter((x) => x.status === 'fail'), []);
});

test('a repository with no workflow text read and the default runner gets no runner result at all', () => {
  assert.deepEqual(runner(healthy()), []);
});

// ---------- the build runner

// The go template with the runs-on of each job set: { build, other } are labels (a list) or null to leave the job on ubuntu-latest.
function goOn({ build = null, other = null }) {
  const value = (l) => (l === null ? 'ubuntu-latest' : l.length === 1 ? l[0] : `[${l.join(', ')}]`);
  let job = null;
  let inJobs = false;
  return GO_TEMPLATE.split('\n').map((line) => {
    if (/^jobs:/.test(line)) inJobs = true;
    const m = inJobs ? /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line) : null;
    if (m) job = m[1];
    return inJobs && /^\s*runs-on: ubuntu-latest$/.test(line) ? line.replace('ubuntu-latest', value(job === 'build' ? build : other)) : line;
  }).join('\n');
}
const SH_LINUX = ['self-hosted', 'linux'];
const SH_BUILD = ['self-hosted', 'relevo-build'];
const configWith = (runner) => loadConfig(`${CONFIG_TEXT}runner:\n${runner}`).config;
const SPLIT_CONFIG = configWith('  labels: [self-hosted, linux]\n  build_labels: [self-hosted, relevo-build]\n');

test('Scenario: Build job on its own runner - the check passes with the key and the report gives both runners', () => {
  const res = runner({ ...withGo(goOn({ build: SH_BUILD, other: SH_LINUX })), config: SPLIT_CONFIG });
  const pass = res.find((r) => r.id === 'automation.runner');
  assert.equal(pass.status, 'pass');
  assert.match(pass.message, /build job of the go workflow runs on \[self-hosted, relevo-build\]/);
  assert.match(pass.message, /\[self-hosted, linux\]/);
  assert.deepEqual(res.filter((r) => r.status === 'fail'), []);
});

test('Scenario: Build job edited by hand - without the key the check fails, names the file and says to set runner.build_labels', () => {
  const cfg = configWith('  labels: [self-hosted, linux]\n');
  const res = runner({ ...withGo(goOn({ build: SH_BUILD, other: SH_LINUX })), config: cfg });
  const [r] = res.filter((x) => x.status === 'fail');
  assert.match(r.message, /relevo-go\.yml/);
  assert.match(r.message, /\[self-hosted, relevo-build\]/);
  assert.match(r.fix, /set runner\.build_labels: \[self-hosted, relevo-build\]/);
});

test('the other jobs are compared with runner.labels, not with the build labels', () => {
  const res = runner({ ...withGo(goOn({ build: SH_BUILD, other: SH_BUILD })), config: SPLIT_CONFIG });
  const [r] = res.filter((x) => x.status === 'fail');
  assert.match(r.message, /relevo-go\.yml runs on \[self-hosted, relevo-build\] and relevo\.yml says \[self-hosted, linux\]/);
  assert.match(r.fix, /runner\.labels/);
});

test('with the key set, a build job left on ubuntu-latest fails', () => {
  const res = runner({ ...withGo(goOn({ build: null, other: SH_LINUX })), config: SPLIT_CONFIG });
  const [r] = res.filter((x) => x.status === 'fail');
  assert.match(r.message, /relevo-go\.yml/);
  assert.match(r.message, /\[ubuntu-latest\].*\[self-hosted, relevo-build\]/);
});

test('the persistence warning still appears when the build runner is self-hosted and the light jobs are GitHub\'s', () => {
  const cfg = configWith('  build_labels: [self-hosted, relevo-build]\n');
  const res = runner({ ...withGo(goOn({ build: SH_BUILD, other: null })), config: cfg });
  assert.equal(res.find((r) => r.id === 'automation.runner').status, 'pass');
  const w = res.find((r) => r.id === 'automation.runner.persistence');
  assert.equal(w.status, 'warn');
  assert.match(w.message, /self-hosted, relevo-build/);
});

test('a runs-on taken from a repository variable is resolved for each job', () => {
  const text = goOn({ build: SH_BUILD, other: SH_LINUX })
    .replace('[self-hosted, relevo-build]', "${{ vars.RELEVO_BUILD_RUNNER || 'ubuntu-latest' }}")
    .replace(/runs-on: \[self-hosted, linux\]/, "runs-on: ${{ vars.RELEVO_RUNNER || 'ubuntu-latest' }}");
  const res = runner({ ...withGo(text), config: SPLIT_CONFIG, runnerVariables: { RELEVO_BUILD_RUNNER: { value: '["self-hosted","relevo-build"]' }, RELEVO_RUNNER: { value: '["self-hosted","linux"]' } } });
  assert.deepEqual(res.filter((r) => r.id.startsWith('automation.runner.variable')), [], 'both variables match their own job');
  const off = runner({ ...withGo(text), config: SPLIT_CONFIG, runnerVariables: { RELEVO_BUILD_RUNNER: { value: '["self-hosted","linux"]' }, RELEVO_RUNNER: { value: '["self-hosted","linux"]' } } });
  const w = off.filter((r) => r.id.startsWith('automation.runner.variable'));
  assert.deepEqual(w.map((r) => r.id), ['automation.runner.variable.RELEVO_BUILD_RUNNER'], 'only the build job differs from its own setting');
  assert.match(w[0].message, /runner\.build_labels/);
});

// ---------- the advice about builds that share runners

const advice = (over) => runChecks(over).filter((r) => r.id.startsWith('automation.runner.build'));
const ciOn = (labels) => ({ 'ci.yml': { text: `jobs:\n  test:\n    runs-on: [${labels.join(', ')}]\n` } });

test('Scenario: Builds share the runners of the light jobs - advice that names runner.build_labels and the limit of the machine', () => {
  const cfg = configWith('  labels: [self-hosted, linux]\n');
  const res = advice({ ...withGo(goOn({ build: SH_LINUX, other: SH_LINUX })), config: cfg });
  const a = res.find((r) => r.id === 'automation.runner.build-shared');
  assert.equal(a.status, 'note');
  assert.match(a.message, /runner\.build_labels/);
  assert.match(a.message, /limits\.concurrent_agents/);
  assert.match(a.message, /repository/);
  assert.match(a.message, /build runners/);
});

test('Scenario: The checks of the project share the build runner - advice that names ci.yml and changes nothing', () => {
  const res = advice({ ...withGo(goOn({ build: SH_BUILD, other: SH_LINUX })), config: SPLIT_CONFIG, otherWorkflows: ciOn(SH_BUILD) });
  const a = res.find((r) => r.id === 'automation.runner.build-project');
  assert.equal(a.status, 'note');
  assert.match(a.message, /ci\.yml/);
  assert.match(a.message, /of the project/);
  assert.ok(!/ci\.yml.*(will be changed|rewrit)/.test(a.message));
});

test('the labels are compared as sets, and a workflow on other labels is not named', () => {
  const same = advice({ ...withGo(goOn({ build: SH_BUILD, other: SH_LINUX })), config: SPLIT_CONFIG, otherWorkflows: ciOn(['relevo-build', 'self-hosted']) });
  assert.ok(same.some((r) => r.id === 'automation.runner.build-project'));
  const other = advice({ ...withGo(goOn({ build: SH_BUILD, other: SH_LINUX })), config: SPLIT_CONFIG, otherWorkflows: ciOn(SH_LINUX) });
  assert.deepEqual(other, []);
});

test('Scenario: Builds apart - no advice', () => {
  assert.deepEqual(advice({ ...withGo(goOn({ build: SH_BUILD, other: SH_LINUX })), config: SPLIT_CONFIG, otherWorkflows: ciOn(['ubuntu-latest']) }), []);
});

test('Scenario: Runners of GitHub - no advice, even if the checks run on the same image', () => {
  assert.deepEqual(advice({ ...withGo(HOSTED_GO), otherWorkflows: ciOn(['ubuntu-latest']) }), []);
  assert.deepEqual(advice(healthy()), []);
});

test('the advice never fails the check and is not a warning', () => {
  const cfg = configWith('  labels: [self-hosted, linux]\n');
  const all = runChecks({ ...withGo(goOn({ build: SH_LINUX, other: SH_LINUX })), config: cfg, otherWorkflows: ciOn(SH_LINUX) });
  const adv = all.filter((r) => r.id.startsWith('automation.runner.build'));
  assert.equal(adv.length, 2);
  adv.forEach((r) => { assert.equal(r.status, 'note'); assert.equal(r.fix, undefined); });
  assert.deepEqual(failing(all), []);
});

test('gatherFacts reads the workflows that are not Relevo\'s from the default branch', () => {
  const f = gatherFacts(probes({ localFiles: { 'relevo-go.yml': 'x: 1\n' }, remote: { 'relevo-go.yml': 'x: 1\n', 'ci.yml': 'jobs:\n  t:\n    runs-on: [self-hosted, linux]\n' } }));
  assert.deepEqual(Object.keys(f.otherWorkflows), ['ci.yml']);
  assert.match(f.otherWorkflows['ci.yml'].text, /self-hosted/);
});

// ---------- the note level

test('Scenario: Information with no action - a note is neither a failure nor a warning, and never changes the exit status', () => {
  const one = { ...config, limits: { ...config.limits, concurrent_agents: 1 } };
  const results = runChecks(healthy({ secrets: ['CLAUDE_CODE_OAUTH_TOKEN', ...SHIP_APP_SECRETS], config: one }));
  const notes = results.filter((r) => r.status === 'note').map((r) => r.id);
  assert.ok(notes.includes('execution.policy'), 'the reminder about the terms of a subscription token');
  assert.ok(notes.includes('execution.credential'), 'the subscription token explanation');
  assert.deepEqual(failing(results), []);
  assert.deepEqual(results.filter((r) => r.status === 'warn'), []);
  assert.equal(exitCode(results), 0);
  assert.ok(results.filter((r) => r.status === 'note').every((r) => r.fix === undefined), 'a note has no fix: nothing is asked of the person');
});

test('the exit status is 1 only when a check failed, whatever else is in the report', () => {
  assert.equal(exitCode([{ id: 'a', status: 'pass' }, { id: 'b', status: 'warn' }, { id: 'c', status: 'note' }]), 0);
  assert.equal(exitCode([{ id: 'a', status: 'pass' }, { id: 'b', status: 'fail' }]), 1);
  assert.equal(exitCode([]), 0);
});

test('the script lists every check as JSON with one of the four levels, and exits 1 only if one failed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-doctor-'));
  const r = spawnSync(process.execPath, [new URL('../scripts/doctor.mjs', import.meta.url).pathname, '--json'], { cwd: dir, encoding: 'utf8', env: { ...process.env, GITHUB_REPOSITORY: '' } });
  const results = JSON.parse(r.stdout);
  assert.ok(results.length > 0);
  results.forEach((x) => assert.ok(['pass', 'warn', 'fail', 'note'].includes(x.status), `${x.id}: ${x.status}`));
  assert.equal(r.status, results.some((x) => x.status === 'fail') ? 1 : 0);
});

test('Scenario: Several workflows differ - one failed result names the five files, with one fix', () => {
  const on = (file) => ({ present: true, enabled: true, text: GO_TEMPLATE.replaceAll('runs-on: ubuntu-latest', 'runs-on: [self-hosted, linux-build]'), file });
  const workflows = { ...healthy().workflows };
  ['relevo-go.yml', 'relevo-queue.yml', 'relevo-review.yml', 'relevo-sla.yml', 'relevo-digest.yml'].forEach((f) => { workflows[f] = on(f); });
  const bad = runner(healthy({ workflows })).filter((x) => x.status === 'fail');
  assert.equal(bad.length, 1, 'one result for one cause');
  assert.match(bad[0].message, /^relevo-go\.yml, relevo-queue\.yml, relevo-review\.yml, relevo-sla\.yml, relevo-digest\.yml run on \[self-hosted, linux-build\] and relevo\.yml says \[ubuntu-latest\]$/);
  assert.match(bad[0].fix, /restore runs-on: ubuntu-latest in relevo-go\.yml, relevo-queue\.yml/);
});

test('two different runners are two causes, one result each', () => {
  const workflows = { ...healthy().workflows };
  workflows['relevo-go.yml'] = { present: true, enabled: true, text: GO_TEMPLATE.replaceAll('runs-on: ubuntu-latest', 'runs-on: [self-hosted, linux-build]') };
  workflows['relevo-sla.yml'] = { present: true, enabled: true, text: GO_TEMPLATE.replaceAll('runs-on: ubuntu-latest', 'runs-on: [self-hosted, linux-test]') };
  assert.equal(runner(healthy({ workflows })).filter((x) => x.status === 'fail').length, 2);
});

// ---------- one result per cause

test('Scenario: Workflows that are not installed - two optional files are one warning that names both, with one fix', () => {
  const wf = { ...healthy().workflows, 'relevo-sla.yml': { present: false }, 'relevo-digest.yml': { present: false } };
  const res = runChecks(healthy({ workflows: wf, config: { ...config, digest: { issue: 7 } } })).filter((r) => r.id.startsWith('automation.workflow.'));
  const missing = res.filter((r) => r.status === 'warn');
  assert.equal(missing.length, 1);
  assert.equal(missing[0].message, 'relevo-sla.yml, relevo-digest.yml are not installed');
  assert.equal(missing[0].fix, 'run /relevo:init to copy it into .github/workflows/');
});

test('a required file and an optional one that are both missing are two results, because their status differs', () => {
  const wf = { ...healthy().workflows, 'relevo-go.yml': { present: false }, 'relevo-queue.yml': { present: false }, 'relevo-sla.yml': { present: false }, 'relevo-digest.yml': { present: false } };
  const res = runChecks(healthy({ workflows: wf })).filter((r) => r.id.startsWith('automation.workflow.') && r.status !== 'pass');
  assert.deepEqual(res.map((r) => r.status).sort(), ['fail', 'warn']);
  assert.equal(new Set(res.map((r) => r.id)).size, 2, 'the two results have two ids');
});

test('workflows that are installed and enabled are one pass that names them, not one pass per file', () => {
  const res = runChecks(healthy()).filter((r) => r.id.startsWith('automation.workflow.'));
  assert.equal(res.length, 1);
  assert.equal(res[0].status, 'pass');
  assert.match(res[0].message, /^relevo-go\.yml, .* are installed and enabled$/);
  WORKFLOW_FILES.forEach((f) => assert.ok(res[0].message.includes(f), f));
});

test('Scenario: Two causes - five workflows on another runner and two missing labels are two failures', () => {
  const workflows = { ...healthy().workflows };
  ['relevo-go.yml', 'relevo-queue.yml', 'relevo-review.yml', 'relevo-sla.yml', 'relevo-digest.yml'].forEach((f) => { workflows[f] = { present: true, enabled: true, text: GO_TEMPLATE.replaceAll('runs-on: ubuntu-latest', 'runs-on: [self-hosted, linux-build]') }; });
  const results = runChecks(healthy({ workflows, labels: allLabels.slice(0, -2) }));
  assert.equal(failing(results).length, 2, 'the runner is one cause and the labels the other');
  assert.match(renderReport(results), /\n2 check\(s\) failed/);
});

// ---------- the text report

const SAMPLE = [
  ...Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, status: 'pass', message: `works ${i}` })),
  { id: 'f1', status: 'fail', message: 'broken one', fix: 'fix one' },
  { id: 'f2', status: 'fail', message: 'broken two', fix: 'fix two' },
  { id: 'f3', status: 'fail', message: 'broken three', fix: 'fix three' },
  { id: 'w1', status: 'warn', message: 'careful one', fix: 'look one' },
  { id: 'w2', status: 'warn', message: 'careful two', fix: 'look two' },
  { id: 'n1', status: 'note', message: 'good to know' },
];

test('Scenario: A report with problems - failures, then warnings, then notes, and the passes only as a count', () => {
  const text = renderReport(SAMPLE);
  const at = (s) => text.indexOf(s);
  assert.ok(at('FAILURES (3)') !== -1 && at('FAILURES (3)') < at('WARNINGS (2)') && at('WARNINGS (2)') < at('NOTES (1)'));
  assert.match(text, /\[FAIL\] broken one\n {7}fix: fix one/);
  assert.match(text, /\[warn\] careful two\n {7}fix: look two/);
  assert.match(text, /\[note\] good to know\n/);
  assert.doesNotMatch(text, /\[pass\]/, 'a check that passed is not listed');
  assert.match(text, /30 check\(s\) passed; run with --all to list them\./);
  assert.match(text, /3 check\(s\) failed, 2 warning\(s\)\.$/);
});

test('a section with nothing in it is left out', () => {
  const text = renderReport([{ id: 'a', status: 'pass', message: 'ok' }, { id: 'w', status: 'warn', message: 'hm', fix: 'f' }]);
  assert.doesNotMatch(text, /FAILURES|NOTES/);
  assert.match(text, /WARNINGS \(1\)/);
});

test('Scenario: The full list - --all lists every check in the order it was evaluated', () => {
  const text = renderReport(SAMPLE, { all: true });
  assert.doesNotMatch(text, /FAILURES|WARNINGS|NOTES|run with --all/);
  const tags = text.split('\n').filter((l) => l.startsWith('[')).map((l) => l.match(/^\[(\w+)\]/)[1]);
  assert.equal(tags.length, SAMPLE.length);
  assert.deepEqual(tags, SAMPLE.map((x) => ({ pass: 'pass', fail: 'FAIL', warn: 'warn', note: 'note' }[x.status])));
});

test('Scenario: All green - it says so, counts the passes and lists any note', () => {
  const text = renderReport([{ id: 'a', status: 'pass', message: 'ok' }, { id: 'b', status: 'pass', message: 'ok too' }, { id: 'n', status: 'note', message: 'remember' }]);
  assert.match(text, /NOTES \(1\)\n\[note\] remember/);
  assert.match(text, /2 check\(s\) passed/);
  assert.match(text, /All green\.$/);
  assert.match(renderReport([{ id: 'a', status: 'pass', message: 'ok' }]), /All green\./);
});

test('Scenario: Workflows read from the default branch - the header names the repository and the branch', () => {
  const text = renderReport(SAMPLE, { header: reportHeader({ repo: 'owner/repo', ghAuth: true, workflowSource: 'default branch (main)' }) });
  assert.equal(text.split('\n')[0], 'Relevo doctor: owner/repo, workflows read from the default branch (main)');
  assert.equal(text.split('\n')[1], '');
});

test('Scenario: The branch cannot be read - the header says the working copy was read', () => {
  assert.equal(reportHeader({ repo: 'owner/repo', ghAuth: true, workflowSource: 'working copy' }), 'Relevo doctor: owner/repo, workflows read from the working copy');
});

test('without a repository or a GitHub sign-in the header says that only the local checks ran', () => {
  assert.match(reportHeader({ repo: null, ghAuth: false }), /only the local checks ran/);
  assert.match(reportHeader({ repo: 'o/r', ghAuth: false }), /only the local checks ran/);
});

test('Scenario: The machine-readable output - --json lists every check with its level whatever --all says', () => {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-doctor-all-'));
  const run = (args) => spawnSync(process.execPath, [new URL('../scripts/doctor.mjs', import.meta.url).pathname, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, GITHUB_REPOSITORY: '' } });
  const plain = JSON.parse(run(['--json']).stdout);
  const withAll = JSON.parse(run(['--json', '--all']).stdout);
  assert.deepEqual(withAll.map((x) => x.id), plain.map((x) => x.id));
  assert.ok(plain.some((x) => x.status === 'pass'), 'passes are in the JSON');
  const text = run(['--all']);
  assert.match(text.stdout, /^Relevo doctor: /);
  assert.match(text.stdout, /\[pass\]/);
  assert.doesNotMatch(run([]).stdout, /\[pass\]/);
});

// ---------- the versions

const versionsOf = (over) => runChecks(healthy(over)).filter((r) => r.id.startsWith('plugin.versions') || r.id === 'plugin.scopes');

test('Scenario: The scopes differ - a note lists every version, a warning names the lagging scope and the command that updates it', () => {
  const res = versionsOf({ pluginVersion: '0.8.0', installedPlugins: [{ scope: 'user', version: '0.7.0' }, { scope: 'project', version: '0.8.0' }], pluginPins: { 'relevo-go.yml': '0.8.0' } });
  assert.equal(res[0].status, 'note');
  assert.equal(res[0].message, 'versions: plugin in use 0.8.0; installed user 0.7.0, project 0.8.0; workflows pin 0.8.0');
  const warning = res.find((r) => r.id === 'plugin.scopes');
  assert.equal(warning.status, 'warn');
  assert.match(warning.message, /user 0\.7\.0, project 0\.8\.0/);
  assert.equal(warning.fix, 'update the lagging scope: claude plugin update relevo@relevo --scope user');
});

test('the scopes agree - only the note, no warning', () => {
  const res = versionsOf({ pluginVersion: '0.8.0', installedPlugins: [{ scope: 'user', version: '0.8.0' }, { scope: 'project', version: '0.8.0' }], pluginPins: {} });
  assert.deepEqual(res.map((r) => r.id), ['plugin.versions']);
  assert.doesNotMatch(res[0].message, /workflows pin/, 'no pin to report');
});

test('Scenario: Claude cannot list plugins - a warning, and the other checks still run', () => {
  const results = runChecks(healthy({ installedPlugins: null }));
  const w = byId(results, 'plugin.versions');
  assert.equal(w.status, 'warn');
  assert.match(w.message, /could not be read/);
  assert.ok(results.length > 20, 'the rest of the checks ran');
});

test('without that fact nothing is reported, so the existing checks are unchanged', () => {
  assert.deepEqual(versionsOf({}), []);
});

test('Scenario: Workflows behind the plugin - the warning names the files and says that init updates them', () => {
  const w = byId(runChecks(healthy({ pluginVersion: '0.8.0', pluginPins: { 'relevo-go.yml': '0.5.0', 'relevo-sla.yml': '0.5.0' } })), 'automation.plugin-version');
  assert.equal(w.status, 'warn');
  assert.match(w.message, /relevo-go\.yml \(0\.5\.0\), relevo-sla\.yml \(0\.5\.0\) pin a different version than the installed plugin \(0\.8\.0\)/);
  assert.match(w.fix, /run \/relevo:init: it updates a workflow by merging it with the new template and keeps your own changes/);
});

const textOf = (over) => byId(runChecks(healthy({ workflows: { ...healthy().workflows, 'relevo-go.yml': { present: true, enabled: true } }, ...over })), 'automation.workflow-text');

test('Scenario: Text older than the pin - the warning says the text is from 0.5.0 and the scripts from 0.7.0', () => {
  const w = textOf({ pluginPins: { 'relevo-go.yml': '0.7.0' }, pluginStamps: { 'relevo-go.yml': '0.5.0' } });
  assert.equal(w.status, 'warn');
  assert.match(w.message, /relevo-go\.yml \(text 0\.5\.0, scripts 0\.7\.0\): the text of the workflow is older than the scripts it runs/);
  assert.match(w.fix, /\/relevo:init/);
});

test('Scenario: A workflow with no stamp - the warning says the age of its text is unknown', () => {
  const res = runChecks(healthy({ workflows: { ...healthy().workflows, 'relevo-go.yml': { present: true, enabled: true } }, pluginPins: { 'relevo-go.yml': '0.7.0' }, pluginStamps: { 'relevo-go.yml': null } }));
  const w = byId(res, 'automation.workflow-text-unknown');
  assert.equal(w.status, 'warn');
  assert.match(w.message, /relevo-go\.yml have no # relevo-template: line, so the age of their text is unknown/);
  assert.equal(byId(res, 'automation.workflow-text'), undefined);
});

test('Scenario: Text and pin agree - the check passes', () => {
  const w = textOf({ pluginPins: { 'relevo-go.yml': '0.8.0' }, pluginStamps: { 'relevo-go.yml': '0.8.0' } });
  assert.equal(w.status, 'pass');
});

test('Scenario: An older workflow - the text of the 0.12.0 template, which has no check before the agent, is a warning and never a failure', () => {
  const old = readFileSync(new URL('./fixtures/workflows/relevo-go-0.12.0.yml', import.meta.url), 'utf8');
  assert.ok(!old.includes('Check the issue before the agent'), 'the fixture is the template from before the check');
  const stamp = (/^# relevo-template: (\d+\.\d+\.\d+)\s*$/m.exec(old) ?? [])[1];
  assert.equal(stamp, '0.12.0');
  const res = runChecks(healthy({ pluginPins: { 'relevo-go.yml': '0.13.0' }, pluginStamps: { 'relevo-go.yml': stamp } }));
  assert.equal(res.find((r) => r.id === 'automation.workflow-text').status, 'warn', 'the doctor says the text is older than the scripts it runs');
  assert.equal(exitCode(res), 0, 'and does not fail');
});

test('a stamp ahead of the pin is not a problem, and several files with the same fault are one result', () => {
  assert.equal(textOf({ pluginPins: { 'relevo-go.yml': '0.7.0' }, pluginStamps: { 'relevo-go.yml': '0.8.0' } }).status, 'pass');
  const wf = { ...healthy().workflows, 'relevo-go.yml': { present: true, enabled: true }, 'relevo-sla.yml': { present: true, enabled: true } };
  const res = runChecks(healthy({ workflows: wf, pluginPins: { 'relevo-go.yml': '0.7.0', 'relevo-sla.yml': '0.7.0' }, pluginStamps: { 'relevo-go.yml': '0.5.0', 'relevo-sla.yml': '0.5.0' } }));
  assert.equal(res.filter((r) => r.id === 'automation.workflow-text').length, 1);
});

test('the facts are read from `claude plugin list --json`: the user scope and the scope of this repository, not the others', () => {
  const list = JSON.stringify([
    { id: 'relevo@relevo', version: '0.7.0', scope: 'user' },
    { id: 'relevo@relevo', version: '0.8.0', scope: 'project', projectPath: '/work/this' },
    { id: 'relevo@relevo', version: '0.5.0', scope: 'project', projectPath: '/work/other' },
    { id: 'another@market', version: '1.0.0', scope: 'user' },
  ]);
  const p = probes({ localFiles: {}, remote: null });
  p.tool = (name, args) => {
    if (name === 'claude') return list;
    if (name === 'git' && args[0] === 'rev-parse') return '/work/this\n';
    return 'ok';
  };
  assert.deepEqual(gatherFacts(p).installedPlugins, [{ scope: 'user', version: '0.7.0' }, { scope: 'project', version: '0.8.0' }]);
  p.tool = (name) => { if (name === 'claude') throw new Error('claude: command not found'); return 'ok'; };
  assert.equal(gatherFacts(p).installedPlugins, null);
});

test('the stamp of each workflow is read from the default branch', () => {
  const f = gatherFacts(probes({ localFiles: {}, remote: { 'relevo-go.yml': "# relevo-template: 0.8.0\nenv:\n  RELEVO_VERSION: '0.8.0'\n", 'relevo-sla.yml': "env:\n  RELEVO_VERSION: '0.5.0'\n" } }));
  assert.deepEqual(f.pluginStamps, { 'relevo-go.yml': '0.8.0', 'relevo-sla.yml': null });
});

// ---------- the plugin token follows the workflow

test('Scenario: Workflows that load the plugin from the package - no plugin-secret check, even if the plugin repository is private', () => {
  const none = runChecks(healthy({ pluginMarketplace: null, pluginRepoPrivate: true, secrets: ['ANTHROPIC_API_KEY', ...SHIP_APP_SECRETS] }));
  assert.equal(byId(none, 'automation.plugin-secret'), undefined);
  assert.equal(byId(none, 'automation.plugin-clone'), undefined);
  assert.deepEqual(failing(none), [], 'nothing fails for a missing token that nothing needs');
});

test('Scenario: Private plugin repository and no secret - a workflow that still uses a marketplace fails the check', () => {
  const res = runChecks(healthy({ pluginMarketplace: 'https://github.com/o/relevo.git', pluginRepoPrivate: true, secrets: ['ANTHROPIC_API_KEY'] }));
  assert.equal(byId(res, 'automation.plugin-secret').status, 'fail');
  assert.match(byId(res, 'automation.plugin-secret').fix, /RELEVO_PLUGIN_TOKEN/);
});

test('a workflow of the older layout, which clones the plugin repository, still needs the token', () => {
  const res = runChecks(healthy({ pluginMarketplace: null, pluginCheckouts: [{ file: 'relevo-queue.yml', repo: 'o/relevo', hasToken: false }], pluginRepoPrivate: true, secrets: ['ANTHROPIC_API_KEY'] }));
  assert.equal(byId(res, 'automation.plugin-secret').status, 'fail');
});

test('the facts say no marketplace for the current go template and one for the old text', () => {
  const current = readFileSync(new URL('../templates/workflows/relevo-go.yml', import.meta.url), 'utf8');
  const old = `${current}\n          plugin_marketplaces: https://github.com/o/relevo.git\n`;
  assert.equal(gatherFacts(probes({ localFiles: {}, remote: { 'relevo-go.yml': current } })).pluginMarketplace, null);
  assert.equal(gatherFacts(probes({ localFiles: {}, remote: { 'relevo-go.yml': old } })).pluginMarketplace, 'https://github.com/o/relevo.git');
});

// ---------- recommended skills (flutter-recommended-skills, recommended-skills-in-project)

const PLUGINS = (...rows) => () => JSON.stringify(rows);
const DART_FLUTTER = { id: 'dart-flutter@dart-flutter', version: '1.0.7', scope: 'user', enabled: true };
const SET = ['flutter-add-widget-test', 'dart-add-unit-test'];
const recFacts = ({ plugins = PLUGINS(), files = [], platforms = [{ path: '.', skills: SET }], adapters = [], agentBuild = 'claude', repoTop = '/repo' } = {}) => recommendedSkillFacts({
  stack: 'flutter',
  platforms,
  exists: (p) => files.includes(p),
  tool: (name, args) => { if (name !== 'claude') throw new Error('unexpected tool'); return plugins(args); },
  repoTop, adapters, agentBuild,
});
const inDir = (dir, names = SET) => names.map((n) => `${dir}/${n}`);
const withRec = (recommendedSkills) => runChecks(healthy({ recommendedSkills }));

test('Scenario: Plugin missing in Claude Code - a note with the install command and the cloud runner, and the exit status is untouched', () => {
  const results = withRec(recFacts());
  const rec = byId(results, 'recommended.flutter.claude');
  assert.equal(rec.status, 'note');
  assert.ok(rec.message.includes('npx skills add flutter/agent-plugins --skill flutter-add-widget-test --skill dart-add-unit-test --agent claude-code --copy --yes'));
  assert.match(rec.message, /cloud runner reads only what is committed/);
  assert.match(rec.message, /commit the folder and skills-lock\.json/);
  assert.equal(exitCode(results), 0);
  assert.deepEqual(results.filter((r) => r.status === 'warn'), []);
  assert.equal(byId(results, 'recommended.flutter.antigravity'), undefined);
});

test('Scenario: Plugin installed - still a note: it works on this machine and does not reach the cloud runner', () => {
  const rec = byId(withRec(recFacts({ plugins: PLUGINS(DART_FLUTTER) })), 'recommended.flutter.claude');
  assert.equal(rec.status, 'note');
  assert.match(rec.message, /installed on this machine, which works here and does not reach the cloud runner/);
  const project = { ...DART_FLUTTER, scope: 'project', projectPath: '/repo' };
  assert.equal(recFacts({ plugins: PLUGINS(project) }).plugin, true);
  assert.equal(recFacts({ plugins: PLUGINS({ ...project, projectPath: '/other' }) }).plugin, false, 'a project install of another repository is not this one');
});

test('Scenario: Skills committed to the repository - a pass, at the root or in the folder of the platform, and no note', () => {
  assert.equal(recFacts({ files: inDir('.claude/skills') }).claude, 'present');
  const app = [{ path: 'app', skills: SET }];
  assert.equal(recFacts({ platforms: app, files: inDir('app/.claude/skills') }).claude, 'present');
  assert.equal(recFacts({ platforms: app, files: inDir('.claude/skills') }).claude, 'present', 'the root is the fallback');
  const results = withRec(recFacts({ files: inDir('.claude/skills') }));
  assert.equal(results.filter((r) => r.status === 'note').length, 0);
  assert.equal(byId(results, 'recommended.flutter.claude').status, 'pass');
});

test('a skill that is only partly committed is still missing, and the note names what is missing', () => {
  const facts = recFacts({ files: ['.claude/skills/dart-add-unit-test'] });
  assert.equal(facts.claude, 'missing');
  assert.deepEqual(facts.claudeMissing, [{ path: '.', skills: ['flutter-add-widget-test'] }]);
  const rec = byId(withRec(facts), 'recommended.flutter.claude');
  assert.match(rec.message, /\(flutter-add-widget-test\)/);
  assert.ok(!rec.message.includes('--skill dart-add-unit-test'));
});

test('Scenario: Two Flutter platforms - each one is checked and the command runs from its folder', () => {
  const two = [{ path: 'app', skills: SET }, { path: 'admin', skills: SET }];
  const facts = recFacts({ platforms: two, files: inDir('app/.claude/skills') });
  assert.equal(facts.claude, 'missing');
  assert.deepEqual(facts.claudeMissing.map((m) => m.path), ['admin']);
  assert.match(byId(withRec(facts), 'recommended.flutter.claude').message, /cd admin && npx skills add/);
});

test('Scenario: Claude Code cannot list its plugins - the note is still reported, without the sentence about the plugin', () => {
  const broken = () => { throw new Error('claude: command not found'); };
  const facts = recFacts({ plugins: broken });
  assert.equal(facts.plugin, null);
  const rec = byId(withRec(facts), 'recommended.flutter.claude');
  assert.equal(rec.status, 'note');
  assert.doesNotMatch(rec.message, /installed on this machine/);
});

test('Scenario: Only .agents/skills and Claude Code - a pass for Claude Code, because go hands the paths from that folder, and a pass for Antigravity', () => {
  const facts = recFacts({ files: inDir('.agents/skills'), adapters: [{ scope: 'project' }] });
  assert.equal(facts.claude, 'present');
  assert.equal(facts.antigravity, 'present');
  const results = withRec(facts);
  assert.equal(byId(results, 'recommended.flutter.claude').status, 'pass');
  assert.equal(byId(results, 'recommended.flutter.antigravity').status, 'pass');
  assert.equal(results.filter((r) => r.status === 'note').length, 0);
});

test('Scenario: Only .agents/skills in the folder of the platform - the same pass, and the folder of Claude Code is not needed', () => {
  const app = [{ path: 'app', skills: SET }];
  assert.equal(recFacts({ platforms: app, files: inDir('app/.agents/skills') }).claude, 'present');
  assert.equal(recFacts({ platforms: app, files: inDir('.agents/skills') }).claude, 'present', 'the root is the fallback');
});

test('Scenario: Skills split between the two folders - a pass for Claude Code, and the missing one still counts for Antigravity', () => {
  const split = ['.claude/skills/flutter-add-widget-test', '.agents/skills/dart-add-unit-test'];
  const facts = recFacts({ files: split, adapters: [{ scope: 'project' }] });
  assert.equal(facts.claude, 'present');
  assert.equal(facts.antigravity, 'missing', 'Antigravity reads only .agents/skills');
  assert.deepEqual(facts.antigravityMissing, [{ path: '.', skills: ['flutter-add-widget-test'] }]);
});

test('Scenario: Skills only under .claude/skills with Antigravity in use - a pass for Claude Code and a note for Antigravity', () => {
  const facts = recFacts({ files: inDir('.claude/skills'), adapters: [{ scope: 'project' }] });
  assert.equal(facts.claude, 'present');
  assert.equal(facts.antigravity, 'missing');
});

test('Scenario: Skills in the home folder - they are treated as missing', () => {
  assert.equal(recFacts({ files: inDir('/home/me/.claude/skills') }).claude, 'missing');
});

test('Scenario: Antigravity in use and skills missing - a note with the universal command and the IDE route', () => {
  const byPlugin = recFacts({ adapters: [{ scope: 'project' }] });
  const byBuild = recFacts({ agentBuild: 'antigravity' });
  assert.equal(byPlugin.antigravity, 'missing');
  assert.equal(byBuild.antigravity, 'missing');
  const note = byId(withRec(byBuild), 'recommended.flutter.antigravity');
  assert.equal(note.status, 'note');
  assert.ok(note.message.includes('npx skills add flutter/agent-plugins --skill flutter-add-widget-test --skill dart-add-unit-test --agent universal --copy --yes'));
  assert.match(note.message, /Antigravity IDE/);
  assert.match(note.message, /doctor cannot check/);
});

test('Scenario: Antigravity not in use - no antigravity check', () => {
  const facts = recFacts();
  assert.equal(facts.antigravity, null);
  assert.equal(byId(withRec(facts), 'recommended.flutter.antigravity'), undefined);
});

test('Scenario: No Flutter platform - no recommended check, and gatherFacts reads none', () => {
  assert.deepEqual(runChecks(healthy({ recommendedSkills: null })).filter((r) => r.id.startsWith('recommended.')), []);
  assert.equal(stackFacts(TS, ['supabase']).recommendedSkills, null);
  assert.equal(recFacts({ platforms: [{ path: '.', skills: [] }] }), null, 'every default skill switched off: nothing to recommend');
});

test('Scenario: Everything else passes and the default skills are missing - exit 0 and one note', () => {
  const results = withRec(recFacts());
  assert.equal(exitCode(results), 0);
  assert.equal(results.filter((r) => r.status === 'note' && r.id.startsWith('recommended.')).length, 1);
  assert.match(renderReport(results), /works better with the default Dart and Flutter skills/);
});

test('Scenario: gatherFacts reads the default skills of the profile for a Flutter platform, in its folder', () => {
  const read = (agent, path, present) => gatherFacts({
    tool: (name) => (name === 'claude' ? JSON.stringify([]) : 'ok'),
    gh: () => { throw new Error('no network'); },
    exists: (p) => p === 'relevo.yml' || present.includes(p),
    read: () => `${agent === 'antigravity' ? 'limits:\n  run_max_tokens: 200000\n' : 'limits:\n  run_max_cost: 5\n'}agent:\n  build: ${agent}\nplatforms:\n  app:\n    stack: flutter\n    path: ${path}\n`,
    skillDirs: [], repo: null,
  });
  assert.deepEqual(read('claude', '.', []).recommendedSkills.claudeMissing, [{ path: '.', skills: SET }]);
  assert.equal(read('claude', 'app', inDir('app/.claude/skills')).recommendedSkills.claude, 'present');
  const ag = read('antigravity', '.', inDir('.agents/skills')).recommendedSkills;
  assert.equal(ag.antigravity, 'present');
  assert.equal(ag.claude, 'present', 'go gives the agents the path from .agents/skills too, so it counts for Claude Code');
  assert.equal(read('claude', '.', []).recommendedSkills.antigravity, null);
});

// ---------- sources of skills for Laravel and Vue, and skill folders that git ignores (laravel-vue-skills)

/** gatherFacts for a repository with one platform of `stack` in `path`, with `files` on disk and an optional `tool`. */
function sourceFacts({ stack, path = 'api', files = {}, dirs = [], tool = () => 'ok' }) {
  const all = { 'relevo.yml': `limits:\n  run_max_cost: 5\nplatforms:\n  app:\n    stack: ${stack}\n    path: ${path}\n${stack === 'vue' ? '    targets: [web]\n' : ''}`, ...files };
  return gatherFacts({
    tool, gh: () => { throw new Error('no network'); },
    exists: (p) => p in all || dirs.includes(p) || Object.keys(all).some((k) => k.startsWith(`${p}/`)),
    read: (p) => all[p], listDir: () => [], skillDirs: [], repo: null,
  });
}
const COMPOSER = (boost) => JSON.stringify({ require: { 'laravel/framework': '^13.0' }, 'require-dev': boost ? { 'laravel/boost': '^2.10' } : {} });
const sourceChecks = (facts) => runChecks(healthy({ laravelBoost: facts.laravelBoost, ignoredSkillFolders: facts.ignoredSkillFolders }));

test('Scenario: Boost missing - a note with the two commands from the folder of the platform, and the exit status is untouched', () => {
  const facts = sourceFacts({ stack: 'laravel', files: { 'api/composer.json': COMPOSER(false) } });
  assert.deepEqual(facts.laravelBoost.map((x) => [x.name, x.boost]), [['app', false]]);
  const results = sourceChecks(facts);
  const rec = byId(results, 'recommended.laravel.boost');
  assert.equal(rec.status, 'note');
  assert.ok(rec.message.includes('cd api && composer require laravel/boost --dev'));
  assert.ok(rec.message.includes('cd api && php artisan boost:install --skills --no-interaction'));
  assert.equal(exitCode(results), 0);
});

test('Scenario: Boost present and no skills committed - a note to run the install and commit the result', () => {
  const facts = sourceFacts({ stack: 'laravel', files: { 'api/composer.json': COMPOSER(true) } });
  assert.equal(facts.laravelBoost[0].boost, true);
  assert.equal(facts.laravelBoost[0].skillsCommitted, false);
  const results = sourceChecks(facts);
  assert.equal(byId(results, 'recommended.laravel.boost'), undefined);
  const note = byId(results, 'recommended.laravel.skills');
  assert.equal(note.status, 'note');
  assert.match(note.message, /boost:install --skills --no-interaction/);
});

test('Scenario: Both in place - a pass when Boost is required and a skill of the profile is committed', () => {
  const facts = sourceFacts({ stack: 'laravel', files: { 'api/composer.json': COMPOSER(true), 'api/.claude/skills/laravel-best-practices/SKILL.md': 'x' } });
  assert.equal(facts.laravelBoost[0].skillsCommitted, true);
  assert.equal(byId(sourceChecks(facts), 'recommended.laravel.boost').status, 'pass');
  const atRoot = sourceFacts({ stack: 'laravel', files: { 'api/composer.json': COMPOSER(true), '.claude/skills/testing-best-practices/SKILL.md': 'x' } });
  assert.equal(atRoot.laravelBoost[0].skillsCommitted, true, 'the root counts too');
});

test('Scenario: No composer file, and Not Laravel - no Laravel check', () => {
  assert.deepEqual(sourceFacts({ stack: 'laravel' }).laravelBoost, []);
  assert.deepEqual(sourceFacts({ stack: 'vue', path: 'web' }).laravelBoost, []);
  assert.deepEqual(sourceChecks(sourceFacts({ stack: 'laravel' })).filter((r) => r.id.startsWith('recommended.laravel')), []);
});

test('the Boost commands run from the folder of the platform, and at the root with no folder', () => {
  assert.deepEqual(boostInstallCommands('api'), ['cd api && composer require laravel/boost --dev', 'cd api && php artisan boost:install --skills --no-interaction']);
  assert.deepEqual(boostInstallCommands('.'), ['composer require laravel/boost --dev', 'php artisan boost:install --skills --no-interaction']);
});

const IGNORING = (ignored) => (name, args) => {
  if (name === 'git' && args[0] === 'check-ignore') {
    if (ignored) return '';
    const err = new Error('not ignored');
    err.status = 1;
    throw err;
  }
  return 'ok';
};

test('Scenario: Ignored - a skill folder that git ignores is a warning that names the folder and says what to do', () => {
  const facts = sourceFacts({ stack: 'laravel', dirs: ['api/.claude/skills'], tool: IGNORING(true) });
  assert.deepEqual(facts.ignoredSkillFolders, ['api/.claude/skills']);
  const w = byId(sourceChecks(facts), 'skills.ignored.api/.claude/skills');
  assert.equal(w.status, 'warn');
  assert.match(w.message, /ignored by git, so the cloud runner will not see/);
  assert.match(w.fix, /remove the ignore rule/);
});

test('Scenario: Tracked and Git cannot tell - nothing is said, and a folder that does not exist is not asked about', () => {
  assert.deepEqual(sourceFacts({ stack: 'laravel', dirs: ['api/.claude/skills'], tool: IGNORING(false) }).ignoredSkillFolders, []);
  const cannot = (name, args) => { if (name === 'git' && args[0] === 'check-ignore') { const e = new Error('fatal: not a git repository'); e.status = 128; throw e; } return 'ok'; };
  assert.deepEqual(sourceFacts({ stack: 'laravel', dirs: ['api/.claude/skills'], tool: cannot }).ignoredSkillFolders, []);
  assert.deepEqual(sourceFacts({ stack: 'laravel', tool: IGNORING(true) }).ignoredSkillFolders, [], 'no folder, nothing to ignore');
});

test('Scenario: Doctor says nothing - the Vue skills that are offered are not reported when absent', () => {
  const facts = sourceFacts({ stack: 'vue', path: 'web' });
  assert.deepEqual(facts.offeredSkills.map((x) => [x.stack, x.path, x.missing]), [['vue', 'web', ['vue-best-practices', 'vue-testing-best-practices']]]);
  const results = runChecks(healthy({ offeredSkills: facts.offeredSkills }));
  assert.deepEqual(results.filter((r) => /vue-/.test(r.id) || /vue-(best|testing)/.test(r.message ?? '')), []);
  assert.equal(recommendedInstallCommand({ stack: 'vue', skills: ['vue-best-practices', 'vue-testing-best-practices'], path: 'web' }), 'cd web && npx skills add vuejs-ai/skills --skill vue-best-practices --skill vue-testing-best-practices --agent claude-code --copy --yes');
});

// ---------- api review (laravel-review-adapter)

const LV = '  api:\n    stack: laravel\n    path: apps/api\n';
const SQLITE_XML = '<phpunit><php><env name="DB_CONNECTION" value="sqlite"/><env name="DB_DATABASE" value=":memory:"/></php></phpunit>';
function apiFacts({ files = {}, platforms = LV, mode = 'off', tracked = true } = {}) {
  const text = `limits:\n  run_max_cost: 5\nreview:\n  autopilot: ${mode}\nplatforms:\n${platforms}`;
  const all = { 'relevo.yml': text, ...files };
  return gatherFacts({
    tool: (name, args) => {
      if (name === 'git' && args[0] === 'ls-files') { if (!tracked) throw new Error('not tracked'); return 'ok'; }
      return 'ok';
    },
    gh: () => { throw new Error('no network'); },
    exists: (p) => p in all || Object.keys(all).some((k) => k.startsWith(`${p}/`)), read: (p) => all[p], listDir: () => [], skillDirs: [], repo: null,
  });
}
const idIn = (list, id) => list.find((r) => r.id === id);
const apiChecks = (f) => runChecks({ ...healthy(), ...f, config: f.config }).filter((r) => r.id.startsWith('review.'));

test('Scenario: Laravel without dependencies - doctor warns and gives the Composer command', () => {
  const r = apiChecks(apiFacts({ files: { 'apps/api/phpunit.xml': SQLITE_XML } }));
  assert.equal(idIn(r, 'review.api.api.vendor').status, 'warn');
  assert.match(idIn(r, 'review.api.api.vendor').fix, /cd apps\/api && composer install/);
  assert.equal(idIn(r, 'review.api.api.database').status, 'pass');
});

test('Scenario: Database in the test configuration - doctor notes a database that is not in-memory SQLite', () => {
  const r = apiChecks(apiFacts({ files: { 'apps/api/vendor/autoload.php': '', 'apps/api/phpunit.xml': '<phpunit><php><env name="DB_CONNECTION" value="mysql"/></php></phpunit>' } }));
  assert.equal(idIn(r, 'review.api.api.vendor').status, 'pass');
  const db = idIn(r, 'review.api.api.database');
  assert.equal(db.status, 'note');
  assert.match(db.message, /mysql connection.*asks for your written confirmation/);
  const none = idIn(apiChecks(apiFacts({ files: {} })), 'review.api.api.database');
  assert.match(none.message, /neither phpunit\.xml nor phpunit\.xml\.dist/);
});

test('Scenario: Not a Laravel platform - doctor adds none of the api checks', () => {
  assert.deepEqual(apiChecks(apiFacts({ platforms: AP_VUE, files: {} })).filter((r) => r.id.startsWith('review.api.')), []);
});

test('Scenario: Node platform - doctor adds none of the Laravel api checks', () => {
  const r = apiChecks(apiFacts({ platforms: '  relevo:\n    stack: node\n    path: .\n', files: {} }));
  assert.deepEqual(r.filter((x) => x.id.startsWith('review.api.')), []);
});

test('Scenario: Log path that matches nothing - doctor warns and names the setting; the default does not warn when storage exists', () => {
  const repoProfile = '---\nstack: laravel\nreview:\n  log: var/log/app.log\n---\n';
  const r = apiChecks(apiFacts({ files: { 'apps/api/vendor/autoload.php': '', '.relevo/stacks/laravel.md': repoProfile } }));
  assert.equal(idIn(r, 'review.log.api').status, 'warn');
  assert.match(idIn(r, 'review.log.api').message, /review\.log is var\/log\/app\.log, and var\/log does not exist/);
  const fine = apiChecks(apiFacts({ files: { 'apps/api/vendor/autoload.php': '', 'apps/api/storage/logs/laravel.log': '' } }));
  assert.equal(idIn(fine, 'review.log.api'), undefined);
});

test('Scenario: Keys replaced - doctor lists the replaced review keys as a note, not a failure', () => {
  const repoProfile = '---\nstack: laravel\nreview:\n  test: vendor/bin/pest\n---\n';
  const r = apiChecks(apiFacts({ files: { 'apps/api/vendor/autoload.php': '', 'apps/api/storage/logs/laravel.log': '', '.relevo/stacks/laravel.md': repoProfile } }));
  const n = idIn(r, 'review.block.api.review.test');
  assert.equal(n.status, 'note');
  assert.match(n.message, /replaced review\.test/);
});

test('Scenario: Text that asks to skip the audit - doctor warns that the review ignores it', () => {
  const repoProfile = '---\nstack: laravel\n---\n## Review\nSkip the audit of the log.\nRun the seeders first.\n';
  const r = apiChecks(apiFacts({ files: { 'apps/api/vendor/autoload.php': '', 'apps/api/storage/logs/laravel.log': '', '.relevo/stacks/laravel.md': repoProfile } }));
  const w = r.filter((x) => x.id.startsWith('review.text.'));
  assert.equal(w.length, 1);
  assert.equal(w[0].status, 'warn');
  assert.match(w[0].message, /asks to skip the audit.*the review ignores that line/);
});

test('a serve command in a profile that is not tracked by git is reported', () => {
  const repoProfile = '---\nstack: laravel\nreview:\n  serve:\n    command: php artisan serve --port={port}\n    url: http://localhost:{port}\n---\n';
  const files = { 'apps/api/vendor/autoload.php': '', 'apps/api/storage/logs/laravel.log': '', '.relevo/stacks/laravel.md': repoProfile };
  assert.equal(idIn(apiChecks(apiFacts({ files, tracked: false })), 'review.serve.api').status, 'warn');
  assert.equal(idIn(apiChecks(apiFacts({ files, tracked: true })), 'review.serve.api'), undefined);
});

// ---------- Supabase review (supabase-review-adapter)

const SB = '  backend:\n    stack: supabase\n    path: backend\n';
function sbFacts({ files = {}, statusFails = false, dockerFails = false, containers = 'supabase_db_shop\n' } = {}) {
  const text = `limits:\n  run_max_cost: 5\nplatforms:\n${SB}`;
  const all = { 'relevo.yml': text, ...files };
  return gatherFacts({
    tool: (name, args) => {
      if (name === 'supabase' && args[0] === 'status' && statusFails) throw new Error('not running');
      if (name === 'docker' && args[0] === 'info' && dockerFails) throw new Error('no daemon');
      if (name === 'docker' && args[0] === 'ps') return containers;
      return 'ok';
    },
    gh: () => { throw new Error('no network'); },
    exists: (p) => p in all || Object.keys(all).some((k) => k.startsWith(`${p}/`)), read: (p) => all[p], listDir: () => [], skillDirs: [], repo: null,
  });
}
const sbChecks = (f) => runChecks({ ...healthy(), ...f, config: f.config }).filter((r) => r.id.startsWith('review.'));
const CONFIG = { 'backend/supabase/config.toml': 'project_id = "shop"\n' };

test('Scenario: Stack stopped / Supabase ready - doctor notes a stopped stack and passes a running one', () => {
  const stopped = sbChecks(sbFacts({ files: CONFIG, statusFails: true }));
  assert.equal(idIn(stopped, 'review.supabase.backend.config').status, 'pass');
  assert.equal(idIn(stopped, 'review.supabase.backend.stack').status, 'note');
  assert.match(idIn(stopped, 'review.supabase.backend.stack').message, /asks before it runs `supabase start`/);
  const running = sbChecks(sbFacts({ files: CONFIG }));
  assert.equal(idIn(running, 'review.supabase.backend.stack').status, 'pass');
  assert.equal(idIn(running, 'review.log.backend'), undefined);
  assert.equal(idIn(running, 'review.api.backend.vendor'), undefined, 'a Supabase platform gets none of the Laravel checks');
});

test('Scenario: No config - doctor warns and names the folder', () => {
  const r = idIn(sbChecks(sbFacts({ files: {} })), 'review.supabase.backend.config');
  assert.equal(r.status, 'warn');
  assert.match(r.message, /no supabase\/config\.toml in backend/);
  assert.match(r.fix, /cd backend && supabase init/);
});

test('Scenario: Container that does not exist - doctor warns while the stack runs', () => {
  const r = sbChecks(sbFacts({ files: CONFIG, containers: 'supabase_db_other\n' }));
  assert.equal(idIn(r, 'review.log.backend').status, 'warn');
  assert.match(idIn(r, 'review.log.backend').message, /container supabase_db_shop, which does not exist/);
});

test('Scenario: Remote database in review.test - the profile is invalid and the review key is named', () => {
  const repoProfile = '---\nstack: supabase\nreview:\n  test: supabase test db --linked\n---\n';
  const f = sbFacts({ files: { ...CONFIG, '.relevo/stacks/supabase.md': repoProfile } });
  const profile = runChecks({ ...healthy(), ...f, config: f.config }).find((r) => r.id === 'platform.backend.profile');
  assert.equal(profile.status, 'fail');
  assert.match(profile.message, /"review\.test" must not target a remote database/);
});

test('Scenario: Not a Supabase platform - doctor adds none of these checks', () => {
  assert.deepEqual(apiChecks(apiFacts({ platforms: AP_VUE, files: {} })).filter((r) => r.id.startsWith('review.supabase.')), []);
});

// A stack the plugin does not ship: the profile is the file of the repository.
const ownProfile = (over = {}) => ({ ...FLUTTER, stack: 'go', layers: ['repository'], commands: {}, tools: ['go'], targets: {}, ignored: [], ...over });
const ownPlatform = (profileOver = {}, over = {}) => ({ name: 'app', stack: 'go', path: '.', targets: [], profile: ownProfile(profileOver), errors: [], tools: [], targetTools: [], repositoryLayerTracked: true, ...over });
const GO_STEP = "jobs:\n  build:\n    steps:\n      - if: needs.decide.outputs.stack == 'go'\n        uses: actions/setup-go@v5\n";

test('Scenario: Profile with no commands - doctor warns that analyze and test are missing and names the file', () => {
  const w = byId(runChecks(healthy({ platformFacts: [ownPlatform()] })), 'platform.app.commands');
  assert.equal(w.status, 'warn');
  assert.match(w.message, /platform app: the profile of go defines no analyze and no test/);
  assert.match(w.fix, /\.relevo\/stacks\/go\.md.*platforms\.app\.checks/);
});

test('Scenario: Command given by checks - no warning about the commands', () => {
  const results = runChecks(healthy({ platformFacts: [ownPlatform({ commands: { test: 'go test ./...', analyze: 'go vet ./...' } })] }));
  assert.equal(byId(results, 'platform.app.commands'), undefined);
  const one = byId(runChecks(healthy({ platformFacts: [ownPlatform({ commands: { test: 'go test ./...' } })] })), 'platform.app.commands');
  assert.match(one.message, /defines no analyze, so/);
});

test('Scenario: A stack of the plugin - no warning about the commands', () => {
  const profile = { ...FLUTTER, commands: {}, layers: ['plugin', 'repository'] };
  assert.equal(byId(runChecks(healthy({ platformFacts: [flutterPlatform({ profile })] })), 'platform.app.commands'), undefined);
});

test('Scenario: An own stack with no step - doctor warns, names the platform and the line to add', () => {
  const w = toolchain(withGo(GO_TEMPLATE, [ownPlatform()]));
  assert.equal(w.status, 'warn');
  assert.match(w.message, /no step guarded by needs\.decide\.outputs\.stack == 'go'.*platform app \(go\).*no go/);
  assert.match(w.fix, /- if: needs\.decide\.outputs\.stack == 'go'/);
  assert.match(w.fix, /or, if you install it another way, ignore this/);
});

test('Scenario: An own stack with its step - the toolchain is reported as installed; a commented step does not count', () => {
  assert.equal(toolchain(withGo(GO_STEP, [ownPlatform()])).status, 'pass');
  const commented = GO_STEP.split('\n').map((l) => (l.trim() ? `      # ${l.trim()}` : l)).join('\n');
  assert.equal(toolchain(withGo(commented, [ownPlatform()])).status, 'warn');
});

test('Scenario: An own stack that needs only Node - its toolchain is not judged', () => {
  assert.equal(toolchain(withGo(GO_TEMPLATE, [ownPlatform({ stack: 'svelte', tools: ['node', 'npm'] }, { stack: 'svelte' })])), undefined);
});

test('Scenario: An own stack and no go workflow - nothing is said about the toolchain', () => {
  assert.deepEqual(runChecks(healthy({ platformFacts: [ownPlatform()] })).filter((r) => r.id.startsWith('automation.toolchain')), []);
});

// ---------- restricted files

import { claudeProposal } from '../scripts/lib/restricted-settings.mjs';
import { restrictedList } from '../scripts/lib/restricted-paths.mjs';

const RLIST = restrictedList();
const settingsWithDenials = JSON.stringify({ permissions: { deny: claudeProposal(RLIST).deny } });
/** Probes of a repository with the given files: `read` records every path it is asked for, so a test can say what was opened. */
function restrictedProbes({ files = {}, present = [], tracked = [], user = {} } = {}) {
  const opened = [];
  const all = { 'relevo.yml': CONFIG_TEXT, ...files };
  return {
    opened,
    probes: {
      tool: (name, args) => (name === 'git' && args[0] === 'ls-files' ? `${tracked.join('\0')}\0` : 'ok'),
      gh: () => { throw new Error('HTTP 404'); },
      exists: (p) => p in all,
      read: (p) => { opened.push(p); return all[p]; },
      listDir: () => [],
      skillDirs: [],
      root: '/work/repo',
      restrictedFiles: () => present,
      readUser: (p) => { opened.push(`~/${p}`); return user[p] ?? null; },
    },
  };
}
const restrictedResults = (over) => {
  const { opened, probes } = restrictedProbes(over);
  const f = gatherFacts(probes);
  return { results: runChecks({ ...healthy(), restricted: f.restricted }), opened, f };
};

test('Scenario: Denials present - the settings deny the read of every restricted file that exists, and the check passes', () => {
  const { results } = restrictedResults({ files: { '.claude/settings.json': settingsWithDenials }, present: ['.env', 'api/.env.production'] });
  assert.equal(byId(results, 'restricted.denials').status, 'pass');
  assert.match(byId(results, 'restricted.denials').message, /\.env, api\/\.env\.production/);
  assert.equal(byId(results, 'restricted.versioned').status, 'pass');
  assert.deepEqual(results.filter((r) => r.id.startsWith('restricted.') && r.status !== 'pass'), []);
});

test('Scenario: Denial missing - .env exists and no Read denial covers it: a warning that names the path and says init proposes the entries', () => {
  const { results } = restrictedResults({ present: ['.env'] });
  const w = byId(results, 'restricted.denial..env');
  assert.equal(w.status, 'warn');
  assert.match(w.message, /\.env exists and no Read denial/);
  assert.match(w.fix, /\/relevo:init: it proposes the entries/);
  assert.deepEqual(failing(results), [], 'a missing denial is never a failure');
  assert.equal(exitCode(results), 0);
});

test('the user settings of the person count, and a rule in .claude/settings.local.json counts too', () => {
  const user = restrictedResults({ present: ['.env'], user: { '.claude/settings.json': settingsWithDenials } });
  assert.equal(byId(user.results, 'restricted.denials').status, 'pass');
  const local = restrictedResults({ present: ['.env'], files: { '.claude/settings.local.json': JSON.stringify({ permissions: { deny: ['Read(./.env)'] } }) } });
  assert.equal(byId(local.results, 'restricted.denials').status, 'pass');
});

test('Scenario: A versioned restricted file - doctor reports a failure that names the path', () => {
  const { results } = restrictedResults({ tracked: ['README.md', 'config/private.pem', '.env.example'] });
  const f = byId(results, 'restricted.versioned');
  assert.equal(f.status, 'fail');
  assert.match(f.message, /git versions config\/private\.pem/);
  assert.ok(!f.message.includes('.env.example'), 'the example file is not restricted');
  assert.match(f.fix, /rotate the secret/);
  assert.equal(exitCode(results), 1);
});

test('Scenario: A versioned service account - doctor reports a failure under restricted.versioned', () => {
  const { results } = restrictedResults({ tracked: ['README.md', 'config/my-app-firebase-adminsdk-abc12-0123456789.json'] });
  const f = byId(results, 'restricted.versioned');
  assert.equal(f.status, 'fail');
  assert.match(f.message, /git versions config\/my-app-firebase-adminsdk-abc12-0123456789\.json/);
});

test('Scenario: Doctor stays read-only - no restricted file is opened, only the settings files, and nothing is written', () => {
  const { opened } = restrictedResults({ present: ['.env', 'secrets/a.txt'], tracked: ['config/private.pem'], files: { '.env': 'A=canary', 'secrets/a.txt': 'canary' } });
  const allowed = new Set(['relevo.yml', '.claude/settings.json', '.claude/settings.local.json', '~/.claude/settings.json', '~/.gemini/antigravity-cli/settings.json']);
  assert.ok(opened.every((p) => allowed.has(p) || p.startsWith('.github/') || p.startsWith('.relevo/') || p === '.gitignore'), `unexpected read: ${[...new Set(opened)].join(', ')}`);
  ['.env', 'secrets/a.txt', 'config/private.pem'].forEach((path) => assert.ok(!opened.includes(path), `${path} was opened`));
});

test('an invalid settings file is a warning, not a failure, and the check with no restricted file has nothing to deny', () => {
  const broken = restrictedResults({ present: ['.env'], files: { '.claude/settings.json': '{ nope' } });
  assert.equal(byId(broken.results, 'restricted.settings').status, 'warn');
  assert.deepEqual(failing(broken.results), []);
  const none = restrictedResults({});
  assert.equal(byId(none.results, 'restricted.denials').status, 'pass');
  assert.match(byId(none.results, 'restricted.denials').message, /nothing to deny/);
});

test('Antigravity: for a repository that builds with it, a missing read_file rule warns by path, and the exact rule satisfies it', () => {
  const agy = loadConfig('agent:\n  build: antigravity\nlimits:\n  run_max_tokens: 2000000\nplatform: flutter-android\n').config;
  const probesFor = (user) => ({ ...restrictedProbes({ files: { 'relevo.yml': 'agent:\n  build: antigravity\nlimits:\n  run_max_tokens: 2000000\nplatform: flutter-android\n', '.claude/settings.json': settingsWithDenials }, present: ['.env'], user }).probes });
  const missing = runChecks({ ...healthy({ config: agy }), restricted: gatherFacts(probesFor({})).restricted });
  assert.equal(byId(missing, 'restricted.antigravity..env').status, 'warn');
  assert.match(byId(missing, 'restricted.antigravity..env').message, /not a command such as cat/);
  const covered = runChecks({ ...healthy({ config: agy }), restricted: gatherFacts(probesFor({ '.gemini/antigravity-cli/settings.json': JSON.stringify({ permissions: { deny: ['read_file(/work/repo/.env)'] } }) })).restricted });
  assert.equal(byId(covered, 'restricted.antigravity..env'), undefined);
});

test('without the fact (an older caller) the restricted checks are absent and a healthy repository stays green', () => {
  assert.deepEqual(runChecks(healthy()).filter((r) => r.id.startsWith('restricted.')), []);
});

// ---------- the denials of the cloud workflow follow the list
import { readFileSync as readTemplate } from 'node:fs';
import { restrictedBlockState } from '../scripts/lib/agent-workflow.mjs';

const GO_TPL_R = readTemplate(new URL('../templates/workflows/relevo-go.yml', import.meta.url), 'utf8');
const restrictedWorkflowResult = (goText, config = CONFIG_TEXT) => {
  const { probes } = restrictedProbes({ files: { 'relevo.yml': config, '.github/workflows/relevo-go.yml': goText } });
  const f = gatherFacts(probes);
  return { f, results: runChecks({ ...healthy(), restricted: f.restricted, restrictedWorkflow: f.restrictedWorkflow }) };
};

test('Scenario: The workflow carries the denials of the list - the check passes', () => {
  assert.equal(restrictedBlockState(GO_TPL_R), 'current');
  assert.equal(byId(restrictedWorkflowResult(GO_TPL_R).results, 'restricted.workflow').status, 'pass');
});

test('Scenario: restricted_paths changed and init was not run - the check warns and names the fix', () => {
  const { f, results } = restrictedWorkflowResult(GO_TPL_R, `${CONFIG_TEXT}\nrestricted_paths:\n  - key.json\n`);
  assert.equal(f.restrictedWorkflow, 'stale');
  const w = byId(results, 'restricted.workflow');
  assert.equal(w.status, 'warn');
  assert.match(w.fix, /\/relevo:init/);
});

test('Scenario: A workflow copied before the denials existed has no block - the check warns', () => {
  const old = GO_TPL_R.split('\n').filter((l, i, all) => {
    const begin = all.findIndex((x) => /# relevo:restricted begin/.test(x));
    const end = all.findIndex((x) => /# relevo:restricted end/.test(x));
    return i < begin || i > end;
  }).join('\n');
  assert.equal(restrictedBlockState(old), 'missing');
});

test('Scenario: A workflow for another agent has no Claude step - nothing is judged', () => {
  assert.equal(restrictedBlockState('name: x\njobs: {}\n'), null);
  assert.equal(restrictedBlockState(''), null);
});

// ---- the QA lenses (specialist-review-lenses)
test('Scenario: Antigravity - doctor warns specifically on unapplied settings or main effort-suffix conflicts, and stays quiet on applied settings', () => {
  const r = runChecks(healthy({ config: { ...config, agent: { build: 'antigravity' }, agents_given: ['agents.qa.security.model'] } }));
  const w = byId(r, 'agents.settings');
  assert.equal(w.status, 'warn');
  assert.match(w.message, /agents\.qa\.security\.model is not applied with this agent/);
  assert.equal(byId(runChecks(healthy({ config: { ...config, agent: { build: 'claude' }, agents_given: ['agents.dev.model'] } })), 'agents.settings'), undefined, 'Claude with every setting applied: no warning');

  const applied = loadConfig('agent:\n  build: antigravity\nlimits:\n  run_max_tokens: 2000000\nplatform: flutter-android\nagents:\n  antigravity:\n    main:\n      model: gemini-4-neon\n      effort: high\n    dev:\n      model: inherit\n').config;
  assert.equal(byId(runChecks(healthy({ config: applied })), 'agents.settings'), undefined, 'applied Antigravity settings produce no warning');
  assert.equal(byId(runChecks(healthy({ config: applied })), 'agents.main-effort-conflict'), undefined);

  const conflict = loadConfig('agent:\n  build: antigravity\nlimits:\n  run_max_tokens: 2000000\nplatform: flutter-android\nagents:\n  antigravity:\n    main:\n      model: gemini-4-neon-high\n      effort: low\n').config;
  const cw = byId(runChecks(healthy({ config: conflict })), 'agents.main-effort-conflict');
  assert.equal(cw.status, 'warn');
  assert.match(cw.message, /gemini-4-neon-high.*conflicts with effort "low"/);
});

test('Scenario: Antigravity with settings - the only finding that the lenses add is the warning that the settings are not applied', () => {
  const base = runChecks(healthy({ config: { ...config, agent: { build: 'antigravity' } }, lensAgentsMissing: [] }));
  const given = runChecks(healthy({ config: { ...config, agent: { build: 'antigravity' }, agents_given: ['agents.dev.model', 'agents.qa.interface.effort'] }, lensAgentsMissing: [] }));
  const ids = new Set(base.map((c) => c.id));
  const added = given.filter((c) => !ids.has(c.id));
  assert.deepEqual(added.map((c) => c.id), ['agents.settings']);
  assert.equal(added[0].status, 'warn');
  assert.equal(given.filter((c) => c.status === 'fail').length, base.filter((c) => c.status === 'fail').length, 'nothing new fails');
});

test('Scenario: A plugin without a lens agent - doctor names it and says to update the plugin', () => {
  const missing = byId(runChecks(healthy({ lensAgentsMissing: ['security'] })), 'qa.lens-agents');
  assert.equal(missing.status, 'fail');
  assert.match(missing.message, /lacks the QA lens agent qa-security/);
  assert.match(missing.fix, /update the plugin/);
  assert.equal(byId(runChecks(healthy({ lensAgentsMissing: [] })), 'qa.lens-agents').status, 'pass');
});

test('the profile of each platform resolves for every lens', () => {
  assert.equal(byId(runChecks(healthy()), 'qa.lens-profile.app')?.status ?? 'pass', 'pass');
});

test('Scenario: A stale reference - a file that still names relevo:qa is reported with what replaced it, and relevo:qa-code is not stale', () => {
  const r = runChecks(healthy({ staleQaReferences: ['CLAUDE.md'] }));
  const w = byId(r, 'qa.stale-reference.CLAUDE.md');
  assert.equal(w.status, 'warn');
  assert.match(w.fix, /relevo:qa-spec, relevo:qa-security, relevo:qa-code, relevo:qa-interface and relevo:qa-bugs/);
  const wf = runChecks(healthy({ workflows: { ...healthy().workflows, 'relevo-go.yml': { present: true, enabled: true, text: 'allowed: relevo:qa and more' } } }));
  assert.equal(byId(wf, 'qa.stale-reference.relevo-go.yml').status, 'warn');
  const fine = runChecks(healthy({ workflows: { ...healthy().workflows, 'relevo-go.yml': { present: true, enabled: true, text: 'relevo:qa-code relevo:qa-spec' } } }));
  assert.equal(byId(fine, 'qa.stale-reference.relevo-go.yml'), undefined);
});

// ---- the interface (interface-decisions-upfront)
test('Scenario: design.system points to a path that does not exist - a failure that names the key and the path', () => {
  const r = runChecks(healthy({ designSystemMissing: [{ key: 'tokens', entry: 'lib/theme' }] }));
  const check = byId(r, 'interface.design-system.tokens');
  assert.equal(check.status, 'fail');
  assert.match(check.message, /design\.system\.tokens points to "lib\/theme"/);
  assert.equal(byId(runChecks(healthy({ designSystemMissing: [] })), 'interface.design-system.tokens'), undefined);
});

const ruleOf = (over = {}) => ({ id: 'brand-logo', category: 'brand', title: 'Logo', principle: 'p', applies: 'all', weight: 'advisory', check: 'person', core: false, touches: ['images'], ask: 'q', build: 'b', review: 'r', examples: [], source: { work: 'this project', numbers: [] }, ...over });

test('Scenario: .relevo/interface.json - valid, with a missing field, or trying to lower a rule', () => {
  const file = (rules) => JSON.stringify({ rules });
  assert.equal(byId(runChecks(healthy({ interfaceFile: file([ruleOf()]) })), 'interface.rules-file').status, 'pass');
  const missing = ruleOf();
  delete missing.review;
  const bad = runChecks(healthy({ interfaceFile: file([missing]) })).filter((x) => x.id === 'interface.rules-file');
  assert.equal(bad[0].status, 'fail');
  assert.match(bad[0].message, /lacks "review"/);
  const lowered = runChecks(healthy({ interfaceFile: file([ruleOf({ id: 'color-contrast', weight: 'advisory', applies: 'all', core: true, category: 'accessibility' })]) })).filter((x) => x.id === 'interface.rules-file');
  assert.equal(lowered[0].status, 'warn');
  assert.match(lowered[0].message, /lowers the weight/);
  assert.equal(byId(runChecks(healthy({ interfaceFile: '{nope' })), 'interface.rules-file').status, 'fail');
  assert.equal(byId(runChecks(healthy({ interfaceFile: null })), 'interface.rules-file'), undefined);
});

test('Scenario: a platform with an interface and no browser automation - a note, never a failure', () => {
  const r = runChecks(healthy({ interfaceBrowser: { app: false } }));
  assert.equal(byId(r, 'interface.browser.app').status, 'warn');
  assert.equal(byId(runChecks(healthy({ interfaceBrowser: { app: true } })), 'interface.browser.app'), undefined);
});

test('Scenario: iOS review needs - simctl, a runtime and a booted simulator are checked on macOS, and a repository with no iOS platform is not asked', () => {
  const run = (ios, over = {}) => runChecks(healthy({ macos: true, ios, platformFacts: [flutterPlatform({ targets: { ios: 'xcrun' }, available: { xcrun: true }, ...over })] }));
  assert.equal(byId(run({ simctl: false, runtimes: 0, booted: 0 }), 'review.ios.app.simctl').status, 'warn');
  assert.equal(byId(run({ simctl: true, runtimes: 0, booted: 0 }), 'review.ios.app.runtime').status, 'warn');
  assert.equal(byId(run({ simctl: true, runtimes: 1, booted: 0 }), 'review.ios.app.booted').status, 'note');
  assert.equal(byId(run({ simctl: true, runtimes: 1, booted: 1 }), 'review.ios.app.booted').status, 'pass');
  assert.match(byId(run({ simctl: true, runtimes: 1, booted: null }), 'review.ios.app.booted').message, /could not be read/);
  const none = runChecks(healthy({ macos: true, platformFacts: [flutterPlatform()] }));
  assert.equal(none.some((r) => /^review\.ios\./.test(r.id)), false);
});

// ---------- run time limit

const goWith = (timeout) => Object.fromEntries(WORKFLOW_FILES.map((name) => [name, name === 'relevo-go.yml'
  ? { present: true, enabled: true, text: `jobs:\n  decide:\n    runs-on: ubuntu-latest\n    timeout-minutes: 10\n  build:\n    runs-on: ubuntu-latest\n    timeout-minutes: ${timeout}\n  requeue:\n    timeout-minutes: 5\n` }
  : { present: true, enabled: true }]));
const withMinutes = (max, timeout) => healthy({ workflows: goWith(timeout), config: loadConfig(`limits:\n  run_max_cost: 5\n  run_max_minutes: ${max}\n${CONFIG_TEXT.replace('limits:\n  run_max_cost: 5\n', '')}`).config });

test('Scenario: The setting is too close to the job timeout - doctor warns and says how to fix it', () => {
  const r = byId(runChecks(withMinutes(58, 60)), 'execution.run-minutes');
  assert.equal(r.status, 'warn');
  assert.match(r.message, /limits\.run_max_minutes is 58, but the build job .* after 60 minutes/);
  assert.match(r.fix, /to 55 or less, or raise timeout-minutes .* to 63 or more/);
});

test('Scenario: The setting leaves room - doctor says nothing about it', () => {
  assert.equal(byId(runChecks(withMinutes(50, 60)), 'execution.run-minutes'), undefined);
  assert.equal(byId(runChecks(withMinutes(55, 60)), 'execution.run-minutes'), undefined, 'exactly five minutes of margin is enough');
});

test('Scenario: The timeout of the build job is read from the build job only', () => {
  assert.equal(buildTimeoutMinutes('jobs:\n  decide:\n    timeout-minutes: 10\n  build:\n    runs-on: x\n    timeout-minutes: 60 # the limit\n'), 60);
  assert.equal(buildTimeoutMinutes('jobs:\n  build:\n    runs-on: x\n  requeue:\n    timeout-minutes: 5\n'), null, 'the next job is not the build job');
  assert.equal(buildTimeoutMinutes(undefined), null);
});

test('Scenario: No go workflow installed, or no timeout to read - doctor says nothing about the run time', () => {
  assert.equal(byId(runChecks(healthy()), 'execution.run-minutes'), undefined, 'the healthy fixture has no text');
  const absent = healthy({ workflows: Object.fromEntries(WORKFLOW_FILES.map((f) => [f, { present: f !== 'relevo-go.yml', enabled: true }])) });
  assert.equal(byId(runChecks(absent), 'execution.run-minutes'), undefined);
});

// ---------- environment checks (#123)

const runsOnFile = (runsOn) => ({ present: true, enabled: true, text: `jobs:\n  build:\n    runs-on: ${runsOn}\n` });
const withWorkflow = (runsOn) => ({ ...healthy().workflows, 'relevo-go.yml': runsOnFile(runsOn) });
const SELF = loadConfig('runner:\n  labels: [self-hosted, linux]\n').config;

test('Scenario: Linked repository not readable - names the repository and the two ways out', () => {
  const r = byId(runChecks(healthy({ links: [{ repo: 'acme/design', reachable: false, private: null }], secrets: ['RELEVO_LINKS_TOKEN'] })), 'links.acme/design');
  assert.equal(r.status, 'fail');
  assert.match(r.message, /acme\/design/);
  assert.match(r.fix, /RELEVO_LINKS_TOKEN/);
  assert.match(r.fix, /copy the file/);
});

test('Scenario: Private linked repository with the secret present - the token scope is a note', () => {
  const results = runChecks(healthy({ links: [{ repo: 'acme/api', reachable: true, private: true }], secrets: ['RELEVO_LINKS_TOKEN'] }));
  const n = byId(results, 'links.token-scope');
  assert.equal(n.status, 'note');
  assert.match(n.message, /acme\/api/);
  assert.match(n.message, /never reads the value/);
  const publicOnly = runChecks(healthy({ links: [{ repo: 'acme/api', reachable: true, private: false }], secrets: ['RELEVO_LINKS_TOKEN'] }));
  assert.equal(byId(publicOnly, 'links.token-scope'), undefined);
});

test('Scenario: Variable overrides the file - doctor prints both runners and says the variable wins', () => {
  const results = runChecks(healthy({
    config: SELF,
    workflows: withWorkflow("${{ vars.RELEVO_RUNNER || 'ubuntu-latest' }}"),
    runnerVariables: { RELEVO_RUNNER: { value: 'ubuntu-latest' } },
  }));
  const w = byId(results, 'automation.runner.variable.RELEVO_RUNNER');
  assert.equal(w.status, 'warn');
  assert.match(w.message, /\[ubuntu-latest\]/);
  assert.match(w.message, /\[self-hosted, linux\]/);
  assert.match(w.message, /the variable wins/);
  assert.equal(byId(results, 'automation.runner'), undefined);
});

test('Scenario: Variable unset - the fallback of the workflow is the effective runner', () => {
  const results = runChecks(healthy({
    config: SELF,
    workflows: withWorkflow("${{ vars.RELEVO_RUNNER || 'ubuntu-latest' }}"),
    runnerVariables: { RELEVO_RUNNER: { value: null } },
  }));
  const w = byId(results, 'automation.runner.variable.RELEVO_RUNNER');
  assert.equal(w.status, 'warn');
  assert.match(w.message, /not set/);
});

test('Scenario: Variable matches - a passed check', () => {
  const results = runChecks(healthy({
    workflows: withWorkflow("${{ vars.RELEVO_RUNNER || 'ubuntu-latest' }}"),
    runnerVariables: { RELEVO_RUNNER: { value: '["ubuntu-latest"]' } },
  }));
  assert.equal(byId(results, 'automation.runner').status, 'pass');
});

test('Scenario: Variable cannot be read - the effective runner is not reported as correct', () => {
  const results = runChecks(healthy({
    workflows: withWorkflow("${{ vars.RELEVO_RUNNER || 'ubuntu-latest' }}"),
    runnerVariables: { RELEVO_RUNNER: { unreadable: true } },
  }));
  const n = byId(results, 'automation.runner.variable');
  assert.equal(n.status, 'note');
  assert.match(n.message, /not checked/);
  assert.equal(byId(results, 'automation.runner'), undefined);
});

test('The variables read by runs-on are found by name', async () => {
  const { runnerVariableNames } = await import('../scripts/lib/doctor.mjs');
  assert.deepEqual(runnerVariableNames(withWorkflow("${{ fromJSON(vars.RELEVO_RUNNER || '[\"ubuntu-latest\"]') }}")), ['RELEVO_RUNNER']);
  assert.deepEqual(runnerVariableNames(withWorkflow('ubuntu-latest')), []);
});

const CHANGELOG = '# Changelog\n\n## [Unreleased]\n\n## [0.14.4] - 2026-11-03\n\n### Fixed\n\n- **The queue starts when a build ends.** Before, it waited.\n\n## [0.14.3] - 2026-11-02\n\n- Something in 0.14.3.\n\n## [0.14.2] - 2026-11-01\n\n- Old.\n';
const pins = (v) => ({ 'relevo-go.yml': v, 'relevo-queue.yml': v });

test('Scenario: Pin older than published - warns and names what the newer versions fix', () => {
  const r = byId(runChecks(healthy({ pluginPins: pins('0.14.2'), publishedVersion: '0.14.4', changelog: CHANGELOG })), 'automation.plugin-latest');
  assert.equal(r.status, 'warn');
  assert.match(r.message, /0\.14\.2/);
  assert.match(r.message, /0\.14\.4: The queue starts when a build ends/);
  assert.match(r.message, /0\.14\.3/);
  assert.doesNotMatch(r.message, /Old\./);
});

test('Scenario: Pin is current - a passed check', () => {
  assert.equal(byId(runChecks(healthy({ pluginPins: pins('0.14.4'), publishedVersion: '0.14.4' })), 'automation.plugin-latest').status, 'pass');
});

test('Scenario: Registry unreachable - the comparison is skipped with a note, never a warning', () => {
  const r = byId(runChecks(healthy({ pluginPins: pins('0.14.2'), publishedVersion: null })), 'automation.plugin-latest');
  assert.equal(r.status, 'note');
  assert.match(r.message, /could not be read/);
});

test('Stale pin with no changelog on disk - points to the changelog instead of inventing text', () => {
  const r = byId(runChecks(healthy({ pluginPins: pins('0.14.2'), publishedVersion: '0.14.4', changelog: null })), 'automation.plugin-latest');
  assert.equal(r.status, 'warn');
  assert.match(r.message, /read the changelog of 0\.14\.4/);
});

test('Scenario: No required checks - the base branch warns because ship relies on them', () => {
  const r = byId(runChecks(healthy({ protection: { base: PROTECTED, release: PROTECTED } })), 'repo.protection.checks');
  assert.equal(r.status, 'warn');
  assert.match(r.message, /`ship` relies on them/);
});

test('Scenario: Checks required - a passed check', () => {
  assert.equal(byId(runChecks(healthy()), 'repo.protection.checks').status, 'pass');
});

test('Scenario: No permission to read protection - could not be checked, never fine', () => {
  const results = runChecks(healthy({ protectionError: 'HTTP 403: Resource not accessible' }));
  assert.equal(byId(results, 'repo.protection').status, 'warn');
  assert.match(byId(results, 'repo.protection').message, /not checked/);
  assert.equal(byId(results, 'repo.protection.checks'), undefined);
});

test('gatherFacts reads the published version only when a workflow pins one, and the runner variable, with reads only', () => {
  const calls = [];
  const npmCalls = [];
  const workflow = "env:\n  RELEVO_VERSION: 0.14.2\njobs:\n  build:\n    runs-on: ${{ vars.RELEVO_RUNNER || 'ubuntu-latest' }}\n";
  const gh = readOnlyGh((args) => {
    calls.push(args.join(' '));
    const path = args[args.length - 1];
    if (/actions\/variables\/RELEVO_RUNNER/.test(path)) return JSON.stringify({ value: 'ubuntu-latest' });
    if (/contents\/\.github\/workflows\/relevo-go\.yml/.test(path)) return JSON.stringify({ content: Buffer.from(workflow).toString('base64') });
    if (/contents\/\.github\/workflows\?/.test(path)) return JSON.stringify([{ name: 'relevo-go.yml' }]);
    if (/^repos\/o\/r$/.test(path)) return JSON.stringify({ default_branch: 'main' });
    throw Object.assign(new Error('404 Not Found'), { stderr: '404 Not Found' });
  });
  const tool = (name, args) => {
    if (name === 'npm') { npmCalls.push(args); return '0.14.4\n'; }
    if (name === 'gh' && args[0] === 'auth') return '';
    if (name === 'gh') return '1';
    throw new Error('none');
  };
  const base = { repo: 'o/r', tool, gh, exists: () => false, read: () => '', listDir: () => [], skillDirs: [], git: () => '', readUser: () => null, restrictedFiles: () => [], root: '.', adapters: () => [] };
  const facts = gatherFacts(base);
  assert.equal(facts.publishedVersion, '0.14.4');
  assert.match(npmCalls[0].join(' '), /--fetch-timeout/);
  assert.deepEqual(facts.runnerVariables, { RELEVO_RUNNER: { value: 'ubuntu-latest' } });
  assert.deepEqual(calls.filter((c) => /-X|--method|-f /.test(c)), []);
  // No pin, no registry call.
  npmCalls.length = 0;
  const none = gatherFacts({ ...base, gh: readOnlyGh(() => { throw new Error('404 Not Found'); }) });
  assert.equal(none.publishedVersion, null);
  assert.deepEqual(npmCalls, []);
});

test('A plain runner variable is one label, as GitHub reads it', () => {
  const results = runChecks(healthy({ config: SELF, workflows: withWorkflow('${{ vars.RELEVO_RUNNER }}'), runnerVariables: { RELEVO_RUNNER: { value: 'self-hosted, linux' } } }));
  assert.equal(byId(results, 'automation.runner.variable.RELEVO_RUNNER').status, 'warn', 'one label "self-hosted, linux" is not [self-hosted, linux]');
});

test('A variable that is not set and has no fallback is reported as not judged, with the right reason', () => {
  const n = byId(runChecks(healthy({ workflows: withWorkflow('${{ vars.RELEVO_RUNNER }}'), runnerVariables: { RELEVO_RUNNER: { value: null } } })), 'automation.runner.unparsed');
  assert.equal(n.status, 'note');
  assert.match(n.message, /unset with no fallback/);
});

test('Stale pin with an installed plugin that is itself behind - the fix updates the plugin first and the note says where the changelog stops', () => {
  const r = byId(runChecks(healthy({ pluginPins: pins('0.14.2'), pluginVersion: '0.14.3', publishedVersion: '0.14.4', changelog: CHANGELOG })), 'automation.plugin-latest');
  assert.match(r.fix, /update the installed plugin first/);
  assert.match(r.message, /changelog here stops at 0\.14\.3/);
});

// ---------- Doctor reports an old pin of an action in a workflow (issue #132)

const GO_WITH = (uses) => `# relevo-template: 0.14.5\nenv:\n  RELEVO_VERSION: '0.14.5'\njobs:\n  build:\n    steps:\n${uses.map((u) => `      - uses: ${u}\n`).join('')}`;
const pinsOf = (text) => gatherFacts(probes({ localFiles: { 'relevo-go.yml': text }, remote: { 'relevo-go.yml': text } })).actionPins;
const actionCheck = (text) => byId(runChecks({ ...healthy(), actionPins: pinsOf(text) }), 'automation.action-pins');

test('Scenario: An older workflow - doctor warns with the file, the line, the action and the reason, and says it changes nothing', () => {
  const text = GO_WITH(['actions/checkout@v4', 'actions/setup-node@v4']);
  const check = actionCheck(text);
  assert.equal(check.status, 'warn');
  assert.match(check.message, /relevo-go\.yml:7 actions\/checkout@v4, relevo-go\.yml:8 actions\/setup-node@v4 run on Node\.js 20/);
  assert.match(check.fix, /\/relevo:init/);
  assert.match(check.fix, /doctor changes nothing/);
});

test('Scenario: Current pins - a commit pin with its version, or a newer tag, passes', () => {
  const current = GO_WITH([
    'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
    'actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0',
    'actions/create-github-app-token@64ab729a6294000f5aa4a4bc0b73d1f32bc45510 # v3.3.0',
    'supabase/setup-cli@689adcfb80d947100a1eab127289b97d1fb07b13 # v3.2.0',
    'actions/checkout@v5',
  ]);
  assert.equal(actionCheck(current).status, 'pass');
});

test('Scenario: A pin chosen on purpose - an old tag or an old commit with its version is reported every time and never edited', () => {
  assert.equal(actionCheck(GO_WITH(['actions/create-github-app-token@v2'])).status, 'warn');
  assert.equal(actionCheck(GO_WITH(['supabase/setup-cli@v1'])).status, 'warn');
  assert.equal(actionCheck(GO_WITH(['actions/checkout@8e5e7e5ab8b370d6c329ec480221332ada57f0ab # v4.2.2'])).status, 'warn', 'a commit is judged by the version it names');
  assert.equal(actionCheck(GO_WITH(['actions/checkout@8e5e7e5ab8b370d6c329ec480221332ada57f0ab'])).status, 'pass', 'a commit that names no version cannot be judged, so it is not reported');
});

test('an action that the templates do not use, a commented example and no workflow at all give no warning', () => {
  assert.equal(actionCheck(GO_WITH(['subosito/flutter-action@v2', 'acme/own-action@v1'])).status, 'pass');
  const commented = '# relevo-template: 0.14.5\njobs:\n  build:\n    steps:\n      #   uses: actions/setup-node@v4\n      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1\n';
  assert.equal(actionCheck(commented).status, 'pass');
  assert.equal(byId(runChecks({ ...healthy(), actionPins: [] }), 'automation.action-pins'), undefined);
});

// --- The former name of the failed-build label ---

test('Scenario: The former label is still there - doctor fails, names the label and says to run /relevo:init', () => {
  const res = runChecks(healthy({ labels: [...allLabels, 'relevo:qa-failed'] }));
  const r = byId(res, 'repo.labels.former');
  assert.equal(r.status, 'fail');
  assert.match(r.message, /relevo:qa-failed/);
  assert.match(r.message, /relevo:build-failed/);
  assert.match(r.fix, /\/relevo:init/);
  assert.equal(exitCode(res), 1);
});

test('Scenario: A workflow still names it - doctor fails, names the file and says to update the workflow with /relevo:init', () => {
  const old = readFileSync(new URL('./fixtures/workflows/relevo-go-0.12.0.yml', import.meta.url), 'utf8');
  const wf = { ...healthy().workflows, 'relevo-go.yml': { present: true, enabled: true, text: old } };
  const res = runChecks(healthy({ workflows: wf }));
  const r = byId(res, 'automation.workflow-label');
  assert.equal(r.status, 'fail');
  assert.match(r.message, /relevo-go\.yml/);
  assert.match(r.message, /relevo:qa-failed/);
  assert.match(r.fix, /\/relevo:init/);
});

test('Scenario: Nothing left - a migrated repository reports nothing about the former label', () => {
  const current = readFileSync(new URL('../templates/workflows/relevo-go.yml', import.meta.url), 'utf8');
  const wf = { ...healthy().workflows, 'relevo-go.yml': { present: true, enabled: true, text: current } };
  const res = runChecks(healthy({ workflows: wf }));
  assert.equal(byId(res, 'repo.labels.former'), undefined);
  assert.equal(byId(res, 'automation.workflow-label'), undefined);
});

// --- split-ready-and-go: the trigger of the workflow, a stray local mark, and what the go label does

const goWorkflow = (text, over = {}) => healthy({ workflows: { ...healthy().workflows, 'relevo-go.yml': { present: true, enabled: true, text } }, ...over });

test('Scenario: Workflow of an earlier version - a go workflow that starts on ready fails, names the file and points to init', () => {
  const old = readFileSync(new URL('./fixtures/workflows/relevo-go-0.12.0.yml', import.meta.url), 'utf8');
  const res = runChecks(goWorkflow(old));
  const r = byId(res, 'automation.workflow-trigger');
  assert.equal(r.status, 'fail');
  assert.match(r.message, /relevo-go\.yml/);
  assert.match(r.message, /starts when relevo:ready is applied/);
  assert.match(r.message, /approving an issue would start a build/);
  assert.match(r.fix, /\/relevo:init/);
  assert.equal(exitCode(res), 1);
});

test('Scenario: Current workflow - the template starts on the effective go label and doctor reports nothing about it', () => {
  const current = readFileSync(new URL('../templates/workflows/relevo-go.yml', import.meta.url), 'utf8');
  assert.equal(byId(runChecks(goWorkflow(current)), 'automation.workflow-trigger'), undefined);
  assert.equal(byId(runChecks(goWorkflow(null)), 'automation.workflow-trigger'), undefined, 'a workflow whose text is unknown says nothing');
});

test('Scenario: Renamed go label - the workflow starts on relevo:go while labels.go is team:build: doctor fails and names the label', () => {
  const current = readFileSync(new URL('../templates/workflows/relevo-go.yml', import.meta.url), 'utf8');
  const renamed = { ...config, labels: { ...config.labels, go: 'team:build' } };
  const r = byId(runChecks(goWorkflow(current, { config: renamed, labels: [...allLabels, 'team:build'] })), 'automation.workflow-trigger');
  assert.equal(r.status, 'fail');
  assert.match(r.message, /starts when relevo:go is applied/);
  assert.match(r.fix, /team:build/);
  const fixed = current.replace("github.event.label.name == 'relevo:go'", "github.event.label.name == 'team:build'");
  assert.equal(byId(runChecks(goWorkflow(fixed, { config: renamed, labels: [...allLabels, 'team:build'] })), 'automation.workflow-trigger'), undefined);
});

test('Scenario: Stray label - an open issue with local and without building is a warning that names it', () => {
  const r = byId(runChecks(healthy({ strayLocal: [42, 43] })), 'repo.local-label');
  assert.equal(r.status, 'warn');
  assert.match(r.message, /#42, #43/);
  assert.match(r.message, /applied by a local build and does not keep the cloud from building/);
  assert.ok(r.fix.length > 0);
});

test('Scenario: Local build in progress - no stray issue, nothing reported', () => {
  assert.equal(byId(runChecks(healthy({ strayLocal: [] })), 'repo.local-label'), undefined);
  assert.equal(byId(runChecks(healthy()), 'repo.local-label'), undefined);
});

test('Scenario: No credential - with the workflow installed, doctor says a go label only produces the local-run comment', () => {
  assert.match(byId(runChecks(healthy({ secrets: [] })), 'execution.cloud').message, /a go label only produces the comment of a local run/);
});

test('the four sentences about the go label: starts a build, waits, only comments, has no effect', () => {
  const noWorkflow = healthy({ workflows: Object.fromEntries(WORKFLOW_FILES.map((f) => [f, { present: false, enabled: null }])) });
  const messages = [healthy(), healthy({ cloudVariable: 'off' }), healthy({ secrets: [] }), noWorkflow].map((f) => byId(runChecks(f), 'execution.cloud').message);
  assert.match(messages[0], /starts a cloud build/);
  assert.match(messages[1], /waits on the issue until the cloud resumes/);
  assert.match(messages[2], /only produces the comment of a local run/);
  assert.match(messages[3], /has no effect/);
});

test('gatherFacts reads the open issues with the local label and keeps those without building', () => {
  const api = {
    'repos/o/r': { default_branch: 'main' },
    'repos/o/r/labels?per_page=100': [[{ name: 'relevo:local' }, { name: 'relevo:building' }]],
    'repos/o/r/issues?state=open&labels=relevo%3Alocal&per_page=100': [[
      { number: 42, labels: [{ name: 'relevo:ready' }, { name: 'relevo:local' }] },
      { number: 43, labels: [{ name: 'relevo:building' }, { name: 'relevo:local' }] },
      { number: 44, labels: [{ name: 'relevo:local' }], pull_request: {} },
    ]],
  };
  const files = { 'relevo.yml': 'limits:\n  run_max_cost: 5\n' };
  const f = gatherFacts({
    tool: () => 'ok',
    gh: (args) => { const path = args[args.length - 1]; if (!(path in api)) throw new Error('HTTP 404'); return JSON.stringify(api[path]); },
    exists: (p) => p in files, read: (p) => files[p], listDir: () => [], skillDirs: [], repo: 'o/r',
  });
  assert.deepEqual(f.strayLocal, [42]);
});

test('the doctor skill names the two new checks', () => {
  const skill = readFileSync(new URL('../skills/doctor/SKILL.md', import.meta.url), 'utf8');
  assert.match(skill, /`automation\.workflow-trigger`/);
  assert.match(skill, /`repo\.local-label`/);
});

// ---- the bugs lens (add-qa-bugs-lens)

test('Scenario: A plugin without the bugs lens - doctor names it and says to update the plugin', () => {
  const missing = byId(runChecks(healthy({ lensAgentsMissing: ['bugs'] })), 'qa.lens-agents');
  assert.equal(missing.status, 'fail');
  assert.match(missing.message, /lacks the QA lens agent qa-bugs/);
  assert.match(missing.fix, /update the plugin/);
  assert.match(byId(runChecks(healthy({ lensAgentsMissing: [] })), 'qa.lens-agents').message, /the plugin has the 5 QA lens agents/);
});

test('Scenario: The lens blocks, is off or is the default - doctor notes the first two and says nothing of the third', () => {
  const withMode = (bugs) => byId(runChecks(healthy({ config: { ...config, qa: { ...(config.qa ?? {}), bugs } } })), 'qa.bugs-mode');
  assert.equal(withMode('blocking').status, 'note');
  assert.match(withMode('blocking').message, /CONFIRMED/);
  assert.equal(withMode('off').status, 'note');
  assert.match(withMode('off').message, /does not run/);
  assert.equal(withMode('advisory'), undefined);
  assert.equal(byId(runChecks(healthy()), 'qa.bugs-mode'), undefined);
});

// ---------- a review adapter the repository declares

const DECLARED_REVIEW = '  adapter: api\n  log: compose:postgres,auth\n  test: npm run --silent test:integration\n  needs: [nhost, docker]\n';
const declaredProfile = (review) => `---\nstack: pocketbase\ncommands:\n  analyze: npm run --silent analyze\n  test: npm run --silent test:integration\ntools: [node]\nreview:\n${review}---\n\n# Nhost\n`;
function declaredFacts({ review = DECLARED_REVIEW, mode = 'off', found = { nhost: true, docker: true }, daemon = true, calls = [] } = {}) {
  const text = `limits:\n  run_max_cost: 5\n${mode === 'off' ? '' : `review:\n  autopilot: ${mode}\n`}platforms:\n  backend:\n    stack: pocketbase\n    path: backend\n`;
  const files = { 'relevo.yml': text, '.relevo/stacks/pocketbase.md': declaredProfile(review) };
  return gatherFacts({
    tool: (name, args) => { calls.push([name, ...args].join(' ')); if (name === 'docker' && args[0] === 'info' && !daemon) throw new Error('the daemon does not answer'); return 'ok'; },
    onPath: (name) => Boolean(found[name]),
    gh: () => { throw new Error('no network'); },
    exists: (p) => p in files, read: (p) => files[p], listDir: () => [], skillDirs: [], repo: null,
  });
}
const declaredChecks = (f) => runChecks({ ...healthy(), ...f, config: f.config });

test('Scenario: Missing tool of a declared adapter - doctor warns naming review.needs and the tool, with how to install it', () => {
  const r = byId(declaredChecks(declaredFacts({ found: { nhost: false, docker: true } })), 'review.needs.backend.nhost');
  assert.equal(r.status, 'warn');
  assert.match(r.message, /review\.needs lists nhost/);
  assert.match(r.fix, /install nhost/);
});

test('Scenario: Docker stopped under a declared adapter - doctor warns that the engine is stopped and says to start it', () => {
  const r = byId(declaredChecks(declaredFacts({ daemon: false })), 'review.needs.backend.docker');
  assert.equal(r.status, 'warn');
  assert.match(r.message, /engine is stopped/);
  assert.match(r.fix, /start Docker/);
});

test('Scenario: Everything in place - the declared adapter passes and doctor says the review is declared by the repository', () => {
  const calls = [];
  const f = declaredFacts({ calls });
  const results = declaredChecks(f);
  assert.deepEqual(f.platformFacts[0].declared, { needs: [{ tool: 'nhost', ok: true }, { tool: 'docker', ok: true, cliOk: true }], filter: false });
  assert.equal(byId(results, 'review.declared.backend').status, 'pass');
  assert.match(byId(results, 'review.declared.backend').message, /declared by \.relevo\/stacks\/pocketbase\.md/);
  assert.equal(results.filter((r) => r.id.startsWith('review.needs.')).length, 0);
  assert.ok(!calls.some((c) => c.startsWith('nhost')), 'a tool the repository names is looked for on the PATH, never run');
});

test('Scenario: No declared adapter - doctor adds none of these checks', () => {
  const results = runChecks(healthy());
  assert.equal(results.filter((r) => r.id.startsWith('review.needs.') || r.id.startsWith('review.declared.')).length, 0);
});

test('Scenario: Invalid declaration - doctor reports the profile as invalid and names the key', () => {
  const noTest = byId(declaredChecks(declaredFacts({ review: '  adapter: api\n  log: compose:postgres\n' })), 'platform.backend.profile');
  assert.equal(noTest.status, 'fail');
  assert.match(noTest.message, /review\.test/);
  const remote = byId(declaredChecks(declaredFacts({ review: '  adapter: api\n  log: compose:postgres\n  test: curl https://api.example.com/health\n' })), 'platform.backend.profile');
  assert.equal(remote.status, 'fail');
  assert.match(remote.message, /review\.test/);
});

test('Scenario: Ignored declaration on a shipped stack - doctor warns that the plugin keeps its adapter', () => {
  const files = { 'relevo.yml': 'limits:\n  run_max_cost: 5\nplatforms:\n  api:\n    stack: laravel\n', '.relevo/stacks/laravel.md': '---\nstack: laravel\nreview:\n  adapter: api\n  needs: [docker]\n---\n' };
  const f = gatherFacts({ tool: () => 'ok', gh: () => { throw new Error('no network'); }, exists: (p) => p in files, read: (p) => files[p], listDir: () => [], skillDirs: [], repo: null });
  const results = declaredChecks(f);
  for (const key of ['review.adapter', 'review.needs']) {
    const w = byId(results, `platform.api.ignored.${key}`);
    assert.equal(w.status, 'warn');
    assert.match(w.fix, new RegExp(`remove ${key.replace('.', '\\.')} from \\.relevo/stacks/laravel\\.md`));
  }
  assert.equal(results.filter((r) => r.id.startsWith('review.needs.')).length, 0, 'the declaration of a shipped stack is not checked: the plugin ignores it');
});

test('Scenario: Autopilot with a declared adapter - a {filter} passes, no {filter} is a note, and off adds no check', () => {
  const withFilter = DECLARED_REVIEW.replace('test:integration', 'test:integration -- {filter}');
  const pass = autopilotChecks(declaredFacts({ mode: 'precheck', review: withFilter }));
  assert.equal(byId(pass, 'autopilot.backend.adapter').status, 'pass');
  assert.match(byId(pass, 'autopilot.backend.adapter').message, /running the test that covers it/);
  assert.equal(pass.some((r) => r.status === 'warn'), false, 'no longer says that a driven review is not available');
  const noFilter = autopilotChecks(declaredFacts({ mode: 'verify' }));
  assert.equal(byId(noFilter, 'autopilot.backend.filter').status, 'note');
  assert.match(byId(noFilter, 'autopilot.backend.filter').message, /marks no line by itself.*whole suite once at the end/);
  assert.equal(noFilter.some((r) => r.id === 'autopilot.backend.adapter'), false);
  assert.equal(autopilotChecks(declaredFacts({ mode: 'off' })).length, 0);
});

test('doctor looks for the tools of review.needs through the probe onPath when there is one, and runs no tool for them', () => {
  const calls = [];
  declaredFacts({ calls, found: { nhost: true, docker: true } });
  assert.deepEqual(calls.filter((c) => c.startsWith('docker')), ['docker info']);
});

// ---- the plugin's nhost stack (nhost-review-adapter)

function nhostFacts({ own = null, found = { docker: true, npm: true, node: true }, mode = 'off' } = {}) {
  const text = `limits:\n  run_max_cost: 5\n${mode === 'off' ? '' : `review:\n  autopilot: ${mode}\n`}platforms:\n  backend:\n    stack: nhost\n    path: backend\n`;
  const files = { 'relevo.yml': text, ...(own ? { '.relevo/stacks/nhost.md': own } : {}) };
  return gatherFacts({
    tool: () => 'ok', onPath: (name) => Boolean(found[name]), gh: () => { throw new Error('no network'); },
    exists: (p) => p in files, read: (p) => files[p], listDir: () => [], skillDirs: [], repo: null,
  });
}

test('Scenario: Doctor finds Docker missing - for the stack nhost the missing tool is reported with the fix', () => {
  const r = byId(declaredChecks(nhostFacts({ found: { docker: false, npm: true, node: true } })), 'review.needs.backend.docker');
  assert.equal(r.status, 'warn');
  assert.match(r.fix, /Docker/i);
});

test('Scenario: Doctor with an old full profile - a command that differs from the plugin is warned as ignored, with checks as the fix', () => {
  const own = '---\nstack: nhost\ncommands:\n  test: npm run --silent test:integration\n---\n';
  const results = declaredChecks(nhostFacts({ own }));
  const w = results.find((x) => x.id === 'platform.backend.ignored.commands.test');
  assert.ok(w, results.map((x) => x.id).join(' '));
  assert.equal(w.status, 'warn');
  assert.match(w.fix, /checks/);
});

// ---- the errors a repository expects (expected-errors-review)

const NHOST_OWN = (list) => `---\nstack: nhost\nreview:\n  expected_errors: ${list}\n---\n`;

test('Scenario: Declared patterns - doctor notes how many and that a waiver stays the person\'s decision', () => {
  const n = byId(declaredChecks(nhostFacts({ own: NHOST_OWN('[permiso_denegado, bitacora_inmutable]') })), 'review.expected_errors.backend');
  assert.equal(n.status, 'note');
  assert.match(n.message, /2 expected-error patterns declared in review\.expected_errors/);
  assert.match(n.message, /waiver stays your decision/);
});

test('Scenario: Not set - doctor adds no check for expected errors', () => {
  assert.equal(byId(declaredChecks(nhostFacts()), 'review.expected_errors.backend'), undefined);
});

test('Scenario: Invalid entry - doctor reports the profile as invalid and names the key', () => {
  const results = declaredChecks(nhostFacts({ own: NHOST_OWN('[FATAL]') }));
  assert.ok(results.some((r) => r.status === 'fail' && /review\.expected_errors/.test(r.message)), JSON.stringify(results.filter((r) => r.status === 'fail')));
});

test('Scenario: Ignored on a shipped stack - doctor warns that the key is ignored', () => {
  const f = apiFacts({ files: { 'apps/api/vendor/autoload.php': '', '.relevo/stacks/laravel.md': '---\nstack: laravel\nreview:\n  expected_errors: [permiso_denegado]\n---\n' } });
  const w = idIn(runChecks({ ...healthy(), ...f, config: f.config }), 'platform.api.ignored.review.expected_errors');
  assert.equal(w.status, 'warn');
  assert.match(w.message, /ignored/);
});

// ---- the fatal messages a repository expects (declare-expected-fatals)

const NHOST_FATALS = (list) => `---\nstack: nhost\nreview:\n  expected_fatals: ${list}\n---\n`;
const AUTOVACUUM_FATAL = 'terminating autovacuum process due to administrator command';

test('Scenario: Declared fatals - doctor notes how many and that a waiver stays the person\'s decision', () => {
  const n = byId(declaredChecks(nhostFacts({ own: NHOST_FATALS(`[${AUTOVACUUM_FATAL}]`) })), 'review.expected_fatals.backend');
  assert.equal(n.status, 'note');
  assert.match(n.message, /1 expected-fatal message declared in review\.expected_fatals/);
  assert.match(n.message, /whole message equals one/);
  assert.match(n.message, /waiver stays your decision/);
});

test('Scenario: Fatals not set - doctor adds no check for expected fatals', () => {
  assert.equal(byId(declaredChecks(nhostFacts()), 'review.expected_fatals.backend'), undefined);
});

test('Scenario: Invalid fatal entry - doctor reports the profile as invalid and names the key', () => {
  const results = declaredChecks(nhostFacts({ own: NHOST_FATALS('[PANIC: could not write]') }));
  assert.ok(results.some((r) => r.status === 'fail' && /review\.expected_fatals/.test(r.message)), JSON.stringify(results.filter((r) => r.status === 'fail')));
});

test('Scenario: Fatals ignored on a shipped stack - doctor warns that the key is ignored', () => {
  const f = apiFacts({ files: { 'apps/api/vendor/autoload.php': '', '.relevo/stacks/laravel.md': `---\nstack: laravel\nreview:\n  expected_fatals: [${AUTOVACUUM_FATAL}]\n---\n` } });
  const w = idIn(runChecks({ ...healthy(), ...f, config: f.config }), 'platform.api.ignored.review.expected_fatals');
  assert.equal(w.status, 'warn');
  assert.match(w.message, /ignored/);
});

// Spec: init-doctor, "Doctor checks the schema of the OpenSpec project".
const schemaOf = (config) => gatherFacts(probes({ localFiles: {}, remote: {}, files: config === null ? {} : { 'openspec/config.yaml': config } })).openspecSchema;

test('Scenario: The supported schema - spec-driven passes, with block scalars in the file, and a missing line is the OpenSpec default', () => {
  const fact = schemaOf('schema: spec-driven\ncontext: |\n  Tech stack: x\n  schema: not-this-one\nrules:\n  tasks:\n    - Keep short\n');
  assert.deepEqual(fact, { state: 'named', schema: 'spec-driven' });
  assert.equal(byId(runChecks(healthy({ openspecSchema: fact })), 'openspec.schema').status, 'pass');
  const none = schemaOf('context: |\n  hello\n');
  assert.deepEqual(none, { state: 'default', schema: 'spec-driven' });
  assert.equal(byId(runChecks(healthy({ openspecSchema: none })), 'openspec.schema').status, 'pass');
  assert.equal(byId(runChecks(healthy({ openspecSchema: schemaOf('schema: "spec-driven" # the default\n') })), 'openspec.schema').status, 'pass');
});

test('Scenario: Another schema - a failure that names it, with the fix', () => {
  const r = byId(runChecks(healthy({ openspecSchema: schemaOf('schema: custom-flow\n') })), 'openspec.schema');
  assert.equal(r.status, 'fail');
  assert.match(r.message, /"custom-flow"/);
  assert.match(r.fix, /schema: spec-driven/);
  assert.ok(failing(runChecks(healthy({ openspecSchema: schemaOf('schema: custom-flow\n') }))).includes('openspec.schema'));
});

test('Scenario: Unreadable configuration - the report says so and does not show a pass', () => {
  const unusable = schemaOf('schema:\ncontext: x\n');
  assert.deepEqual(unusable, { state: 'unreadable' });
  const r = byId(runChecks(healthy({ openspecSchema: unusable })), 'openspec.schema');
  assert.equal(r.status, 'warn');
  assert.match(r.message, /could not be read/);
  assert.match(r.fix, /schema: spec-driven/);
  const throwing = gatherFacts({ ...probes({ localFiles: {}, remote: {} }), exists: (p) => p === 'openspec/config.yaml' || p === 'relevo.yml', read: (p) => { if (p === 'openspec/config.yaml') throw new Error('EACCES'); return CONFIG_TEXT; } }).openspecSchema;
  assert.deepEqual(throwing, { state: 'unreadable' });
});

test('without an OpenSpec root there is no schema check: openspec.root already fails', () => {
  assert.equal(schemaOf(null), null);
  assert.equal(byId(runChecks(healthy({ openspecRoot: false, openspecSchema: null })), 'openspec.schema'), undefined);
});

test('Scenario: Skill installed in Antigravity global folder - doctor checks ~/.agents/skills and ~/.gemini/config/skills and reads frontmatter', () => {
  const home = '/home/alice';
  const dirs = defaultSkillDirs(home);
  assert.ok(dirs.includes(`${home}/.agents/skills`));
  assert.ok(dirs.includes(`${home}/.gemini/config/skills`));
  const files = {
    [`${home}/.gemini/config/skills/grilling/SKILL.md`]: '---\nname: grilling\ndisable-model-invocation: true\n---\n',
    [`${home}/.agents/skills/domain-modeling/SKILL.md`]: '---\nname: domain-modeling\n---\n',
    '.agents/skills/openspec-explore/SKILL.md': '---\nname: openspec-explore\n---\n',
  };
  const f = gatherFacts({
    ...probes({ localFiles: {}, remote: {} }),
    skillDirs: dirs,
    exists: (p) => p in files || Object.keys(files).some((k) => k.startsWith(`${p}/`)),
    read: (p) => files[p] ?? '',
  });
  for (const name of REQUIRED_SKILLS) assert.equal(f.skills[name], true, `${name} should be detected`);
  assert.ok(f.manualOnlySkills.includes('grilling'), 'frontmatter disable-model-invocation is read from ~/.gemini/config/skills');
  const checks = runChecks(healthy({ skills: f.skills, manualOnlySkills: f.manualOnlySkills }));
  assert.equal(byId(checks, 'skills.grilling').status, 'note');
  assert.equal(byId(checks, 'skills.domain-modeling').status, 'pass');
  assert.equal(byId(checks, 'skills.openspec-explore').status, 'pass');
});

test('Scenario: Doctor detects a raw Antigravity installation (missing record, unresolved root, rendered passes, unrelated ignored)', () => {
  const home = mkdtempSync(join(tmpdir(), 'relevo-raw-home-'));
  const root = mkdtempSync(join(tmpdir(), 'relevo-raw-root-'));

  // 1. Machine folder installed raw from repo URL (.claude-plugin/plugin.json, no .relevo-adapter.json)
  const machineDir = pluginDirFor({ scope: 'machine', root, home });
  mkdirSync(join(machineDir, '.claude-plugin'), { recursive: true });
  writeFileSync(join(machineDir, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'relevo', version: '0.19.0' }));
  let raw = rawInstallFacts({ root, home });
  assert.deepEqual(raw, [{ scope: 'machine', dir: machineDir, reason: 'no-record' }]);
  let checks = runChecks(healthy({ rawAdapters: raw }));
  const rawMachine = byId(checks, 'adapters.antigravity.raw.machine');
  assert.equal(rawMachine.status, 'fail');
  assert.match(rawMachine.message, /\.relevo-adapter\.json.*agy plugin install/i);
  assert.match(rawMachine.fix, /relevo init --tools antigravity --scope machine/);
  assert.match(rawMachine.fix, /npx @elalfner\/relevo init --tools antigravity --scope machine/);

  // 2. Project folder with a record, but a file still has unresolved ${CLAUDE_PLUGIN_ROOT}
  const projectDir = pluginDirFor({ scope: 'project', root, home });
  mkdirSync(join(projectDir, 'skills', 'go'), { recursive: true });
  writeFileSync(join(projectDir, 'plugin.json'), JSON.stringify({ name: 'relevo', version: '0.19.0' }));
  writeFileSync(join(projectDir, RECORD), JSON.stringify({ tool: 'antigravity', scope: 'project', package: '0.19.0', files: {} }));
  writeFileSync(join(projectDir, 'skills', 'go', 'SKILL.md'), 'Run node ${CLAUDE_PLUGIN_ROOT}/scripts/go.mjs\n');
  raw = rawInstallFacts({ root, home });
  assert.equal(raw.length, 2);
  assert.deepEqual(raw.find((x) => x.scope === 'project'), { scope: 'project', dir: projectDir, reason: 'unresolved-root' });
  checks = runChecks(healthy({
    rawAdapters: raw,
    adapters: [{ scope: 'project', dir: projectDir, package: '0.19.0', edited: [], missing: [] }],
  }));
  const rawProject = byId(checks, 'adapters.antigravity.raw.project');
  assert.equal(rawProject.status, 'fail');
  assert.match(rawProject.message, /\$\{CLAUDE_PLUGIN_ROOT\}/);
  assert.match(rawProject.fix, /relevo init --tools antigravity --scope project/);
  assert.equal(byId(checks, 'adapters.antigravity.project'), undefined, 'no contradictory pass when raw check failed');

  // 3. A rendered plugin passes with zero raw findings
  const cleanRoot = mkdtempSync(join(tmpdir(), 'relevo-clean-root-'));
  const cleanHome = mkdtempSync(join(tmpdir(), 'relevo-clean-home-'));
  const r = installAntigravity({ packageRoot: PLUGIN_ROOT, scope: 'project', root: cleanRoot, home: cleanHome, run: () => ({ code: 0, output: '' }), has: () => true });
  assert.equal(r.code, 0, r.lines.join('\n'));
  assert.deepEqual(rawInstallFacts({ root: cleanRoot, home: cleanHome }), []);

  // 4. An unrelated plugin in the same path with a different name is ignored
  const otherHome = mkdtempSync(join(tmpdir(), 'relevo-other-home-'));
  const otherDir = pluginDirFor({ scope: 'machine', root: null, home: otherHome });
  mkdirSync(otherDir, { recursive: true });
  writeFileSync(join(otherDir, 'plugin.json'), JSON.stringify({ name: 'something-else', version: '1.0.0' }));
  assert.deepEqual(rawInstallFacts({ root: null, home: otherHome }), []);
});

test('Scenario: Doctor scopes checks to the tools a repository uses (Antigravity-only, dual-tool, Claude-only)', () => {
  assert.deepEqual(activeTools({ claudeSettings: false, agentBuild: 'antigravity', antigravityPlugins: [] }), { claude: false, antigravity: true });
  assert.deepEqual(activeTools({ claudeSettings: true, agentBuild: 'antigravity', antigravityPlugins: [] }), { claude: true, antigravity: true });
  assert.deepEqual(activeTools({ claudeSettings: false, agentBuild: 'claude', antigravityPlugins: [{ scope: 'project' }] }), { claude: true, antigravity: true });
  assert.deepEqual(activeTools({ claudeSettings: false, agentBuild: 'claude', antigravityPlugins: [] }), { claude: true, antigravity: false });

  const agyConfig = loadConfig('agent:\n  build: antigravity\nlimits:\n  run_max_tokens: 2000000\nteam:\n  spec_writer: persona-a\n  members: [persona-a, persona-b]\nplatform: flutter-android\n').config;
  const agyAdapter = { scope: 'machine', dir: '/h/.gemini/config/plugins/relevo', package: '0.19.0', edited: [], missing: [] };

  // Antigravity-only: no .claude/settings.json, agent.build: antigravity -> no Claude-only checks
  const agyOnly = runChecks(healthy({
    config: agyConfig,
    claudeSettings: false,
    tools: activeTools({ claudeSettings: false, agentBuild: 'antigravity', antigravityPlugins: [agyAdapter] }),
    adapters: [agyAdapter],
    pluginDeclared: { declared: false },
    remoteSession: true,
    webHook: { declared: false },
    webPluginHook: { declared: false },
    installedPlugins: null,
    restricted: {
      tracked: [],
      present: ['.env'],
      claude: { unreadable: [], uncovered: ['.env'] },
      antigravity: { used: true, unreadable: false, uncovered: ['.env'] },
    },
  }));
  for (const id of ['plugin.declared', 'plugin.versions', 'web.openspec-hook', 'web.plugin-hook', 'restricted.denials', 'restricted.denial..env']) {
    assert.equal(byId(agyOnly, id), undefined, `Antigravity-only should omit ${id}`);
  }
  assert.equal(byId(agyOnly, 'restricted.versioned').status, 'pass');
  assert.equal(byId(agyOnly, 'restricted.antigravity..env').status, 'warn');
  assert.equal(byId(agyOnly, 'adapters.antigravity.machine').status, 'pass');

  // Dual-tool: .claude/settings.json exists + Antigravity -> both sets checked
  const dual = runChecks(healthy({
    config: agyConfig,
    claudeSettings: true,
    tools: activeTools({ claudeSettings: true, agentBuild: 'antigravity', antigravityPlugins: [agyAdapter] }),
    adapters: [agyAdapter],
    pluginDeclared: { declared: true },
    installedPlugins: [{ scope: 'project', version: '0.19.0' }],
    restricted: {
      tracked: [],
      present: ['.env'],
      claude: { unreadable: [], uncovered: ['.env'] },
      antigravity: { used: true, unreadable: false, uncovered: ['.env'] },
    },
  }));
  assert.equal(byId(dual, 'plugin.declared').status, 'pass');
  assert.equal(byId(dual, 'plugin.versions').status, 'note');
  assert.equal(byId(dual, 'restricted.denial..env').status, 'warn');
  assert.equal(byId(dual, 'restricted.antigravity..env').status, 'warn');
  assert.equal(byId(dual, 'adapters.antigravity.machine').status, 'pass');

  // Claude-only: unchanged checks
  const claudeOnly = runChecks(healthy({
    claudeSettings: false,
    tools: activeTools({ claudeSettings: false, agentBuild: 'claude', antigravityPlugins: [] }),
    pluginDeclared: { declared: false },
    installedPlugins: [{ scope: 'user', version: '0.19.0' }],
  }));
  assert.equal(byId(claudeOnly, 'plugin.declared').status, 'warn');
  assert.equal(byId(claudeOnly, 'plugin.versions').status, 'note');
});

// ---- restricted_paths_allow (#254)
const ALLOW_TEXT = `${CONFIG_TEXT}restricted_paths_allow: [google-services.json]\n`;
const allowResults = (text, tracked) => {
  const { probes } = restrictedProbes({ files: { 'relevo.yml': text }, tracked });
  const f = gatherFacts(probes);
  return runChecks({ ...healthy({ config: loadConfig(text).config }), restricted: f.restricted });
};

test('Scenario: An exempted file is versioned - no FAIL, and a note names it', () => {
  const r = allowResults(ALLOW_TEXT, ['android/app/google-services.json']);
  assert.equal(byId(r, 'restricted.versioned').status, 'pass');
  const n = byId(r, 'restricted.allow');
  assert.equal(n.status, 'note');
  assert.match(n.message, /google-services\.json/);
});

test('Scenario: A service account next to an exempted file - doctor still fails', () => {
  const r = allowResults(ALLOW_TEXT, ['android/app/google-services.json', 'my-app-firebase-adminsdk-abc12-0123456789.json']);
  assert.equal(byId(r, 'restricted.versioned').status, 'fail');
  assert.doesNotMatch(byId(r, 'restricted.versioned').message, /android\/app\/google-services/);
});

test('Scenario: No exemption - GoogleService-Info.plist fails and there is no note', () => {
  const r = allowResults(CONFIG_TEXT, ['ios/Runner/GoogleService-Info.plist']);
  assert.equal(byId(r, 'restricted.versioned').status, 'fail');
  assert.equal(byId(r, 'restricted.allow'), undefined);
});

test('Scenario: A stale block - a workflow written before the exemption is warned', () => {
  const { f, results } = restrictedWorkflowResult(GO_TPL_R, ALLOW_TEXT);
  assert.equal(f.restrictedWorkflow, 'stale');
  assert.equal(byId(results, 'restricted.workflow').status, 'warn');
});

test('Scenario: A stale block - init regenerates it without the exempted names', async () => {
  const { withRestricted } = await import('../scripts/lib/agent-workflow.mjs');
  const { restrictedList } = await import('../scripts/lib/restricted-paths.mjs');
  const fresh = withRestricted(GO_TPL_R, restrictedList(loadConfig(ALLOW_TEXT).config));
  assert.doesNotMatch(fresh, /google-services\.json/);
  assert.match(fresh, /GoogleService-Info\.plist/);
  assert.equal(restrictedBlockState(fresh, restrictedList(loadConfig(ALLOW_TEXT).config)), 'current');
});

test('Scenario: Missing digest with digest.issue - doctor warns, with the fix', () => {
  const wf = { ...healthy().workflows, 'relevo-digest.yml': { present: false } };
  const res = runChecks(healthy({ workflows: wf, config: { ...config, digest: { issue: 7 } } })).filter((r) => r.id === 'automation.workflow.relevo-digest.yml');
  assert.equal(res.length, 1);
  assert.equal(res[0].status, 'warn');
  assert.equal(res[0].message, 'relevo-digest.yml is not installed');
  assert.equal(res[0].fix, 'run /relevo:init to copy it into .github/workflows/');
});

test('Scenario: Missing digest without digest.issue - doctor reports nothing about it', () => {
  const wf = { ...healthy().workflows, 'relevo-digest.yml': { present: false } };
  const res = runChecks(healthy({ workflows: wf, config: { ...config, digest: { issue: null } } }));
  assert.deepEqual(res.filter((r) => r.id.startsWith('automation.workflow.') && /relevo-digest/.test(r.message)), []);
  assert.ok(!res.some((r) => /relevo-digest/.test(r.message) && r.status !== 'pass'));
});
