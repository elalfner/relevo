import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { parse } from '../scripts/lib/yaml-lite.mjs';

const root = (p) => new URL(`../${p}`, import.meta.url);
const load = (name) => {
  const text = readFileSync(root(`skills/${name}/SKILL.md`), 'utf8');
  const [, front, body] = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  return { meta: parse(front), body };
};
const KNOWN = new Set(['name', 'description', 'when_to_use', 'argument-hint', 'arguments', 'disable-model-invocation', 'user-invocable',
  'allowed-tools', 'disallowed-tools', 'model', 'effort', 'context', 'agent', 'background', 'hooks', 'paths', 'shell',
  'metadata', 'license', 'compatibility']);

for (const name of ['init', 'doctor']) {
  test(`${name}: frontmatter uses only documented fields and has a description within the limit`, () => {
    const { meta } = load(name);
    Object.keys(meta).forEach((k) => assert.ok(KNOWN.has(k), `unknown skill field "${k}"`));
    assert.equal(meta.name, name);
    assert.ok(String(meta.description).length <= 1536);
  });

  test(`${name}: every script it runs exists`, () => {
    const { body } = load(name);
    const scripts = [...body.matchAll(/scripts\/([\w-]+\.mjs)/g)].map((m) => m[1]);
    assert.ok(scripts.length > 0);
    scripts.forEach((s) => assert.ok(existsSync(root(`scripts/${s}`)), `scripts/${s} is missing`));
  });
}

test('init changes the repository, so Claude never starts it on its own', () => {
  assert.equal(load('init').meta['disable-model-invocation'], true);
});

test('Scenario: Plan before changes - init shows the plan and waits for a yes before applying', () => {
  const { body } = load('init');
  assert.ok(body.indexOf('init.mjs plan') < body.indexOf('init.mjs apply'));
  assert.match(body, /Never apply a change before the person says yes to the plan/);
  assert.match(body, /one direct yes\/no question/);
});

test('Scenario: Second run - the skill relies on the idempotent plan and never overwrites a relevo.yml that differs', () => {
  const { body } = load('init');
  assert.match(body, /makes? a second run harmless|second run harmless/);
  assert.match(body, /Never overwrite `relevo\.yml` that already exists and differs/);
});

test('Scenario: Never touches the API key - init tells the person to add it themselves', () => {
  const { body } = load('init');
  assert.match(body, /Never read, write, print or ask for the model API key or any token/);
  assert.match(body, /repository secrets/);
});

test('Scenario: Offer to install and Declined - one confirmed command at a time, and go and ship wait for OpenSpec', () => {
  const { body } = load('init');
  assert.match(body, /never install anything before they confirm that exact command/i);
  assert.match(body, /one at a time/);
  assert.match(body, /`go` and `ship` will not run until the OpenSpec tool is installed/);
});

