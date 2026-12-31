import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadConfig } from '../scripts/lib/config.mjs';
import { REQUIRED_SKILLS, WEB_HOOK_COMMAND, WEB_PLUGIN_HOOK_COMMAND, WORKFLOW_FILES, recommendedSkillFacts } from '../scripts/lib/doctor.mjs';
import { quickAnswers, suggestedLimits, mergeWebHook, pluginCommandAtLocalScope, applyPlan, manualChecklist, planInit, pushScopeBody, renderConfig, renderPlan, rulesetBody, skipItems, queueLabels } from '../scripts/lib/init.mjs';
import { labelDefinitions } from '../scripts/lib/labels.mjs';
import { claudeProposal, mergeAgyDenials, mergeClaudeDenials, missingClaudeEntries, restrictedFacts } from '../scripts/lib/restricted-settings.mjs';
import { restrictedList } from '../scripts/lib/restricted-paths.mjs';

const root = new URL('../', import.meta.url).pathname;
const template = readFileSync(`${root}templates/relevo.yml`, 'utf8');
const workflows = Object.fromEntries(WORKFLOW_FILES.map((f) => [f, readFileSync(`${root}templates/workflows/${f}`, 'utf8')]));
const templates = { config: template, workflows };
const ANSWERS = { members: ['persona-a', 'persona-b'], specWriter: 'persona-a', reviewMode: 'peer', language: 'es', platform: 'flutter-android' };

const PROTECTED = { protected: true, pullRequestRequired: true, approvals: 1, dismissStale: false };
const allLabels = labelDefinitions({}).map((l) => l.name);
const bare = (over = {}) => ({
  repo: 'o/r', openspec: '1.14.1', skills: Object.fromEntries(REQUIRED_SKILLS.map((n) => [n, true])),
  configText: null, config: null, configErrors: [], openspecRoot: true, labels: [], branches: { base: false, release: true },
  protection: { base: { pullRequestRequired: false }, release: { pullRequestRequired: false } }, protectionUnavailable: null, canApprove: true, ...over,
});
const empty = () => ({ workflows: Object.fromEntries(WORKFLOW_FILES.map((f) => [f, null])), gitignore: null, keepFiles: { 'openspec/specs/.gitkeep': true, 'openspec/changes/archive/.gitkeep': true } });
const plan = (facts, current = empty(), admin = true) => planInit({ facts, answers: ANSWERS, templates, current, admin });
const get = (items, id) => items.find((i) => i.id === id);
// bare() has no relevo.yml, so no digest.issue: the digest workflow is not planned
const NO_DIGEST = WORKFLOW_FILES.filter((f) => f !== 'relevo-digest.yml');

