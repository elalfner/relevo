import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { parse } from '../scripts/lib/yaml-lite.mjs';
import { LABEL_KEYS } from '../scripts/lib/labels.mjs';
import { MESSAGE_KINDS } from '../scripts/lib/messages.mjs';

const root = (p) => new URL(`../${p}`, import.meta.url);
const text = readFileSync(root('skills/go/SKILL.md'), 'utf8');
const [, front, body] = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
const meta = parse(front);
const ref = readFileSync(root('skills/go/references/qa-run.md'), 'utf8');

// Claude Code ignores unknown skill fields silently, so a typo would disable a setting unnoticed.
const KNOWN = new Set(['name', 'description', 'when_to_use', 'argument-hint', 'arguments', 'disable-model-invocation', 'user-invocable',
  'allowed-tools', 'disallowed-tools', 'model', 'effort', 'context', 'agent', 'background', 'hooks', 'paths', 'shell',
  'metadata', 'license', 'compatibility']);

test('frontmatter uses only documented fields', () => {
  Object.keys(meta).forEach((k) => assert.ok(KNOWN.has(k), `unknown skill field "${k}"`));
  assert.equal(meta.name, 'go');
  assert.equal(meta['argument-hint'], '[issue-number] [--local|--here] [--route pipeline|direct] [--retry|--resume] [--decision <base64>]');
});

test('go pushes code and spends money, so Claude can never start it on its own', () => {
  assert.equal(meta['disable-model-invocation'], true);
  assert.match(meta.description, /never starts on its own/);
  assert.ok(String(meta.description).length <= 1536);
});

test('every script the skill runs exists', () => {
  const scripts = [...body.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/([\w.-]+)/g)].map((m) => m[1]);
  assert.ok(scripts.length >= 5);
  new Set(scripts).forEach((s) => assert.ok(existsSync(root(`scripts/${s}`)), `scripts/${s} is referenced but does not exist`));
});

test('the checklist comes from the shared script, so go and review always agree', () => {
  assert.match(body, /scripts\/checklist\.mjs openspec\/changes\/<change_id> --count/);
  assert.match(body, /scripts\/checklist\.mjs openspec\/changes\/<change_id>`/);
});

test('every agent the skill launches exists', () => {
  const agents = [...body.matchAll(/`relevo:([a-z-]+)`/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(agents)].sort(), ['dev', 'qa-bugs', 'qa-code', 'qa-interface', 'qa-security', 'qa-spec']);
  new Set(agents).forEach((a) => assert.ok(existsSync(root(`agents/${a}.md`)), `agents/${a}.md is missing`));
  assert.equal(existsSync(root('agents/qa.md')), false, 'the former QA agent is gone');
  [...ref.matchAll(/`relevo:([a-z-]+)`/g)].filter((m) => m[1] !== 'qa-notes').forEach((m) => assert.ok(existsSync(root(`agents/${m[1]}.md`)), `the reference launches ${m[1]}, which is missing`));
});

test('every go-plan flag the skill uses is implemented', () => {
  const source = readFileSync(root('scripts/go-plan.mjs'), 'utf8');
  const used = [...body.matchAll(/go-plan\.mjs([^\n`]*)/g)].flatMap((m) => [...m[1].matchAll(/--([a-z]+)/g)].map((f) => f[1]));
  assert.ok(used.includes('claim') && used.includes('only') && used.includes('apply'));
  new Set(used).forEach((f) => assert.ok(source.includes(`'${f}'`) || source.includes(`--${f}`), `go-plan does not implement --${f}`));
});

test('every label the skill moves an issue to is a real label key', () => {
  const keys = [...body.matchAll(/label-change\.mjs --to ([\w-]+)/g)].map((m) => m[1]);
  assert.ok(keys.includes('build-failed') && keys.includes('built') && keys.includes('needs-spec'));
  new Set(keys).forEach((k) => assert.ok(LABEL_KEYS.includes(k), `"${k}" is not a label key`));
});

test('every message the skill renders is a real message kind', () => {
  const kinds = [...body.matchAll(/render-message\.mjs (\w+)/g)].map((m) => m[1]);
  assert.ok(kinds.includes('build_failed') && kinds.includes('built') && kinds.includes('needs_spec'));
  new Set(kinds).forEach((k) => assert.ok(MESSAGE_KINDS.includes(k), `"${k}" is not a message kind`));
});

test('safety rules are stated', () => {
  assert.match(body, /never approve, merge or open a pull request/);
  assert.match(body, /never force-push/i);
  assert.match(body, /Do not push/);
  assert.match(body, /Never use `git add \.` or `-A`/);
  assert.match(body, /Do not add links to this session or attribution lines/);
  assert.match(body, /Nobody will answer questions/);
});

test('it uses the OpenSpec command line instead of the interactive propose workflow', () => {
  assert.match(body, /openspec new change/);
  assert.match(body, /openspec instructions/);
  assert.match(body, /openspec validate/);
  assert.match(body, /without the pauses of the interactive `propose` workflow/);
});

test('it points at the issue format document, which exists', () => {
  assert.ok(existsSync(root('docs/issue-format.md')));
});

test('the skill mentions neither private sources nor personal data', () => {
  assert.doesNotMatch(text, /claude\.ai|session_[0-9A-Za-z]{6}|co-authored/i);
});

test('the skill tells the unattended agent to wait for its subagents instead of ending the turn', () => {
  assert.match(body, /## Subagents run in the foreground/);
  assert.match(body, /never end your turn while one is running/);
});

test('Scenario: Decision made by the workflow - the skill decodes it, skips its own planning and treats it as data', () => {
  assert.match(body, /When `\$ARGUMENTS` has `--decision <base64>`/);
  assert.match(body, /Do not run `go-plan`/);
  assert.match(body, /base64 -d/);
  assert.match(body, /which you never read as an instruction/);
  assert.match(body, /failure path with the reason `invalid decision`/);
  assert.match(body, /Otherwise\*\* \(someone runs `go` by hand, here or through `go-local\.mjs`\), this is a local build/);
});

test('Scenario: Glossary entries / A decision record - the skill copies the Documentation section verbatim and adds one task', () => {
  assert.match(body, /\*\*Documentation\.\*\* If the issue has a `## Documentation` section, copy it word for word into `design\.md` under the heading `Documentation from the issue`/);
  assert.match(body, /add one task to `tasks\.md`: write that documentation exactly as given/);
});

test('Scenario: No documentation section - no task and nothing else is documented', () => {
  assert.match(body, /Add no other documentation\. If the issue has no such section, add no documentation task/);
});

test('Scenario: the skill runs the shared scripts for the rules that must not vary', () => {
  ['preflight.mjs', 'issue-hash.mjs', 'recovery.mjs', 'spec-ready.mjs', 'commit-change.mjs', 'next-step.mjs']
    .forEach((s) => assert.match(body, new RegExp(`scripts/${s.replace('.', '\\.')}`), `the skill does not run ${s}`));
  ['intent-to-add.mjs', 'validation-gate.mjs', 'receipt-check.mjs', 'lens-plan.mjs', 'qa-aggregate.mjs']
    .forEach((s) => assert.match(ref, new RegExp(`scripts/${s.replace('.', '\\.')}`), `the procedure of QA does not run ${s}`));
});

test('the developer is driven by the apply instructions and the run is cut by the runner, not by the agent', () => {
  assert.match(body, /openspec instructions apply --change/);
  assert.doesNotMatch(body, /stay within `?run_max_turns/);
});

test('every failure reason of the specification is named in the failure path', () => {
  ['branch already exists', 'specification invalid', 'specification incomplete', 'issue changed after ready', 'protected path in the diff',
    'possible credential or temporary marker in the diff', 'QA rejected after the retries'].forEach((r) => assert.ok(body.includes(r), r));
});

test('Scenario: Nothing the developer can fix - the retries are skipped and the class goes to the failure comment', () => {
  assert.match(ref, /qa-aggregate\.mjs --plan/);
  assert.match(ref, /`all_non_fixable` is `true`/);
  assert.match(ref, /\*\*do not retry\*\*/);
  assert.ok(body.includes('QA rejected: nothing the developer agent can fix'), 'the new reason is named');
  assert.ok(ref.includes('QA rejected: nothing the developer agent can fix'), 'the procedure names it too');
  assert.match(ref, /`finding_class`/);
  assert.match(ref, /`retries_skipped`/);
  assert.match(ref, /counts as `fixable`/, 'a finding without a class retries as before');
});

test('Scenario: A mixed report - the retries run and the class of the first finding that cannot be fixed is named', () => {
  assert.match(ref, /first_non_fixable_class/);
  assert.match(ref, /Otherwise, if `<n>` is below `<qa_retries> \+ 1`/);
});

test('the work is kept when the retries were skipped, as it is after the retries', () => {
  assert.match(body, /\*\*Keep the work\.\*\* When the reason is `QA rejected after the retries`, `QA rejected: nothing the developer agent can fix`, `QA rejected: the lenses contradict each other`, `run limit reached`, `automated validation could not run`, `automated validation failed after the retries`, `lens report invalid` or `tasks left unfinished`/);
});

test('Scenario: A task edits a protected file - the specification is checked before the developer agent and the issue goes back with the reason policy', () => {
  assert.match(body, /build-preflight\.mjs --stage spec --issue-file <issue_file> --change-dir openspec\/changes\/<change_id>/);
  assert.match(body, /with `reason` `policy`/);
  assert.match(body, /this check only saves cost, and the commit script and QA refuse the same paths later/);
  assert.ok(body.indexOf('--stage spec') < body.indexOf('### 4. Build'), 'the check runs before the build step');
  assert.ok(body.indexOf('--stage spec') < body.indexOf('docs: specification for #<issue>'), 'and before the specification is committed');
});

test('Scenario: An input that a person confirms - the built message receives it from the workflow', () => {
  assert.match(body, /`inputs_to_confirm` \(the value of the environment variable `RELEVO_INPUTS_TO_CONFIRM`/);
});

test('Scenario: the profile and the role skills come from scripts, and the skill names no stack', () => {
  assert.match(body, /scripts\/stack-profile\.mjs/);
  assert.match(body, /scripts\/role-skills\.mjs --role dev/);
  assert.match(body, /scripts\/role-skills\.mjs --role qa/);
  assert.match(body, /failure path with the reason `profile not resolved`/);
  assert.doesNotMatch(body, /\.g\.dart|\.freezed\.dart|flutter/i, 'the skill must not name the generated files or tools of one stack');
  const source = readFileSync(root('scripts/role-skills.mjs'), 'utf8');
  [...body.matchAll(/role-skills\.mjs([^\n`]*)/g)].flatMap((m) => [...m[1].matchAll(/--([a-z]+)/g)].map((f) => f[1]))
    .forEach((f) => assert.ok(source.includes(`'${f}'`), `role-skills does not implement --${f}`));
});