test('Scenario: Offer to install the OpenSpec skill - init says where openspec init writes it', () => {
  const { body } = load('init');
  assert.match(body, /OpenSpec 1\.x writes it into the project's `\.claude\/skills`/);
  assert.match(body, /OpenSpec 2\.x into `~\/\.agents\/skills` for every project on this machine/);
  assert.match(body, /`--scope project` keeps it in the repository/);
});

test('Scenario: Not an admin - the settings GitHub refused are shown to be changed by hand', () => {
  assert.match(load('init').body, /prints the exact settings to change by hand/);
});

test('init applies the files before the branch rules, because the rules would block pushing them to the default branch', () => {
  const { body } = load('init');
  assert.match(body, /--skip protection,push-scope/);
  assert.match(body, /commit and push the new files first/);
});

test('init runs doctor at the end, never commits and never creates openspec files by hand', () => {
  const { body } = load('init');
  assert.ok(body.lastIndexOf('doctor.mjs') > body.indexOf('init.mjs apply'));
  assert.match(body, /Never commit or push/);
  assert.match(body, /Never create files under `openspec\/` by hand/);
});

test('Scenario: Running doctor - the skill performs no write operation', () => {
  const { body } = load('doctor');
  assert.match(body, /only reads; it never changes anything/);
  assert.match(body, /Never run a command that writes/);
  assert.match(body, /Never read, print or ask for the value of a secret/);
  assert.ok(!/gh (issue|pr|label) (create|edit|comment)|git (add|commit|push)/.test(body.replace(/no `git add`, no install/, '')));
});

test('doctor points to init for the fixes and says what enforces approval when protection is unavailable', () => {
  const { body } = load('doctor');
  assert.match(body, /\/relevo:init/);
  assert.match(body, /written confirmation `ship` asks for/);
});

test('Scenario: Monorepo - init asks for the stack, the folder and the targets of each platform and writes platforms', () => {
  const init = load('init').body;
  assert.match(init, /the platforms: for each one a name, its stack/);
  assert.match(init, /`platforms` \(a map of name to `\{ stack, path, targets \}`\)/);
  assert.match(init, /`stackProfiles`/);
  assert.match(init, /`platform: flutter-android` line stays as it is/);
  assert.doesNotMatch(init, /today `flutter-android`/);
  assert.doesNotMatch(init, /builds only a repository with one/, 'go builds the platform each issue names');
  assert.match(init, /each issue names the platform it is for with a `Platform:` line/);
});

test('the doctor skill says it reads the profile of each platform and the skills of each role', () => {
  const doctor = readFileSync(new URL('../skills/doctor/SKILL.md', import.meta.url), 'utf8');
  assert.match(doctor, /toolchain and the targets of each platform's stack profile/);
  assert.match(doctor, /the extra skills of each role/);
});

test('Scenario: Front and back - init asks for the linked repositories and writes links', () => {
  const init = readFileSync(new URL('../skills/init/SKILL.md', import.meta.url), 'utf8');
  assert.match(init, /the repositories this one depends on, if any \(`owner\/repo`/);
  assert.match(init, /`links` \(a list of `owner\/repo`, possibly none\)/);
});

test('Scenario: init asks where go runs and with which credential, and says what decides it', () => {
  const init = readFileSync(new URL('../skills/init/SKILL.md', import.meta.url), 'utf8');
  assert.match(init, /where `go` builds: in the cloud \(a person approves an issue with `ready` and asks the cloud to build it with the `go` label\), on each person's machine \(`\/relevo:go <n>` on an approved issue, with no label\), or both \(the default\)/);
  assert.match(init, /creates the `relevo:go` label \(the build request\) and the `relevo:local` label/);
  assert.match(init, /with an API key from the Anthropic Console \(the default\) or with a subscription token/);
  assert.match(init, /`limits\.concurrent_agents` to 1/);
  assert.match(init, /repository variable `RELEVO_CLOUD_GO` \(`off` pauses the cloud at once, with no pull request\)/);
  assert.match(init, /`runs` \(`cloud`, `local` or `both`\), `credential` \(`api_key` or `subscription`\)/);
});

// ---------- stack profiles

test('Scenario: init names the stacks the plugin ships, their folders and targets', () => {
  const init = readFileSync(new URL('../skills/init/SKILL.md', import.meta.url), 'utf8');
  assert.match(init, /are the stacks Relevo ships with: `flutter`, `vue`, `laravel` and `supabase`/);
  assert.match(init, /for Vue: `web`; Laravel and Supabase have none/);
  ['flutter', 'vue', 'laravel', 'supabase'].forEach((stack) => assert.ok(existsSync(new URL(`../stacks/${stack}.md`, import.meta.url)), `stacks/${stack}.md exists`));
});

test('the init skill offers the declaration of the plugin in the project as an install, with the settings file left to commit', () => {
  const init = readFileSync(new URL('../skills/init/SKILL.md', import.meta.url), 'utf8');
  assert.match(init, /`install\.plugin-project` declares the Relevo plugin in the project/);
  assert.match(init, /run it only on a yes/);
  assert.match(init, /`\.claude\/settings\.json` is new or changed: say that it is left for the person to commit/);
  assert.match(init, /not valid JSON, do not touch it/);
});

test('Scenario: Vue platform without the browser library / Declined - init installs Playwright as a dev dependency left to commit, then Chromium', () => {
  const text = readFileSync(new URL('../skills/init/SKILL.md', import.meta.url), 'utf8');
  const step4 = text.slice(text.indexOf('### 4. Offer the installs'), text.indexOf('### 5. Apply'));
  assert.match(step4, /`install\.playwright\.<platform>` adds Playwright to the platform's development dependencies, and `install\.chromium\.<platform>` downloads its Chromium/);
  assert.match(step4, /`package\.json` and the lock file of that platform changed: say that they are left for the person to commit/);
  assert.match(step4, /a browser review of that platform stops until it is installed/);
  assert.match(step4, /leave the file as it is/);
});

test('init offers the OpenSpec hook for web sessions on a yes, through the script, and leaves the file to commit', () => {
  const { body } = load('init');
  assert.match(body, /`install\.web-hook`/);
  assert.match(body, /scripts\/web-hook\.mjs/);
  assert.match(body, /ask for a yes to it alone/);
  assert.match(body, /`\.claude\/settings\.json` is left for the person to commit/);
  assert.ok(existsSync(new URL('../scripts/web-hook.mjs', import.meta.url)), 'the script the skill runs exists');
});

test('init offers the plugin hook for web sessions on a yes, through the same script, and says why the declaration is not enough', () => {
  const { body } = load('init');
  assert.match(body, /`install\.web-plugin-hook`/);
  assert.match(body, /web-hook\.mjs --hook plugin/);
  assert.match(body, /does not load the plugins a repository declares/);
});

test('doctor says it checks the OpenSpec hook in a web session', () => {
  assert.match(load('doctor').meta.description, /in a web session whether it can reach GitHub.*whether the repository installs OpenSpec and the Relevo plugin/);
});

test('Scenario: Init asks for the runner labels only for a self-hosted runner, and never whether it is ephemeral', () => {
  const init = readFileSync(new URL('../skills/init/SKILL.md', import.meta.url), 'utf8');
  assert.match(init, /whether the repository runs its GitHub Actions on a self-hosted runner\. Ask nothing more when the answer is no/);
  assert.match(init, /`runnerLabels` \(a list of runner labels, only for a self-hosted runner\)/);
  assert.match(init, /do not ask whether the runner is ephemeral/);
});

test('Scenario: Information with no action - the doctor skill says a note asks for nothing, and where --all lists the passes', () => {
  const { meta, body } = load('doctor');
  assert.equal(meta['argument-hint'], '[--all]');
  assert.match(body, /`\[note\]` asks for nothing/);
  assert.match(body, /`FAILURES`, the `WARNINGS` and the `NOTES`/);
  assert.match(body, /`--all` lists them as `\[pass\]`/);
});

test('Scenario: A workflow that differs - the init skill updates it only through a clean merge the person agrees to, and never edits a conflict', () => {
  const { body } = load('init');
  assert.match(body, /A workflow that already exists and differs is reported, unless the plan offers to update it/);
  assert.match(body, /never edit it to resolve the conflict yourself/);
  assert.match(body, /run the plan again with `--from <version>`/);
  assert.doesNotMatch(body, /Never overwrite a workflow or `relevo\.yml`/, 'the old rule is gone');
});

test('Scenario: Recommended skills - the doctor skill says a recommended note is optional and that init offers the installs', () => {
  const { meta, body } = load('doctor');
  assert.match(meta.description, /optional skills that a stack works better with/);
  assert.match(body, /`recommended\.` note/);
  assert.match(body, /not a requirement/);
});

test('Scenario: Optional installs - the init skill says a recommended install is not a dependency and writes nothing for the manual steps', () => {
  const { body } = load('init');
  assert.match(body, /marked `optional`/);
  assert.match(body, /never say that `go` or `ship` will not run/);
  assert.match(body, /`manual\.recommended\.\*` steps are for the person/);
});

test('Scenario: Restricted files - init shows the exact entries and writes them only after a yes to that item; doctor opens no restricted file', () => {
  const init = readFileSync(new URL('../skills/init/SKILL.md', import.meta.url), 'utf8');
  assert.match(init, /`install\.restricted-deny`/);
  assert.match(init, /ask for a yes to this item alone/);
  assert.match(init, /scripts\/restricted-settings\.mjs/);
  assert.match(init, /If the person declines, write nothing for it and go on/);
  assert.match(init, /Never open a restricted file to decide any of this/);
  assert.match(load('doctor').body, /Never open a restricted file/);
});

test('the commands of the person who writes issues reach GitHub through the REST-capable script, not through gh issue or gh repo', () => {
  assert.ok(existsSync(new URL('../scripts/gh-web.mjs', import.meta.url)) && existsSync(new URL('../scripts/tracker.mjs', import.meta.url)), 'the scripts the skills run exist');
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  for (const path of ['skills/issue/SKILL.md', 'skills/issue/references/update.md', 'skills/think/SKILL.md']) {
    const text = read(path);
    assert.doesNotMatch(text, /`gh (issue|repo|label) /, `${path} still calls gh issue/repo/label directly`);
    // The issue commands go through the tracker, whose GitHub client answers over REST in a web session; a skill may also name gh-web.mjs.
    assert.match(text, /scripts\/(gh-web|tracker)\.mjs/, `${path} names the script`);
  }
  const status = read('skills/status/SKILL.md');
  assert.doesNotMatch(status, /`gh repo view/);
  assert.doesNotMatch(status, /`gh auth status` must succeed/);
  assert.match(status, /gh-web\.mjs` --access` must succeed|gh-web\.mjs --access` must succeed/);
  assert.match(status, /Never run `gh issue edit`/, 'the list of what status never writes stays');
  const init = read('skills/init/SKILL.md');
  assert.doesNotMatch(init, /if `gh auth status` fails/);
  assert.match(init, /gh-web\.mjs --access/);
});

test('init says that the plugin hook installs at the local scope and updates an older one after a yes', () => {
  const { body } = load('init');
  assert.match(body, /installs at the local scope, so no file the repository tracks changes/);
  assert.match(body, /already there but installs at the project scope/);
  assert.match(body, /show the command that is there and the command that replaces it, and ask for a yes to it alone/);
  assert.match(body, /replaces only that command and keeps every other setting and hook/);
});

test('Scenario: the credential is taken from the secret when unanswered, a contradiction is a step for the person, and doctor names the mismatch result', () => {
  const init = readFileSync(new URL('../skills/init/SKILL.md', import.meta.url), 'utf8');
  const doctor = readFileSync(new URL('../skills/doctor/SKILL.md', import.meta.url), 'utf8');
  assert.match(init, /leaves this unanswered, `init` takes the credential from the model secret that exists/);
  assert.match(init, /contradicts the only secret that exists is shown in the plan/);
  assert.match(doctor, /`execution\.credential-line`/);
});

// ---------- local-tracker: a local project

test('Scenario: Empty folder - init --local is a whole flow with no GitHub, asks only what the setup cannot answer and applies after a yes', () => {
  const init = readFileSync(new URL('../skills/init/SKILL.md', import.meta.url), 'utf8');
  assert.match(init, /argument-hint: "\[--full\] \[--local\]"/);
  const section = init.split('## Local project (`--local`)')[1].split('\n## ')[0];
  assert.match(section, /\*\*no GitHub\*\*: no `gh`, no remote, no labels, no workflows, no rulesets and no secrets/);
  assert.match(section, /Do not run the preflight of step 1/);
  assert.match(section, /the \*\*platform\*\*.*the \*\*cost limit\*\*.*the \*\*language\*\*/);
  assert.match(section, /The base branch is the current branch of an existing repository, or `main` for a new one: do not ask it/);
  assert.match(section, /init-local\.mjs plan --answers <file>/);
  assert.match(section, /Without it, change nothing/);
  assert.match(section, /init-local\.mjs apply --answers <file>/);
  assert.match(section, /Running it again lists only what differs/);
  assert.ok(section.indexOf('plan --answers') < section.indexOf('apply --answers'));
});

test('Scenario: No remote - doctor says that a local project is judged by what it needs and mentions no GitHub check', () => {
  const doctor = readFileSync(new URL('../skills/doctor/SKILL.md', import.meta.url), 'utf8');
  const section = doctor.split('## A local project')[1].split('\n## ')[0];
  assert.match(section, /`tracker` in `relevo\.yml` is `files`/);
  assert.match(section, /never reports, GitHub, labels, rulesets, secrets, workflows or a remote/);
  assert.match(section, /Do not mention them or suggest `gh auth login`/);
});

test('init --local makes only the first commit of a new repository, and says why relevo.yml must be committed', () => {
  const init = readFileSync(new URL('../skills/init/SKILL.md', import.meta.url), 'utf8');
  const section = init.split('## Local project (`--local`)')[1].split('\n## ')[0];
  assert.match(section, /The only commit it makes is the first one of a repository that had none/);
  assert.match(section, /the one exception to "Never commit or push" below/);
  assert.match(section, /`doctor` fails until `relevo\.yml` is committed there/);
});

test('Scenario: Init ends - the report, and the local flow, end with the step after init from the table', () => {
  const { body } = load('init');
  assert.match(body.split('## Report')[1], /After the steps by hand, end with the next step[\s\S]*scripts\/next-step\.mjs --after init/);
  const local = body.split('## Local project')[1].split('\n## ')[0];
  assert.match(local, /scripts\/next-step\.mjs --after init/);
  assert.doesNotMatch(local, /Then say the next step: `\/relevo:think`/);
});

test('Scenario: Init asks one question about limits - the skill words it, suggests by credential and leaves an existing file alone', () => {
  const text = readFileSync(root('skills/init/SKILL.md'), 'utf8');
  assert.match(text, /limits or no limit/);
  assert.match(text, /only the time limit .* and the quota of the account stop a run/);
  assert.match(text, /Suggest `without` when the credential is a subscription token and `with` when it is an API key/);
  assert.match(text, /its limits are left as they are/);
}
);

test('Scenario: The quick setup asks one confirmation, takes one yes and finishes on its own; --full keeps the questions', () => {
  const init = readFileSync(new URL('../skills/init/SKILL.md', import.meta.url), 'utf8');
  const quick = init.split('## Quick setup (the default)')[1].split('\n## ')[0];
  assert.match(quick, /init\.mjs detect/);
  assert.match(quick, /This project is Flutter, is that right\?/);
  assert.match(quick, /I detect Python, is that right\?/);
  assert.match(quick, /Ask nothing about roles, review mode, language, limits, where `go` builds, runners, linked repositories or the agent/);
  assert.match(quick, /Configuring your project, wait a moment/);
  assert.match(quick, /never `git add -A`/);
  assert.match(quick, /Assumed values/);
  assert.match(quick, /What is left to you/);
  assert.match(quick, /~\/\.agents\/skills/);
  assert.ok(quick.indexOf('--skip protection,push-scope') < quick.indexOf('Branch rules:'));
  assert.match(init, /## Full setup \(`--full`\)/);
});
