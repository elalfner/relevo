import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../scripts/lib/config.mjs';
import { resolveLabelNames } from '../scripts/lib/labels.mjs';
import { nextStep } from '../scripts/lib/next-step.mjs';

const root = new URL('../', import.meta.url).pathname;
const workflow = readFileSync(`${root}templates/workflows/relevo-go.yml`, 'utf8');
const { config } = loadConfig(readFileSync(`${root}templates/relevo.yml`, 'utf8'));

test('Scenario: Authorised label - the workflow starts only on the go label applied by a person, never on ready', () => {
  const { ready, go } = resolveLabelNames({});
  assert.ok(workflow.includes(`github.event.label.name == '${go}'`));
  assert.ok(!workflow.includes(`github.event.label.name == '${ready}'`), 'approving an issue starts nothing');
  assert.match(workflow, /github\.event\.sender\.type == 'User'/);
  assert.match(workflow, /types: \[labeled\]/);
});

test('Scenario: Duplicate trigger - one run per issue, never cancelled midway', () => {
  assert.match(workflow, /group: relevo-go-\$\{\{ github\.event\.issue\.number \|\| inputs\.issue \}\}/);
  assert.match(workflow, /cancel-in-progress: false/);
});

test('Scenario: Run exceeds its budget - the workflow takes the turn and cost limits from relevo.yml through the decision', () => {
  assert.match(workflow, /max_turns: \$\{\{ steps\.plan\.outputs\.max_turns \}\}/);
  assert.match(workflow, /max_cost: \$\{\{ steps\.plan\.outputs\.max_cost \}\}/);
  assert.ok(workflow.includes("format('--max-turns {0}', needs.decide.outputs.max_turns)"));
  assert.ok(workflow.includes("format('--max-budget-usd {0}', needs.decide.outputs.max_cost)"));
  assert.doesNotMatch(workflow, /--max-turns \d|--max-budget-usd \d/, 'no number is written in the workflow');
  assert.match(workflow, /timeout-minutes: \d+/);
});

test('the workflow runs the go skill of this plugin with the issue number', () => {
  assert.match(workflow, /prompt: \/relevo:go \$\{\{ github\.event\.issue\.number \|\| inputs\.issue \}\}/);
  assert.ok(existsSync(`${root}skills/go/SKILL.md`));
});

test('Scenario: Built after an urgent start - the go skill carries urgent and built_waiting from the decision to the message', () => {
  const skill = readFileSync(`${root}skills/go/SKILL.md`, 'utf8');
  assert.match(skill, /`urgent` \(true\) and `built_waiting`/, 'the start decision lists the fields');
  assert.match(skill, /`urgent` and `built_waiting` copied from the decision when it has them/, 'the built message receives them');
  // The workflow starts the skill with the decision as it is: no input of the workflow changes for the urgent label.
  assert.doesNotMatch(workflow, /urgent/);
});

test('Scenario: Fork pull request - the key comes from the secret store and nothing is triggered by forks', () => {
  assert.match(workflow, /anthropic_api_key: \$\{\{ secrets\.ANTHROPIC_API_KEY \}\}/);
  assert.doesNotMatch(workflow, /pull_request/);
  assert.doesNotMatch(workflow, /sk-ant-/);
});

test('OpenSpec is installed with telemetry off', () => {
  assert.match(workflow, /OPENSPEC_TELEMETRY: '0'/);
});