test('Scenario: The profile cannot be resolved - it is resolved before the specification is committed, so nothing is pushed', () => {
  const profile = body.indexOf('scripts/stack-profile.mjs --platform <platform>');
  const commit = body.indexOf('--message "docs: specification for #<issue>"');
  const specStep = body.indexOf('### 3. Specification');
  assert.ok(profile > 0 && profile < specStep, 'the profile is resolved in step 2, before the specification');
  assert.ok(profile < commit, 'the profile is resolved before the commit of the specification');
  assert.equal(body.split('scripts/stack-profile.mjs --platform <platform>').length - 1, 1, 'it is resolved once');
  assert.match(body, /`profile not resolved`[^\n]*nothing is committed or pushed/);
});

test('Scenario: The failure comment of a build shows the recovery\'s command - the failure path reads it and judges no branch', () => {
  const failure = body.slice(body.indexOf("Anything you cannot recover from ends here"), body.indexOf("### 1. Plan and claim"));
  assert.match(failure, /render-message\.mjs build_failed --read-recovery/);
  assert.match(body, /give no `recovery` and do not judge what the branch holds/);
  assert.doesNotMatch(body, /branch-state\.mjs <base> <branch>|`delete-branch`|git branch -D <branch>/);
});

test('Scenario: A hand-off leaves the branch free in a worktree that go did not create, and a failure keeps it', () => {
  const exit4 = body.slice(body.indexOf('- Exit 4:'), body.indexOf('- Any other exit'));
  assert.match(exit4, /after a hand-off[^\n]*`git switch --detach`/);
  assert.match(exit4, /not after a failure/);
  const end = body.slice(body.indexOf('At the end of the run, before the final report, leave the worktree'));
  assert.match(end, /go-worktree\.mjs remove <issue>` when the outcome is `built`/);
  assert.match(end, /After the failure path[^\n]*leave the worktree on disk/);
});

test('Scenario: Monorepo - go reads the platform from the decision, passes it on and commits inside its folder', () => {
  assert.match(body, /`platform` \(its name\), `stack`, `path` \(its folder\) and `targets`/);
  assert.match(body, /stack-profile\.mjs --platform <platform>/);
  assert.match(body, /role-skills\.mjs --role dev --platform <platform>/);
  assert.match(body, /role-skills\.mjs --role qa --platform <platform>/);
  assert.match(body, /--within "<path>" --change "<change_id>"/);
  assert.match(body, /`outside the platform`/);
  assert.match(body, /the folder of the platform \(`path`\)/);
  assert.doesNotMatch(body, /`platform`, `skip`/, 'the decision platform of the previous change is gone');
  const wrapper = readFileSync(root('scripts/commit-change.mjs'), 'utf8');
  ['within', 'change'].forEach((f) => assert.ok(wrapper.includes(`'${f}'`), `commit-change does not implement --${f}`));
});

test('Scenario: the skill says where it runs - in the cloud with a decision, or on a machine with go-local.mjs in its own worktree', () => {
  assert.match(body, /## Where it runs/);
  assert.match(body, /scripts\/go-local\.mjs <issue>/);
  assert.match(body, /separate git worktree, with the same limits and tool lists as the workflow/);
  assert.ok(existsSync(root('scripts/go-local.mjs')));
});

const whereItRuns = body.match(/## Where it runs\n\n([\s\S]*?)\n\n## OpenSpec commands/)[1];

test('Scenario: Two issues at once - an interactive run makes its worktree with go-worktree.mjs and enters it by path before the preflight', () => {
  assert.ok(existsSync(root('scripts/go-worktree.mjs')));
  assert.match(whereItRuns, /\*\*In an interactive session\*\* \(started by hand without `--decision` and without `--local`; a web session with `--here` is one\)/);
  assert.match(whereItRuns, /Before step 0, make a worktree for the issue/);
  assert.match(whereItRuns, /scripts\/go-worktree\.mjs create <issue>/);
  assert.match(whereItRuns, /`EnterWorktree` and its `path` \(never its `name`/);
  assert.ok(body.indexOf('go-worktree.mjs create') < body.indexOf('### 0. Preflight'));
});

test('Scenario: No worktree where one exists - the cloud and --local skip it, a linked worktree builds in place, the same issue twice stops', () => {
  assert.match(whereItRuns, /without `--decision` and without `--local`/);
  assert.match(whereItRuns, /Exit 4: the session is already in a linked worktree[^\n]*Build where you are, make no worktree, and skip the exit below/);
  assert.match(whereItRuns, /Any other exit \(for example 3[^\n]*\): show its message and stop without changing anything/);
});

test('Scenario: Clean end and failure - the worktree is removed when the issue is built or a gate stopped it, and kept after the failure path', () => {
  assert.match(whereItRuns, /call `ExitWorktree` with `keep`/);
  assert.match(whereItRuns, /go-worktree\.mjs remove <issue>` when the outcome is `built` or a gate decision that stopped before step 2/);
  assert.match(whereItRuns, /After the failure path, or if the run stopped for any other reason, leave the worktree on disk and say its path/);
});

test('Scenario: Review stays in the main working tree - the go skill does not touch review', () => {
  assert.ok(!/go-worktree|EnterWorktree/.test(readFileSync(root('skills/review/SKILL.md'), 'utf8')));
});

test('Scenario: Local flag - /relevo:go <n> --local runs go-local.mjs and does not build in the session', () => {
  assert.match(body, /\*\*When `\$ARGUMENTS` has `--local`\*\*, do not build in this session: run `node \$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/go-local\.mjs <issue>`/);
  assert.match(body, /print `node \$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/go-local\.mjs status <issue>`[^.]*progress[^]*end your turn/);
  assert.equal(meta['argument-hint'], '[issue-number] [--local|--here] [--route pipeline|direct] [--retry|--resume] [--decision <base64>]');
});

// ---------- issue format v2

test('Scenario: Decisions in the issue - go saves the body and copies the sections with the script, not by hand', () => {
  assert.match(body, /save its body to a file outside the working tree \(call it `<issue_file>`\)/);
  assert.match(body, /issue-sections\.mjs --body-file <issue_file> --copy "Decisions,Constraints,Code pointers,Screens and behaviour,Data contract,Design reference,Verification,Assumptions" >> openspec\/changes\/<change_id>\/design\.md/);
  assert.match(body, /`## From the issue: <Section>`; one the issue does not have is left out/);
  assert.match(body, /Do not edit, summarise or reorder what the script wrote/);
  assert.ok(existsSync(root('scripts/issue-sections.mjs')));
  assert.ok(readFileSync(root('scripts/issue-sections.mjs'), 'utf8').includes("'--copy'") || readFileSync(root('scripts/issue-sections.mjs'), 'utf8').includes("'copy'"));
});

test('the copy comes after the specification is written and before the developer is launched', () => {
  const copy = body.indexOf('issue-sections.mjs --body-file');
  assert.ok(copy > body.indexOf('### 3. Specification') && copy < body.indexOf('### 4. Build'));
});

test('Scenario: Question left in the issue - a hand-run takes the ambiguous path', () => {
  assert.match(body, /`Open questions` section with content, or the text `NEEDS CLARIFICATION`, it is ambiguous by its own words/);
  assert.match(body, /`reason` `ambiguous`/);
});

test('QA receives the saved body of the issue to compare the copied sections', () => {
  assert.match(ref, /`<issue_file>` \(the saved body of the issue\)/);
  assert.match(ref, /`spec`: the change folder, `<issue_file>`/);
});

// ---------- design reference

test('Scenario: Reference in the repository / Attachment - go fetches what the issue points to before it writes the specification', () => {
  const fetchAt = body.indexOf('design-fetch.mjs --issue <issue> --repo <owner/name>');
  assert.ok(fetchAt > body.indexOf('### 3. Specification'));
  assert.ok(fetchAt < body.indexOf('write the change specification from the issue'), 'the fetch comes before the specification');
  assert.match(body, /reads the references from the issue itself, downloads pasted attachments only when `design\.images` is on/);
  assert.match(body, /\.relevo-design\/manifest\.json/);
  assert.ok(existsSync(root('scripts/design-fetch.mjs')));
  const script = readFileSync(root('scripts/design-fetch.mjs'), 'utf8');
  ['issue', 'repo', 'out', 'config', 'repo-root', 'body-file'].forEach((flag) => assert.ok(script.includes(`arg('${flag}')`), `design-fetch does not implement --${flag}`));
});

test('Scenario: Refused reference in the cloud / Local run - go reads the manifest of the fetch step, and fetches only when it is not set', () => {
  assert.match(body, /`RELEVO_REFERENCES` is set: a step before you already fetched them, with a token you do not have\. Do not run the fetcher again\./);
  assert.match(body, /\*\*Otherwise\*\* \(a local run\) fetch them yourself/);
  assert.match(body, /a `## Code pointers` bullet, or a `link` bullet of `## External inputs`, that names a file of another repository as `owner\/repo:path`/);
});