test('renderConfig fills the template from the answers and the result validates', () => {
  const text = renderConfig(template, ANSWERS);
  const { ok, config } = loadConfig(text);
  assert.ok(ok);
  assert.deepEqual(config.team.members, ['persona-a', 'persona-b']);
  assert.equal(config.team.spec_writer, 'persona-a');
  assert.equal(config.language, 'es');
  assert.equal(config.limits.run_max_cost, 5);
  assert.match(text, /# integration branch/, 'the template comments are kept');
  assert.ok(!/ANTHROPIC|sk-ant/.test(text), 'no credential in the configuration');
});

test('Scenario: With limits - the turn limit is 100 and the cost limit is the one asked', () => {
  const { ok, config } = loadConfig(renderConfig(template, { ...ANSWERS, limits: 'with', runMaxCost: 12 }));
  assert.ok(ok);
  assert.equal(config.limits.run_max_turns, 100);
  assert.equal(config.limits.run_max_cost, 12);
});

test('Scenario: Without limit - the new relevo.yml has none in the turns and the cost, and it validates', () => {
  const text = renderConfig(template, { ...ANSWERS, limits: 'without' });
  const { ok, config, errors } = loadConfig(text);
  assert.ok(ok, JSON.stringify(errors));
  assert.equal(config.limits.run_max_turns, null);
  assert.equal(config.limits.run_max_cost, null);
  assert.match(text, /run_max_turns: none/);
  assert.match(text, /run_max_cost: none/);
  assert.match(text, /run_max_minutes: 50/, 'the time limit stays');
});

test('Scenario: Without limit with Antigravity - the turns are none and the token limit stays', () => {
  const { ok, config, errors } = loadConfig(renderConfig(template, { ...ANSWERS, agentBuild: 'antigravity', limits: 'without' }));
  assert.ok(ok, JSON.stringify(errors));
  assert.equal(config.limits.run_max_turns, null);
  assert.equal(config.limits.run_max_tokens, 2000000);
});

test('Scenario: Suggestion by credential - without limit for a subscription token, with limits for an API key or an unknown one', () => {
  assert.equal(suggestedLimits('subscription'), 'without');
  assert.equal(suggestedLimits('api_key'), 'with');
  assert.equal(suggestedLimits(null), 'with');
  assert.equal(suggestedLimits(undefined), 'with');
});

test('Scenario: Existing relevo.yml - running init again does not change its limits', () => {
  const given = 'limits:\n  run_max_cost: 7\n  run_max_turns: 30\n';
  const facts = bare({ configText: given, config: loadConfig(given).config, labels: allLabels });
  const items = planInit({ facts, answers: { ...ANSWERS, limits: 'without' }, templates, current: empty(), admin: true });
  const config = get(items.items ?? items, 'config');
  assert.equal(config.status, 'ok');
  assert.equal(config.content, undefined);
});

test('renderConfig rejects answers that do not validate', () => {
  assert.throws(() => renderConfig(template, { ...ANSWERS, reviewMode: 'chaos' }), /invalid relevo\.yml/);
});

test('Scenario: Plan before changes - it lists files, labels, branches, rulesets and workflows and changes nothing', () => {
  const items = plan(bare());
  const text = renderPlan(items);
  ['relevo.yml', 'label(s)', 'branch dev', 'ruleset', 'relevo-go.yml', '.gitignore'].forEach((w) => assert.ok(text.includes(w), w));
  assert.match(text, /\d+ change\(s\) to make\./);
});

test('Scenario: Fresh repository - everything is planned and the API key is a manual step', () => {
  const items = plan(bare());
  assert.equal(get(items, 'config').status, 'todo');
  assert.equal(get(items, 'labels').labels.length, 15);
  assert.ok(get(items, 'labels').labels.some((l) => l.name === 'relevo:ship'), 'the ship label is created');
  assert.ok(get(items, 'labels').labels.some((l) => l.name === 'relevo:go'), 'the go label is created');
  assert.ok(get(items, 'labels').labels.some((l) => l.name === 'relevo:local'), 'the local label is created');
  assert.ok(get(items, 'labels').labels.some((l) => l.name === 'relevo:urgent'), 'the urgent label is created');
  assert.equal(get(items, 'branch.base').status, 'todo');
  assert.equal(get(items, 'protection').status, 'todo');
  NO_DIGEST.forEach((f) => assert.equal(get(items, `workflow.${f}`).status, 'todo'));
  assert.equal(get(items, 'workflow.relevo-digest.yml'), undefined, 'no digest.issue, no digest workflow');
  assert.equal(get(items, 'gitignore').status, 'todo');
  assert.equal(get(items, 'manual.api-key').status, 'manual');
  assert.match(get(items, 'manual.api-key').description, /never reads or writes it/);
});

test('Scenario: Never touches the API key - no item writes or reads a secret', () => {
  const items = plan(bare());
  assert.ok(!items.some((i) => /secrets/.test(JSON.stringify(i.ruleset ?? '')) || /actions\/secrets/.test(i.path ?? '')));
  const calls = [];
  applyPlan(items, { repo: 'o/r', io: { gh: (a, input) => { calls.push([a, input]); return JSON.stringify({ commit: { sha: 'abc' } }); }, write() {}, append() {} } });
  assert.ok(calls.every(([a]) => !a.join(' ').includes('secrets')));
});

test('Scenario: Repository set up earlier - init plans only the urgent label when every other label exists', () => {
  const facts = bare({ configText: renderConfig(template, ANSWERS), config: loadConfig(renderConfig(template, ANSWERS)).config, labels: allLabels.filter((n) => n !== 'relevo:urgent') });
  const item = get(plan(facts), 'labels');
  assert.equal(item.status, 'todo');
  assert.deepEqual(item.labels.map((l) => l.name), ['relevo:urgent']);
});

test('Scenario: Renamed label - init creates the name given in labels.urgent', () => {
  const text = `${renderConfig(template, ANSWERS)}\nlabels:\n  urgent: prio:now\n`;
  const loaded = loadConfig(text);
  assert.ok(loaded.ok, JSON.stringify(loaded.errors));
  const item = get(plan(bare({ configText: text, config: loaded.config, labels: allLabels })), 'labels');
  assert.deepEqual(item.labels.map((l) => l.name), ['prio:now']);
});

test('Scenario: Second run - nothing to do for what is already correct', () => {
  const facts = bare({
    configText: renderConfig(template, ANSWERS), config: loadConfig(renderConfig(template, ANSWERS)).config, labels: allLabels,
    branches: { base: true, release: true }, protection: { base: PROTECTED, release: PROTECTED }, canApprove: false, pushScope: true,
  });
  const current = { workflows, gitignore: 'evidence/\n', keepFiles: empty().keepFiles };
  const items = plan(facts, current);
  assert.deepEqual(items.filter((i) => i.status === 'todo' && i.id !== 'secret-scanning'), []);
  assert.match(renderPlan(items.filter((i) => i.id !== 'secret-scanning')), /Nothing to do\./);
});

test('an existing workflow that differs from the template is reported and never overwritten', () => {
  const current = { ...empty(), workflows: { ...empty().workflows, 'relevo-go.yml': 'name: custom\n' } };
  const it = get(plan(bare(), current), 'workflow.relevo-go.yml');
  assert.equal(it.status, 'differs');
  const written = [];
  applyPlan([it], { repo: 'o/r', io: { write: (p) => written.push(p) } });
  assert.deepEqual(written, []);
});

test('Scenario: An older go workflow - the item that says it is left alone also names the toolchain step; other workflows do not', () => {
  const current = { ...empty(), workflows: { ...empty().workflows, 'relevo-go.yml': 'name: custom\n', 'relevo-sla.yml': 'name: custom\n' } };
  const items = plan(bare(), current);
  assert.match(get(items, 'workflow.relevo-go.yml').message ?? get(items, 'workflow.relevo-go.yml').label ?? JSON.stringify(get(items, 'workflow.relevo-go.yml')), /build job installs the toolchain of your stacks, as the template does for Flutter, Laravel and Supabase/);
  assert.doesNotMatch(JSON.stringify(get(items, 'workflow.relevo-sla.yml')), /toolchain/);
});

test('Scenario: Not an admin - the exact settings are listed for an administrator', () => {
  const items = plan(bare(), empty(), false);
  const p = get(items, 'protection');
  assert.equal(p.status, 'manual');
  assert.equal(p.checklist.length, 4);
  assert.match(p.checklist[0], /dev.*main|`dev`/);
  assert.equal(get(items, 'workflow-permissions').status, 'manual');
  assert.equal(get(items, 'secret-scanning').status, 'manual');
});

test('Scenario: A ruleset cannot be created - the refusal becomes a checklist, not a silent failure', () => {
  const items = plan(bare());
  const results = applyPlan(items.filter((i) => i.id === 'protection'), {
    repo: 'o/r', io: { gh: () => { const e = new Error('x'); e.stderr = 'gh: Upgrade to GitHub Pro (HTTP 403)\n'; throw e; } },
  });
  assert.equal(results[0].ok, false);
  assert.match(results[0].message, /Upgrade to GitHub Pro/);
  assert.equal(results[0].checklist.length, 4);
});

test('the ruleset blocks deletion and force pushes, requires a pull request and keeps approvals on push', () => {
  const body = rulesetBody({ base: 'dev', release: 'main', reviewMode: 'peer' });
  assert.deepEqual(body.conditions.ref_name.include, ['refs/heads/dev', 'refs/heads/main']);
  assert.deepEqual(body.bypass_actors, []);
  const pr = body.rules.find((r) => r.type === 'pull_request').parameters;
  assert.equal(pr.required_approving_review_count, 1);
  assert.equal(pr.dismiss_stale_reviews_on_push, false);
  assert.ok(body.rules.some((r) => r.type === 'deletion') && body.rules.some((r) => r.type === 'non_fast_forward'));
  assert.equal(rulesetBody({ base: 'dev', release: 'main', reviewMode: 'none' }).rules.find((r) => r.type === 'pull_request').parameters.required_approving_review_count, 0);
  assert.equal(manualChecklist({ base: 'dev', release: 'main', reviewMode: 'peer' }).length, 4);
});

test('applying carries out labels, branch, ruleset, workflow permissions, files and the ignore line', () => {
  const calls = []; const written = {}; const appended = [];
  const io = {
    gh: (args, input) => { calls.push({ args, input }); return args[1]?.includes('/branches/') ? JSON.stringify({ commit: { sha: 'abc123' } }) : '{}'; },
    write: (p, text) => { written[p] = text; }, append: (p, line) => appended.push([p, line]),
  };
  const results = applyPlan(plan(bare()), { repo: 'o/r', io });
  assert.ok(results.every((r) => r.ok), JSON.stringify(results.filter((r) => !r.ok)));
  assert.equal(calls.filter((c) => c.args[0] === 'label').length, 15);
  assert.ok(calls.some((c) => c.args.includes('-f') && c.args.includes('ref=refs/heads/dev') && c.args.includes('sha=abc123')));
  assert.ok(calls.some((c) => c.args.includes(`repos/o/r/rulesets`) && JSON.parse(c.input).name === 'relevo-protected-branches'));
  assert.ok(calls.some((c) => c.args.includes('repos/o/r/actions/permissions/workflow') && c.args.includes('can_approve_pull_request_reviews=false')));
  assert.ok(written['relevo.yml'].includes('persona-a'));
  NO_DIGEST.forEach((f) => assert.equal(written[`.github/workflows/${f}`], workflows[f]));
  assert.equal(written['.github/workflows/relevo-digest.yml'], undefined);
  assert.deepEqual(appended, [['.gitignore', 'evidence/']]);
});

test('Scenario: Offer to install - a missing dependency is planned as an install and never applied by the script', () => {
  const items = plan(bare({ openspec: null, skills: { ...bare().skills, 'domain-modeling': false } }));
  const ids = items.filter((i) => i.install).map((i) => i.id);
  assert.deepEqual(ids, ['install.openspec', 'install.skill.domain-modeling']);
  assert.equal(get(items, 'install.openspec').command, 'npm install --global @fission-ai/openspec');
  const calls = [];
  applyPlan(items.filter((i) => i.install), { repo: 'o/r', io: { gh: (a) => calls.push(a), write: (p) => calls.push(p), append: (p) => calls.push(p) } });
  assert.deepEqual(calls, []);
});

test('Scenario: Offer to install the OpenSpec skill - the offer says where the skill will be written', () => {
  const item = get(plan(bare({ skills: { ...bare().skills, 'openspec-explore': false } })), 'install.skill.openspec-explore');
  assert.equal(item.command, 'openspec init');
  assert.match(item.detail, /OpenSpec 1\.x writes the skill into the project's `\.claude\/skills`/);
  assert.match(item.detail, /OpenSpec 2\.x writes it into `~\/\.agents\/skills`, for every project on this machine/);
  assert.match(item.detail, /--scope project/);
});

test('without an OpenSpec root init asks for openspec init and creates no openspec files by hand', () => {
  const it = get(plan(bare({ openspecRoot: false })), 'openspec-root');
  assert.equal(it.status, 'manual');
  assert.match(it.description, /openspec init/);
});

test('missing .gitkeep files for the empty OpenSpec folders are planned (a clean checkout needs them)', () => {
  const current = { ...empty(), keepFiles: { 'openspec/specs/.gitkeep': false, 'openspec/changes/archive/.gitkeep': true } };
  const it = get(plan(bare(), current), 'openspec-root');
  assert.equal(it.status, 'todo');
  assert.deepEqual(it.paths, ['openspec/specs/.gitkeep']);
});

test('Scenario: Agent tries to push outside feature branches - a ruleset restricts branch creation, with maintainers and admins allowed', () => {
  const body = pushScopeBody({ base: 'dev', release: 'main' });
  assert.deepEqual(body.rules, [{ type: 'creation' }]);
  assert.deepEqual(body.conditions.ref_name.include, ['~ALL']);
  assert.deepEqual(body.conditions.ref_name.exclude, ['refs/heads/feature/*', 'refs/heads/dev', 'refs/heads/main']);
  assert.deepEqual(body.bypass_actors.map((a) => a.actor_id).sort(), [2, 5]);
  assert.ok(body.bypass_actors.every((a) => a.actor_type === 'RepositoryRole' && a.bypass_mode === 'always'));
  const items = plan(bare());
  assert.equal(get(items, 'push-scope').status, 'todo');
  assert.equal(get(plan(bare(), empty(), false), 'push-scope').status, 'manual');
  assert.equal(get(plan(bare({ pushScope: true })), 'push-scope').status, 'ok');
  assert.equal(get(plan(bare({ protectionUnavailable: 'Upgrade to GitHub Pro' })), 'push-scope').status, 'manual', 'rulesets that the plan does not offer are not attempted');
  const posted = [];
  applyPlan(items.filter((i) => i.id === 'push-scope'), { repo: 'o/r', io: { gh: (a, input) => posted.push(JSON.parse(input).name) } });
  assert.deepEqual(posted, ['relevo-push-scope']);
});

test('Scenario: Branch rules after the files - skipped items are left for a later run and the rest still apply', () => {
  const items = plan(bare());
  const skipped = skipItems(items, ['protection', 'push-scope']);
  assert.equal(get(skipped, 'protection').status, 'skipped');
  assert.equal(get(skipped, 'push-scope').status, 'skipped');
  assert.equal(get(skipped, 'labels').status, 'todo');
  const posted = [];
  const results = applyPlan(skipped, { repo: 'o/r', io: { gh: (a, input) => { posted.push(a.join(' ')); return JSON.stringify({ commit: { sha: 'abc' } }); }, write() {}, append() {} } });
  assert.ok(!results.some((r) => r.id === 'protection' || r.id === 'push-scope'));
  assert.ok(!posted.some((p) => p.includes('/rulesets')));
  assert.equal(get(skipItems(items, ['config']), 'labels').status, 'todo', 'only the named items are skipped');
});

test('Scenario: Second run - secret scanning and the model credential are recognised, not planned again', () => {
  const on = get(plan(bare({ secretScanning: { scanning: true, pushProtection: true }, secrets: ['CLAUDE_CODE_OAUTH_TOKEN'] })), 'secret-scanning');
  assert.equal(on.status, 'ok');
  assert.equal(get(plan(bare({ secretScanning: { scanning: true, pushProtection: true }, secrets: ['CLAUDE_CODE_OAUTH_TOKEN'] })), 'manual.api-key').status, 'ok');
  assert.equal(get(plan(bare({ secretScanning: { scanning: true, pushProtection: false } })), 'secret-scanning').status, 'todo');
  assert.equal(get(plan(bare({ secrets: [] })), 'manual.api-key').status, 'manual');
});

test('Scenario: Monorepo - two platforms with different stacks and paths are written to relevo.yml and validate', () => {
  const platforms = { web: { stack: 'vue', path: 'apps/web' }, api: { stack: 'laravel', path: 'apps/api' } };
  const text = renderConfig(template, { ...ANSWERS, platform: undefined, platforms });
  const { ok, config } = loadConfig(text);
  assert.equal(ok, true);
  assert.deepEqual(Object.keys(config.platforms), ['web', 'api']);
  assert.equal(config.platforms.web.path, 'apps/web');
  assert.ok(!/stack: flutter/.test(text), 'the template platform is replaced, not kept');
  assert.match(text, /^team:/m, 'the rest of the file is intact');
});

test('Scenario: Flutter with targets - the targets are written as a list', () => {
  const text = renderConfig(template, { ...ANSWERS, platform: undefined, platforms: { app: { stack: 'flutter', path: '.', targets: ['android', 'ios', 'web'] } } });
  assert.deepEqual(loadConfig(text).config.platforms.app.targets, ['android', 'ios', 'web']);
});

test('the legacy answer platform: flutter-android still gives one flutter platform', () => {
  const { config } = loadConfig(renderConfig(template, ANSWERS));
  assert.deepEqual(config.platforms.app, { stack: 'flutter', path: '.', targets: ['android'] });
});

test('Scenario: Existing legacy configuration - init keeps relevo.yml as it is', () => {
  const legacy = 'limits:\n  run_max_cost: 5\nplatform: flutter-android\n';
  const facts = { configText: legacy, config: loadConfig(legacy).config, configErrors: [], openspecRoot: true, labels: allLabels, branches: { base: true, release: true }, skills: Object.fromEntries(REQUIRED_SKILLS.map((n) => [n, true])), openspec: '1.14.1' };
  const items = planInit({ facts, answers: { ...ANSWERS, platforms: { app: { stack: 'vue', path: '.' } } }, templates, current: empty(), admin: true });
  assert.equal(items.find((i) => i.id === 'config').status, 'ok');
  assert.equal(items.find((i) => i.id === 'config').content, undefined);
});

test('Scenario: the optional profile of the repository is created only when asked for, is left for the person to commit, and parses', async () => {
  const { parseProfile } = await import('../scripts/lib/stack-profile.mjs');
  const facts = { configText: null, config: null, configErrors: [], openspecRoot: true, labels: [], branches: { base: false, release: true }, skills: {} };
  const without = planInit({ facts, answers: ANSWERS, templates, current: empty(), admin: true });
  assert.equal(without.some((i) => i.id.startsWith('stack-profile.')), false);
  const asked = planInit({ facts, answers: { ...ANSWERS, stackProfiles: ['flutter'] }, templates, current: empty(), admin: true }).find((i) => i.id === 'stack-profile.flutter');
  assert.equal(asked.status, 'todo');
  assert.equal(asked.path, '.relevo/stacks/flutter.md');
  assert.match(asked.description, /left for you to commit/);
  const parsed = parseProfile(asked.content);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.profile.stack, 'flutter');
  const written = {};
  applyPlan([asked], { repo: 'o/r', io: { write: (p, t) => { written[p] = t; }, gh: () => '' } });
  assert.equal(Object.keys(written)[0], '.relevo/stacks/flutter.md');
  const exists = planInit({ facts, answers: { ...ANSWERS, stackProfiles: ['flutter'] }, templates, current: { ...empty(), stackProfiles: { flutter: true } }, admin: true }).find((i) => i.id === 'stack-profile.flutter');
  assert.equal(exists.status, 'ok');
});

test('Scenario: Front and back - the linked repositories are written to links and validate', () => {
  const text = renderConfig(template, { ...ANSWERS, links: ['acme/api', 'acme/design'] });
  assert.deepEqual(loadConfig(text).config.links, ['acme/api', 'acme/design']);
  assert.deepEqual(loadConfig(renderConfig(template, ANSWERS)).config.links, [], 'no answer, no links');
  assert.throws(() => renderConfig(template, { ...ANSWERS, links: ['acme'] }), /invalid relevo\.yml.*owner\/repo/);
});

test('init reminds about the read-only secret by name only, and only when there are links', () => {
  const facts = { configText: null, config: null, configErrors: [], openspecRoot: true, labels: [], branches: { base: false, release: true }, skills: Object.fromEntries(REQUIRED_SKILLS.map((n) => [n, true])), openspec: '1.14.1', secrets: [] };
  const none = planInit({ facts, answers: ANSWERS, templates, current: empty(), admin: true });
  assert.equal(none.some((i) => i.id === 'manual.links-token'), false);
  const asked = planInit({ facts, answers: { ...ANSWERS, links: ['acme/api'] }, templates, current: empty(), admin: true }).find((i) => i.id === 'manual.links-token');
  assert.equal(asked.status, 'manual');
  assert.match(asked.description, /RELEVO_LINKS_TOKEN/);
  assert.match(asked.description, /init never reads or writes it/);
  assert.match(asked.description, /read access to issues, pull requests and contents/);
  assert.doesNotMatch(asked.description, /ghp_|github_pat_/);
  const done = planInit({ facts: { ...facts, secrets: ['RELEVO_LINKS_TOKEN'] }, answers: { ...ANSWERS, links: ['acme/api'] }, templates, current: empty(), admin: true }).find((i) => i.id === 'manual.links-token');
  assert.equal(done.status, 'ok');
});

// ---------- where go runs

import { CREDENTIALS, RUNS, STORE_TOKEN_COMMAND, credentialLine, resolveCredential } from '../scripts/lib/init.mjs';
import { activeCredentialLine } from '../scripts/lib/execution-mode.mjs';
import { planUpgrades, unifiedDiff } from '../scripts/lib/workflow-upgrade.mjs';

const goTemplate = workflows['relevo-go.yml'];
const wf = (items, file) => items.find((i) => i.id === `workflow.${file}`);
const factsFor = (over = {}) => ({ configText: null, config: null, configErrors: [], openspecRoot: true, labels: [], branches: { base: false, release: true }, skills: Object.fromEntries(REQUIRED_SKILLS.map((n) => [n, true])), openspec: '1.14.1', secrets: [], ...over });
const planWith = (answers, facts = factsFor()) => planInit({ facts, answers: { ...ANSWERS, ...answers }, templates, current: empty(), admin: true });

test('the credential line is switched on the real template, and the API key is the default', () => {
  assert.match(goTemplate, /^ {10}anthropic_api_key: /m);
  assert.equal(credentialLine(goTemplate, 'api_key'), goTemplate);
  const sub = credentialLine(goTemplate, 'subscription');
  assert.match(sub, /^ {10}claude_code_oauth_token: \$\{\{ secrets\.CLAUDE_CODE_OAUTH_TOKEN \}\}/m);
  assert.match(sub, /^ {10}# anthropic_api_key: /m);
  assert.doesNotMatch(sub, /^ {10}anthropic_api_key: /m);
  assert.throws(() => credentialLine('nothing to switch', 'subscription'), /no credential lines to switch/);
  assert.deepEqual([RUNS, CREDENTIALS], [['cloud', 'local', 'both'], ['api_key', 'subscription']]);
});

test('the credential line switches from either state, and a text with neither line throws', () => {
  const sub = credentialLine(goTemplate, 'subscription');
  assert.equal(credentialLine(sub, 'subscription'), sub, 'already in the mode');
  assert.equal(credentialLine(sub, 'api_key'), goTemplate, 'subscription back to the API key');
  assert.equal(activeCredentialLine(sub), 'subscription');
  assert.equal(activeCredentialLine(goTemplate), 'api_key');
  assert.equal(activeCredentialLine('with:\n  # anthropic_api_key: x\n'), null);
  assert.throws(() => credentialLine('nothing to switch', 'api_key'), /no credential lines to switch/);
});

test('Scenario: Subscription in the cloud - the workflow uses the token, concurrent_agents is 1, and the secret is only reminded by name', () => {
  const items = planWith({ runs: 'cloud', credential: 'subscription' });
  assert.match(wf(items, 'relevo-go.yml').content, /^ {10}claude_code_oauth_token:/m);
  const secret = items.find((i) => i.id === 'manual.api-key');
  assert.equal(secret.status, 'manual');
  assert.match(secret.description, /claude setup-token.*store it yourself as the secret CLAUDE_CODE_OAUTH_TOKEN; init never reads or writes it/);
  assert.match(secret.description, /Anthropic terms on automated use of a subscription/);
  assert.doesNotMatch(secret.description, /sk-ant|ghp_|github_pat_/);
  assert.equal(loadConfig(renderConfig(template, { ...ANSWERS, credential: 'subscription' })).config.limits.concurrent_agents, 1);
  assert.equal(loadConfig(renderConfig(template, { ...ANSWERS, credential: 'subscription', concurrentAgents: 2 })).config.limits.concurrent_agents, 2);
  assert.equal(loadConfig(renderConfig(template, ANSWERS)).config.limits.concurrent_agents, 3, 'an API key keeps the default');
});

test('Scenario: Local only - the go and queue workflows are not added and the plan says how to build', () => {
  const items = planWith({ runs: 'local' });
  assert.equal(wf(items, 'relevo-go.yml'), undefined);
  assert.equal(wf(items, 'relevo-queue.yml'), undefined);
  assert.equal(wf(items, 'relevo-review.yml').status, 'todo', 'the workflows that do not use the model are still added');
  assert.equal(wf(items, 'relevo-ship.yml').status, 'todo', 'Scenario: Local-only setup keeps the ship workflow');
  assert.match(items.find((i) => i.id === 'execution').description, /Run \/relevo:go <n>, or node scripts\/go-local\.mjs <n>/);
  assert.equal(items.find((i) => i.id === 'manual.api-key').status, 'ok');
});

test('Scenario: Default - both with an API key: every workflow, the API key line, and a reminder for ANTHROPIC_API_KEY', () => {
  const items = planWith({});
  assert.equal(wf(items, 'relevo-go.yml').content, goTemplate);
  assert.equal(wf(items, 'relevo-queue.yml').status, 'todo');
  assert.equal(items.some((i) => i.id === 'execution'), false);
  assert.match(items.find((i) => i.id === 'manual.api-key').description, /Anthropic Console.*secret ANTHROPIC_API_KEY/);
});

test('an installed workflow for the chosen credential is up to date, and an invalid answer is refused', () => {
  const current = { ...empty(), workflows: { ...empty().workflows, 'relevo-go.yml': credentialLine(goTemplate, 'subscription') } };
  const items = planInit({ facts: factsFor(), answers: { ...ANSWERS, credential: 'subscription' }, templates, current, admin: true });
  assert.equal(wf(items, 'relevo-go.yml').status, 'ok');
  assert.throws(() => planWith({ runs: 'moon' }), /runs must be one of cloud, local, both/);
  assert.throws(() => planWith({ credential: 'cash' }), /credential must be one of api_key, subscription/);
});

test('Scenario: A repository that does not declare the plugin - an install line with the exact command, never applied by the script', () => {
  const items = plan(bare({ pluginDeclared: { declared: false } }));
  const it = get(items, 'install.plugin-project');
  assert.equal(it.status, 'todo');
  assert.equal(it.install, true);
  assert.equal(it.command, 'claude plugin marketplace add elalfner/relevo --scope project --sparse .claude-plugin && claude plugin install relevo@relevo --scope project');
  assert.match(renderPlan([it]), /\[will do\] Declare the Relevo plugin in the project.*\(claude plugin marketplace add/);
  const calls = [];
  applyPlan([it], { repo: 'o/r', io: { gh: (a) => calls.push(a), write: (p) => calls.push(p), append: (p) => calls.push(p) } });
  assert.deepEqual(calls, []);
});

test('Scenario: A repository that already declares it - the line is reported as in place', () => {
  const it = get(plan(bare({ pluginDeclared: { declared: true } })), 'install.plugin-project');
  assert.equal(it.status, 'ok');
  assert.match(it.description, /declares the Relevo plugin/);
});

test('Scenario: A settings file that cannot be read - a manual step, and nothing is written', () => {
  const it = get(plan(bare({ pluginDeclared: { unreadable: true } })), 'install.plugin-project');
  assert.equal(it.status, 'manual');
  assert.match(it.description, /not valid JSON/);
});

test('without the fact there is no plugin line, so older callers keep their plan', () => {
  assert.equal(get(plan(bare()), 'install.plugin-project'), undefined);
});

// ---- OpenSpec in web sessions

test('Scenario: A repository without the hook - an install line that shows the hook, never applied by the script', () => {
  const it = get(plan(bare({ webHook: { declared: false } })), 'install.web-hook');
  assert.equal(it.status, 'todo');
  assert.equal(it.install, true);
  assert.equal(it.hook, WEB_HOOK_COMMAND);
  assert.match(renderPlan([it]), /\[will do\] Add a hook that installs OpenSpec at the start of a web session/);
  const calls = [];
  applyPlan([it], { repo: 'o/r', io: { gh: (a) => calls.push(a), write: (p) => calls.push(p), append: (p) => calls.push(p) } });
  assert.deepEqual(calls, []);
});

test('Scenario: A repository that already has the hook - the line is reported as in place', () => {
  assert.equal(get(plan(bare({ webHook: { declared: true } })), 'install.web-hook').status, 'ok');
});

test('Scenario: A settings file that cannot be read - a manual step', () => {
  const it = get(plan(bare({ webHook: { unreadable: true } })), 'install.web-hook');
  assert.equal(it.status, 'manual');
  assert.match(it.description, /not valid JSON/);
});

test('without the fact there is no hook line, so older callers keep their plan', () => {
  assert.equal(get(plan(bare()), 'install.web-hook'), undefined);
});

test('Scenario: A settings file with other settings - the hook is added next to them and none changes', () => {
  const before = JSON.stringify({ attribution: { commit: '' }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo bye' }] }], SessionStart: [{ hooks: [{ type: 'command', command: 'echo hi' }] }] } });
  const after = JSON.parse(mergeWebHook(before));
  assert.deepEqual(after.attribution, { commit: '' });
  assert.deepEqual(after.hooks.Stop, JSON.parse(before).hooks.Stop);
  assert.equal(after.hooks.SessionStart.length, 2);
  assert.deepEqual(after.hooks.SessionStart[0], JSON.parse(before).hooks.SessionStart[0]);
  assert.equal(after.hooks.SessionStart[1].hooks[0].command, WEB_HOOK_COMMAND);
});

test('a missing settings file is created with only the hook, and merging twice adds nothing twice', () => {
  const once = mergeWebHook(null);
  assert.equal(JSON.parse(once).hooks.SessionStart.length, 1);
  assert.equal(mergeWebHook(once), once);
});

test('a settings file that is not a JSON object is never rewritten', () => {
  assert.throws(() => mergeWebHook('{ not json'));
  assert.throws(() => mergeWebHook('[]'), /not a JSON object/);
  assert.throws(() => mergeWebHook('{"hooks":{"SessionStart":{}}}'), /not a list/);
});

// ---- the Relevo plugin in web sessions

test('Scenario: A repository without the plugin hook - an install line that shows the hook, never applied by the script', () => {
  const it = get(plan(bare({ webPluginHook: { declared: false } })), 'install.web-plugin-hook');
  assert.equal(it.status, 'todo');
  assert.equal(it.install, true);
  assert.equal(it.hook, WEB_PLUGIN_HOOK_COMMAND);
  assert.match(it.command, /web-hook\.mjs --hook plugin/);
  assert.match(renderPlan([it]), /\[will do\] Add a hook that installs the Relevo plugin at the start of a web session/);
  const calls = [];
  applyPlan([it], { repo: 'o/r', io: { gh: (a) => calls.push(a), write: (p) => calls.push(p), append: (p) => calls.push(p) } });
  assert.deepEqual(calls, []);
});

test('Scenario: A repository that already has the plugin hook - reported as in place; unreadable - a manual step', () => {
  assert.equal(get(plan(bare({ webPluginHook: { declared: true } })), 'install.web-plugin-hook').status, 'ok');
  assert.equal(get(plan(bare({ webPluginHook: { unreadable: true } })), 'install.web-plugin-hook').status, 'manual');
  assert.equal(get(plan(bare()), 'install.web-plugin-hook'), undefined, 'without the fact there is no line');
});

test('the plugin hook runs only in a remote session, installs at the local scope and never fails the session', () => {
  assert.match(WEB_PLUGIN_HOOK_COMMAND, /^\[ "\$CLAUDE_CODE_REMOTE" = "true" \]/);
  assert.match(WEB_PLUGIN_HOOK_COMMAND, /claude plugin marketplace add elalfner\/relevo --sparse \.claude-plugin --scope local/);
  assert.match(WEB_PLUGIN_HOOK_COMMAND, /claude plugin install relevo@relevo --scope local/);
  assert.doesNotMatch(WEB_PLUGIN_HOOK_COMMAND, /--scope project/);
  assert.match(WEB_PLUGIN_HOOK_COMMAND, /\|\| true$/);
});

test('Scenario: Both hooks in one file - each is added next to the other settings, once, and the other kind is kept', () => {
  const before = JSON.stringify({ attribution: { commit: '' }, hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo hi' }] }] } });
  const withPlugin = mergeWebHook(before, 'plugin');
  const after = JSON.parse(withPlugin);
  assert.deepEqual(after.attribution, { commit: '' });
  assert.equal(after.hooks.SessionStart.length, 2);
  assert.deepEqual(after.hooks.SessionStart[0], JSON.parse(before).hooks.SessionStart[0]);
  assert.equal(after.hooks.SessionStart[1].hooks[0].command, WEB_PLUGIN_HOOK_COMMAND);
  assert.equal(mergeWebHook(withPlugin, 'plugin'), withPlugin, 'merging twice adds nothing twice');
  const both = JSON.parse(mergeWebHook(withPlugin));
  assert.deepEqual(both.hooks.SessionStart.map((e) => e.hooks[0].command), ['echo hi', WEB_PLUGIN_HOOK_COMMAND, WEB_HOOK_COMMAND]);
  assert.throws(() => mergeWebHook(before, 'nope'), /unknown hook/);
  assert.throws(() => mergeWebHook('{ not json', 'plugin'));
});

// ---- the plugin hook at the local scope (plugin-hook-local-scope)

const OLDER_HOOK = WEB_PLUGIN_HOOK_COMMAND.replaceAll('--scope local', '--scope project');

test('Scenario: An older hook - an update line with both commands, never applied by the script', () => {
  const it = get(plan(bare({ webPluginHook: { declared: true, scope: 'project', command: OLDER_HOOK } })), 'install.web-plugin-hook');
  assert.equal(it.status, 'todo');
  assert.equal(it.install, true);
  assert.equal(it.hook, WEB_PLUGIN_HOOK_COMMAND);
  assert.equal(it.current, OLDER_HOOK);
  assert.match(renderPlan([it]), /\[will do\] Update the hook that installs the Relevo plugin in a web session so that it installs at the local scope/);
  const calls = [];
  applyPlan([it], { repo: 'o/r', io: { gh: (a) => calls.push(a), write: (p) => calls.push(p), append: (p) => calls.push(p) } });
  assert.deepEqual(calls, []);
});

test('Scenario: Run again - the current hook is reported as in place', () => {
  assert.equal(get(plan(bare({ webPluginHook: { declared: true, scope: 'local', command: WEB_PLUGIN_HOOK_COMMAND } })), 'install.web-plugin-hook').status, 'ok');
});

test('Scenario: Other hooks in the file - only the plugin hook changes, in place, and a second run changes nothing', () => {
  const before = JSON.stringify({ attribution: { commit: '' }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo bye' }] }], SessionStart: [{ hooks: [{ type: 'command', command: WEB_HOOK_COMMAND }] }, { hooks: [{ type: 'command', command: OLDER_HOOK }] }, { hooks: [{ type: 'command', command: 'echo hi' }] }] } });
  const after = mergeWebHook(before, 'plugin');
  const j = JSON.parse(after);
  assert.deepEqual(j.attribution, { commit: '' });
  assert.deepEqual(j.hooks.Stop, JSON.parse(before).hooks.Stop);
  assert.deepEqual(j.hooks.SessionStart.map((e) => e.hooks[0].command), [WEB_HOOK_COMMAND, WEB_PLUGIN_HOOK_COMMAND, 'echo hi']);
  assert.equal(mergeWebHook(after, 'plugin'), after);
});

test('a hook written by hand has its two plugin commands moved to the local scope and nothing else of it', () => {
  assert.equal(pluginCommandAtLocalScope('claude plugin install relevo@relevo'), 'claude plugin install relevo@relevo --scope local');
  assert.equal(
    pluginCommandAtLocalScope('echo a && claude plugin marketplace add elalfner/relevo --scope project && claude plugin install relevo@relevo --scope project || true'),
    'echo a && claude plugin marketplace add elalfner/relevo --scope local && claude plugin install relevo@relevo --scope local || true',
  );
  assert.equal(pluginCommandAtLocalScope(WEB_PLUGIN_HOOK_COMMAND), WEB_PLUGIN_HOOK_COMMAND, 'a current hook is left as it is');
  assert.equal(pluginCommandAtLocalScope('echo hi'), 'echo hi');
});

test('an older hook in a file that cannot be read is never rewritten, and the OpenSpec hook is not moved by the plugin merge', () => {
  assert.throws(() => mergeWebHook('{ not json', 'plugin'));
  const text = JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: WEB_HOOK_COMMAND }] }] } });
  assert.equal(mergeWebHook(text), text);
});

// ---- the agent that builds in the cloud

const blocks = readFileSync(`${root}templates/agents/antigravity-step.yml`, 'utf8');
const withBlocks = (answers) => planInit({ facts: factsFor(), answers: { ...ANSWERS, ...answers }, templates: { ...templates, agentBlocks: blocks }, current: empty(), admin: true });

test('Scenario: Antigravity chosen - the go and queue workflows get the Antigravity blocks and the shared lines stay', () => {
  const items = withBlocks({ agentBuild: 'antigravity' });
  const go = wf(items, 'relevo-go.yml').content;
  const queue = wf(items, 'relevo-queue.yml').content;
  assert.ok(!go.includes('anthropics/claude-code-action'));
  assert.match(go, /agent-guard\.mjs" run/);
  assert.match(queue, /HAS_CREDENTIAL: \$\{\{ secrets\.GEMINI_API_KEY != '' \}\}/);
  assert.ok(go.includes('name: Check the toolchain') && go.includes('go-plan.mjs'), 'the rest of the workflow is the shared one');
  const claude = withBlocks({});
  assert.equal(wf(claude, 'relevo-go.yml').content, goTemplate, 'Claude is still the template as it is');
  assert.equal(wf(claude, 'relevo-queue.yml').content, workflows['relevo-queue.yml']);
});

test('an agent other than claude and antigravity is refused, and Antigravity without its blocks is an error', () => {
  assert.throws(() => withBlocks({ agentBuild: 'gemini' }), /agentBuild must be one of claude, antigravity/);
  assert.throws(() => planInit({ facts: factsFor(), answers: { ...ANSWERS, agentBuild: 'antigravity' }, templates, current: empty(), admin: true }), /no file of blocks/);
});

test('relevo.yml for Antigravity asks for a token limit instead of a cost limit, and validates', () => {
  const text = renderConfig(template, { ...ANSWERS, agentBuild: 'antigravity', runMaxTokens: 3000000 });
  assert.match(text, /run_max_tokens: 3000000/);
  assert.ok(!/^\s*run_max_cost:/m.test(text));
  assert.match(text, /\nagent:\n {2}build: antigravity\n$/);
  assert.equal(loadConfig(text).ok, true);
  assert.match(renderConfig(template, { ...ANSWERS, agentBuild: 'antigravity' }), /run_max_tokens: 2000000/);
});

test('Scenario: Supabase platform in init - offers skills install and MCP guidance', () => {
  const facts = {
    configText: null, config: null, configErrors: [], openspecRoot: true, labels: [], branches: { base: false, release: true },
    skills: { ...Object.fromEntries(REQUIRED_SKILLS.map((n) => [n, true])), supabase: false, 'supabase-postgres-best-practices': false },
    openspec: '1.14.1', secrets: [],
  };
  const answers = {
    ...ANSWERS,
    platforms: {
      backend: { stack: 'supabase', path: 'supabase' },
      app: { stack: 'flutter', path: 'app', targets: ['android'] },
    },
  };
  const items = planInit({ facts, answers, templates, current: empty(), admin: true });
  assert.equal(get(items, 'install.skill.supabase').status, 'todo');
  assert.match(get(items, 'install.skill.supabase').command, /npx skills add supabase\/agent-skills --skill supabase/);
  assert.equal(get(items, 'install.skill.supabase-postgres-best-practices').status, 'todo');
  assert.match(get(items, 'install.skill.supabase-postgres-best-practices').command, /supabase-postgres-best-practices/);
  assert.equal(get(items, 'manual.supabase-mcp').status, 'manual');
  assert.match(get(items, 'manual.supabase-mcp').description, /Supabase MCP/);
});

// ---------- what a browser review of Vue needs

const VUE = { site: { stack: 'vue', path: 'apps/site', targets: ['web'] } };
const vuePlan = (vueWeb, platforms = VUE, over = {}) => planInit({ facts: bare({ vueWeb, ...over }), answers: { ...ANSWERS, platform: undefined, platforms }, templates, current: empty(), admin: true });

test('Scenario: Vue platform without the browser library - init offers it as a dev dependency in the platform folder, then its Chromium', () => {
  const items = vuePlan({ site: { playwright: false, chromium: false } });
  const add = items.find((i) => i.id === 'install.playwright.site');
  assert.deepEqual([add.status, add.install, add.command], ['todo', true, 'cd apps/site && npm install -D playwright']);
  assert.match(add.description, /left for you to commit/);
  const browser = items.find((i) => i.id === 'install.chromium.site');
  assert.deepEqual([browser.status, browser.command], ['todo', 'cd apps/site && npx playwright install chromium']);
  assert.ok(items.indexOf(add) < items.indexOf(browser), 'Playwright is added before its browser');
  assert.match(renderPlan(items), /\(cd apps\/site && npm install -D playwright\)/);
});

test('Scenario: Browser not installed / Already set up - only what is missing is offered', () => {
  const chromiumOnly = vuePlan({ site: { playwright: true, chromium: false } });
  assert.equal(chromiumOnly.find((i) => i.id === 'install.playwright.site').status, 'ok');
  assert.equal(chromiumOnly.find((i) => i.id === 'install.chromium.site').status, 'todo');
  const ready = vuePlan({ site: { playwright: true, chromium: true } });
  assert.deepEqual(ready.filter((i) => /^install\.(playwright|chromium)\./.test(i.id)).map((i) => i.status), ['ok', 'ok']);
  const atRoot = vuePlan({ app: { playwright: false, chromium: false } }, { app: { stack: 'vue', path: '.' } });
  assert.equal(atRoot.find((i) => i.id === 'install.playwright.app').command, 'npm install -D playwright');
});

test('init offers no Playwright for a platform that is not Vue on the web', () => {
  const flutter = plan(bare({ vueWeb: {} }));
  assert.equal(flutter.some((i) => /^install\.(playwright|chromium)\./.test(i.id)), false);
  const desktop = vuePlan({}, { site: { stack: 'vue', path: 'apps/site', targets: ['desktop'] } });
  assert.equal(desktop.some((i) => /^install\.(playwright|chromium)\./.test(i.id)), false);
});

test('Scenario: New configuration with a Vue web platform - relevo.yml has review.autopilot precheck', () => {
  const config = loadConfig(vuePlan({ site: { playwright: true, chromium: true } }).find((i) => i.id === 'config').content).config;
  assert.equal(config.review.autopilot, 'precheck');
  const flutter = loadConfig(plan(bare()).find((i) => i.id === 'config').content).config;
  assert.equal(flutter.review.autopilot, 'off');
  assert.equal(loadConfig(renderConfig(template, { platforms: VUE, autopilot: 'verify' })).config.review.autopilot, 'verify');
});

test('Scenario: Existing configuration with the autopilot off - a manual step, and relevo.yml is not rewritten', () => {
  const text = 'limits:\n  run_max_cost: 5\nreview:\n  autopilot: off\nplatforms:\n  site:\n    stack: vue\n    path: apps/site\n    targets: [web]\n';
  const items = planInit({ facts: bare({ configText: text, config: loadConfig(text).config, vueWeb: { site: { playwright: true, chromium: true } } }), answers: ANSWERS, templates, current: empty(), admin: true });
  assert.equal(items.find((i) => i.id === 'config').status, 'ok');
  const manual = items.find((i) => i.id === 'review.autopilot');
  assert.equal(manual.status, 'manual');
  assert.match(manual.description, /set review\.autopilot to precheck \(or verify\)/);
  const on = text.replace('autopilot: off', 'autopilot: precheck');
  assert.equal(planInit({ facts: bare({ configText: on, config: loadConfig(on).config, vueWeb: {} }), answers: ANSWERS, templates, current: empty(), admin: true }).some((i) => i.id === 'review.autopilot'), false);
});

test('Scenario: Default - without a runner the workflows run on ubuntu-latest and relevo.yml has no runner key', () => {
  const items = plan(bare());
  NO_DIGEST.forEach((f) => assert.equal(get(items, `workflow.${f}`).content, workflows[f]));
  assert.ok(!/^runner:/m.test(get(items, 'config').content));
  assert.ok(!/^\s*labels:/m.test(get(items, 'config').content), 'the example stays commented out');
});

test('Scenario: Self-hosted - the labels go into relevo.yml and into every runs-on of every generated workflow', () => {
  const items = planInit({ facts: bare(), answers: { ...ANSWERS, runnerLabels: ['self-hosted', 'linux-build'] }, templates, current: empty(), admin: true });
  const config = loadConfig(get(items, 'config').content);
  assert.ok(config.ok);
  assert.deepEqual(config.config.runner.labels, ['self-hosted', 'linux-build']);
  NO_DIGEST.forEach((f) => {
    const text = get(items, `workflow.${f}`).content;
    assert.ok(/runs-on: \[self-hosted, linux-build\]/.test(text), f);
    assert.ok(!/runs-on: ubuntu-latest/.test(text), f);
    assert.equal((text.match(/runs-on:/g) ?? []).length, (workflows[f].match(/runs-on:/g) ?? []).length, `${f} keeps every job`);
  });
});

test('Scenario: Regenerating a workflow - a repository that sets runner.labels gets them in a workflow it adds', () => {
  const config = loadConfig(renderConfig(template, { ...ANSWERS, runnerLabels: ['self-hosted', 'linux-build'] })).config;
  const current = empty();
  current.workflows['relevo-ship.yml'] = null;
  const items = planInit({ facts: bare({ config }), answers: ANSWERS, templates, current, admin: true });
  assert.match(get(items, 'workflow.relevo-ship.yml').content, /runs-on: \[self-hosted, linux-build\]/);
});

test('a workflow already written for the runner of the repository is reported as up to date', () => {
  const config = loadConfig(renderConfig(template, { ...ANSWERS, runnerLabels: ['self-hosted', 'linux-build'] })).config;
  const current = empty();
  current.workflows['relevo-sla.yml'] = workflows['relevo-sla.yml'].replaceAll('runs-on: ubuntu-latest', 'runs-on: [self-hosted, linux-build]');
  const items = planInit({ facts: bare({ config }), answers: ANSWERS, templates, current, admin: true });
  assert.equal(get(items, 'workflow.relevo-sla.yml').status, 'ok');
});

test('a runner with one label is written as that label, and an invalid list is refused by renderConfig', () => {
  const items = planInit({ facts: bare(), answers: { ...ANSWERS, runnerLabels: ['my-runner'] }, templates, current: empty(), admin: true });
  assert.match(get(items, 'workflow.relevo-sla.yml').content, /runs-on: my-runner\n/);
  assert.throws(() => renderConfig(template, { ...ANSWERS, runnerLabels: [] }), /needs at least one label|runner example/);
});

const BUILD_ANSWERS = { ...ANSWERS, runnerLabels: ['self-hosted', 'linux'], runnerBuildLabels: ['self-hosted', 'relevo-build'] };
const jobsRunsOn = (text) => {
  const out = {};
  let inJobs = false;
  let job = null;
  text.split('\n').forEach((line) => {
    if (/^jobs:/.test(line)) { inJobs = true; return; }
    if (!inJobs) return;
    const m = /^  ([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (m) job = m[1];
    const r = /^    runs-on: (.*)$/.exec(line);
    if (r && job) out[job] = r[1];
  });
  return out;
};

test('Scenario: Builds with their own runner - the build job gets the build labels and every other job runner.labels', () => {
  const items = planInit({ facts: bare(), answers: BUILD_ANSWERS, templates, current: empty(), admin: true });
  const config = loadConfig(get(items, 'config').content);
  assert.ok(config.ok);
  assert.deepEqual(config.config.runner.labels, ['self-hosted', 'linux']);
  assert.deepEqual(config.config.runner.build_labels, ['self-hosted', 'relevo-build']);
  const go = jobsRunsOn(get(items, 'workflow.relevo-go.yml').content);
  assert.equal(go.build, '[self-hosted, relevo-build]');
  assert.equal(go.decide, '[self-hosted, linux]');
  assert.equal(go.requeue, '[self-hosted, linux]');
  NO_DIGEST.filter((f) => f !== 'relevo-go.yml').forEach((f) => {
    const text = get(items, `workflow.${f}`).content;
    assert.ok(!/relevo-build/.test(text), `${f} has no build runner`);
    assert.ok(/runs-on: \[self-hosted, linux\]/.test(text), f);
    assert.ok(!/runs-on: ubuntu-latest/.test(text), f);
  });
});

test('Scenario: No separate runner - without the key nothing changes', () => {
  const items = planInit({ facts: bare(), answers: { ...ANSWERS, runnerLabels: ['self-hosted', 'linux'] }, templates, current: empty(), admin: true });
  assert.ok(!/build_labels/.test(get(items, 'config').content.replace(/^#.*$/gm, '')));
  const go = jobsRunsOn(get(items, 'workflow.relevo-go.yml').content);
  assert.deepEqual(Object.values(go), ['[self-hosted, linux]', '[self-hosted, linux]', '[self-hosted, linux]']);
});

test('Scenario: Light jobs on the runners of GitHub - only the build job is self-hosted', () => {
  const items = planInit({ facts: bare(), answers: { ...ANSWERS, runnerBuildLabels: ['self-hosted', 'relevo-build'] }, templates, current: empty(), admin: true });
  const config = loadConfig(get(items, 'config').content);
  assert.ok(config.ok);
  assert.deepEqual(config.config.runner.labels, ['ubuntu-latest']);
  const go = jobsRunsOn(get(items, 'workflow.relevo-go.yml').content);
  assert.equal(go.build, '[self-hosted, relevo-build]');
  assert.equal(go.decide, 'ubuntu-latest');
  assert.equal(go.requeue, 'ubuntu-latest');
});

test('Scenario: Regenerating the go workflow - a repository that sets runner.build_labels keeps both', () => {
  const config = loadConfig(renderConfig(template, BUILD_ANSWERS)).config;
  const items = planInit({ facts: bare({ config }), answers: ANSWERS, templates, current: empty(), admin: true });
  const go = jobsRunsOn(get(items, 'workflow.relevo-go.yml').content);
  assert.equal(go.build, '[self-hosted, relevo-build]');
  assert.equal(go.decide, '[self-hosted, linux]');
  // a rewrite of the file already written for both settings is up to date
  const current = empty();
  current.workflows['relevo-go.yml'] = get(items, 'workflow.relevo-go.yml').content;
  const again = planInit({ facts: bare({ config }), answers: ANSWERS, templates, current, admin: true });
  assert.equal(get(again, 'workflow.relevo-go.yml').status, 'ok');
});

test('only the go workflow has a build job', () => {
  WORKFLOW_FILES.filter((f) => f !== 'relevo-go.yml').forEach((f) => assert.ok(!('build' in jobsRunsOn(workflows[f])), f));
});

test('the skill asks about the build runner only after the person says the runner is self-hosted', () => {
  const skill = readFileSync(`${root}skills/init/SKILL.md`, 'utf8');
  const line = skill.split('\n').find((l) => /self-hosted runner/.test(l) && /runnerLabels|runner\.labels/.test(l));
  assert.ok(line, 'the self-hosted question exists');
  assert.match(line, /Ask nothing more when the answer is no/);
  assert.ok(line.indexOf('runner.build_labels') > line.indexOf('On a yes'), 'the build question is inside the yes branch');
  assert.match(skill, /runnerBuildLabels/);
});

// ---------- updating a workflow that differs

const withOneFile = (file, text) => { const c = empty(); c.workflows[file] = text; return c; };
const planUpgradeWith = (upgrades, file = 'relevo-sla.yml', text = 'name: an old workflow\n') => planInit({ facts: bare(), answers: ANSWERS, templates, current: withOneFile(file, text), admin: true, upgrades });

test('Scenario: A clean merge - the plan offers to update the workflow, shows the difference and writes the merged text on confirmation', () => {
  const state = { status: 'update', from: '0.5.0', to: '0.8.0', text: 'name: merged\n', diff: '-old\n+new' };
  const item = get(planUpgradeWith({ 'relevo-sla.yml': state }), 'workflow.relevo-sla.yml');
  assert.equal(item.status, 'todo');
  assert.match(item.description, /Update \.github\/workflows\/relevo-sla\.yml from 0\.5\.0 to 0\.8\.0, keeping your own changes/);
  assert.equal(item.content, 'name: merged\n');
  assert.match(renderPlan([item]), /\[will do\] Update .*\n {10}-old\n {10}\+new/, 'the plan shows the difference');
  const written = {};
  const results = applyPlan([item], { repo: 'o/r', io: { write: (p, t) => { written[p] = t; }, gh: () => '' } });
  assert.ok(results[0].ok);
  assert.deepEqual(written, { '.github/workflows/relevo-sla.yml': 'name: merged\n' });
});

test('Scenario: Confirmation - an update the person does not confirm is not written', () => {
  const item = get(planUpgradeWith({ 'relevo-sla.yml': { status: 'update', from: '0.5.0', to: '0.8.0', text: 'x\n' } }), 'workflow.relevo-sla.yml');
  const written = [];
  const results = applyPlan(skipItems([item], ['workflow.relevo-sla.yml']), { repo: 'o/r', io: { write: (p) => written.push(p), gh: () => '' } });
  assert.deepEqual(written, []);
  assert.deepEqual(results.filter((r) => r.ok && r.id === 'workflow.relevo-sla.yml'), []);
});

test('Scenario: A conflict - the file stays as it is, the plan names it and shows both versions', () => {
  const state = { status: 'conflict', from: '0.5.0', conflicts: [{ yours: 'run: mine', theirs: 'run: theirs' }] };
  const item = get(planUpgradeWith({ 'relevo-sla.yml': state }), 'workflow.relevo-sla.yml');
  assert.equal(item.status, 'differs');
  assert.match(item.description, /cannot be updated without a conflict \(1 place\(s\) changed by you and by the new template\); it is left as it is/);
  const text = renderPlan([item]);
  assert.match(text, /yours:\n {10}run: mine\n {10}the new template:\n {10}run: theirs/);
  assert.equal(item.content, undefined, 'there is nothing to write');
});

test('a merge that is not safe says why, and a missing base asks for --from', () => {
  const unsafe = get(planUpgradeWith({ 'relevo-sla.yml': { status: 'conflict', from: '0.5.0', conflicts: [], message: 'the merge is not safe: it does not have exactly one RELEVO_VERSION' } }), 'workflow.relevo-sla.yml');
  assert.match(unsafe.description, /not safe/);
  const nobase = get(planUpgradeWith({ 'relevo-sla.yml': { status: 'nobase' } }), 'workflow.relevo-sla.yml');
  assert.equal(nobase.status, 'differs');
  assert.match(nobase.description, /no published version is close to it.*--from <version>/);
  const failed = get(planUpgradeWith({ 'relevo-sla.yml': { status: 'error', message: 'npm failed' } }), 'workflow.relevo-sla.yml');
  assert.match(failed.description, /could not be checked for an update \(npm failed\); it is left as it is/);
});

test('Scenario: A file that is current - the plan reports the workflow as up to date', () => {
  const item = get(planUpgradeWith({ 'relevo-sla.yml': { status: 'current' } }), 'workflow.relevo-sla.yml');
  assert.equal(item.status, 'ok');
  assert.match(item.description, /is up to date \(with your own changes\)/);
});

test('the state of the update is asked for only for a workflow that exists and differs', () => {
  const asked = [];
  const upgrades = (file) => { asked.push(file); return { status: 'current' }; };
  planInit({ facts: bare(), answers: ANSWERS, templates, current: withOneFile('relevo-sla.yml', 'name: old\n'), admin: true, upgrades });
  assert.deepEqual(asked, ['relevo-sla.yml'], 'not for the files that are missing, nor for one that already equals the template');
  const same = [];
  planInit({ facts: bare(), answers: ANSWERS, templates, current: withOneFile('relevo-sla.yml', workflows['relevo-sla.yml']), admin: true, upgrades: (f) => { same.push(f); return { status: 'current' }; } });
  assert.deepEqual(same, [], 'a workflow that equals what init writes needs no check');
});

test('without a state a workflow that differs is reported as before and left alone', () => {
  const item = get(planUpgradeWith({}), 'workflow.relevo-sla.yml');
  assert.equal(item.status, 'differs');
  assert.match(item.description, /exists and differs from the template; it is left as it is/);
});

test('Scenario: Anywhere else - init writes a workflow only under .github/workflows/', () => {
  const bad = { id: 'workflow.evil.yml', status: 'todo', description: 'x', path: '../outside.yml', content: 'x' };
  const results = applyPlan([bad], { repo: 'o/r', io: { write: () => assert.fail('must not write'), gh: () => '' } });
  assert.equal(results[0].ok, false);
  assert.match(results[0].message, /refusing to write \.\.\/outside\.yml/);
});

// ---------- recommended skills of Flutter (flutter-recommended-skills)

const recItems = (recommendedSkills) => {
  const facts = {
    configText: null, config: null, configErrors: [], openspecRoot: true, labels: [], branches: { base: false, release: true },
    skills: Object.fromEntries(REQUIRED_SKILLS.map((n) => [n, true])), openspec: '1.14.1', secrets: [], recommendedSkills,
  };
  const answers = { ...ANSWERS, platforms: { app: { stack: 'flutter', path: 'app', targets: ['android'] } } };
  return planInit({ facts, answers, templates, current: empty(), admin: true });
};
const SET = ['flutter-add-widget-test', 'dart-add-unit-test'];
const missingAt = (...paths) => paths.map((path) => ({ path, skills: SET }));
const REC = (claude, antigravity = null, { claudeMissing = claude === 'missing' ? missingAt('app') : [], antigravityMissing = antigravity === 'missing' ? missingAt('app') : [] } = {}) => ({ stack: 'flutter', claude, plugin: false, claudeMissing, antigravity, antigravityMissing });
const recIds = (items) => items.filter((i) => i.id.includes('recommended.')).map((i) => i.id);

test('Scenario: Offered for Claude Code - one optional install for the platform folder, with its exact command, nothing written', () => {
  const items = recItems(REC('missing'));
  const install = get(items, 'install.recommended.flutter.claude.app');
  assert.equal(install.command, 'cd app && npx skills add flutter/agent-plugins --skill flutter-add-widget-test --skill dart-add-unit-test --agent claude-code --copy --yes');
  assert.deepEqual([install.status, install.install, install.optional], ['todo', true, true]);
  assert.match(install.description, /^Optional: install the default Dart and Flutter skills \(flutter-add-widget-test, dart-add-unit-test\) for Claude Code into app/);
  assert.match(install.description, /commit both/);
  assert.match(install.detail, /nothing else changes/);
  assert.equal(items.filter((i) => i.id.startsWith('install.recommended.') && i.command?.includes('claude plugin')).length, 0, 'the plugin is not offered');
});

test('Scenario: Two Flutter platforms - one optional install per folder, and a platform at the root installs at the root', () => {
  const items = recItems(REC('missing', null, { claudeMissing: missingAt('app', 'admin', '.') }));
  assert.deepEqual(recIds(items).filter((id) => id.startsWith('install.')), ['install.recommended.flutter.claude.app', 'install.recommended.flutter.claude.admin', 'install.recommended.flutter.claude.root']);
  assert.match(get(items, 'install.recommended.flutter.claude.admin').command, /^cd admin && npx skills add/);
  assert.match(get(items, 'install.recommended.flutter.claude.root').command, /^npx skills add/);
});

test('Scenario: Offered for the Antigravity CLI - one more install with the universal agent, and the manual steps', () => {
  const items = recItems(REC('present', 'missing'));
  const cli = get(items, 'install.recommended.flutter.antigravity.app');
  assert.equal(cli.command, 'cd app && npx skills add flutter/agent-plugins --skill flutter-add-widget-test --skill dart-add-unit-test --agent universal --copy --yes');
  assert.deepEqual([cli.status, cli.install, cli.optional], ['todo', true, true]);
  assert.equal(get(items, 'install.recommended.flutter.claude').status, 'ok');
  assert.match(get(items, 'manual.recommended.flutter.antigravity-ide').description, /Settings > Customizations > Build with Google Plugins/);
  assert.match(get(items, 'manual.recommended.flutter.mcp').checklist[0], /"dart".*"mcp-server"/);
  assert.match(get(items, 'manual.recommended.flutter.mcp').description, /\.agents\/mcp_config\.json/);
  assert.equal(get(items, 'manual.recommended.flutter.rules').status, 'manual');
});

test('Scenario: Declined - skipping an optional install changes nothing else', () => {
  const items = recItems(REC('missing'));
  const skipped = skipItems(items, ['install.recommended.flutter.claude.app']);
  assert.equal(get(skipped, 'install.recommended.flutter.claude.app').status, 'skipped');
  assert.equal(get(skipped, 'config').status, get(items, 'config').status);
});

test('Scenario: Already installed - ok lines, no install and no manual steps', () => {
  const items = recItems(REC('present', 'present'));
  assert.deepEqual(recIds(items), ['install.recommended.flutter.claude', 'install.recommended.flutter.antigravity']);
  items.filter((i) => i.id.includes('recommended.')).forEach((i) => assert.equal(i.status, 'ok'));
});

test('Scenario: Not applicable - no recommendation without facts, and the Antigravity steps only when it is in use', () => {
  assert.deepEqual(recIds(recItems(null)), []);
  assert.deepEqual(recIds(recItems(REC('missing', null))).sort(), ['install.recommended.flutter.claude.app', 'manual.recommended.flutter.commit', 'manual.recommended.flutter.rules']);
});

test('Scenario: Steps that are not commands - committing, the rules, the IDE and the MCP entry are manual steps that carry nothing to write', () => {
  const items = recItems(REC('missing', 'missing')).filter((i) => i.id.includes('recommended.'));
  assert.match(get(items, 'manual.recommended.flutter.commit').description, /Commit the new skills folder and skills-lock\.json/);
  items.filter((i) => i.id.startsWith('manual.')).forEach((i) => {
    assert.equal(i.status, 'manual', i.id);
    assert.ok(!('path' in i) && !('content' in i) && !('command' in i), `${i.id} writes and runs nothing`);
  });
});

test('Scenario: Steps that are not commands - applyPlan runs none of them and writes no file for them', () => {
  const items = recItems(REC('missing', 'missing'));
  const written = [];
  const io = { gh: () => '{}', write: (p) => written.push(p), append: (p) => written.push(p), mkdir: (p) => written.push(p) };
  const results = applyPlan(items.filter((i) => i.id.includes('recommended.')), { repo: 'o/r', io });
  assert.deepEqual(results, []);
  assert.deepEqual(written, []);
});

test('a recommended install is shown in the plan with its command', () => {
  const text = renderPlan(recItems(REC('missing')));
  assert.match(text, /Optional: install the default Dart and Flutter skills \(flutter-add-widget-test, dart-add-unit-test\) for Claude Code into app.*\(cd app && npx skills add flutter\/agent-plugins/);
});

// A stack the plugin does not ship: the file of the repository is the whole profile.
const SHIPPED = ['flutter', 'vue', 'laravel', 'supabase', 'nhost'];
const ownFacts = { configText: null, config: null, configErrors: [], openspecRoot: true, labels: [], branches: { base: false, release: true }, skills: {} };
const goAnswers = (extra = {}) => ({ ...ANSWERS, platform: undefined, platforms: { app: { stack: 'go', path: '.' } }, ...extra });
const profileOf = (items, stack) => items.find((i) => i.id === `stack-profile.${stack}`);

test('Scenario: A Go platform - the plan proposes the whole profile, with its commands commented, and it parses', async () => {
  const { parseProfile } = await import('../scripts/lib/stack-profile.mjs');
  const item = profileOf(planInit({ facts: ownFacts, answers: goAnswers(), templates: { ...templates, shippedStacks: SHIPPED }, current: empty(), admin: true }), 'go');
  assert.equal(item.status, 'todo');
  assert.equal(item.path, '.relevo/stacks/go.md');
  assert.match(item.description, /left for you to commit/);
  assert.match(item.description, /the plugin does not ship/);
  const parsed = parseProfile(item.content);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.profile.stack, 'go');
  assert.deepEqual(parsed.profile.commands, {}, 'no command is written for the person');
  ['analyze', 'test', 'format'].forEach((c) => assert.match(item.content, new RegExp(`^#   ${c}: `, 'm')));
  assert.match(item.content, /^## Hygiene for the developer$/m);
  assert.match(item.content, /^## What the auditor looks for in the diff$/m);
});

test('Scenario: A stack the plugin ships - no profile file is proposed and the form that adds to the plugin stays', () => {
  const plan = planInit({ facts: ownFacts, answers: goAnswers({ platforms: { app: { stack: 'vue', path: '.', targets: ['web'] } } }), templates: { ...templates, shippedStacks: SHIPPED }, current: empty(), admin: true });
  assert.equal(profileOf(plan, 'vue'), undefined);
  const asked = profileOf(planInit({ facts: ownFacts, answers: goAnswers({ platforms: { app: { stack: 'vue', path: '.', targets: ['web'] } }, stackProfiles: ['vue'] }), templates: { ...templates, shippedStacks: SHIPPED }, current: empty(), admin: true }), 'vue');
  assert.match(asked.description, /adds to the plugin's/);
  assert.match(asked.content, /Lists are added to the plugin's profile/);
  assert.doesNotMatch(asked.content, /# commands:/);
});

test('Scenario: The person declines the profile of a stack the plugin does not ship - none is planned', () => {
  const plan = planInit({ facts: ownFacts, answers: goAnswers({ declinedStackProfiles: ['go'] }), templates: { ...templates, shippedStacks: SHIPPED }, current: empty(), admin: true });
  assert.equal(profileOf(plan, 'go'), undefined);
  assert.equal(plan.find((i) => i.id === 'config').status, 'todo');
});

test('Scenario: The file of an own stack already exists - it is left as it is', () => {
  const plan = planInit({ facts: ownFacts, answers: goAnswers(), templates: { ...templates, shippedStacks: SHIPPED }, current: { ...empty(), stackProfiles: { go: true } }, admin: true });
  const item = profileOf(plan, 'go');
  assert.equal(item.status, 'ok');
  assert.equal(item.content, undefined);
});

test('Scenario: Without the list of shipped stacks nothing is proposed on its own', () => {
  assert.equal(profileOf(planInit({ facts: ownFacts, answers: goAnswers(), templates, current: empty(), admin: true }), 'go'), undefined);
});

// ---------- Laravel Boost and the community Vue skills (laravel-vue-skills)

const sourceItems = (extra) => {
  const facts = {
    configText: null, config: null, configErrors: [], openspecRoot: true, labels: [], branches: { base: false, release: true },
    skills: Object.fromEntries(REQUIRED_SKILLS.map((n) => [n, true])), openspec: '1.14.1', secrets: [], ...extra,
  };
  return planInit({ facts, answers: { ...ANSWERS, platforms: { api: { stack: 'laravel', path: 'api', targets: [] } } }, templates, current: empty(), admin: true });
};
const LV = (over = {}) => ({ name: 'api', path: 'api', boost: false, skillsCommitted: false, ...over });
const ids = (items, prefix) => items.filter((i) => i.id.startsWith(prefix)).map((i) => i.id);

test('Scenario: Offered - two optional installs for the Laravel folder, the second asking nothing, and nothing written', () => {
  const items = sourceItems({ laravelBoost: [LV()] });
  const require = get(items, 'install.recommended.laravel.boost.api');
  const install = get(items, 'install.recommended.laravel.skills.api');
  assert.equal(require.command, 'cd api && composer require laravel/boost --dev');
  assert.equal(install.command, 'cd api && php artisan boost:install --skills --no-interaction');
  [require, install].forEach((i) => assert.deepEqual([i.status, i.install, i.optional], ['todo', true, true]));
  assert.ok(items.indexOf(require) < items.indexOf(install), 'the package first');
});

test('Scenario: Commit what Boost wrote - a manual step names the files, the other agents and the cloud runner', () => {
  const step = get(sourceItems({ laravelBoost: [LV()] }), 'manual.recommended.laravel.commit');
  assert.equal(step.status, 'manual');
  assert.match(step.description, /\.claude\/skills, boost\.json, composer\.json and composer\.lock/);
  assert.match(step.description, /\.agents\/ or \.kiro\//);
  assert.match(step.description, /Laravel says they can be kept out of git/);
  assert.match(step.description, /cloud runner reads only what is committed/);
});

test('Scenario: Declined - skipping an install of Boost changes nothing else', () => {
  const items = sourceItems({ laravelBoost: [LV()] });
  const skipped = skipItems(items, ['install.recommended.laravel.boost.api', 'install.recommended.laravel.skills.api']);
  assert.equal(get(skipped, 'install.recommended.laravel.skills.api').status, 'skipped');
  assert.equal(get(skipped, 'config').status, get(items, 'config').status);
});

test('Scenario: Already installed - one ok line and no install; with Boost required and no skills only the second install is offered', () => {
  const done = sourceItems({ laravelBoost: [LV({ boost: true, skillsCommitted: true })] });
  assert.deepEqual(ids(done, 'install.recommended.laravel'), ['install.recommended.laravel']);
  assert.equal(get(done, 'install.recommended.laravel').status, 'ok');
  assert.equal(get(done, 'manual.recommended.laravel.commit'), undefined);
  const half = sourceItems({ laravelBoost: [LV({ boost: true })] });
  assert.deepEqual(ids(half, 'install.recommended.laravel'), ['install.recommended.laravel.skills.api']);
});

test('Scenario: No composer file - nothing is offered for Laravel', () => {
  assert.deepEqual(ids(sourceItems({ laravelBoost: [] }), 'install.recommended.laravel'), []);
  assert.deepEqual(ids(sourceItems({}), 'install.recommended.laravel'), []);
});

const VUE_OFFER = (over = {}) => ({ stack: 'vue', name: 'web', path: 'web', skills: ['vue-best-practices', 'vue-testing-best-practices'], missing: ['vue-best-practices', 'vue-testing-best-practices'], ...over });

test('Scenario: Offered with the label - an optional install for the Vue folder that says not official and an early experiment', () => {
  const item = get(sourceItems({ offeredSkills: [VUE_OFFER()] }), 'install.offered.vue.web');
  assert.equal(item.command, 'cd web && npx skills add vuejs-ai/skills --skill vue-best-practices --skill vue-testing-best-practices --agent claude-code --copy --yes');
  assert.deepEqual([item.status, item.install, item.optional], ['todo', true, true]);
  assert.match(item.description, /not official/);
  assert.match(item.description, /early experiment/);
  assert.match(item.description, /commit both/);
});

test('Scenario: Installed - the line is done, and only the missing skill is offered when one is there', () => {
  assert.equal(get(sourceItems({ offeredSkills: [VUE_OFFER({ missing: [] })] }), 'install.offered.vue.web').status, 'ok');
  const one = get(sourceItems({ offeredSkills: [VUE_OFFER({ missing: ['vue-testing-best-practices'] })] }), 'install.offered.vue.web');
  assert.match(one.command, /--skill vue-testing-best-practices --agent/);
  assert.ok(!one.command.includes('--skill vue-best-practices'));
});

// ---- read denials of the restricted files


const LIST = restrictedList();
const denialFacts = (settingsText, extra = {}) => ({ restricted: restrictedFacts({ list: LIST, root: '/work/repo', read: (p) => (p === '.claude/settings.json' ? settingsText : null), present: ['.env'], ...extra }) });

test('Scenario: Offered for Claude Code - one optional item shows the Read entries and the sandbox entries, and nothing is written by the script', () => {
  const it = get(plan(bare(denialFacts(null))), 'install.restricted-deny');
  assert.equal(it.status, 'todo');
  assert.equal(it.install, true);
  assert.equal(it.optional, true);
  const shown = JSON.parse(it.entries);
  assert.ok(shown.permissions.deny.includes('Read(**/.env)'));
  assert.ok(shown.sandbox.filesystem.denyRead.includes('**/.env'));
  assert.ok(![...shown.permissions.deny, ...shown.sandbox.filesystem.denyRead].some((e) => e.includes('example')), 'the example file is not among them');
  assert.match(it.detail, /switches nothing on/);
  assert.match(renderPlan([it]), /\[will do\] Optional: deny the read of the restricted files/);
  const calls = [];
  applyPlan([it], { repo: 'o/r', io: { gh: (a) => calls.push(a), write: (p) => calls.push(p), append: (p) => calls.push(p) } });
  assert.deepEqual(calls, [], 'nothing is written before the person says yes');
});

test('Scenario: Existing settings are kept - the accepted item adds the missing denials after the entries the person wrote', () => {
  const before = JSON.stringify({ attribution: { commit: '' }, permissions: { allow: ['Bash(git status)'], deny: ['Bash(curl:*)', 'Read(**/.env)'] }, sandbox: { enabled: true, filesystem: { allowWrite: ['/tmp'] } } }, null, 2);
  const after = JSON.parse(mergeClaudeDenials(before, LIST));
  assert.deepEqual(after.attribution, { commit: '' });
  assert.deepEqual(after.permissions.allow, ['Bash(git status)']);
  assert.deepEqual(after.permissions.deny.slice(0, 2), ['Bash(curl:*)', 'Read(**/.env)'], 'the entries of the person keep their place');
  assert.equal(after.permissions.deny.filter((r) => r === 'Read(**/.env)').length, 1, 'an entry that was there is not repeated');
  assert.ok(after.permissions.deny.includes('Read(**/*.pem)'));
  assert.equal(after.sandbox.enabled, true);
  assert.deepEqual(after.sandbox.filesystem.allowWrite, ['/tmp']);
  assert.ok(after.sandbox.filesystem.denyRead.includes('**/.env'));
  assert.equal(mergeClaudeDenials(JSON.stringify(after), LIST), JSON.stringify(after), 'a file that has everything is returned as it is');
});

test('a new file gets the entries and the sandbox is not switched on; a broken file is never rewritten', () => {
  const made = JSON.parse(mergeClaudeDenials(null, LIST));
  assert.deepEqual(made.permissions.deny, claudeProposal(LIST).deny);
  assert.equal(made.sandbox.enabled, undefined);
  assert.throws(() => mergeClaudeDenials('{ not json', LIST));
  assert.throws(() => mergeClaudeDenials('[]', LIST), /not a JSON object/);
  assert.throws(() => mergeClaudeDenials('{"permissions":{"deny":"x"}}', LIST), /not a list/);
});

test('Scenario: Declined - the item is left as todo with nothing applied, and the plan goes on', () => {
  const items = skipItems(plan(bare(denialFacts(null))), ['install.restricted-deny']);
  assert.equal(get(items, 'install.restricted-deny').status, 'skipped');
  assert.equal(get(items, 'config').status, 'todo', 'the rest of the plan is as it was');
  const results = applyPlan(items.filter((i) => i.id === 'install.restricted-deny'), { repo: 'o/r', io: { gh: () => '', write: () => assert.fail('nothing is written'), append: () => assert.fail('nothing is appended') } });
  assert.deepEqual(results, [], 'a declined item is not applied and makes no later step fail');
});

test('a repository whose settings already deny the files shows the item as in place, and a broken file as manual', () => {
  const have = JSON.stringify({ permissions: { deny: claudeProposal(LIST).deny }, sandbox: { filesystem: { denyRead: claudeProposal(LIST).denyRead } } });
  assert.equal(get(plan(bare(denialFacts(have))), 'install.restricted-deny').status, 'ok');
  assert.equal(get(plan(bare(denialFacts('{ nope'))), 'install.restricted-deny').status, 'manual');
  assert.equal(get(plan(bare()), 'install.restricted-deny'), undefined, 'without the fact there is no item');
  assert.deepEqual(missingClaudeEntries(JSON.parse(have), LIST), { deny: [], denyRead: [] });
});

test('a project entry of restricted_paths is in the proposal, and Antigravity gets exact-path rules for the files that exist', () => {
  const own = restrictedList({ restricted_paths: ['infra/prod.tfvars'] });
  assert.ok(claudeProposal(own).deny.includes('Read(./infra/prod.tfvars)'));
  const facts = denialFacts(null, { list: own, present: ['.env', 'infra/prod.tfvars'], antigravity: true });
  const it = get(plan(bare(facts)), 'install.restricted-deny.antigravity');
  assert.equal(it.status, 'todo');
  assert.deepEqual(JSON.parse(it.entries).permissions.deny, ['read_file(/work/repo/.env)', 'read_file(/work/repo/infra/prod.tfvars)']);
  assert.match(it.detail, /matches no glob/);
  const merged = JSON.parse(mergeAgyDenials('{"modelProvider":"gemini","permissions":{"deny":["read_url(*)"],"allow":["command(git)"]}}', JSON.parse(it.entries).permissions.deny));
  assert.deepEqual(merged.permissions.deny, ['read_url(*)', 'read_file(/work/repo/.env)', 'read_file(/work/repo/infra/prod.tfvars)']);
  assert.deepEqual(merged.permissions.allow, ['command(git)']);
  assert.equal(get(plan(bare(denialFacts(null))), 'install.restricted-deny.antigravity'), undefined, 'not offered when the repository does not use it');
});

// ---------- the same facts as doctor (doctor-agents-skills)

const skillFactsFor = (files, adapters = []) => recommendedSkillFacts({ stack: 'flutter', platforms: [{ path: 'app', skills: SET }], exists: (p) => files.includes(p), tool: () => { throw new Error('claude is not installed'); }, adapters });

test('Scenario: Skills under .agents/skills - init lists the Claude Code line as done and offers no install', () => {
  const items = recItems(skillFactsFor(SET.map((n) => `app/.agents/skills/${n}`)));
  assert.equal(get(items, 'install.recommended.flutter.claude').status, 'ok');
  assert.deepEqual(recIds(items).filter((id) => id.startsWith('install.') && id !== 'install.recommended.flutter.claude'), []);
  assert.equal(get(items, 'manual.recommended.flutter.commit'), undefined, 'nothing to commit when nothing is offered');
});

test('Scenario: Skills under neither folder - init still offers the install for Claude Code from the folder of the platform', () => {
  const items = recItems(skillFactsFor([]));
  assert.match(get(items, 'install.recommended.flutter.claude.app').command, /^cd app && npx skills add flutter\/agent-plugins .* --agent claude-code --copy --yes$/);
});

test('Scenario: Antigravity in use with the skills only under .claude/skills - the install for Antigravity is offered', () => {
  const items = recItems(skillFactsFor(SET.map((n) => `app/.claude/skills/${n}`), [{ scope: 'project' }]));
  assert.equal(get(items, 'install.recommended.flutter.claude').status, 'ok');
  assert.match(get(items, 'install.recommended.flutter.antigravity.app').command, /--agent universal/);
});

// ---- agent settings with Antigravity (specialist-review-lenses)
test('Scenario: Init with Antigravity - warns specifically on unapplied settings or effort-suffix conflict, and stays quiet on applied settings', () => {
  const withConfig = (agent, given) => bare({ config: { ...loadConfig(template).config, agent: { build: agent }, agents_given: given } });
  const items = plan(withConfig('antigravity', ['agents.qa.security.model', 'agents.dev.effort']));
  const warning = get(items, 'warn.agent-settings');
  assert.equal(warning.status, 'warning');
  assert.match(warning.description, /Not applied with this agent: agents\.qa\.security\.model, agents\.dev\.effort/);
  assert.match(renderPlan(items), /\[warning\] Not applied with this agent/);
  assert.equal(get(plan(withConfig('claude', ['agents.dev.model'])), 'warn.agent-settings'), undefined);
  assert.equal(get(plan(withConfig('antigravity', [])), 'warn.agent-settings'), undefined);

  const applied = loadConfig('agent:\n  build: antigravity\nlimits:\n  run_max_tokens: 2000000\nplatform: flutter-android\nagents:\n  antigravity:\n    main:\n      model: gemini-4-neon\n      effort: high\n    dev:\n      model: inherit\n').config;
  assert.equal(get(plan(bare({ config: applied })), 'warn.agent-settings'), undefined);
  assert.equal(get(plan(bare({ config: applied })), 'warn.agent-main-effort-conflict'), undefined);

  const conflict = loadConfig('agent:\n  build: antigravity\nlimits:\n  run_max_tokens: 2000000\nplatform: flutter-android\nagents:\n  antigravity:\n    main:\n      model: gemini-4-neon-high\n      effort: low\n').config;
  assert.match(get(plan(bare({ config: conflict })), 'warn.agent-main-effort-conflict').description, /conflicts with effort "low"/);
});

test('Scenario: A new configuration file - the three design system keys appear commented out with their explanation', () => {
  assert.match(template, /^ {2}# system: .*interface step/m);
  ['tokens', 'components', 'references'].forEach((k) => assert.match(template, new RegExp(`#\\s+${k}: \\[\\]\\s+# \\S`)));
  assert.equal(loadConfig(template).ok, true);
});

// ---- the credential in force: answer, then the only secret, then the installed line, then the API key

const TOKEN_SECRET = ['CLAUDE_CODE_OAUTH_TOKEN'];
const KEY_SECRET = ['ANTHROPIC_API_KEY'];
const withDiff = (before, state) => (state.status === 'update' ? { ...state, diff: unifiedDiff(before, state.text) } : state);
const withGo = (text) => ({ ...empty(), workflows: { ...empty().workflows, 'relevo-go.yml': text } });
const noCredential = (answers, facts, current = empty()) => planInit({ facts, answers: Object.fromEntries(Object.entries({ ...ANSWERS, ...answers }).filter(([k]) => k !== 'credential' || answers.credential)), templates, current, admin: true });

test('resolveCredential - every step of the order', () => {
  const sub = credentialLine(goTemplate, 'subscription');
  assert.deepEqual(resolveCredential({ answer: 'api_key', secrets: TOKEN_SECRET }), { credential: 'api_key', source: 'answer' });
  assert.deepEqual(resolveCredential({ secrets: TOKEN_SECRET, installed: goTemplate }), { credential: 'subscription', source: 'secret' });
  assert.deepEqual(resolveCredential({ secrets: KEY_SECRET, installed: sub }), { credential: 'api_key', source: 'secret' });
  assert.deepEqual(resolveCredential({ secrets: [...KEY_SECRET, ...TOKEN_SECRET], installed: sub }), { credential: 'subscription', source: 'workflow' });
  assert.deepEqual(resolveCredential({ secrets: [], installed: sub }), { credential: 'subscription', source: 'workflow' });
  assert.deepEqual(resolveCredential({ secrets: null, installed: null }), { credential: 'api_key', source: 'default' });
  assert.deepEqual(resolveCredential({ secrets: [...KEY_SECRET, ...TOKEN_SECRET] }), { credential: 'api_key', source: 'default' });
  assert.throws(() => resolveCredential({ answer: 'password' }), /credential must be one of api_key, subscription/);
});

test('Scenario: Only the token exists - no answer, so the new workflow uses the token and concurrent_agents is 1', () => {
  const items = noCredential({ runs: 'cloud' }, factsFor({ secrets: TOKEN_SECRET }));
  assert.match(wf(items, 'relevo-go.yml').content, /^ {10}claude_code_oauth_token:/m);
  assert.equal(loadConfig(get(items, 'config').content).config.limits.concurrent_agents, 1);
  assert.match(get(items, 'credential').description, /taken from the secret CLAUDE_CODE_OAUTH_TOKEN/);
  assert.equal(get(items, 'manual.api-key').status, 'ok');
});

test('Scenario: Both secrets or none, no workflow - an API key is assumed and the plan says so', () => {
  for (const secrets of [[], [...KEY_SECRET, ...TOKEN_SECRET]]) {
    const items = noCredential({ runs: 'cloud' }, factsFor({ secrets }));
    assert.match(wf(items, 'relevo-go.yml').content, /^ {10}anthropic_api_key:/m);
    assert.equal(get(items, 'credential').status, 'warning');
    assert.match(get(items, 'credential').description, /API key is assumed/);
  }
});

test('Scenario: The secret outweighs an installed line - the reported case plans the switch, and a second run finds nothing to do', () => {
  const answers = { ...ANSWERS, runs: 'cloud' };
  delete answers.credential;
  const first = planInit({ facts: factsFor({ secrets: KEY_SECRET }), answers, templates, current: empty(), admin: true });
  const installedText = wf(first, 'relevo-go.yml').content;
  assert.match(installedText, /^ {10}anthropic_api_key:/m);
  // The same wiring as scripts/init.mjs: the credential in force goes to planUpgrades.
  const run = (secrets, current) => {
    const facts = factsFor({ secrets });
    const upgrades = (file) => withDiff(current.workflows[file], planUpgrades({
      files: [file], ours: current.workflows, templates: templates.workflows, agentBlocks: null, labels: undefined, build: 'claude', source: { versions: () => ['9.9.9'], read: () => goTemplate }, restricted: restrictedList(facts.config),
      credential: resolveCredential({ answer: answers.credential, secrets, installed: current.workflows['relevo-go.yml'] }).credential,
    })[file]);
    return planInit({ facts, answers, templates, current, admin: true, upgrades });
  };
  const reported = run(TOKEN_SECRET, withGo(installedText));
  const item = wf(reported, 'relevo-go.yml');
  assert.equal(item.status, 'todo');
  assert.match(item.content, /^ {10}claude_code_oauth_token:/m);
  assert.doesNotMatch(item.content, /^ {10}anthropic_api_key:/m);
  assert.match(item.diff, /^\+ {10}claude_code_oauth_token:/m);
  const again = run(TOKEN_SECRET, withGo(item.content));
  assert.equal(wf(again, 'relevo-go.yml').status, 'ok');
  const both = run([...KEY_SECRET, ...TOKEN_SECRET], withGo(item.content));
  assert.equal(wf(both, 'relevo-go.yml').status, 'ok', 'with both secrets the line the person switched is kept');
});

test('Scenario: API key answer, token secret - the plan item names both secrets and is not ok', () => {
  const items = planWith({ runs: 'cloud', credential: 'api_key' }, factsFor({ secrets: TOKEN_SECRET }));
  const item = get(items, 'manual.api-key');
  assert.equal(item.status, 'manual');
  assert.match(item.description, /ANTHROPIC_API_KEY.*only model secret that exists is CLAUDE_CODE_OAUTH_TOKEN/);
  assert.equal(get(planWith({ runs: 'cloud', credential: 'subscription' }, factsFor({ secrets: TOKEN_SECRET })), 'manual.api-key').status, 'ok');
  assert.equal(get(planWith({ runs: 'cloud', credential: 'subscription' }, factsFor({ secrets: KEY_SECRET })), 'manual.api-key').status, 'manual');
});

test('Scenario: The plan item of a subscription gives the command that stores the token whole', () => {
  assert.equal(STORE_TOKEN_COMMAND, "pbpaste | tr -d '[:space:]' | gh secret set CLAUDE_CODE_OAUTH_TOKEN");
  const item = get(planWith({ runs: 'cloud', credential: 'subscription' }), 'manual.api-key');
  assert.ok(item.description.includes(STORE_TOKEN_COMMAND));
  assert.match(item.description, /two lines.*incomplete token fails with the same authentication error/);
});

// ---------- environment findings (#123)

test('init lists the environment findings as manual steps and applies none of them', () => {
  const facts = {
    configText: null, config: null, configErrors: [], openspecRoot: true, labels: [], branches: { base: true, release: true },
    skills: Object.fromEntries(REQUIRED_SKILLS.map((n) => [n, true])), openspec: '1.14.1', secrets: ['RELEVO_LINKS_TOKEN'],
    links: [{ repo: 'acme/design', reachable: false, private: null }],
    protection: { base: { protected: true, pullRequestRequired: true, approvals: 1, requiredChecks: false }, release: { pullRequestRequired: true } },
    pluginVersion: '0.14.2', publishedVersion: '0.14.4',
    config: loadConfig('runner:\n  labels: [self-hosted, linux]\n').config,
    workflows: { 'relevo-go.yml': { present: true, text: "jobs:\n  build:\n    runs-on: ${{ vars.RELEVO_RUNNER || 'ubuntu-latest' }}\n" } },
    runnerVariables: { RELEVO_RUNNER: { value: 'ubuntu-latest' } },
  };
  const plan = planInit({ facts, answers: ANSWERS, templates, current: empty(), admin: true });
  const byId = (id) => plan.find((i) => i.id === id);
  assert.equal(byId('manual.links-unreadable').status, 'manual');
  assert.match(byId('manual.links-unreadable').description, /acme\/design.*RELEVO_LINKS_TOKEN.*copy the file/);
  assert.equal(byId('manual.runner-variable.RELEVO_RUNNER').status, 'manual');
  assert.match(byId('manual.runner-variable.RELEVO_RUNNER').description, /ubuntu-latest.*self-hosted, linux|self-hosted, linux.*ubuntu-latest/);
  assert.equal(byId('manual.branch-checks').status, 'manual');
  assert.match(byId('manual.branch-checks').description, /init does not change it/);
  assert.equal(byId('manual.plugin-update').status, 'manual');
  assert.match(byId('manual.plugin-update').description, /0\.14\.4.*0\.14\.2/);
  const applied = plan.filter((i) => i.id.startsWith('manual.') && i.status !== 'manual' && i.status !== 'ok');
  assert.deepEqual(applied.map((i) => i.id), [], 'a manual step is never applied');
});

test('init adds no environment step when nothing is wrong or nothing could be read', () => {
  const facts = { configText: null, config: null, configErrors: [], openspecRoot: true, labels: [], branches: { base: false, release: true }, skills: Object.fromEntries(REQUIRED_SKILLS.map((n) => [n, true])), openspec: '1.14.1', secrets: [],
    protection: { base: { requiredChecks: true }, release: {} }, publishedVersion: null, pluginVersion: '0.14.4' };
  const plan = planInit({ facts, answers: ANSWERS, templates, current: empty(), admin: true });
  ['manual.links-unreadable', 'manual.branch-checks', 'manual.plugin-update'].forEach((id) => assert.equal(plan.some((i) => i.id === id), false, id));
  const unreadable = planInit({ facts: { ...facts, protection: { base: { requiredChecks: false } }, protectionError: 'HTTP 403' }, answers: ANSWERS, templates, current: empty(), admin: true });
  assert.equal(unreadable.some((i) => i.id === 'manual.branch-checks'), false, 'protection that could not be read is not reported as missing');
});

// --- Init renames the label of a failed build ---

const FORMER = 'relevo:qa-failed';
const withConfig = (over = {}) => bare({ configText: renderConfig(template, ANSWERS), config: loadConfig(renderConfig(template, ANSWERS)).config, ...over });
const without = allLabels.filter((n) => n !== 'relevo:build-failed');

test('Scenario: Only the former label exists - one rename call, then the creation of the others, and the report says it was renamed', () => {
  const items = plan(withConfig({ labels: [...without, FORMER] }));
  const rename = get(items, 'labels.rename');
  assert.equal(rename.status, 'todo');
  assert.match(rename.description, /Rename the label relevo:qa-failed to relevo:build-failed/);
  assert.ok(items.indexOf(rename) < items.indexOf(get(items, 'labels')), 'the rename comes before the creation');
  assert.ok(get(items, 'labels').labels.every((l) => l.name === 'relevo:build-failed'), 'only the renamed label is created again, to set its description');
  const calls = [];
  const io = { gh: (args, input) => { calls.push({ args, input }); return '{}'; }, write() {}, append() {} };
  const results = applyPlan(items.filter((i) => ['labels.rename', 'labels'].includes(i.id)), { repo: 'o/r', io });
  assert.ok(results.every((r) => r.ok));
  assert.equal(calls.filter((c) => c.args[0] === 'api' && c.args.includes('PATCH')).length, 1);
  const patch = calls[0].args;
  assert.ok(patch.includes('repos/o/r/labels/relevo%3Aqa-failed') && patch.includes('new_name=relevo:build-failed'), JSON.stringify(patch));
  assert.equal(calls[1].args[0], 'label');
  assert.ok(results.find((r) => r.id === 'labels.rename').message.includes('renamed'));
});

test('Scenario: Neither exists - init creates relevo:build-failed as it creates the others', () => {
  const items = plan(withConfig({ labels: without }));
  assert.equal(items.find((i) => i.id === 'labels.rename'), undefined);
  assert.deepEqual(get(items, 'labels').labels.map((l) => l.name), ['relevo:build-failed']);
});

test('Scenario: Both exist - nothing is renamed or deleted, and the issue that carries the former one is named', () => {
  const items = plan(withConfig({ labels: [...allLabels, FORMER], formerLabelIssues: [41] }));
  const item = get(items, 'labels.former');
  assert.equal(item.status, 'manual');
  assert.match(item.description, /#41/);
  assert.match(item.description, /relevo:qa-failed/);
  assert.equal(items.find((i) => i.id === 'labels.rename'), undefined);
  const calls = [];
  applyPlan(items, { repo: 'o/r', io: { gh: (a) => { calls.push(a); return '{}'; }, write() {}, append() {} } });
  assert.ok(!calls.some((a) => a.some((x) => /\/labels\//.test(x)) || (a[0] === 'label' && a[1] === 'delete')), 'no label is renamed or deleted');
});

// --- split-ready-and-go: the labels and the trigger that init writes

test('Scenario: the go and local labels are created with the others, with their descriptions', () => {
  const labels = get(plan(bare()), 'labels').labels;
  const go = labels.find((l) => l.name === 'relevo:go');
  const local = labels.find((l) => l.name === 'relevo:local');
  assert.ok(go && local);
  assert.match(go.description, /Build it in the cloud/);
  assert.match(local.description, /Being built on a machine/);
});

test('a written workflow starts on the go label, and a workflow of an earlier version is rewritten to start on it', () => {
  const fresh = wf(planWith({ runs: 'cloud' }), 'relevo-go.yml').content;
  assert.match(fresh, /github\.event\.label\.name == 'relevo:go'/);
  assert.doesNotMatch(fresh, /github\.event\.label\.name == 'relevo:ready'/);
  // A workflow installed from the 0.12.0 template, updated as scripts/init.mjs does: merged with the template it came from.
  const old = readFileSync(new URL('./fixtures/workflows/relevo-go-0.12.0.yml', import.meta.url), 'utf8');
  const current = withGo(old);
  const facts = factsFor({ secrets: KEY_SECRET });
  const upgrades = (file) => withDiff(current.workflows[file], planUpgrades({
    files: [file], ours: current.workflows, templates: templates.workflows, agentBlocks: null, labels: undefined, build: 'claude',
    source: { versions: () => ['0.12.0'], read: () => old }, restricted: restrictedList(facts.config), credential: 'api_key',
  })[file]);
  const upgraded = wf(planInit({ facts, answers: { ...ANSWERS, runs: 'cloud' }, templates, current, admin: true, upgrades }), 'relevo-go.yml');
  assert.equal(upgraded.status, 'todo', JSON.stringify({ status: upgraded.status, description: upgraded.description }));
  assert.match(upgraded.content, /github\.event\.label\.name == 'relevo:go'/);
  assert.match(upgraded.diff, /^-.*github\.event\.label\.name == 'relevo:ready'/m);
});

test('Scenario: Init for Nhost - the plugin ships the profile, so the plan has no .relevo/stacks/nhost.md', () => {
  const items = planInit({ facts: ownFacts, answers: goAnswers({ platforms: { backend: { stack: 'nhost', path: 'backend' } } }), templates: { ...templates, shippedStacks: SHIPPED }, current: empty(), admin: true });
  assert.equal(profileOf(items, 'nhost'), undefined);
});

// --- Init updates the label descriptions that differ ---

const DESCRIPTIONS = Object.fromEntries(labelDefinitions({}).map((l) => [l.name, l.description]));
const described = (over = {}, facts = {}) => withConfig({ labels: allLabels, labelDescriptions: { ...DESCRIPTIONS, ...over }, ...facts });
const calling = () => {
  const calls = [];
  return { calls, io: { gh: (a) => { calls.push(a); return JSON.stringify({ commit: { sha: 'abc' } }); }, write() {}, append() {} } };
};
const edits = (calls) => calls.filter((a) => a[0] === 'label' && a[1] === 'edit');
const OLD = { 'relevo:built': 'Built and QA passed; waiting for the assignee', 'relevo:blocked': 'Waiting for a dependency to merge' };

test('Scenario: Older descriptions - one item lists each label that differs with both texts, and planning edits nothing', () => {
  const items = plan(described(OLD));
  const item = get(items, 'labels.describe');
  assert.equal(item.status, 'todo');
  assert.deepEqual(item.changes, Object.entries(OLD).map(([name, from]) => ({ name, from, to: DESCRIPTIONS[name] })));
  const text = renderPlan(items);
  Object.entries(OLD).forEach(([name, from]) => assert.ok(text.includes(`${name}\n            old: ${from}\n            new: ${DESCRIPTIONS[name]}`), name));
});

test('Scenario: Accepted - gh label edit changes only the description', () => {
  const { calls, io } = calling();
  const results = applyPlan(plan(described(OLD)).filter((i) => i.id === 'labels.describe'), { repo: 'o/r', io });
  assert.deepEqual(results.map((r) => r.ok), [true]);
  assert.deepEqual(calls, Object.keys(OLD).map((name) => ['label', 'edit', name, '--repo', 'o/r', '--description', DESCRIPTIONS[name]]));
});

test('Scenario: Declined - the item alone is skipped, the rest is applied, and a later plan lists it again', () => {
  const { calls, io } = calling();
  applyPlan(skipItems(plan(described(OLD)), ['labels.describe']), { repo: 'o/r', io });
  assert.deepEqual(edits(calls), []);
  assert.ok(calls.length > 0, 'the other changes were applied');
  assert.ok(get(plan(described(OLD)), 'labels.describe'));
});

test('Scenario: Renamed label - the configured name is listed and edited', () => {
  const text = `${renderConfig(template, ANSWERS)}\nlabels:\n  built: team:built\n`;
  const { config } = loadConfig(text);
  const labels = labelDefinitions({ built: 'team:built' }).map((l) => l.name);
  const items = plan(bare({ configText: text, config, labels, labelDescriptions: { ...DESCRIPTIONS, 'team:built': 'old' } }));
  assert.deepEqual(get(items, 'labels.describe').changes.map((c) => c.name), ['team:built']);
});

test('Scenario: Changed by hand - the text of the person is shown next to the new one, also when it is empty', () => {
  const items = plan(described({ 'relevo:ready': 'ours: ask Ana', 'relevo:queued': '' }));
  assert.deepEqual(get(items, 'labels.describe').changes.map((c) => c.from), ['ours: ask Ana', '']);
  assert.match(renderPlan(items), /old: ""\n/);
});

test('Scenario: Already matching - no item', () => {
  assert.equal(get(plan(described()), 'labels.describe'), undefined);
});

test('Scenario: Missing label - it is created with the new description and not listed', () => {
  const { 'relevo:built': _gone, ...rest } = DESCRIPTIONS;
  const items = plan(withConfig({ labels: allLabels.filter((n) => n !== 'relevo:built'), labelDescriptions: rest }));
  assert.equal(get(items, 'labels.describe'), undefined);
  assert.deepEqual(get(items, 'labels').labels.map((l) => [l.name, l.description]), [['relevo:built', DESCRIPTIONS['relevo:built']]]);
});

test('Scenario: Requests and marks - ship, urgent, go and local are left alone', () => {
  const other = Object.fromEntries(['ship', 'urgent', 'go', 'local'].map((k) => [`relevo:${k}`, 'something else']));
  assert.equal(get(plan(described(other)), 'labels.describe'), undefined);
});

test('Scenario: Files tracker - no item', () => {
  const text = 'tracker: files\ngit_provider: local\nlimits:\n  run_max_cost: 5\nplatform: flutter-android\n';
  const loaded = loadConfig(text);
  assert.ok(loaded.ok, JSON.stringify(loaded.errors));
  const items = plan(bare({ configText: text, config: loaded.config, labels: allLabels, labelDescriptions: { ...DESCRIPTIONS, ...OLD } }));
  assert.equal(get(items, 'labels.describe'), undefined);
});

test('Scenario: Labels cannot be read - no item', () => {
  const items = plan(withConfig({ labels: null, labelDescriptions: null }));
  assert.equal(get(items, 'labels.describe'), undefined);
});

test('Scenario: Init scopes Claude-only items to repositories where Claude Code is active (Antigravity-only, dual-tool, Claude-only)', () => {
  const agyText = 'agent:\n  build: antigravity\nlimits:\n  run_max_tokens: 2000000\nagents:\n  dev:\n    effort: high\nteam:\n  spec_writer: persona-a\n  members: [persona-a, persona-b]\nplatform: flutter-android\n';
  const agyConfig = loadConfig(agyText).config;
  const restricted = {
    claude: { unreadable: [], missing: { deny: ['Read(.env)'], denyRead: ['.env'] } },
    antigravity: { used: true, rules: ['read_file(/repo/.env)'] },
  };
  const baseFacts = {
    configText: agyText,
    config: agyConfig,
    pluginDeclared: { declared: false },
    webHook: { declared: false },
    webPluginHook: { declared: false },
    restricted,
  };

  // Antigravity-only: no .claude/settings.json, agent.build: antigravity -> Claude-only items omitted, Antigravity items kept
  const agyOnly = plan(bare({ ...baseFacts, claudeSettings: false, tools: { claude: false, antigravity: true } }));
  for (const id of ['install.plugin-project', 'install.web-hook', 'install.web-plugin-hook', 'install.restricted-deny']) {
    assert.equal(get(agyOnly, id), undefined, `Antigravity-only should omit ${id}`);
  }
  assert.equal(get(agyOnly, 'install.restricted-deny.antigravity').status, 'todo');
  assert.equal(get(agyOnly, 'warn.agent-settings').status, 'warning');

  // Dual-tool: .claude/settings.json exists + Antigravity -> both sets included
  const dual = plan(bare({ ...baseFacts, claudeSettings: true, tools: { claude: true, antigravity: true } }));
  for (const id of ['install.plugin-project', 'install.web-hook', 'install.web-plugin-hook', 'install.restricted-deny', 'install.restricted-deny.antigravity']) {
    assert.equal(get(dual, id).status, 'todo', `dual-tool should include ${id}`);
  }
  assert.equal(get(dual, 'warn.agent-settings').status, 'warning');

  // Claude-only: unchanged items
  const claudeOnly = plan(withConfig({ pluginDeclared: { declared: false }, webHook: { declared: false }, webPluginHook: { declared: false }, restricted: { ...restricted, antigravity: { used: false, rules: [] } } }));
  for (const id of ['install.plugin-project', 'install.web-hook', 'install.web-plugin-hook', 'install.restricted-deny']) {
    assert.equal(get(claudeOnly, id).status, 'todo');
  }
  assert.equal(get(claudeOnly, 'install.restricted-deny.antigravity'), undefined);
});

test('Scenario: renamed labels - the conditions of the queue jobs name the effective labels', () => {
  const text = queueLabels(workflows['relevo-queue.yml'], { building: 'wip', built: 'done', urgent: 'asap', ready: "it's ready" });
  assert.match(text, /github\.event\.label\.name == 'it''s ready'/);
  assert.match(text, /github\.event\.label\.name == 'wip'/);
  assert.match(text, /github\.event\.label\.name == 'done'/);
  assert.match(text, /github\.event\.label\.name == 'asap'/);
  assert.doesNotMatch(text, /label\.name == 'relevo:(building|built|urgent|ready)'/);
  assert.equal(queueLabels(workflows['relevo-queue.yml'], {}), workflows['relevo-queue.yml']);
});

test('a label name with ": " or " #" stays whole in the condition of the record job: it is a YAML block scalar', () => {
  for (const ready of ['status: ready', 'flow #ready']) {
    const text = queueLabels(workflows['relevo-queue.yml'], { ready });
    const record = /^  record:\n([\s\S]*?)^    runs-on:/m.exec(text)[1];
    const block = /^    if: >-\n((?:      .*\n)+)/m.exec(record);
    assert.ok(block, ready);
    assert.ok(block[1].trimEnd().endsWith(`github.event.label.name == '${ready}'`), ready);
  }
});

// ---------- the digest needs digest.issue

const withDigest = (issue) => {
  const text = renderConfig(template, ANSWERS);
  const config = loadConfig(text).config;
  return bare({ configText: text, config: { ...config, digest: { issue } } });
};
const DIGEST = 'workflow.relevo-digest.yml';

test('Scenario: Digest added when digest.issue is set - the task to add it is listed', () => {
  const item = get(plan(withDigest(7)), DIGEST);
  assert.equal(item.status, 'todo');
  assert.equal(item.path, '.github/workflows/relevo-digest.yml');
});

test('Scenario: Digest not added without digest.issue - no task is listed', () => {
  assert.equal(get(plan(withDigest(null)), DIGEST), undefined);
  assert.equal(get(plan(bare()), DIGEST), undefined, 'a new relevo.yml has no digest.issue');
});

test('Scenario: Digest not added without digest.issue - the same when builds run on machines', () => {
  const items = planInit({ facts: withDigest(null), answers: { ...ANSWERS, runs: 'local' }, templates, current: empty(), admin: true });
  assert.equal(get(items, DIGEST), undefined);
  assert.equal(get(planInit({ facts: withDigest(7), answers: { ...ANSWERS, runs: 'local' }, templates, current: empty(), admin: true }), DIGEST).status, 'todo');
});

test('Scenario: Existing digest without digest.issue - a manual task that deletes nothing', () => {
  const current = { ...empty(), workflows: { ...empty().workflows, 'relevo-digest.yml': workflows['relevo-digest.yml'] } };
  const item = get(plan(withDigest(null), current), DIGEST);
  assert.equal(item.status, 'manual');
  assert.match(item.description, /not needed without digest\.issue/);
  assert.match(item.description, /delete the file, or set digest\.issue/);
  assert.equal(item.content, undefined);
  assert.equal(item.path, undefined);
});

test('Scenario: Existing digest with digest.issue - it is checked and updated as any workflow', () => {
  const same = { ...empty(), workflows: { ...empty().workflows, 'relevo-digest.yml': workflows['relevo-digest.yml'] } };
  assert.equal(get(plan(withDigest(7), same), DIGEST).status, 'ok');
  const edited = { ...empty(), workflows: { ...empty().workflows, 'relevo-digest.yml': `${workflows['relevo-digest.yml']}# mine\n` } };
  assert.equal(get(plan(withDigest(7), edited, true), DIGEST).status, 'differs');
});

test('Scenario: The quick setup takes defaults - empty team, no review, claude, and the limits of an API key', () => {
  const answers = quickAnswers({ platforms: { app: { stack: 'flutter', path: '.', targets: ['android'] } }, language: 'es', secrets: ['ANTHROPIC_API_KEY'] });
  assert.deepEqual([answers.members, answers.specWriter, answers.reviewMode, answers.language, answers.agentBuild], [[], null, 'none', 'es', 'claude']);
  const { ok, config, errors } = loadConfig(renderConfig(template, answers));
  assert.ok(ok, JSON.stringify(errors));
  assert.deepEqual([config.team.members, config.team.spec_writer, config.review.mode, config.limits.run_max_turns, config.limits.run_max_cost], [[], null, 'none', 100, 5]);
});

test('Scenario: The quick setup with a subscription token - no limits and one agent at a time', () => {
  const answers = quickAnswers({ platforms: { app: { stack: 'vue', path: '.' } }, secrets: ['CLAUDE_CODE_OAUTH_TOKEN'] });
  const { ok, config } = loadConfig(renderConfig(template, answers));
  assert.ok(ok);
  assert.equal(config.limits.concurrent_agents, 1);
  assert.match(renderConfig(template, answers), /run_max_turns: none/);
  assert.equal(answers.limits, 'without');
  assert.equal(answers.concurrentAgents, 1);
});

test('Scenario: The quick setup with no secret uses an API key', () => {
  assert.equal(quickAnswers({ platforms: { app: { stack: 'node', path: '.' } } }).credential, 'api_key');
});