test('Scenario: OpenSpec is installed per job - the pinned version goes under the temporary folder, never globally', () => {
  const active = workflow.replace(/^\s*#.*$/gm, '');
  assert.match(active, /npm install --prefix "\$RUNNER_TEMP\/openspec" "@fission-ai\/openspec@\$OPENSPEC_VERSION"/);
  assert.match(active, /echo "\$RUNNER_TEMP\/openspec\/node_modules\/\.bin" >> "\$GITHUB_PATH"/);
  assert.match(workflow, /^  OPENSPEC_VERSION: '\d+\.\d+\.\d+'$/m);
  assert.doesNotMatch(active, /npm install --global|npm i -g/);
});

test('Scenario: Subagent in the background - the unattended run keeps subagents in the foreground', () => {
  assert.match(workflow, /CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1'/);
});

test('Scenario: Run ends without an outcome - a final step always runs and moves the issue to build-failed with the run link', () => {
  assert.match(workflow, /if: always\(\)/);
  assert.ok(workflow.indexOf('anthropics/claude-code-action') < workflow.lastIndexOf('Report a run that ended without an outcome'), 'the build job reports after the agent step');
  assert.match(workflow, /grep -qxE 'relevo:\(ready\|building\)'/);
  assert.match(workflow, /--remove-label relevo:ready --remove-label relevo:go --remove-label relevo:queued --remove-label relevo:building --add-label relevo:build-failed/);
  assert.match(workflow, /RUN_URL: \$\{\{ github\.server_url \}\}\/\$\{\{ github\.repository \}\}\/actions\/runs\/\$\{\{ github\.run_id \}\}/);
  assert.match(workflow, /gh issue comment "\$ISSUE"/);
});

test('Scenario: Run ends with an outcome - the final step leaves the issue alone', () => {
  const guard = workflow.indexOf("grep -qxE 'relevo:(ready|building)'");
  assert.ok(guard !== -1 && workflow.indexOf('exit 0', guard) < workflow.indexOf('--add-label relevo:build-failed', guard));
});

test('the final step uses the default labels of the template', () => {
  const names = resolveLabelNames({});
  for (const key of ['ready', 'building', 'build-failed']) assert.ok(workflow.includes(names[key]), `${names[key]} must appear`);
});

test('Scenario: Subscription - the template shows the token as a ready-to-use alternative to the API key', () => {
  assert.match(workflow, /# claude_code_oauth_token: \$\{\{ secrets\.CLAUDE_CODE_OAUTH_TOKEN \}\}/);
  assert.match(workflow, /tr -d '\[:space:\]'/);
  // The default stays active and the alternative stays commented out.
  assert.match(workflow, /^ {10}anthropic_api_key: /m);
  assert.doesNotMatch(workflow, /^ {10}claude_code_oauth_token:/m);
  assert.doesNotMatch(workflow, /sk-ant-|ghp_|github_pat_/);
});

test('Scenario: Run started by the queue - the final step reports on the dispatched issue too', () => {
  assert.match(workflow, /ISSUE: \$\{\{ github\.event\.issue\.number \|\| inputs\.issue \}\}/);
  assert.match(workflow, /workflow_dispatch:/);
});

test('Scenario: Dispatched run fails before claiming the issue - it is reported, so the queue does not retry it forever', () => {
  assert.match(workflow, /\[ "\$JOB_STATUS" != "success" \] && printf '%s\\n' "\$labels" \| grep -qx 'relevo:queued'/);
});

test('Scenario: Run ends normally with the issue queued - nothing is reported', () => {
  const guard = workflow.indexOf('JOB_STATUS" != "success"');
  assert.ok(guard !== -1 && workflow.indexOf('exit 0', guard) < workflow.indexOf('--add-label relevo:build-failed', guard));
});

// ---------- two jobs: a light gate and a heavy build

const jobText = (name) => {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  assert.ok(start !== -1, `job ${name} exists`);
  const rest = workflow.slice(start + 1);
  const next = rest.slice(1).search(/\n  [a-z-]+:\n/);
  return next === -1 ? rest : rest.slice(0, next + 1);
};

test('Scenario: Issue not ready to build - only the light decide job runs, and it never installs a toolchain or starts the agent', () => {
  const decide = jobText('decide');
  assert.ok(!/flutter-action|install --global|claude-code-action/.test(decide.replace(/^\s*#.*$/gm, '')), 'decide must stay light');
  assert.match(decide, /go-plan\.mjs --repo "\$GITHUB_REPOSITORY" --only "\$ISSUE" --place cloud --apply --claim --credential "\$HAS_CREDENTIAL" --github-output "\$GITHUB_OUTPUT"/);
  assert.match(decide, /timeout-minutes: 10/);
  assert.match(decide, /action: \$\{\{ steps\.plan\.outputs\.action \}\}/);
  assert.match(decide, /decision_b64: \$\{\{ steps\.plan\.outputs\.decision_b64 \}\}/);
});

test('Scenario: Gates pass - the build job runs only when the decision is start and receives it with the prompt', () => {
  const build = jobText('build');
  assert.match(build, /needs: decide/);
  assert.match(build, /if: needs\.decide\.outputs\.action == 'start'/);
  assert.match(build, /prompt: \/relevo:go \$\{\{ github\.event\.issue\.number \|\| inputs\.issue \}\} --decision \$\{\{ needs\.decide\.outputs\.decision_b64 \}\}/);
  assert.match(build, /anthropics\/claude-code-action/);
  assert.ok(workflow.indexOf('\n  decide:') < workflow.indexOf('\n  build:'));
});

test('the event gate is on decide, so build is skipped with it', () => {
  const decide = jobText('decide');
  assert.match(decide, /if: vars\.RELEVO_CLOUD_GO != 'off' && \(github\.event_name == 'workflow_dispatch' \|\| \(github\.event\.label\.name == 'relevo:go' && github\.event\.sender\.type == 'User'\)\)/);
  assert.ok(!/^\s+if: github\.event_name/m.test(jobText('build')));
});

test('Scenario: The plugin cannot be installed - decide reports it, because the issue is still ready or queued', () => {
  const decide = jobText('decide');
  assert.match(decide, /Report a run that ended without an outcome/);
  assert.match(decide, /if: always\(\)/);
  assert.match(decide, /grep -qxE 'relevo:\(ready\|queued\|building\)'/);
  assert.match(decide, /npm pack "@elalfner\/relevo@\$RELEVO_VERSION"/);
  assert.match(decide, /\[ "\$JOB_STATUS" = "success" \]/);
});

test('least privilege: decide only reads contents, build is the one that can push', () => {
  assert.match(workflow, /^permissions:\n {2}contents: read\n {2}issues: write\n {2}pull-requests: read\n/m);
  assert.doesNotMatch(jobText('decide'), /contents: write|id-token/);
  assert.match(jobText('build'), /permissions:\n {6}contents: write/);
});

test('Scenario: the template says a run may be cut at its limits and shows installs without package scripts', () => {
  const t = readFileSync(new URL('../templates/workflows/relevo-go.yml', import.meta.url), 'utf8').replace(/\n\s*#\s*/g, ' ');
  assert.match(t, /run reached --max-turns or --max-budget-usd \(the runner cuts it/);
  assert.match(t, /npm ci --ignore-scripts/);
  assert.match(t, /composer install --no-scripts/);
  assert.match(t, /`flutter pub get` and `dart pub get` run no install-time scripts/);
});

test('Scenario: Output for a start - the decide job exposes platform, stack and path, and the setup examples are guarded by the stack', () => {
  ['platform', 'stack', 'path'].forEach((k) => assert.match(workflow, new RegExp(`${k}: \\$\\{\\{ steps\\.plan\\.outputs\\.${k} \\}\\}`), `decide does not expose ${k}`));
  // The setup examples of the toolchains are comments; every one is guarded by the stack it installs.
  const flat = workflow.replace(/\n\s*#\s*/g, '\n');
  const guards = [...flat.matchAll(/- if: needs\.decide\.outputs\.stack == '([a-z-]+)'/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(guards)].sort(), ['flutter', 'laravel', 'supabase', 'vue']);
  assert.match(workflow, /working-directory: \$\{\{ needs\.decide\.outputs\.path \}\}/);
  assert.match(workflow, /npm ci --ignore-scripts/);
});

test('Scenario: Issue for a Supabase platform - the Supabase CLI step is active, guarded by the stack, and comes before the agent', () => {
  const build = jobText('build');
  const active = build.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.match(active, /- if: needs\.decide\.outputs\.stack == 'supabase'\n\s+uses: supabase\/setup-cli@689adcfb80d947100a1eab127289b97d1fb07b13 # v3\.2\.0/);
  assert.ok(active.indexOf('supabase/setup-cli') < active.indexOf('name: Check the toolchain'), 'the CLI is installed before the toolchain check');
  assert.ok(active.indexOf('supabase/setup-cli') < active.indexOf('anthropics/claude-code-action'));
});

test('Scenario: An issue for a Flutter platform - the Flutter and Laravel steps are active and guarded, Vue and the dependencies stay comments', () => {
  const build = jobText('build');
  const active = build.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.match(active, /- if: needs\.decide\.outputs\.stack == 'flutter'\n\s+uses: subosito\/flutter-action@v2\n\s+with:\n\s+channel: stable\n\s+cache: true/);
  assert.match(active, /- if: needs\.decide\.outputs\.stack == 'laravel'\n\s+uses: shivammathur\/setup-php@v2/);
  assert.doesNotMatch(active, /npm ci|composer install/, 'installing the dependencies is the project\'s choice');
  assert.doesNotMatch(active, /stack == 'vue'/, 'Vue needs only Node, which the job installs');
  assert.match(build, /# Vue needs only Node/);
  assert.match(build, /# Installing the dependencies is the project's choice/);
  assert.ok(active.indexOf('flutter-action') < active.indexOf('anthropics/claude-code-action'), 'the toolchain comes before the agent');
  assert.ok(active.indexOf('shivammathur/setup-php') < active.indexOf('anthropics/claude-code-action'));
});

test('the guarded examples name only stacks the plugin ships or documents, and the build job still has no pull_request_target', () => {
  assert.doesNotMatch(workflow, /pull_request_target/);
  assert.match(workflow, /so an issue for the front does not install the back's tools/);
});

test('Scenario: Private linked repository - the gate step of go and the queue step map the read-only secret, and nothing else does', () => {
  const queue = readFileSync(`${root}templates/workflows/relevo-queue.yml`, 'utf8');
  const mapping = /GH_LINKS_TOKEN: \$\{\{ secrets\.RELEVO_LINKS_TOKEN \}\}/g;
  assert.equal((workflow.match(mapping) ?? []).length, 2, 'go maps it twice: the gate and the fetch step');
  assert.equal((queue.match(mapping) ?? []).length, 1, 'the queue maps it once');
  // In go it belongs to the `decide` job, which only reads and comments, and to the one step of the build that fetches
  // the references before the agent. The agent step never sees it.
  assert.match(jobText('decide'), mapping);
  const build = jobText('build');
  assert.equal((build.match(mapping) ?? []).length, 1, 'the build maps it once');
  const fetch = build.slice(build.indexOf('- name: Fetch the references of the issue'), build.indexOf('# relevo:agent-step begin'));
  assert.match(fetch, mapping, 'in the fetch step');
  const agent = build.slice(build.indexOf('# relevo:agent-step begin'), build.indexOf('# relevo:agent-step end'));
  assert.doesNotMatch(agent, /RELEVO_LINKS_TOKEN|GH_LINKS_TOKEN/);
  assert.doesNotMatch(build.slice(build.indexOf('# relevo:agent-step end')), /RELEVO_LINKS_TOKEN|GH_LINKS_TOKEN/, 'nor any step after it');
  // The token that can push stays the default one.
  assert.doesNotMatch(workflow, /github_token: \$\{\{ secrets\.RELEVO_LINKS_TOKEN/);
  assert.match(workflow, /never to write/);
});

test('Scenario: Paused - RELEVO_CLOUD_GO=off is read by the gate of go and by the queue, and the missing credential is passed on', () => {
  const queue = readFileSync(`${root}templates/workflows/relevo-queue.yml`, 'utf8');
  assert.match(jobText('decide'), /if: vars\.RELEVO_CLOUD_GO != 'off'/);
  assert.match(queue, /requeue:\n[^\n]*\n\s+if: >-\n\s+github\.event\.action != 'edited' && vars\.RELEVO_CLOUD_GO != 'off'/);
  const credential = /HAS_CREDENTIAL: \$\{\{ secrets\.ANTHROPIC_API_KEY != '' \|\| secrets\.CLAUDE_CODE_OAUTH_TOKEN != '' \}\}/;
  assert.match(jobText('decide'), credential);
  assert.match(queue, credential);
  assert.match(queue, /requeue\.mjs --repo "\$GITHUB_REPOSITORY" --credential "\$HAS_CREDENTIAL"/);
  // Only the presence of the secrets is tested; their values are never mapped into an environment variable.
  [jobText('decide'), queue].forEach((t) => assert.doesNotMatch(t.replace(credential, ''), /secrets\.(ANTHROPIC_API_KEY|CLAUDE_CODE_OAUTH_TOKEN)/));
  assert.match(workflow, /pauses the cloud/);
});

test('Scenario: Limit reached / Another failure - the final step tells a usage limit from other failures, and keeps running always', () => {
  const build = jobText('build');
  const finalStep = build.slice(build.indexOf('name: Report a run that ended without an outcome'));
  assert.match(finalStep, /if: always\(\)/);
  assert.match(finalStep, /EXECUTION_FILE: \$\{\{ steps\.agent\.outputs\.execution_file \}\}/);
  assert.match(finalStep, /usage-limit\.mjs --file "\$EXECUTION_FILE"/);
  // The words are in the message catalog (issue #127); the step only decides which situation it is.
  assert.match(finalStep, /elif \[ "\$limit_reached" = "true" \]; then\n\s+situation=usage_limit/);
  assert.match(finalStep, /situation=no_result/, 'the generic situation stays for any other failure');
  assert.match(finalStep, /for candidate in "\$RUNNER_TEMP\/relevo\/scripts\/render-message\.mjs"/);
  assert.match(finalStep, /node "\$render" run_no_outcome --config relevo\.yml/);
  assert.match(build, /- id: agent\n\s+uses: anthropics\/claude-code-action@v1/);
});

test('Scenario: Log with usage / without usage - the consumption step runs after the agent, cannot fail the job and posts only what it finds', () => {
  const build = jobText('build');
  const step = build.slice(build.indexOf('name: Report what the run used'));
  assert.ok(build.indexOf('name: Report what the run used') > build.indexOf('uses: anthropics/claude-code-action@v1'), 'after the agent');
  assert.match(step, /if: always\(\)\n\s+continue-on-error: true/);
  assert.match(step, /run-usage\.mjs --file "\$EXECUTION_FILE" \$flag/);
  assert.match(step, /gh issue comment "\$ISSUE" --body "\$line"/, 'the whole output of the script is posted, so the hidden marker travels with the sentence');
  assert.match(step, /ONLY_SUBSCRIPTION: \$\{\{ secrets\.ANTHROPIC_API_KEY == '' && secrets\.CLAUDE_CODE_OAUTH_TOKEN != '' \}\}/);
  assert.match(step, /if \[ -n "\$line" \]; then\s+gh issue comment/);
  assert.match(step, /--unknown-run \$RUN_URL/);
  assert.match(step, /exit 0/);
});

test('the Relevo scripts for the reports are unpacked after the agent, never before (the agent needs a clean tree)', () => {
  const build = jobText('build');
  const step = build.indexOf('name: Install the Relevo scripts for the reports');
  assert.ok(step > build.indexOf('uses: anthropics/claude-code-action@v1'));
  assert.match(build.slice(step, step + 400), /continue-on-error: true/);
  assert.equal((build.match(/mkdir -p \.relevo-plugin/g) ?? []).length, 1, 'once in the build job, and only after the agent');
});

test('Scenario: A runner without the toolchain - the check stops the job before the agent, outside the workspace, and says why', () => {
  const build = jobText('build');
  const step = build.indexOf('name: Check the toolchain');
  assert.ok(step > build.indexOf('name: Install OpenSpec'), 'after the toolchain steps and OpenSpec');
  assert.ok(step < build.indexOf('uses: anthropics/claude-code-action@v1'), 'before the agent: no model turn is spent');
  // The check ends where the progress report starts: that step is not part of what this test says about the check.
  const text = build.slice(step, build.indexOf('      # One comment on the issue shows'));
  assert.match(text, /npm pack "@elalfner\/relevo@\$RELEVO_VERSION"/);
  assert.match(text, /--strip-components=1 -C "\$RUNNER_TEMP\/relevo"/);
  assert.doesNotMatch(text.replace(/^\s*#.*$/gm, ''), /\.relevo-plugin/, 'nothing is written in the workspace: the agent needs a clean tree');
  assert.match(text, /toolchain-check\.mjs" --platform "\$PLATFORM" --plugin-root "\$RUNNER_TEMP\/relevo"/);
  assert.match(text, /render-message\.mjs" toolchain_missing --config relevo\.yml/);
  assert.match(text, /--remove-label relevo:ready --remove-label relevo:go --remove-label relevo:queued --remove-label relevo:building --add-label relevo:build-failed/);
  assert.match(text, /gh issue comment "\$ISSUE" --body "\$body"/);
  assert.match(text, /exit 1\s*$/, 'the job fails after it commented');
});

test('the toolchain check names the guard of the scripts it runs, and runs nothing for a pass', () => {
  const text = workflow.slice(workflow.indexOf('name: Check the toolchain'), workflow.indexOf('      # One comment on the issue shows'));
  assert.match(text, /for f in scripts\/toolchain-check\.mjs scripts\/render-message\.mjs scripts\/design-fetch\.mjs \.claude-plugin\/plugin\.json; do/);
  assert.match(text, /lacks \$f/);
  assert.match(text, /if result=\$\(node [^\n]*\); then\n\s+exit 0\n\s+fi/, 'a complete toolchain passes silently');
});

test('Scenario: No marketplace in the workflow - the Claude step loads the unpacked package and names no marketplace, plugin or plugin token', () => {
  const step = workflow.slice(workflow.indexOf('# relevo:agent-step begin'), workflow.indexOf('# relevo:agent-step end'));
  const active = step.replace(/^\s*#.*$/gm, '');
  assert.doesNotMatch(active, /plugin_marketplaces|^\s+plugins:/m);
  assert.doesNotMatch(workflow, /RELEVO_PLUGIN_TOKEN/, 'nothing is cloned from the plugin repository, so no token is needed');
  assert.match(active, /claude_args: >-\n(?:\s+(?:--|\$\{\{)[^\n]*\n)*\s+--plugin-dir \$\{\{ runner\.temp \}\}\/relevo\n/);
  // The folder is the one the toolchain step unpacks the pinned package into.
  assert.match(workflow, /tar -xzf "\$RUNNER_TEMP"\/elalfner-relevo-\*\.tgz --strip-components=1 -C "\$RUNNER_TEMP\/relevo"/);
});

test('Scenario: The limits stay - adding the plugin directory changes none of the turn, cost or tool limits', () => {
  const args = /claude_args: >-\n((?:\s+(?:--|\$\{\{)[^\n]*\n)+)/.exec(workflow)[1].split('\n').map((l) => l.trim()).filter(Boolean);
  assert.deepEqual(args, ["${{ needs.decide.outputs.max_turns && format('--max-turns {0}', needs.decide.outputs.max_turns) || '' }}", "${{ needs.decide.outputs.max_cost && format('--max-budget-usd {0}', needs.decide.outputs.max_cost) || '' }}", '--plugin-dir ${{ runner.temp }}/relevo', '--allowedTools "Bash,Read,Write,Edit,Glob,Grep,Task"', '--disallowedTools "WebFetch,WebSearch,Bash(curl:*),Bash(wget:*)"']);
});

test('Scenario: The package has no manifest - the run stops before the agent and names the missing path', () => {
  const guard = workflow.slice(workflow.indexOf('name: Check the toolchain'), workflow.indexOf('# relevo:agent-step begin'));
  const loop = /for f in ([^;]+); do\n\s+\[ -f "\$RUNNER_TEMP\/relevo\/\$f" \] \|\| \{ echo "::error::The Relevo package \$RELEVO_VERSION lacks \$f"; exit 1; \}/.exec(guard);
  assert.ok(loop, 'a guard that names the missing file');
  assert.ok(loop[1].split(/\s+/).includes('.claude-plugin/plugin.json'));
  assert.ok(workflow.indexOf('name: Check the toolchain') < workflow.indexOf('# relevo:agent-step begin'), 'the guard is before the agent');
});

test('Scenario: Private linked repository in the cloud - the references are fetched by a step before the agent, which reads the manifest', () => {
  const build = jobText('build');
  const step = build.indexOf('- name: Fetch the references of the issue');
  assert.ok(step > build.indexOf('name: Check the toolchain'), 'after the package is unpacked');
  assert.ok(step < build.indexOf('# relevo:agent-step begin'), 'before the agent');
  const text = build.slice(step, build.indexOf('# relevo:agent-step begin'));
  assert.match(text, /node "\$RUNNER_TEMP\/relevo\/scripts\/design-fetch\.mjs" --issue "\$ISSUE" --repo "\$GITHUB_REPOSITORY" \|\| code=\$\?/);
  assert.match(text, /\[ "\$code" -le 1 \] \|\| exit "\$code"/, 'a refused reference is not a failure; anything else is');
  assert.match(text, /echo "RELEVO_REFERENCES=\$GITHUB_WORKSPACE\/\.relevo-design\/manifest\.json" >> "\$GITHUB_ENV"/);
  assert.match(text, /GH_TOKEN: \$\{\{ github\.token \}\}/);
  assert.match(build, /RELEVO_LINKS_TOKEN: a read-only token \(issues, pull requests and contents\)[^]*never reaches the agent/);
});

// --- the check before the agent (spec: go, "A refused reference ends the run before the agent starts")
const preflightStep = () => {
  const build = jobText('build');
  const from = build.indexOf('- name: Check the issue before the agent');
  assert.ok(from > -1, 'the build job has the step');
  return { build, from, step: build.slice(from, build.indexOf('# relevo:agent-step begin')) };
};

test('Scenario: A reference cannot be read - the check step runs after the fetch and before the agent, and ends the job so no agent step runs', () => {
  const { build, from, step } = preflightStep();
  assert.ok(build.indexOf('- name: Fetch the references of the issue') < from, 'after the fetch');
  assert.ok(from < build.indexOf('# relevo:agent-step begin'), 'before the agent');
  assert.match(step, /build-preflight\.mjs/);
  assert.match(step, /--stage issue/);
  assert.match(step, /--manifest "\$RELEVO_REFERENCES"/, 'it reads what the fetcher refused');
  assert.match(step, /render-message\.mjs" needs_spec/, 'the comment is the needs-spec message');
  assert.match(step, /--add-label relevo:needs-spec/);
  assert.match(step, /exit 1\s*$/, 'the step ends the job after it commented, as the toolchain check does');
});

test('Scenario: An older workflow or package - without the script the step does nothing and the agent takes the needs-spec path itself', () => {
  const { step } = preflightStep();
  assert.match(step, /\[ -f "\$script" \] \|\| exit 0/);
  assert.match(step, /if \[ "\$code" -gt 1 \]/, 'a check that cannot run never stops a build');
  const skill = readFileSync(`${root}skills/go/SKILL.md`, 'utf8');
  assert.match(skill, /take the `needs-spec` path described below with `reason` `missing`/, 'the agent still has the path');
});

test('Scenario: A secret is never shown - the step maps no secret and reads only the names of the variables', () => {
  const { step } = preflightStep();
  assert.doesNotMatch(step, /secrets\./, 'no secret is mapped into the step');
  assert.doesNotMatch(step, /toJSON\(secrets\)/);
  assert.match(step, /VARIABLES: \$\{\{ toJSON\(vars\) \}\}/);
  assert.doesNotMatch(step, /RELEVO_LINKS_TOKEN|GH_LINKS_TOKEN/, 'the token for linked repositories stays in the fetch step');
});

test('the inputs that a person has to confirm are passed on to the hand-off and the check never prints a value', () => {
  const { step } = preflightStep();
  assert.match(step, /RELEVO_INPUTS_TO_CONFIRM=/);
});

test('the notes of the preflight (#121) go to the same line of the hand-off, one line each, and never stop the build', () => {
  const { step } = preflightStep();
  assert.match(step, /r\.notes \?\? \[\]/);
  assert.match(step, /"check: "/);
  // The command of the step, run on a result with a note, prints it in the line that is exported.
  const cmd = /unverified=\$\(printf '%s' "\$result" \| node -e '([^\n]*)'\)/.exec(step)?.[1];
  assert.ok(cmd, 'the command is found');
  const out = spawnSync('node', ['-e', cmd], { input: JSON.stringify({ unverified: [{ name: 'KEY', purpose: 'the key' }], notes: ['a\nb "c"'] }), encoding: 'utf8' });
  assert.equal(out.stdout.trim(), 'KEY (the key); check: a b "c"');
});

test('the Antigravity workflow has the same step, because it is outside the blocks of the agent', async () => {
  const { agentWorkflow } = await import('../scripts/lib/agent-workflow.mjs');
  const blocks = readFileSync(`${root}templates/agents/antigravity-step.yml`, 'utf8');
  const rendered = agentWorkflow(workflow, 'build', blocks);
  assert.ok(rendered.includes('- name: Check the issue before the agent'));
  assert.ok(rendered.indexOf('- name: Check the issue before the agent') < rendered.indexOf('- name: Install the Antigravity CLI'));
});

test('the usage step gives the run-usage script the folder of the run, so phases and class reach the record', () => {
  const step = workflow.slice(workflow.indexOf('- name: Report what the run used'), workflow.indexOf('- name: Report a run that ended without an outcome', workflow.indexOf('- name: Report what the run used')));
  assert.match(step, /--progress-dir "?\$RELEVO_PROGRESS_DIR/);
  assert.match(step, /continue-on-error: true/);
});

test('Scenario: A finished build starts the queue - a job of its own, after the labels, with the only actions: write', () => {
  const requeue = jobText('requeue');
  assert.match(requeue, /needs: \[decide, build\]/);
  assert.match(requeue, /if: always\(\) && vars\.RELEVO_CLOUD_GO != 'off' && \(needs\.build\.result != 'skipped' \|\| needs\.decide\.result == 'failure'\)/);
  assert.match(requeue, /gh workflow run relevo-queue\.yml --repo "\$GITHUB_REPOSITORY"/);
  assert.match(requeue, /continue-on-error: true/);
  assert.match(requeue, /::warning::The queue was not started/);
  assert.match(requeue, /permissions:\n {6}actions: write\n {6}issues: write\n/);
  assert.doesNotMatch(requeue, /uses:|contents:|pull-requests:/, 'no checkout, no other permission: issues: write is only for the build that no runner took');
});

test('Scenario: Permissions of the jobs - only the job that starts the queue can write actions, never the one that runs the agent', () => {
  assert.doesNotMatch(workflow.slice(0, workflow.indexOf('\njobs:')), /^\s*actions:/m);
  assert.doesNotMatch(jobText('decide'), /^\s*actions: write/m, 'the light job only reads the runs, for the queue comment');
  assert.match(jobText('decide'), /^\s+actions: read$/m);
  assert.doesNotMatch(jobText('build'), /^\s*actions:/m);
  assert.equal([...workflow.matchAll(/^\s+actions: write$/gm)].length, 1);
  assert.equal([...workflow.matchAll(/^\s+actions: read$/gm)].length, 1, 'read in the decide job only');
});

test('Scenario: No build ran - a decision that builds nothing does not start the queue', () => {
  const cond = /if: (always\(\) && .*)$/m.exec(jobText('requeue'))[1];
  assert.match(cond, /needs\.build\.result != 'skipped'/);
  assert.doesNotMatch(cond, /needs\.decide\.result != 'skipped'|success\(\)/);
});

// ---------- the work of a run that was cut

// Two jobs have a step called "Report a run that ended without an outcome": the one of the build job is the last.
const stepOf = (name, text = workflow) => {
  const start = text.lastIndexOf(`- name: ${name}`);
  assert.ok(start > 0, `the step "${name}" exists`);
  const next = text.indexOf('\n      - name: ', start + 1);
  const nextComment = text.indexOf('\n      # ', start + 1);
  const ends = [next, nextComment].filter((i) => i > 0);
  return text.slice(start, ends.length ? Math.min(...ends) : undefined);
};

test('Scenario: The job is cut and the run recorded no outcome - a step that always runs keeps the work, before the reports and the cleanup', () => {
  const rescue = stepOf('Keep the work of a run that was cut');
  assert.match(rescue, /id: rescue/);
  assert.match(rescue, /if: always\(\)/);
  assert.match(rescue, /continue-on-error: true/, 'it can never fail the job');
  assert.match(rescue, /DECISION: \$\{\{ needs\.decide\.outputs\.decision_b64 \}\}/);
  assert.match(rescue, /grep -qxE 'relevo:\(ready\|building\)' \|\| exit 0/, 'it acts only when no outcome was recorded');
  assert.match(rescue, /node \.relevo-plugin\/scripts\/rescue-work\.mjs --decision "\$DECISION" --github-output "\$GITHUB_OUTPUT"/);
  assert.match(rescue, /progress\.mjs class "\$class"/, 'the usage record gets the class that was decided');
  const at = (name) => workflow.lastIndexOf(`- name: ${name}`);
  assert.ok(at('Install the Relevo scripts for the reports') < at('Keep the work of a run that was cut'), 'the scripts are installed first');
  assert.ok(at('Keep the work of a run that was cut') < at('Report what the run used'), 'the class is known when the usage is reported');
  assert.ok(at('Keep the work of a run that was cut') < at('Report a run that ended without an outcome'), 'the report can say what was kept');
  assert.ok(at('Keep the work of a run that was cut') < at('Remove what this job added'), 'the working tree is still there');
});

test('The report says when the work is on a rescue branch, which is not the branch that fix reads', () => {
  const report = stepOf('Report a run that ended without an outcome');
  assert.match(report, /rescue_branch: e\.RESCUE_BRANCH/, 'the catalog decides the text from the name of the branch (rescue/...)');
  assert.doesNotMatch(report, /not on the branch of the issue/, 'no inline English: it lives in the catalog');
});

// The lines of the rescue step that decide the class, run in bash with the stubs of the real inputs.
function rescueClass({ cut = '', agentOutcome = 'success', withExecution = true }) {
  const step = stepOf('Keep the work of a run that was cut');
  const from = step.indexOf('class=other');
  const to = step.indexOf('[ -n "$RELEVO_PROGRESS_DIR" ] && node .relevo-plugin/scripts/progress.mjs class "$class"');
  assert.ok(from > 0 && to > from, 'the decision is in the step');
  const dir = mkdtempSync(join(tmpdir(), 'relevo-class-'));
  mkdirSync(join(dir, '.relevo-plugin/scripts'), { recursive: true });
  writeFileSync(join(dir, '.relevo-plugin/scripts/run-cut.mjs'), `if (process.argv.includes('--file')) process.stdout.write(${JSON.stringify(cut)});\n`);
  const script = `set -e\n${step.slice(from, to)}echo "$class"\n`;
  const r = spawnSync('bash', ['-c', script], { cwd: dir, encoding: 'utf8', env: { ...process.env, EXECUTION_FILE: withExecution ? join(dir, 'log.json') : '', AGENT_OUTCOME: agentOutcome } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

test('Scenario: the class of a run with no outcome - limit only when it was cut, other when the agent ended by itself', () => {
  assert.equal(rescueClass({ cut: 'turns' }), 'limit', 'the runner cut it at its turn limit');
  assert.equal(rescueClass({ cut: 'cost' }), 'limit', 'the runner cut it at its cost limit');
  assert.equal(rescueClass({ agentOutcome: 'cancelled' }), 'limit', 'the job was cancelled or timed out');
  assert.equal(rescueClass({ agentOutcome: 'failure', withExecution: false }), 'limit', 'the agent step failed and left no log');
  assert.equal(rescueClass({}), 'other', 'the agent ended with a result of its own and no outcome was recorded');
});

test('The state of the working tree is recorded before the agent, so the install step is not taken for its work', () => {
  const step = stepOf('Record the state of the working tree before the agent');
  assert.match(step, /continue-on-error: true/);
  assert.match(step, /scripts\/tree-baseline\.mjs/);
  assert.match(step, /\$RELEVO_PROGRESS_DIR/);
  assert.match(step, /record/);
  const at = (name) => workflow.indexOf(`- name: ${name}`);
  assert.ok(at('Record the state of the working tree before the agent') > at('Check the toolchain'), 'after the install and the toolchain check');
  assert.ok(at('Record the state of the working tree before the agent') > at('Start the progress report'), 'the progress folder exists');
  assert.ok(at('Record the state of the working tree before the agent') < at('Check the issue before the agent'), 'before the last step ahead of the agent');
  assert.ok(at('Record the state of the working tree before the agent') < workflow.indexOf("relevo:agent-step begin"), 'before the agent');
  assert.match(workflow, /scripts\/rescue-work\.mjs scripts\/progress\.mjs scripts\/tree-baseline\.mjs/, 'the install check of the reports knows the script');
});

test('The report of a run with no outcome says what the rescue did, and the package install checks for the rescue script', () => {
  const report = stepOf('Report a run that ended without an outcome');
  assert.match(report, /RESCUE_STATE: \$\{\{ steps\.rescue\.outputs\.state \}\}/);
  assert.match(report, /RESCUE_BRANCH: \$\{\{ steps\.rescue\.outputs\.branch \}\}/);
  assert.match(report, /RESCUE_DETAIL: \$\{\{ steps\.rescue\.outputs\.detail \}\}/);
  assert.match(report, /rescue_state: e\.RESCUE_STATE, rescue_branch: e\.RESCUE_BRANCH, rescue_detail: e\.RESCUE_DETAIL/);
  assert.match(report, /if \[ "\$RESCUE_STATE" = "kept" \]; then\n\s+situation=kept/);
  const install = stepOf('Install the Relevo scripts for the reports');
  assert.match(install, /scripts\/rescue-work\.mjs/);
  assert.match(install, /scripts\/progress\.mjs/);
  assert.match(install, /scripts\/render-message\.mjs/, 'the comment is rendered by the catalog');
});

test('the step that keeps the work holds no token the build job did not have, and the requeue job still has the only actions: write', () => {
  const rescue = stepOf('Keep the work of a run that was cut');
  assert.doesNotMatch(rescue, /actions: write|--force|push -f/);
  assert.equal((workflow.match(/^\s+actions: write$/gm) ?? []).length, 1, 'one permission line, in the requeue job');
});

test('Scenario: A limit of the runner - the report names the turn limit or the cost limit when the log says, and the package install checks for the script', () => {
  const report = stepOf('Report a run that ended without an outcome');
  assert.match(report, /cut=\$\(node \.relevo-plugin\/scripts\/run-cut\.mjs --file "\$EXECUTION_FILE"\)/);
  assert.match(report, /CUT="\$cut"/, 'the limit that cut the run goes to the catalog, which names it in both situations');
  assert.match(report, /cut: e\.CUT/);
  assert.match(stepOf('Install the Relevo scripts for the reports'), /scripts\/run-cut\.mjs/);
});

// --- split-ready-and-go: the workflow starts on the go label

test('every step that removes relevo:ready also removes relevo:go, in the same command', () => {
  const lines = workflow.split('\n').filter((l) => l.includes('--remove-label relevo:ready'));
  assert.ok(lines.length >= 4, 'the failure steps, the queue step and the needs-spec step');
  lines.forEach((l) => assert.match(l, /--remove-label relevo:go\b/, l.trim()));
});

test('the note about renamed labels names both ready and go', () => {
  const header = workflow.split('\n').slice(0, 12).join('\n');
  assert.match(header, /starts when someone with write access applies `relevo:go` to an issue that is `relevo:ready`/);
  assert.match(header, /If you renamed the ready or go label in relevo\.yml, change them below too/);
  workflow.split('\n').filter((l) => /renamed the labels in relevo\.yml/.test(l)).forEach((l) => assert.ok(l.length > 0));
});

test('the planner of the workflow plans for the cloud', () => {
  assert.match(jobText('decide'), /go-plan\.mjs --repo "\$GITHUB_REPOSITORY" --only "\$ISSUE" --place cloud --apply --claim/);
});

test('Scenario: Paused - the comment of the decide job says that a go label waits as a pending request', () => {
  assert.match(jobText('decide'), /a go label starts nothing and stays on the issue as a pending\s+#\s+request/);
});

test('no comment of the workflow tells a person to apply ready again to build', () => {
  assert.doesNotMatch(workflow, /apply \\`relevo:ready\\` again\./);
  assert.match(workflow, /apply \\`relevo:go\\` so that the cloud builds it again, or run \\`\/relevo:go \$ISSUE --retry\\` on your machine/);
});

// ---------- a build that waits for a runner

const stubGh = (state) => {
  const dir = mkdtempSync(join(tmpdir(), 'requeue-'));
  mkdirSync(join(dir, 'bin'));
  writeFileSync(join(dir, 'state.json'), JSON.stringify(state));
  writeFileSync(join(dir, 'bin', 'gh'), `#!/usr/bin/env node
const fs = require('node:fs');
const file = ${JSON.stringify(join(dir, 'state.json'))};
const st = JSON.parse(fs.readFileSync(file, 'utf8'));
const a = process.argv.slice(2);
st.calls.push(a);
const save = () => fs.writeFileSync(file, JSON.stringify(st));
const jq = (a.includes('--jq') ? a[a.indexOf('--jq') + 1] : '');
if (a[0] === 'issue' && a[1] === 'view') { save(); console.log(st.labels.join('\\n')); }
else if (a[0] === 'issue' && a[1] === 'edit') {
  a.forEach((x, i) => { if (x === '--remove-label') st.labels = st.labels.filter((l) => l !== a[i + 1]); });
  a.forEach((x, i) => { if (x === '--add-label') st.labels.push(a[i + 1]); });
  save();
} else if (a[0] === 'api' && a.includes('-X')) {
  const body = a.find((x) => x.startsWith('body=')).slice(5);
  st.comments.find((c) => a.some((x) => x.endsWith('/' + c.id))).body = body; save();
} else if (a[0] === 'api' && a.some((x) => x.includes('/comments'))) {
  save();
  const ok = (c) => c.user.type === 'Bot' && c.body.includes('<!-- relevo:progress -->') && (!jq.includes('progress:waiting') || c.body.includes('<!-- relevo:progress:waiting -->')) && !c.body.includes('<!-- relevo:progress:closed -->');
  console.log(st.comments.filter(ok).map((c) => c.id).join('\\n'));
} else if (a[0] === 'api' && a.some((x) => x.includes('contents/relevo.yml'))) { save(); console.log(st.language ? Buffer.from('language: ' + st.language + '\\n').toString('base64') : ''); }
else { save(); }
`);
  chmodSync(join(dir, 'bin', 'gh'), 0o755);
  return { dir, state: () => JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')) };
};
const runUnstarted = (state, result, extra = {}) => {
  const step = stepOf('Return a build that no runner took to the queue', jobText('requeue'));
  const script = /run: \|\n([\s\S]*)$/.exec(step)[1].split('\n').map((l) => l.replace(/^ {10}/, '')).join('\n');
  const gh = stubGh({ labels: ['relevo:building'], language: null, comments: [{ id: 5, user: { type: 'Bot' }, body: 'waits\n<!-- relevo:progress -->\n<!-- relevo:progress:waiting -->' }], calls: [], ...state });
  const r = spawnSync('bash', ['-e', '-c', script], { encoding: 'utf8', env: { ...process.env, PATH: `${join(gh.dir, 'bin')}:${process.env.PATH}`, BUILD_RESULT: result, ISSUE: '42', GITHUB_REPOSITORY: 'o/r', ...extra } });
  return { ...gh, r };
};

test('Scenario: Decision job claims - after the claim, and only for a start decision, the decide job says that the build waits for a runner', () => {
  const decide = jobText('decide');
  const step = stepOf('Say that the build waits for a runner', decide);
  assert.ok(decide.indexOf('- name: Say that the build waits for a runner') > decide.indexOf('- name: Gates and claim'), 'after the claim');
  assert.match(step, /if: steps\.plan\.outputs\.action == 'start'/);
  assert.match(step, /continue-on-error: true/);
  assert.match(step, /"\$script" waiting --issue "\$ISSUE"/);
  assert.match(step, /\[ -f "\$script" \] \|\| exit 0/, 'a package without the script shows nothing and builds as before');
});

test('Scenario: The build job starts - the build job runs progress.mjs started before any tool is installed and before the checks', () => {
  const build = jobText('build');
  const steps = build.split('\n      - ').slice(1);
  const first = steps.findIndex((t) => /\brun: /.test(t));
  assert.match(steps[first], /^name: Mark the build as started/, 'the first step that runs a command');
  assert.ok(steps.slice(0, first).every((t) => /^uses: actions\/(checkout|setup-node)@/.test(t)), 'only the checkout and Node, which the script needs, come before it');
  assert.match(steps[first], /"\$script" started --issue "\$ISSUE"/);
  assert.match(steps[first], /continue-on-error: true/);
});

test('Scenario: GitHub cancels a job that waited too long - the requeue job has a step before it starts the queue', () => {
  const requeue = jobText('requeue');
  assert.ok(requeue.indexOf('- name: Return a build that no runner took to the queue') > -1);
  assert.ok(requeue.indexOf('- name: Return a build that no runner took to the queue') < requeue.indexOf('- name: Start the queue'));
  const step = stepOf('Return a build that no runner took to the queue', requeue);
  assert.match(step, /BUILD_RESULT: \$\{\{ needs\.build\.result \}\}/);
  assert.match(step, /continue-on-error: true/);
});

test('a build that never started: the issue returns to queued, the comment says so, and it is not a failed build', () => {
  const t = runUnstarted({}, 'cancelled');
  assert.equal(t.r.status, 0, t.r.stderr);
  const st = t.state();
  assert.deepEqual(st.labels, ['relevo:queued']);
  assert.ok(!st.labels.includes('relevo:build-failed'));
  assert.equal(st.comments.length, 1, 'one comment, no second');
  assert.match(st.comments[0].body, /No runner took the build/);
  assert.match(st.comments[0].body, /<!-- relevo:progress:closed -->/);
  assert.doesNotMatch(st.comments[0].body, /waiting/);
});

test('the line is in the language of relevo.yml', () => {
  const t = runUnstarted({ language: 'es' }, 'cancelled');
  assert.match(t.state().comments[0].body, /Ningún runner tomó la construcción/);
});

test('a build that ended in success or failure is left alone, as is an issue in another state or one whose comment does not wait', () => {
  ['success', 'failure'].forEach((result) => {
    const t = runUnstarted({}, result);
    assert.deepEqual(t.state().labels, ['relevo:building'], result);
    assert.match(t.state().comments[0].body, /waiting/);
  });
  const built = runUnstarted({ labels: ['relevo:built'] }, 'cancelled');
  assert.deepEqual(built.state().labels, ['relevo:built']);
  const started = runUnstarted({ comments: [{ id: 5, user: { type: 'Bot' }, body: 'Running for 3 min\n<!-- relevo:progress -->' }] }, 'cancelled');
  assert.deepEqual(started.state().labels, ['relevo:building'], 'a build that started is left to the reports that exist');
  assert.equal(started.state().comments[0].body.startsWith('Running'), true);
  const person = runUnstarted({ comments: [{ id: 5, user: { type: 'User' }, body: '<!-- relevo:progress -->\n<!-- relevo:progress:waiting -->' }] }, 'cancelled');
  assert.deepEqual(person.state().labels, ['relevo:building'], 'a comment typed by a person is not read as the marker');
  const closed = runUnstarted({ comments: [{ id: 5, user: { type: 'Bot' }, body: '<!-- relevo:progress -->\n<!-- relevo:progress:waiting -->\n<!-- relevo:progress:closed -->' }] }, 'cancelled');
  assert.deepEqual(closed.state().labels, ['relevo:building']);
});

// ---------- a build whose runner was lost

const CLOSE_STEP = 'Close the progress comment of a build that ended without closing it';
const open = (body = 'QA (attempt 1 of 2)\nTasks: 6 of 6\nIt has run for 38 min\n<!-- relevo:progress -->') => ({ id: 7, user: { type: 'Bot' }, body });
const runClose = (state, result, extra = {}) => {
  const step = stepOf(CLOSE_STEP, jobText('requeue'));
  const script = /run: \|\n([\s\S]*)$/.exec(step)[1].split('\n').map((l) => l.replace(/^ {10}/, '')).join('\n');
  const gh = stubGh({ labels: ['relevo:building'], language: null, comments: [open()], calls: [], ...state });
  const r = spawnSync('bash', ['-e', '-c', script], { encoding: 'utf8', env: { ...process.env, PATH: `${join(gh.dir, 'bin')}:${process.env.PATH}`, BUILD_RESULT: result, ISSUE: '42', GITHUB_REPOSITORY: 'o/r', RUN_URL: 'https://example.test/run/9', ...extra } });
  return { ...gh, r };
};

test('Scenario: The runner of the build is lost - a failed or cancelled build leaves the open progress comment closed with one line and the run link', () => {
  ['failure', 'cancelled'].forEach((result) => {
    const t = runClose({}, result);
    assert.equal(t.r.status, 0, t.r.stderr);
    const body = t.state().comments[0].body;
    assert.match(body, /^The Relevo build ended without an outcome: its runner stopped answering\.\nRun: https:\/\/example\.test\/run\/9/);
    assert.match(body, /<!-- relevo:progress -->/);
    assert.match(body, /<!-- relevo:progress:closed -->/);
    assert.doesNotMatch(body, /Tasks: 6|QA \(attempt/, 'no progress detail remains');
  });
});

test('the line of a lost runner is in the language of relevo.yml', () => {
  const t = runClose({ language: 'es' }, 'failure');
  assert.match(t.state().comments[0].body, /^La construcción de Relevo terminó sin resultado: su runner dejó de responder\.\nEjecución: https:\/\/example\.test\/run\/9/);
});

test('Scenario: The words drift apart - the line of the lost runner is the one of the table, in both languages', () => {
  ['en', 'es'].forEach((language) => {
    const t = runClose({ language: language === 'es' ? 'es' : null }, 'failure');
    const lines = t.state().comments[0].body.split('\n');
    assert.equal(lines[2], nextStep({ state: 'building', reason: 'lost-runner', issue: 42, language }).line, language);
  });
});

test('Scenario: The labels are not changed - closing for a lost runner edits one comment and changes nothing else', () => {
  const t = runClose({}, 'failure');
  assert.deepEqual(t.state().labels, ['relevo:building']);
  assert.equal(t.state().comments.length, 1, 'no comment is added');
  assert.ok(!t.state().calls.some((c) => c[0] === 'issue' && c[1] === 'edit'), 'no label is edited');
});

test('a progress comment that still says the build waits is closed too when the build failed', () => {
  const t = runClose({ comments: [open('waits\n<!-- relevo:progress -->\n<!-- relevo:progress:waiting -->')] }, 'failure');
  assert.match(t.state().comments[0].body, /its runner stopped answering/);
  assert.doesNotMatch(t.state().comments[0].body, /waits/);
});

test('Scenario: The close of the build job already ran, there is no comment, or the build succeeded - nothing is written', () => {
  const closed = runClose({ comments: [open('The Relevo build ended after 5 min.\n<!-- relevo:progress -->\n<!-- relevo:progress:closed -->')] }, 'failure');
  assert.match(closed.state().comments[0].body, /^The Relevo build ended after 5 min\./, 'a closed comment is not edited again');
  const none = runClose({ comments: [] }, 'failure');
  assert.equal(none.r.status, 0, none.r.stderr);
  assert.deepEqual(none.state().comments, []);
  assert.ok(!none.state().calls.some((c) => c.includes('-X')), 'nothing is created or edited');
  ['success', 'skipped'].forEach((result) => {
    const t = runClose({}, result);
    assert.match(t.state().comments[0].body, /^QA \(attempt 1 of 2\)/, result);
  });
  const person = runClose({ comments: [{ id: 7, user: { type: 'User' }, body: '<!-- relevo:progress -->' }] }, 'failure');
  assert.equal(person.state().comments[0].body, '<!-- relevo:progress -->', 'a comment typed by a person is not read as the marker');
});

test('Scenario: GitHub cancels a job that waited too long - the step for a lost runner comes after it and leaves its comment alone', () => {
  const t = runClose({ comments: [{ id: 5, user: { type: 'Bot' }, body: 'No runner took the build\n<!-- relevo:progress -->\n<!-- relevo:progress:closed -->' }] }, 'cancelled');
  assert.match(t.state().comments[0].body, /^No runner took the build/);
  const requeue = jobText('requeue');
  const at = (name) => requeue.indexOf(`- name: ${name}`);
  assert.ok(at('Return a build that no runner took to the queue') < at(CLOSE_STEP), 'after the step that closes the waiting comment');
  assert.ok(at(CLOSE_STEP) < at('Start the queue'), 'before the queue starts');
});

test('Scenario: Closing never fails the run - the step for a lost runner cannot fail the job', () => {
  const step = stepOf(CLOSE_STEP, jobText('requeue'));
  assert.match(step, /continue-on-error: true/);
  assert.match(step, /BUILD_RESULT: \$\{\{ needs\.build\.result \}\}/);
  assert.doesNotMatch(step, /issues\/\$ISSUE\/labels|issue edit/, 'it does not touch labels');
});