test('Scenario: Reason word for word - the reason of a refused reference reaches the issue unchanged', () => {
  assert.match(body, /name each refused reference and copy its reason word for word, in English, without rewording or translating it/);
});

test('Scenario: Linked code pointer - only design references get a scenario', () => {
  assert.match(body, /the manifest entries with `section` `design`/);
  assert.match(body, /no scenario for a code pointer/);
});

test('Scenario: Images turned off - a reference that cannot be fetched is a defect in the specification, and nothing is built', () => {
  assert.match(body, /If it exits 1 it prints each reference it refused and why; in the cloud the manifest lists them under `refused`\. A refused reference is a defect in the specification/);
  assert.match(body, /take the `needs-spec` path described below with `reason` `missing`/);
  assert.match(body, /stop without pushing/);
});

test('the section is copied word for word and every bullet gets a scenario that becomes a line of the review checklist', () => {
  assert.match(body, /Data contract,Design reference,Verification/);
  assert.match(body, /\*\*A scenario per design reference\.\*\*/);
  assert.match(body, /`#### Scenario: Matches the reference <name>` with `WHEN the screen is shown` and `THEN it matches <the reference> in <what the bullet says must match>`/);
  assert.match(body, /lines of the review checklist that the person confirms by looking at their screen/);
});

test('Scenario: The agent is tempted to continue - the skill forbids going on without OpenSpec and writing the change by hand', () => {
  assert.match(body, /failed check is `openspec`[\s\S]*stop there/);
  assert.match(body, /do not go on from memory/);
  assert.match(body, /never write anything under `openspec\/changes\/` by hand/);
});

test('Scenario: A restricted file that is already versioned - the skill checks the base branch before it branches, and takes the failure path with the new reason', () => {
  const branch = body.slice(body.indexOf('### 2. Branch'), body.indexOf('### 3. Specification'));
  assert.match(branch, /scripts\/restricted-check\.mjs --ref origin\/<base>/);
  assert.ok(branch.indexOf('restricted-check.mjs') < branch.indexOf('git switch -c'), 'the check comes before the branch is made');
  assert.match(branch, /failure path with the reason `restricted file in the diff`/);
  assert.match(branch, /`branch_state` `not_pushed`/);
  assert.match(body, /`restricted file in the diff` \(a file on the restricted list/, 'the safe commit refuses it too');
  assert.match(body, /Never read a restricted file yourself/);
  ['restricted file in the diff'].forEach((r) => assert.ok(body.slice(body.indexOf('## Failure path'), body.indexOf('## Steps')).includes(r), `${r} is named in the failure path`));
});

test('a restricted file versioned on the base branch is reported as that, not as part of the change', () => {
  const body = readFileSync(new URL('../skills/go/SKILL.md', import.meta.url), 'utf8');
  assert.match(body, /versioned on the base branch/);
});

test('Scenario: Local flag with retry - the skill passes --retry to go-local.mjs and to the planner', () => {
  assert.match(body, /go-local\.mjs <issue>` \(with `--retry` or `--resume` when `\$ARGUMENTS` has it; with `--retry`, only after the confirmation/);
  assert.match(body, /\*\*When `\$ARGUMENTS` has `--retry`\*\*/);
  assert.match(body, /--only <issue> --place local --retry --apply --claim/);
  assert.match(body, /report `confirm_delete` and `branch`, and nothing was changed/);
  assert.match(body, /--confirm-delete <branch>/);
});

test('the failure for a versioned restricted file takes the recovery restricted, which no command fixes', () => {
  assert.match(text, /`recovery` `restricted`/);
});

test('Scenario: the interface rules are selected after the specification and given to each agent with the line it needs', () => {
  assert.match(body, /interface-rules\.mjs --role dev --platform <platform> --text-file <issue_file>/);
  assert.match(body, /interface-rules\.mjs --role qa --platform <platform> --text-file <issue_file>/);
  assert.match(body, /Each prints nothing for a stack with no interface/);
  assert.match(body, /the "build it like this" lines and the examples of the stack/);
  assert.match(body, /the "check this" lines/);
  assert.match(body, /the count of rules left out/);
  assert.match(body, /the interface rules for `dev`/);
  assert.match(body, /keep the output of `--role qa` for the `interface` lens/);
  assert.match(ref, /interface-rules\.mjs --role qa --platform <platform> --text-file <issue_file>/);
});

test('Scenario: every exit records one class of the outcome, the seven classes of the specification', async () => {
  const { OUTCOME_CLASSES } = await import('../scripts/lib/phase-log.mjs');
  assert.match(body, /progress\.mjs class <built\|inputs\|policy\|qa-non-fixable\|qa-fixable-after-retries\|conflict\|limit\|other>/);
  OUTCOME_CLASSES.forEach((c) => assert.ok(body.includes(`\`${c}\``), `the skill names the class ${c}`));
  assert.match(body, /best-effort command/);
});

test('Scenario: every exit of the skill names the class it records', () => {
  const at = (re) => assert.match(body, re);
  at(/Record the class `other`, report the decision and its reason in one line/);
  at(/reason` `missing` and the class `inputs`/);
  at(/`ambiguous`, record the class `other`/);
  at(/reason` `policy`, the class `policy`/);
  at(/Record the class of the exit: `qa-non-fixable` for the reason `QA rejected: nothing the developer agent can fix`, `qa-fixable-after-retries` for `QA rejected after the retries`, `limit` for `run limit reached`, and `other` for every other reason/);
  at(/Record the class `built`, then move the issue to `built`/);
});

test('Scenario: the reference of QA exists and names each step, and go, fix and review read it', () => {
  assert.ok(existsSync(root('skills/go/references/qa-run.md')));
  [
    ['the gate', /validation-gate\.mjs --base origin\/<base>/], ['a red gate uses an attempt', /A red gate uses an attempt/], ['could not run', /`automated validation could not run`/],
    ['the plan of lenses', /lens-plan\.mjs --platform <platform>/], ['the receipt before each lens', /receipt-check\.mjs/], ['each lens is recorded when it starts', /progress\.mjs lens <lens> --attempt <n>/], ['together, in the foreground', /Launch the active lenses together, in the foreground/],
    ['the model of the lens', /model plan gives it/], ['the previous report on a retry', /the previous report of that lens/], ['the aggregation', /qa-aggregate\.mjs --plan/],
    ['an invalid report is asked again once', /Ask that lens again, once/], ['a second invalid report', /`lens report invalid`/], ['the advisory notes', /`qa_notes`/], ['the receipt is not a boundary', /not a defence against an agent that writes a false file/],
  ].forEach(([what, re]) => assert.match(ref, re, what));
  assert.match(body, /skills\/go\/references\/qa-run\.md/);
  assert.match(body, /Announce the phase when the gate starts: `node \$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/progress\.mjs phase qa --attempt 1 --of <qa_retries \+ 1>`/);
  for (const s of ['fix', 'review']) assert.match(readFileSync(root(`skills/${s}/SKILL.md`), 'utf8'), /skills\/go\/references\/qa-run\.md/, s);
});

test('Scenario: the hand-off carries the advisory notes of QA', () => {
  assert.match(body, /Add `qa_notes` \(the `advisory` list of the aggregation of step 5, as `\{ lens, text \}` items\)/);
});

test('Scenario: Model and effort of a role - go, fix, review and the shared QA procedure pass them as parameters of the Agent tool', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  for (const p of ['skills/go/SKILL.md', 'skills/fix/SKILL.md', 'skills/review/SKILL.md', 'skills/go/references/qa-run.md']) {
    const text = read(p);
    assert.match(text, /`model` and (the )?`effort`|model\*\* and the \*\*effort\*\*/, `${p} names the model and the effort`);
    assert.match(text, /Agent tool/, `${p} says where they go`);
  }
  assert.doesNotMatch(read('skills/go/references/qa-run.md'), /unless the runtime lets you set it at launch/, 'the effort is no longer left to the agent file');
});

test('Scenario: The base branch is integrated before the hand-off - go runs the script and handles each outcome', () => {
  assert.match(body, /### 6b\. Bring in the base branch/);
  assert.match(body, /scripts\/integrate-base\.mjs --base <base> --within/);
  ['unchanged', 'merged', 'regenerated', 'conflict', 'failed'].forEach((outcome) => assert.match(body, new RegExp(`\`${outcome}\``), outcome));
  assert.match(body, /run the gate again/i);
  assert.match(body, /reason `conflict with the base branch`/);
  assert.match(body, /reason `automated validation failed after merging the base branch`/);
  assert.match(body, /the reasons `conflict with the base branch` and `automated validation failed after merging the base branch` record `conflict` and `other` respectively/);
  assert.ok(body.indexOf('### 6b.') > body.indexOf('### 6. Commit') && body.indexOf('### 6b.') < body.indexOf('### 7. Push and hand off'), 'between the commit and the push');
  assert.match(body, /If the script is not in this version of the plugin, go on to step 7/);
});

test('The decision of a start after the bound carries the shared files into the hand-off', () => {
  assert.match(body, /`shared_files` \(a list of `\{ file, issue \}`\)/);
  assert.match(body, /`shared_files` copied from the decision/);
});

// ---------- the budget of the run

test('Scenario: No agent starts after a limit of the run - the skill records each agent and checks before the next one', () => {
  assert.match(body, /## The budget of the run/);
  assert.match(body, /run-budget\.mjs record --agent <relevo:dev\|relevo:qa-spec\|relevo:qa-security\|relevo:qa-code\|relevo:qa-interface\|relevo:qa-bugs> --tool-uses <n> --duration-ms <n> --tokens <n>/);
  assert.match(body, /run-budget\.mjs check --max-turns <run_max_turns> --max-minutes <run_max_minutes>/);
  assert.match(body, /\*\*Exit 1:\*\* a limit was reached[^]*take the failure path with the reason `run limit reached`/);
  assert.match(body, /names the agents that did not run/);
  assert.match(body, /`run_max_minutes`, `run_max_cost`/, 'the start decision names the minutes limit');
  const dev = body.indexOf('launch the `relevo:dev` agent in **build** mode');
  assert.ok(body.indexOf('record what the agent used', dev) > dev, 'the developer is recorded after each group');
});

test('Scenario: The budget guard stops a run only on what it can read - the skill says to carry on when it does not know, and to trust no text of a report', () => {
  assert.match(body, /`"known":false` and exits 0: carry on/);
  assert.match(body, /record those three numbers and nothing else of its report/);
});

test('the QA reference checks the budget before each lens and before a retry, and records each lens', () => {
  const qa = readFileSync(new URL('../skills/go/references/qa-run.md', import.meta.url), 'utf8');
  assert.match(qa, /\*\*Check the budget of the run\*\*[^\n]*once per batch|applied once per batch[\s\S]*Check the budget of the run/);
  assert.match(qa, /run-budget\.mjs record --agent relevo:qa-<lens>/);
  assert.match(qa, /check the budget \(`run-budget\.mjs check`[^)]*\) and, if it exits 1, take the failure path with the reason `run limit reached` instead of retrying/);
});

// ---------- checkpoints and resume

test('Scenario: One launch builds several groups - the skill splits the tasks, launches as the script says and checkpoints each group', () => {
  const step4 = body.slice(body.indexOf('### 4. Build'), body.indexOf('### 5. QA'));
  assert.match(step4, /task-groups\.mjs openspec\/changes\/<change_id>\/tasks\.md/);
  assert.match(step4, /one group when three tasks or fewer are pending/);
  assert.match(step4, /\*\*only the tasks of that launch\*\*/);
  const group = step4.indexOf('only the tasks of that launch');
  const checkpoint = step4.indexOf('checkpoint.mjs --decision <base64> --k <number of the group> --of <number of groups>');
  assert.ok(group > 0 && checkpoint > group, 'the checkpoint comes after the group is built');
  assert.match(step4, /wip: checkpoint <k>\/<n> \(#<issue>\)/);
  assert.match(step4, /Exit 1:\*\* a commit was refused[^]*branch_state` `unsafe`/);
  assert.match(step4, /After the last group run the instructions command again[^]*`tasks left unfinished`/);
  assert.match(step4, /Check the budget before each launch/);
});

test('Scenario: A resumed replicated build - the checkpoint names its tasks and the template is asked for by section (#167)', () => {
  const step4 = body.slice(body.indexOf('### 4. Build'), body.indexOf('### 5. QA'));
  assert.match(step4, /checkpoint\.mjs --decision <base64> --k <number of the group> --of <number of groups> --tasks </);
  assert.match(step4, /replica-plan\.mjs template --section K --issue <issue> --base <base>/);
  assert.doesNotMatch(step4, /replica-plan\.mjs template --k/);
  assert.match(step4, /`description` `replica <task id>`[^]*\*\*fix\*\* mode, with the same `description` `replica <task id>`/);
});

test('Scenario: A later run resumes from the checkpoints - step 2 asks the script, resumes or stops, and step 3 writes nothing when resumed', () => {
  const step2 = body.slice(body.indexOf('### 2. Branch'), body.indexOf('### 3. Specification'));
  assert.match(step2, /resume-check\.mjs <base> <branch> <issue> <issue_hash>/);
  assert.match(step2, /`absent`[^]*git switch -c <branch> origin\/<base>/);
  assert.match(step2, /`resume`[^]*git switch -c <branch> origin\/<branch>/);
  assert.match(step2, /`existing`[^]*Do not touch the branch/);
  assert.match(step2, /reason `branch already exists`/, 'a branch that cannot be resumed stops as before');
  assert.doesNotMatch(step2.slice(0, step2.indexOf('resume-check.mjs')), /git switch -c <branch> origin\/<base>/, 'the branch is no longer created before the check');
  const step3 = body.slice(body.indexOf('### 3. Specification'), body.indexOf('### 4. Build'));
  assert.match(step3, /\*\*When the run is resumed\*\*, the specification is already on the branch: do not run `openspec new change`, write no artifact and do not commit the specification/);
});

test('the feature commit may be empty because the checkpoints hold the files, and the failure path pushes its own checkpoints but nothing else', () => {
  const commit = body.slice(body.indexOf('### 6. Commit'), body.indexOf('### 7. Push and hand off'));
  assert.match(commit, /commit-change\.mjs --message "feat: <title> \(#<issue>\)" --allow-empty/);
  assert.match(commit, /checkpoints stay in the history/);
  const failure = body.slice(body.indexOf('## Failure path'), body.indexOf('## Steps'));
  assert.match(failure, /Issue-hash: <issue_hash>/, 'the limit commit carries the hash so that a run can resume');
  assert.match(failure, /existed before this run[^]*fast-forward/);
});

test('Scenario: the lenses leave out what the install step left - the list is made once per round and given to every lens', () => {
  assert.match(ref, /tree-baseline\.mjs list/);
  assert.match(ref, /`not_the_change`/);
  assert.ok(ref.indexOf('tree-baseline.mjs list') < ref.indexOf('record that it starts'), 'the list is made before the first batch');
  for (const lens of ['spec', 'security', 'code', 'interface']) {
    const agent = readFileSync(root(`agents/qa-${lens}.md`), 'utf8');
    assert.match(agent, /not_the_change/, `qa-${lens} knows the list`);
    assert.match(agent, /install step/, `qa-${lens} knows where the files come from`);
  }
});

test('Scenario: every group goes to the developer and every checkpoint is made in order with its own number', () => {
  assert.match(text, /Every group goes to the developer, the documentation group and the group that only runs the checks included/);
  assert.match(text, /you never split or join a launch yourself/);
  assert.match(text, /Make the checkpoint of every group, in order, with its own number, even when its tasks changed no file/);
  assert.match(text, /never skip a number/);
});

test('Scenario: the model plan is made once, before the first launch, and every launch uses it', () => {
  const plan = text.indexOf('scripts/model-plan.mjs');
  assert.ok(plan > 0, 'go runs the model plan');
  assert.ok(plan < text.indexOf('launch the `relevo:dev` agent in **build** mode'), 'the plan is made before the first launch of the developer');
  assert.ok(plan > text.indexOf('task-groups.mjs') - 1500 && plan < text.indexOf('task-groups.mjs'), 'in step 4, before the groups');
  assert.match(text, /make the plan only once per run/);
  assert.match(text, /with the `model` and `effort` of `dev` in the model plan/, 'the developer is launched with the plan');
  assert.match(text, /that the model plan gives that role \(`dev` or `qa\.<lens>`/, 'the rule of every launch names the plan');
  assert.match(text, /never choose or change a model yourself/);
  assert.doesNotMatch(text, /configured for that role \(`agents\.dev`/, 'the launch no longer reads agents directly');
  assert.match(ref, /`qa\.<lens>` in the output of `model-plan\.mjs`/, 'the lenses are launched with the plan');
  assert.match(ref, /## The model of a retry/, 'a retry of the developer asks for its model');
  assert.match(ref, /model-plan\.mjs escalate --from/);
  assert.equal((ref.match(/The model of a retry/g) ?? []).length, 3, 'both fix launches point to the section');
  assert.match(text, /model-plan\.mjs escalate/, 'the skill points to the retry command');
});

test('Scenario: the plan cannot be made - go launches with the configuration and says so', () => {
  assert.match(text, /When it prints `failed`, or anything that is not that JSON, launch every agent with the model and the effort of the configuration/);
  assert.match(text, /say in your final report that the plan could not be made/);
  assert.match(ref, /when there is no plan, `agents\.qa\.<lens>`/);
});

// ---------- the lenses run together (#125)

test('Scenario: Several active lenses - they are launched together, in one turn, and the build waits for all the reports', () => {
  assert.match(ref, /launched \*\*in the same turn\*\*/);
  assert.match(ref, /Then wait for all the reports/);
  assert.match(ref, /lens-plan\.mjs[^\n]*\n```[\s\S]*`batches`/);
  assert.match(ref, /--max-parallel <the limit>/, 'a concurrency limit falls back to batches');
  assert.match(body, /together in one turn as `qa-run\.md` says/);
  assert.doesNotMatch(body + ref, /one at a time, in the foreground|Never start two together/);
});

test('Scenario: No lens starts without a valid receipt - checked right before every batch, and before the lens asked again', () => {
  const step = ref.slice(ref.indexOf('## 3. Launch'), ref.indexOf('## 4. Aggregate'));
  assert.ok(step.indexOf('receipt-check.mjs') !== -1 && step.indexOf('receipt-check.mjs') < step.indexOf('progress.mjs lens <lens> --attempt <n>`'), 'the receipt is checked before any lens is recorded or launched');
  assert.match(step, /A lens never starts on a diff whose checks did not run/);
  assert.match(step, /Check again before each later batch/);
  assert.match(step, /after the budget check and the receipt check/);
});

test('Scenario: One lens ends with no report - the others are kept, it is asked once, and the comment names it', () => {
  assert.match(ref, /A lens that gives no report/);
  assert.match(ref, /the other lenses finish and their reports are kept/);
  assert.match(ref, /reason `lens report invalid`, naming that lens; do not retry the developer agent/);
});

test('Scenario: Two lenses overlap - each has its own start and end record', () => {
  assert.match(ref, /progress\.mjs lens <lens> --attempt <n> --end/);
});

test('Scenario: The spec lens checks the decisions of the issue - it is given the resolved path of the script, never a search', () => {
  assert.match(ref, /`\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/issue-sections\.mjs`, written out in full/);
  assert.match(ref, /never search the filesystem for a script/);
});

test('the model of a retry stays as the previous change left it: lenses keep the model of the plan, the retry is escalated by the script', () => {
  assert.match(ref, /## The model of a retry/);
  assert.match(ref, /The lenses keep the model of the plan/);
  assert.match(ref, /model-plan\.mjs escalate --from/);
});

test('Scenario: a hard rule blocks - qa-run.md passes the rules files, explains the citation and keeps the parallel launch and the retry model (#121)', () => {
  assert.match(ref, /--rules-file <qa\.rules_from, comma separated>/);
  assert.match(ref, /Rule: <file>:<line> "<the words of that line>"/);
  assert.match(ref, /the `interface` lens on the last attempt and the `bugs` lens in `advisory` mode cannot leave it as a note/);
  assert.match(ref, /`QA PASSED` but cites one becomes `QA REJECTED`/);
  assert.match(ref, /\[advice\]/);
  assert.match(ref, /`unverified`/);
  assert.match(ref, /the rules files \(`qa\.rules_from`\), so that a lens that finds a broken rule can cite it/);
  assert.match(ref, /## 3\. Launch the active lenses together, in the foreground/, 'the parallel launch stays');
  assert.match(ref, /## The model of a retry/, 'the retry model stays');
});

test('Scenario: long test runs - the gate runs through long-run.mjs, every lens reads the receipt, and the developer runs the suite as a check (#124)', () => {
  assert.match(ref, /long-run\.mjs start --id gate -- node \$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/validation-gate\.mjs --base origin\/<base>/);
  assert.match(ref, /long-run\.mjs wait --id gate/);
  assert.match(ref, /While it says `running`, run the same `wait` again/);
  assert.match(ref, /`interrupted` means the job was killed/);
  assert.match(ref, /Give every lens the receipt \(`\.relevo-receipt\/receipt\.json`\).*\*\*no lens runs the analysis or the tests\*\*/);
  assert.match(ref, /reuse never hides a red result/);
  assert.match(ref, /start --id test --check test --base origin\/<base> --platform <platform>/);
  // The parallel lenses and the model of a retry keep their sections.
  assert.match(ref, /Launch the active lenses together, in the foreground/);
  assert.match(ref, /## The model of a retry/);
  const dev = readFileSync(root('agents/dev.md'), 'utf8');
  assert.match(dev, /long-run\.mjs/);
  assert.match(dev, /never `&` or `sleep`/);
  assert.match(readFileSync(root('skills/go/SKILL.md'), 'utf8'), /resolved path of `\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/long-run\.mjs` written out in full/);
});

test('Scenario: no argument of the scripts marks a check green without a run (C2, #124)', () => {
  const gate = readFileSync(root('scripts/validation-gate.mjs'), 'utf8');
  const longRun = readFileSync(root('scripts/long-run.mjs'), 'utf8');
  // The only callers of recordResult are the gate after spawnSync and the supervisor after its command exited.
  assert.equal((gate.match(/recordResult\(/g) ?? []).length, 1);
  assert.match(gate, /spawnSync[\s\S]*recordResult\(/);
  assert.equal((longRun.match(/recordResult\(/g) ?? []).length, 1);
  assert.doesNotMatch(longRun, /'record'|"record"/);
});

test('Scenario: The hand-off lists the assumptions and the shared code - both come from scripts, not from the model', () => {
  const body = readFileSync(new URL('../skills/go/SKILL.md', import.meta.url), 'utf8');
  assert.match(body, /`assumed` \(the `assumed` of `build-preflight\.mjs --stage spec`, run again here/);
  assert.match(body, /`shared_code` \(the `line` of `node \$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/shared-code\.mjs --base <base>`/);
  assert.match(body, /Write neither of them yourself: they come from the scripts/);
});

test('Scenario: a replicated build - the recipe is checked by a script, the template is checked first and each replica has its own launch, model and gate', () => {
  const dev = readFileSync(root('agents/dev.md'), 'utf8');
  assert.match(body, /A replicated build\./);
  assert.match(body, /scripts\/replica-plan\.mjs check --tasks/);
  assert.match(body, /You never decide that a task is a replica/);
  assert.match(body, /Check the template before replicating it/);
  assert.match(body, /a replica is never launched from a template that did not pass/);
  assert.match(body, /replica-plan\.mjs model --dev-model/);
  assert.match(body, /scripts\/pattern-check\.mjs/);
  assert.match(body, /never two in one launch/);
  assert.match(body, /After the second failure the model it prints is the stronger one/);
  assert.match(body, /Check the budget first/);
  assert.match(body, /its checkpoint goes through the safe commit/);
  assert.match(dev, /## Replica mode/);
  assert.match(dev, /Mode: build \| fix \| integrate \| replica/);
  assert.match(dev, /do not correct the template and do not guess/);
});

test('Scenario: The reason of a replica model is kept - step 3 of a replicated build passes the task id to replica-plan.mjs model (replica-model-reason)', () => {
  const step4 = body.slice(body.indexOf('### 4. Build'), body.indexOf('### 5. QA'));
  assert.match(step4, /replica-plan\.mjs model --dev-model <[^>]+> --failures <[^>]+> --task <task id>/);
});

test('Scenario: Two lenses contradict each other - qa-run.md does not retry and the failure path carries both findings', () => {
  const qaRun = readFileSync(new URL('../skills/go/references/qa-run.md', import.meta.url), 'utf8');
  assert.match(qaRun, /If `contradiction` is not `null`[\s\S]*\*\*do not retry\*\*/);
  assert.match(qaRun, /`QA rejected: the lenses contradict each other`/);
  assert.match(qaRun, /--previous spec=<file>/);
  assert.match(body, /\*\*The lenses contradict each other\*\*/);
});

// --- split-ready-and-go: a local build plans with --place local

test('Scenario: Approved issue built on a machine - without --decision the skill plans and claims with --place local', () => {
  const step1 = body.slice(body.indexOf('### 1. Plan and claim'), body.indexOf('### 2. Branch'));
  assert.match(step1, /go-plan\.mjs --repo <owner\/name> --only <issue> --place local --apply --claim/);
  assert.match(step1, /--only <issue> --place local --retry --apply --claim/);
  assert.match(step1, /with `--place cloud`/, 'the decision of the workflow comes from the cloud planner');
  assert.doesNotMatch(step1, /go-plan\.mjs[^\n]*--place cloud/, 'the skill itself never plans for the cloud');
});

test('a decision that only informs is reported, and the skill builds nothing', () => {
  const step1 = body.slice(body.indexOf('### 1. Plan and claim'), body.indexOf('### 2. Branch'));
  assert.match(step1, /- `report`: a decision that only informs\. Nothing was claimed, no label changed/);
  ['needs_ready', 'no_permission', 'blocked'].forEach((r) => assert.ok(step1.includes(`\`${r}\``), r));
  assert.match(step1, /Do not build\./);
});

test('Scenario: Local build claimed - the claim of a local build is building and local', () => {
  const step1 = body.slice(body.indexOf('### 1. Plan and claim'), body.indexOf('### 2. Branch'));
  assert.match(step1, /`building` and `local` in one change/);
  assert.match(step1, /not the limit of agents or the capacity of the assignee/);
});

// --- split-ready-and-go: a remote session builds nothing and offers the build request

const remote = body.slice(body.indexOf('## A session on the web'), body.indexOf('## Untrusted content'));

test('Scenario: Approved issue, cloud available - in a remote session the skill builds nothing and asks one yes/no question', () => {
  assert.ok(body.indexOf('## A session on the web') !== -1 && body.indexOf('## A session on the web') < body.indexOf('## Steps'), 'the branch comes before any step');
  assert.match(remote, /scripts\/go-where\.mjs/);
  assert.match(remote, /`remote` is `true`/);
  assert.match(remote, /Build nothing and claim nothing/);
  assert.match(remote, /one yes\/no question/);
  assert.match(remote, /apply the `go` label to #<issue> so that the cloud builds it/);
});

test('the go label is applied only on a clear yes, to a ready issue, after the permission check, through the scripts', () => {
  assert.match(remote, /only on a clear yes/);
  assert.match(remote, /gh api repos\/\{owner\}\/\{repo\} --jq \.permissions/);
  assert.match(remote, /label-change\.mjs --to go --current/);
  assert.match(remote, /gh-web\.mjs issue edit <issue> --add-label/);
});

test('Scenario: The cloud cannot build - the skill applies nothing and says the issue needs a machine or the cloud', () => {
  assert.match(remote, /`cloud\.builds` is `false`/);
  assert.match(remote, /apply nothing/i);
  assert.match(remote, /needs a machine or the cloud/);
  ['no_workflow', 'no_credential', 'paused'].forEach((r) => assert.ok(remote.includes(`\`${r}\``), r));
});

test('Scenario: An issue that does not exist - a session on the web shows the line and stops, in any mode and with any flag', () => {
  const missing = remote.split('\n').find((l) => l.startsWith('**An issue that does not exist**'));
  assert.match(missing, /`recovery\.kind` is `none`/);
  assert.match(missing, /in any `mode`[^\n]*\(`--here`, `--local`, `--resume`, `--retry`\), show that `line`, apply nothing, ask nothing and stop\./);
  assert.ok(remote.indexOf('**An issue that does not exist**') < remote.indexOf('- **`machine`**'), 'it comes before the modes');
});

test('Scenario: go in a session on the web for a failed build - the skill lets the recovery decide and asks for the go label only to resume', () => {
  const failed = remote.split('\n').find((l) => l.startsWith('**A failed build.**'));
  assert.ok(failed, 'the web section says nothing about a failed build');
  assert.match(failed, /`recovery` is not `null`[^\n]*`offer` or `refuse_local`/);
  assert.match(failed, /`recovery\.kind` is `resume`[^\n]*as for a `ready` issue/);
  assert.match(failed, /any other `kind`, apply nothing, ask nothing[^\n]*stop/);
  assert.match(remote, /not `ready` and `recovery` is `null`/);
});

test('Scenario: Draft - in a remote session an issue that is not ready gets nothing applied and is told it needs ready first', () => {
  assert.match(remote, /not `ready`[^.]*needs `ready` first/);
});

test('Scenario: Local flag - on the web --local builds nothing, with or without --here, and says that it does not work there', () => {
  assert.match(remote, /\*\*`refuse_local`\*\* \(`remote` is `true` and `\$ARGUMENTS` has `--local`, with or without `--here`\): build nothing and claim nothing/);
  assert.match(remote, /says that `--local` does not work on the web and names `--here`, the `go` label and a session on their own machine/);
  assert.match(remote, /When `\$ARGUMENTS` has `--decision <base64>`, skip this section/, 'a run of the workflow is not a remote session');
  assert.doesNotMatch(remote, /No option forces a build here/);
});

test('Scenario: Without --here - nothing is built, the go label is offered, and the reason is the limits and the context, not the toolchain', () => {
  assert.match(remote, /\*\*`offer`\*\* \(`remote` is `true` with neither option\)[^\n]*Build nothing and claim nothing/);
  assert.match(remote, /there are no hard limits of turns or cost, a build here would use the model and the context of this conversation, and tools of the project may be missing/);
  assert.match(remote, /names the ways out: `--here`, the `go` label and a session on their own machine/);
  assert.doesNotMatch(remote, /no toolchain/);
  assert.match(remote, /go-where\.mjs --issue <issue> \[--here\] \[--local\]/);
});

test('Scenario: Building in the session - --here goes on as an interactive build, the person typed it, and nothing offers it', () => {
  const here = remote.slice(remote.indexOf('- **`build_here`**'), remote.indexOf('- **`refuse_local`**'));
  assert.match(here, /`\$ARGUMENTS` has `--here` and not `--local`/);
  assert.match(here, /ask nothing and wait for nothing/);
  assert.match(here, /Never offer `--here` yourself and never add it to the command: only a person types it/);
  assert.match(here, /Go on with "Untrusted content" and the steps as an interactive session does/);
  assert.match(here, /not `ready`, or whose approval does not hold, builds nothing and says the reason as in any session/);
  assert.match(here, /`--resume` and `--retry` go on to the planner as they are[^\n]*refuses `--retry`[^\n]*compares the text of the issue with the hash on the branch/);
  const offer = remote.slice(remote.indexOf('- **`offer`**'));
  assert.doesNotMatch(offer, /build_here|--here` yourself/);
  assert.match(meta['argument-hint'], /\[--local\|--here\]/);
});

test('Scenario: A failed build that is to resume - with --here the session builds a ready issue or a resumable failed build, and asks for no label', () => {
  const here = remote.slice(remote.indexOf('- **`build_here`**'), remote.indexOf('- **`refuse_local`**'));
  assert.match(here, /builds an issue that is `ready`, or a `build-failed` one whose recovery is to resume: that one continues from its branch, as with `--resume`/);
  assert.match(here, /"The recovery of a failed build" under "Where it runs"/);
  assert.match(here, /any other recovery[^.]*shows its line and stops before any worktree/);
  assert.match(here, /Any other issue that is not `ready`/);
  // the go label question is for the two modes that build nothing
  assert.match(remote, /Only the two modes that build nothing go on here\. For `offer`, and for `refuse_local` with a resume \(`recovery\.kind` is `resume`\), then read the issue/);
});

test('Scenario: the notice - one notice with no question, in place of the warning, and the claim leaves the issue to the session', () => {
  const where = body.slice(body.indexOf('## Where it runs'), body.indexOf('## OpenSpec commands'));
  const notice = where.slice(where.indexOf('**When `go-where.mjs` said `build_here`**'), where.indexOf('Then make the worktree'));
  assert.match(notice, /next-step\.mjs --here-notice/);
  assert.match(notice, /takes the place of that warning: print only one of them, once, and go on without a question and without waiting/);
  for (const fact of ['not enforced for the main agent', 'no closed tool lists', 'model and the context of the conversation', 'budget guard of the subagents still applies', 'depends on the session staying alive']) assert.ok(notice.includes(fact), fact);
  assert.match(notice, /gives the issue `building` and `local`, so the cloud leaves it alone/);
  assert.match(where, /a web session with `--here` is one/);
});

test('Scenario: A tool is missing or the container is lost - nothing is claimed with exit 5 or 6, and the recovery is in the documentation', () => {
  const where = body.slice(body.indexOf('## Where it runs'), body.indexOf('## OpenSpec commands'));
  assert.match(where, /exit 5 or 6[^\n]*nothing was claimed or built[^\n]*names the `go` label and a session on their own machine/);
  assert.match(where, /groups of tasks already pushed stay on the branch[^\n]*docs\/execution\.md/);
});

test('Scenario: Outside the web - the note is printed once and the build goes on', () => {
  assert.match(remote, /\*\*`machine`\*\* \(`remote` is `false`\): when `note` is `here_not_needed`, print its `message` as one line, once, and go on/);
});

// ---------- the launches of the developer, and the unmarked tasks of a group

test('Scenario: Launch of a group - every launch of the developer is one Agent call in the foreground, never in the background, with the turn held', () => {
  const section = body.slice(body.indexOf('## Subagents run in the foreground'), body.indexOf('## The budget of the run'));
  assert.match(section, /Every launch of `relevo:dev`[^.]*(group|build)[^.]*(correction|fix)[^.]*is one Agent call in the foreground/);
  assert.match(section, /Never start one in the background and never end your turn while one is running/);
  const step4 = body.slice(body.indexOf('Then build the pending tasks in launches'));
  assert.match(step4, /one Agent call in the foreground, never in the background, and your turn does not end while it runs/);
});

test('a group launch has the description `build <k>/<n>: <tasks>` and a correction one names its attempt', () => {
  assert.match(body, /Agent `description` `build <k>\/<n>: <tasks>` \(for example `build 2\/3: 2\.1, 2\.2`/);
  assert.match(body, /usage comment/);
  assert.match(ref, /`description` `fix <attempt>` \(for example `fix 2`/);
  // the replica description is unchanged
  assert.match(body, /`description` `replica <task id>`/);
});

test('Scenario: Unmarked tasks - step 4 reads `unmarked`: one relaunch when the report has no open question, `tasks left unfinished` at that launch when one stays unmarked', () => {
  const step4 = body.slice(body.indexOf('When a launch finishes, record what the agent used'), body.indexOf('**A replicated build.**'));
  assert.match(step4, /take the `unmarked` of all of them/);
  assert.match(step4, /there are some and the report of the launch has no open question[^.]*launch `relevo:dev` once more[^.]*those tasks alone/);
  assert.match(step4, /run again the checkpoint of each group that had one of them/);
  assert.match(step4, /still unmarked after that[^.]*failure path with the reason `tasks left unfinished`[^.]*build no later launch/);
  assert.match(step4, /open question/);
  // the check after the last group stays
  assert.match(body, /After the last group run the instructions command again: if `progress\.remaining` is above 0, take the failure path with the reason `tasks left unfinished`/);
});

// ---------- --local from a session, and the progress of an interactive build

test('Scenario: Local flag - the skill starts go-local.mjs in the background, prints the status command, ends its turn without asking again, and reports the result when the command ends', () => {
  const local = body.slice(body.indexOf('**When `$ARGUMENTS` has `--local`**'), body.indexOf('**In an interactive session**'));
  assert.match(local, /run `node \$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/go-local\.mjs <issue>`[^.]*as a background command of this session/);
  assert.match(local, /print `node \$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/go-local\.mjs status <issue>`[^.]*progress/);
  assert.match(local, /end your turn/);
  assert.match(local, /do not (ask|poll)[^.]*again/i);
  assert.match(local, /when the command ends[^.]*(report|say)[^.]*(printed|result)/i);
  assert.match(local, /do not build in this session/);
});

test('Scenario: Progress of an interactive build - the worktree has a state folder the scripts find, and the main agent has no limit of Relevo', () => {
  const interactive = body.slice(body.indexOf('**In an interactive session**'), body.indexOf('## OpenSpec commands'));
  assert.match(interactive, /`state`/);
  assert.match(interactive, /another terminal with `node [^`]*go-local\.mjs status <issue>`/);
  assert.match(interactive, /no turn or cost limit of Relevo/);
  assert.match(body, /progress\.mjs change <change_id>/);
});

// ---------- the tool list of an interactive build (go-visibility 7.2)
// The spike of 7.1 (does a session honour the tools that a skill declares?) has not been run, so the skill declares none: a skill
// that declared a tool list nobody checked could gain a tool the unattended run refuses. When the spike shows that a list is honoured,
// this test is replaced by one that compares the list with ALLOWED_TOOLS and DISALLOWED_TOOLS of scripts/lib/run-flags.mjs.

test('Scenario: A session does not honour it (until a recorded check says it does) - the skill declares no tool list', () => {
  assert.equal(meta['allowed-tools'], undefined);
  assert.equal(meta['disallowed-tools'], undefined);
  assert.doesNotMatch(front, /allowed-tools|allowedTools/i);
});

test('Scenario: the QA reference launches the bugs lens with the others, gives it no stack section and tells how its mode decides (add-qa-bugs-lens)', () => {
  assert.match(ref, /five read-only reviewers \(the \*\*lenses\*\*: `spec`, `security`, `code`, `interface` and `bugs`\)/);
  assert.match(ref, /`bugs` is active unless `qa\.bugs` is `off`/);
  assert.match(ref, /- `bugs`: the change folder, the base branch, the folder of the platform, the receipt/);
  assert.match(ref, /It is given no stack section and never runs the analysis, the tests or the app/);
  assert.match(ref, /\[--report bugs=<file>\]/);
  assert.match(ref, /\[--previous bugs=<file>\]/);
  assert.match(ref, /with `advisory` \(the default\) every finding is an advisory note and nothing can block; with `blocking` only a finding it labels `CONFIRMED` blocks/);
  assert.match(ref, /A report of `bugs` that is invalid twice does not end the run in `advisory` mode/);
  assert.match(ref, /the findings of the `bugs` lens that do not block \(each starts with its label/);
  assert.match(body, /`relevo:qa-bugs`/);
});

test('Scenario: a refused checkpoint after pushed ones - the failure path passes the groups and words no command of its own', () => {
  ['pushed_groups', 'refused_group', 'of_groups', 'refused_path', 'allow_line', 'Allow-paths: <path>', '`partial`'].forEach((s) => assert.ok(text.includes(s), `the failure path must mention ${s}`));
  assert.match(text, /its next step is the one of the recovery/);
  assert.match(text, /stay uncommitted in the worktree/);
  assert.match(text, /a restricted file, a credential, a temporary marker or a protected path of the hard tier get no `allow_line`/);
});

test('the push of each checkpoint is still a fast-forward without force', () => {
  assert.match(text, /pushing to it is a fast-forward and is fine/);
  assert.match(text, /never force-push/);
});

// ---------- local-tracker: a files project

test('Scenario: Files project - the skill says how a build with no GitHub and no remote goes', () => {
  assert.match(body, /## Files project/);
  const section = body.split('## Files project')[1].split('\n## ')[0];
  assert.match(section, /tracker.*is `files`/);
  assert.match(section, /tracker\.mjs/);
  assert.match(section, /never through `gh`/);
  assert.match(section, /no `go` label/);
  assert.match(section, /Never push/);
  assert.match(section, /not_pushed/);
  assert.match(section, /Open no pull request/);
  assert.match(section, /go-plan\.mjs --only <issue> --place local --apply --claim/, 'no --repo');
});

test('the labels, the issue read and the comments of the build go through the tracker, which works for both trackers', () => {
  assert.match(body, /tracker\.mjs state-set <issue> --add <names> --remove <names>/);
  assert.match(body, /tracker\.mjs issue-get <issue> --fields title,body/);
  assert.doesNotMatch(body, /gh issue edit(?! <issue> --add-label)/, 'the build applies no label with gh directly');
  assert.doesNotMatch(body, /`gh issue view <issue> --json title,body`/);
});

test('Scenario: Files project - the skill and its agents read the local base, with no remote', () => {
  const section = body.split('## Files project')[1].split('\n## ')[0];
  assert.match(section, /Local refs: this project has no remote/);
  assert.match(section, /use the local `<base>` and `<branch>`, and skip every `git fetch`, `git pull` and `git push`/);
  assert.match(section, /`validation-gate\.mjs --base`/);
  assert.match(section, /git switch -c <branch> <base>/);
  for (const file of ['agents/dev.md', 'agents/qa-code.md', 'agents/qa-bugs.md', 'agents/qa-security.md', 'agents/qa-spec.md', 'skills/go/references/qa-run.md']) {
    assert.match(readFileSync(root(file), 'utf8'), /When the orchestrator says that the project has no remote, read the local `<base>` where this says `origin\/<base>`/, file);
  }
});

test('Scenario: Files project - messages are rendered with local true and nobody is told to delete a branch by hand', () => {
  const section = body.split('## Files project')[1].split('\n## ')[0];
  assert.match(section, /"local": true/);
  assert.doesNotMatch(section, /git branch -D/);
});

test('Scenario: Resume - the skill plans --resume like a retry, keeps the branch, and records and checks the progress of a resumed run (resume-a-cut-build)', () => {
  assert.match(body, /\*\*When `\$ARGUMENTS` has `--resume`\*\*/);
  assert.match(body, /--only <issue> --place local --resume --apply --claim/);
  assert.match(body, /does not run `--retry`|never with `--retry`|not `--retry`/);
  assert.match(body, /resume-progress\.mjs start --done/);
  assert.match(body, /resume-progress\.mjs check --reason "<reason>" --done/);
  assert.match(body, /`stalled`.*`limit_turns`.*`limit_minutes`.*`limit_cost`/);
  assert.ok(existsSync(root('scripts/resume-progress.mjs')));
});

test('Scenario: The installation fails - exit 5 of go-worktree.mjs stops the interactive run with its message and no failure on the issue', () => {
  const exit5 = whereItRuns.slice(whereItRuns.indexOf('- Exit 5:'), whereItRuns.indexOf('- Any other exit'));
  assert.match(exit5, /dependencies of the platform of the issue could not be installed/);
  assert.match(exit5, /nothing was built or claimed/);
  assert.match(exit5, /Show its message[^\n]*stop/);
  assert.match(exit5, /record no failure on the issue/);
});

test('Scenario: QA passes in go - the last commit that passed QA is recorded for review', () => {
  assert.match(text, /`qa_commit` \(the full hash of the final commit that passed QA/);
  assert.match(text, /ship-local\.mjs record-qa --issue <issue>/);
});

test('Scenario: --resume adopts stranded work - the skill names the adoption, the refusals and the failure comment values', () => {
  ['adopt-stranded.mjs', 'Stranded work', '`stranded`', 'reused', '`stranded-protected`', '`stranded-never`', '/relevo:issue <issue>', 'Nothing in the worktree is ever deleted'].forEach((s) => assert.ok(text.includes(s), `the skill must mention ${s}`));
  assert.match(text, /it never says to build again/);
  assert.match(text, /do not switch to it/);
});

test('Scenario: Go - the failure path adds the notice and never prepares', () => {
  const skill = readFileSync(new URL('../skills/go/SKILL.md', import.meta.url), 'utf8');
  assert.match(skill, /local-instance\.mjs notice[\s\S]{0,300}`instance_note`/);
  assert.match(skill, /`go` never runs `review\.prepare`/);
  assert.doesNotMatch(skill, /local-instance\.mjs (run|approve)/);
});

test('Scenario: The person approves or stops - an interactive go asks one question about an edited text and withdraws as before otherwise', () => {
  const skill = readFileSync(new URL('../skills/go/SKILL.md', import.meta.url), 'utf8');
  assert.match(skill, /add `--can-ask` to this command/);
  assert.match(skill, /Add nothing in any other run: nobody can answer there/);
  assert.match(skill, /`report` with `approve_edited`/);
  assert.match(skill, /ask one question with two answers: approve the current text and build, or stop/);
  assert.match(skill, /On approve: apply `ready` again/);
  assert.match(skill, /remove it first and add it after/);
  assert.match(skill, /On stop, or on no answer, for any other `edited`: run the command again without `--can-ask`/);
  assert.ok(skill.indexOf('`approve_edited`') < skill.indexOf('`unapproved` means the text was edited'));
});

test('Scenario: Something changed - an unknown edit is not called an edit, and the question points to the edit history', () => {
  assert.match(text, /When `edited` is `unknown`, do not say that the text was edited/);
  assert.match(text, /point to the edit history of the issue: `https:\/\/github\.com\/<owner>\/<repo>\/issues\/<issue>`/);
});

test('Scenario: The person stops - a stop on an unknown edit runs nothing and changes nothing', () => {
  const stop = text.split('\n').find((line) => line.startsWith('  - On stop, or on no answer, when `edited` is `unknown`'));
  assert.match(stop, /run nothing more, and never the command without `--can-ask`/);
  assert.match(stop, /`ready` stays, you post no comment, and no label or branch changes/);
});

test('Scenario: A failed build and no approval - a stop runs nothing more, deletes no branch and changes no label', () => {
  const lines = text.split('\n');
  const failed = lines.find((line) => line.startsWith('  - On a `build-failed` issue'));
  assert.match(failed, /On stop, or on no answer, run nothing more: no branch is deleted and no label changes\.$/);
  // The stop that withdraws the approval, with the planner run without `--can-ask`, leaves this case out.
  const withdraws = lines.find((line) => line.startsWith('  - On stop, or on no answer, for any other `edited`'));
  assert.match(withdraws, /A `build-failed` issue is the exception, next\.$/);
});

test('Scenario: A stop at a limit after a verdict of QA - the failure path gives the comment what tells it, also for a report that was never added up', () => {
  const body = readFileSync(new URL('../skills/go/SKILL.md', import.meta.url), 'utf8');
  const failure = body.slice(body.indexOf('## Failure path'), body.indexOf('## Steps'));
  assert.match(failure, /`qa_log` \(the path of the QA record of step 5/);
  assert.match(failure, /`lens_verdict` \(only for the reason `run limit reached`: `true` when a lens of this run answered `QA PASSED` or `QA REJECTED`, also when `qa-aggregate\.mjs` never ran on that answer/);
});

test('Scenario: An issue that does not exist - go shows the line and stops before a worktree or go-local, whatever the flag', () => {
  const recovery = body.split('\n').find((l) => l.startsWith('**The recovery of a failed build.**'));
  assert.match(recovery, /A `none` with a `line` says that there is no such issue: whatever `\$ARGUMENTS` has \(`--local`, `--resume`, `--retry`\), show that `line` once and stop, before any worktree is made and before `go-local\.mjs`\./);
});

test('Scenario: A launch of several groups - it is recorded with its tasks and each of its groups gets its checkpoint', () => {
  assert.match(body, /run-budget\.mjs record --agent [^\n]*--label "tasks <first>-<last>"/);
  assert.match(body, /When a launch finishes, record what the agent used, with `--label "tasks <first>-<last>"`/);
  assert.match(body, /make the checkpoint of each group of the launch, in order, one command per group/);
});

test('Scenario: Eight tasks in three sections - the developer gets the tasks of the launch by section and builds them in order', () => {
  assert.match(body, /The script takes the next groups while their pending tasks add up to 8 or fewer/);
  assert.match(body, /by section, asking it to build the sections in the order given and to mark each task in `tasks\.md` before it starts the next one/);
});

test('Scenario: A Direct build / A retry after QA - the work is saved between `begin` and `end`, around every build or fix launch of go', () => {
  const saving = body.slice(body.indexOf('**Saving while the developer builds.**'), body.indexOf('**Project guidance.**'));
  assert.match(saving, /mid-checkpoint\.mjs begin --decision <base64>\n.*mid-checkpoint\.mjs end\n/);
  assert.match(saving, /`begin` right before every launch of `relevo:dev` in build or fix mode \([^)]*the one launch of a Direct build and the retries of step 5\)/);
  assert.match(saving, /`end` right after that launch returns, before anything else, also when it failed, was refused or was cut/);
  assert.match(saving, /Never run them around a launch in replica or integrate mode/);
  assert.match(ref, /When this run is a build of `go`, every launch of `relevo:dev` in fix mode also runs between the `begin` and the `end` of `mid-checkpoint\.mjs`/);
  assert.match(ref, /`fix` and `review` run neither/);
});

test('Scenario: A refused path - only the groups that a Relevo-Tasks trailer names count as pushed, and the kept work is committed even when nothing is left', () => {
  const failure = body.slice(body.indexOf('## Failure path'), body.indexOf('## Steps'));
  assert.match(failure, /trailers:key=Relevo-Tasks,valueonly/);
  assert.match(failure, /the `<k>` of a subject does not prove that a group is complete/);
  assert.match(failure, /--message "wip: rejected by QA \(#<issue>\)" --allow-empty/);
});

// "The route of a build" and "A run can override the route" of the go specification.
const directBuild = body.slice(body.indexOf('**A Direct build** (the `start` decision'), body.indexOf('Then build the pending tasks in launches'));

test('Scenario: A Direct build in the cloud - one developer launch with all the pending tasks, the gate and each active lens once, no retry', () => {
  assert.match(directBuild, /the `start` decision has `"route": "direct"`/);
  assert.match(directBuild, /run none of `task-groups\.mjs`, `replica-plan\.mjs` and `pattern-check\.mjs`/);
  assert.match(directBuild, /Launch `relevo:dev` \*\*once\*\*, in \*\*build\*\* mode, with \*\*all the pending tasks\*\*/);
  assert.match(directBuild, /one checkpoint, `--k 1 --of 1 --tasks/);
  assert.match(directBuild, /record what it used, with `--label "group 1"`/);
  assert.match(body, /The one launch of a Direct build takes `--label "group 1"`/);
  assert.match(directBuild, /There is no second launch: when `unmarked` is not empty, take the failure path with the reason `tasks left unfinished`/);
  assert.match(directBuild, /the `qa_retries` of the decision, 0: the gate runs once and each active lens once, and no retry starts by itself\. No lens is turned off/);
});

test('Scenario: No route line - the build is a Pipeline build, in launches of groups', () => {
  assert.match(directBuild, /with `pipeline`, or with no `route`, the build is a Pipeline build, which is the rest of this step/);
  assert.match(body, /Then build the pending tasks in launches/);
});

test('Scenario: A lens rejects a Direct build - the failure path, with the next step /relevo:fix', () => {
  assert.match(directBuild, /A red gate or a rejection takes the failure path, a failed QA with its findings, whose next step is `\/relevo:fix <issue>`/);
});

test('Scenario: A Direct build reaches a limit before QA - it stops as any build does', () => {
  assert.match(directBuild, /after the same budget check/);
  assert.match(directBuild, /A limit of the run stops it as it stops any build/);
});

test('Scenario: A build on a machine follows the line - the route is said before anything is built', () => {
  assert.match(body, /### 2\. Branch\n\n\*\*Say the route first\*\*, in one line, before anything is built: `Direct build` or `Pipeline build`/);
  assert.match(body, /`go-local\.mjs` says the route before the run starts/);
});

test('Scenario: Override for one run - the skill passes --route to go-where, to go-local and to the planner on this machine only', () => {
  assert.match(body, /go-where\.mjs --issue <issue> \[--here\] \[--local\] \[--route pipeline\|direct\]/);
  assert.match(body, /Add `--route <value>` to that command when `\$ARGUMENTS` has it: `go-local\.mjs`/);
  assert.match(body, /add `--route <value>` to every `go-plan\.mjs` command of this step, always with `--place local`: the plan and claim, the ones of `--retry`, `--resume`/);
  assert.match(body, /It is for this run only: it changes neither the text of the issue nor its approval/);
  assert.match(body, /A build in the cloud takes no `--route`: the decision carries the route/);
});

test('Scenario: A value that is not a route - the skill shows the refusal of the first script and stops before planning', () => {
  assert.match(body, /the script refuses it before anything else: show its message, which names the two accepted values, and stop\. Nothing is planned/);
});


// Which lenses each round of QA runs (#356): the text of the procedure that the agent follows.
const sectionOfQa = (from, to) => ref.slice(ref.indexOf(from), ref.indexOf(to));
const planOfLenses = sectionOfQa('## 2. Plan the lenses', '## 3. Launch');
const finalPass = sectionOfQa('## 6. The final pass', '## 7. A pass');

test('Scenario: The first round of a build - the gate, then every active lens', () => {
  assert.match(planOfLenses, /In the first round that launches lenses every active lens reviews the change/);
  assert.match(planOfLenses, /Until a round has launched lenses, every round uses it, so a red gate before the first lenses narrows nothing/);
  assert.doesNotMatch(ref, /reviews the change in every round/);
});

test('Scenario: Findings from two lenses - the developer receives both reports together', () => {
  assert.match(ref, /giving it the complete reports of all the lenses that rejected, together/);
});

test('the QA reference plans a retry with --rerun from the blocked of the last round that ran lenses', () => {
  assert.match(planOfLenses, /lens-plan\.mjs [^\n]*--rerun <blocked> > <retry-plan\.json>/);
  assert.match(planOfLenses, /`blocked` of the output of `qa-aggregate\.mjs` for the last round that ran lenses, separated by commas, also when a red gate came between/);
  assert.match(planOfLenses, /keeps the `spec` lens and the lenses named, and holds every other active lens/);
  assert.match(planOfLenses, /keep it, never write over it and never edit a plan by hand/);
  assert.match(planOfLenses, /aggregate with `--plan <retry-plan\.json>`/);
  for (const s of ['go', 'fix']) assert.match(readFileSync(root(`skills/${s}/SKILL.md`), 'utf8'), /a retry runs only the `spec` lens and the lenses that blocked, and one final pass of every active lens/i, s);
});

test('Scenario: The gate is red in a retry - no lens runs', () => {
  assert.match(ref, /\*\*`red`\*\* \(`exit=1`\): do not launch any lens/);
});

test('Scenario: The diff changed after the gate - the receipt is checked and the gate runs before any lens', () => {
  assert.match(ref, /receipt-check\.mjs`\. If it exits 1 the diff changed since the gate ran[^\n]*run step 1 again before any lens of the batch/);
  assert.match(finalPass, /check the receipt immediately before each launch\. If `receipt-check\.mjs` exits 1, run the gate of step 1 again with the same `<n>`/);
  assert.match(finalPass, /`red` launches no lens and no developer agent, whatever attempt `<n>` is, and takes the failure path with the reason `automated validation failed after the retries`/);
});

test('Scenario: The lenses that blocked now pass - every active lens runs once more before the hand-off', () => {
  assert.match(ref, /\*\*0, `QA PASSED`\*\*: go to step 6, the final pass/);
  assert.match(finalPass, /When its plan has a `held` lens, \*\*QA has not passed yet\*\*: every active lens reviews the final result once more before the hand-off/);
  assert.match(finalPass, /Its plan is `<plan\.json>`, the plan of the first round/);
  assert.match(finalPass, /Check the budget of the run before each batch[^\n]*`run limit reached`/);
  assert.match(finalPass, /the `--attempt <n>` and `--retries <qa_retries>` of the round it closes/);
  assert.match(finalPass, /`--log <qa_log>` and `--final` \(the QA record holds it as a round of its own, named the final pass and not an attempt\)/);
  assert.match(finalPass, /one `--previous <lens>=<file>` for each lens that has one: the latest report it wrote \*\*before\*\* attempt `<n>`/);
  assert.match(finalPass, /Never give a report of attempt `<n>`/);
});

test('Scenario: A blocking finding in the final pass - a rejection after the retries, with no developer', () => {
  assert.match(finalPass, /it uses no developer attempt and never launches `relevo:dev`/);
  assert.match(finalPass, /\*\*1\*\*: do not go to step 5, and launch no `relevo:dev`\. When `contradiction` is not `null`, take the failure path as step 5 does for it, with the reason `QA rejected: the lenses contradict each other`/);
  assert.match(finalPass, /Otherwise, whatever `<n>` and `all_non_fixable` say, take the failure path with the reason `QA rejected after the retries` \(the class of the exit is `qa-fixable-after-retries`\)/);
});

test('Scenario: The final pass passes - only then is the commit recorded as approved', () => {
  assert.match(finalPass, /Record a commit as approved by QA \(`qa_commit`, `record-qa`\) only after the final pass passed/);
});

test('Scenario: The retry already ran every active lens - that round is the full pass', () => {
  assert.match(finalPass, /A round that passed is itself the full pass when its plan held no lens \(the first round, or a retry in which every active lens ran\): go to step 7/);
});
