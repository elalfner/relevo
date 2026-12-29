import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { parse } from '../scripts/lib/yaml-lite.mjs';
import { MESSAGE_KINDS } from '../scripts/lib/messages.mjs';

const root = (p) => new URL(`../${p}`, import.meta.url);
const text = readFileSync(root('skills/fix/SKILL.md'), 'utf8');
const [, front, body] = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
const meta = parse(front);

const KNOWN = new Set(['name', 'description', 'when_to_use', 'argument-hint', 'arguments', 'disable-model-invocation', 'user-invocable',
  'allowed-tools', 'disallowed-tools', 'model', 'effort', 'context', 'agent', 'background', 'hooks', 'paths', 'shell',
  'metadata', 'license', 'compatibility']);

test('frontmatter uses only documented fields; Claude can never start it on its own', () => {
  Object.keys(meta).forEach((k) => assert.ok(KNOWN.has(k), `unknown skill field "${k}"`));
  assert.equal(meta.name, 'fix');
  assert.equal(meta['argument-hint'], '[issue-number] [what is wrong]');
  assert.equal(meta['disable-model-invocation'], true);
  assert.match(meta.description, /never starts on its own/);
  assert.ok(String(meta.description).length <= 1536);
});

test('every script the skill runs exists', () => {
  const scripts = [...body.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/([\w.-]+)/g)].map((m) => m[1]);
  ['fix-state.mjs', 'add-corrections.mjs', 'fix-guard.mjs', 'commit-change.mjs', 'platform-of.mjs', 'stack-profile.mjs', 'role-skills.mjs', 'render-message.mjs', 'review-state.mjs', 'branch-work.mjs', 'fix-stash.mjs', 'fix-tasks.mjs'].forEach((s) => assert.ok(scripts.includes(s), `the skill never uses ${s}`));
  new Set(scripts).forEach((s) => assert.ok(existsSync(root(`scripts/${s}`)), `scripts/${s} is referenced but does not exist`));
});

test('the agents it launches exist and are launched in the right modes', () => {
  [...new Set([...body.matchAll(/`relevo:(\w+)`/g)].map((m) => m[1]))].forEach((a) => assert.ok(existsSync(root(`agents/${a}.md`)), `agents/${a}.md is missing`));
  assert.match(body, /Launch the `relevo:dev` agent in \*\*build\*\* mode/);
  assert.match(body, /skills\/go\/references\/qa-run\.md/);
  assert.match(body, /goes back to `relevo:dev` in \*\*fix\*\* mode with the end of its output/);
});

test('the message it renders is a real kind, and the review-state command it uses is implemented', () => {
  assert.ok(MESSAGE_KINDS.includes('fix_done'));
  assert.match(body, /render-message\.mjs fix_done/);
  assert.match(body, /review-state\.mjs sync/);
  assert.ok(readFileSync(root('scripts/review-state.mjs'), 'utf8').includes("case 'sync'"));
});

test('a fix that does not end well posts the comment that records it ran', () => {
  const failure = body.split('\n').find((l) => l.startsWith('If QA passed, go on to step 5.'));
  assert.ok(MESSAGE_KINDS.includes('fix_stopped'));
  assert.match(failure, /render-message\.mjs fix_stopped`/);
  assert.match(failure, /`run_started_at`/);
});

test('a fix that stops before the commit records that it ran, wherever it stops', () => {
  assert.match(body, /before any other stop between the moment `<K>` is known and the commit: `openspec validate` that still fails, a `review\.prepare` that fails, or a commit the script refuses/);
});

test('the specification comes first, and a script checks it before the developer runs', () => {
  const guard = body.indexOf('fix-guard.mjs openspec/changes/<change>');
  const developer = body.indexOf('Launch the `relevo:dev` agent');
  assert.ok(guard > 0 && developer > guard, 'the guard must come before the developer');
  assert.match(body, /\*\*Do not launch the developer until it exits 0\.\*\*/);
  assert.match(body, /In this session you never write application code yourself/);
  assert.match(body, /Do not commit yet: the whole fix is committed together once QA passes/);
});

test('safety rules are stated', () => {
  assert.match(body, /Never change the project rules file/);
  assert.match(body, /make no commit and no push/);
  assert.match(body, /Never approve, merge or open a pull request, never use `git add \.` or `-A`, never force-push/);
  assert.match(body, /Do not add links to this session or attribution lines/);
});

test('the issue keeps its place: labels come from fix-state, and the reviewer is re-requested', () => {
  assert.match(body, /fix-state\.mjs --current/);
  assert.match(body, /requested_reviewers -f 'reviewers\[\]=<login>'/);
  assert.match(body, /`build-failed` issue to `built`, and a `changes-requested` one to `pr-open`/);
});

test('the review skill supports what fix relies on: retest and sync', () => {
  const review = readFileSync(root('skills/review/SKILL.md'), 'utf8');
  assert.match(review, /`retest <numbers>`/);
  assert.match(review, /review-state\.mjs sync/);
});

test('the skill mentions neither private sources nor personal data', () => {
  assert.doesNotMatch(text, /claude\.ai|session_[0-9A-Za-z]{6}|co-authored/i);
});

test('Scenario: Monorepo fix - the platform is found again from the issue, the agents get the profile and folder, the commit stays inside', () => {
  assert.match(body, /scripts\/platform-of\.mjs --issue <issue>/);
  assert.match(body, /scripts\/stack-profile\.mjs --platform <platform>/);
  assert.match(body, /scripts\/role-skills\.mjs --role fix --platform <platform>/);
  assert.match(body, /the resolved profile, the folder of the platform \(`path`\), the skill paths/);
  assert.match(body, /--within "<path>" --change "<change>"/);
  const wrapper = readFileSync(root('scripts/commit-change.mjs'), 'utf8');
  ['within', 'change', 'message'].forEach((f) => assert.ok(wrapper.includes(`'${f}'`), `commit-change does not implement --${f}`));
});

test('Scenario: Platform not resolvable - fix changes nothing and tells the person to correct the Platform line', () => {
  assert.match(body, /If `platform-of\.mjs` exits 1, change nothing more and tell the person what it printed/);
  assert.match(body, /correct the `Platform:` line and run `\/relevo:fix` again/);
});

test('Scenario: QA rejects after the retries - the work is stashed, not left in the tree, and offered back on the next start', () => {
  assert.match(body, /fix-stash\.mjs save --issue <issue> --iteration <K>/);
  assert.match(body, /fix-stash\.mjs find --issue <issue>/);
  assert.match(body, /fix-stash\.mjs pop --issue <issue>/);
  assert.match(body, /confirm in writing before you run `fix-stash\.mjs drop/);
  assert.ok(body.indexOf('fix-stash.mjs find') < body.indexOf('### 1. Understand the defect'), 'the stash is looked for before reading the defect');
});

test('Scenario: Nothing the developer can fix - fix does not retry, stashes the work and says what each class needs', () => {
  assert.match(body, /found nothing the developer agent can fix/);
  assert.match(body, /skills\/go\/references\/qa-run\.md/);
  ['`input`: supply it', '`spec`: decide it in the issue', '`policy`: allow the manifest in `Allow-paths:`'].forEach((s) => assert.ok(body.includes(s), s));
  assert.match(body, /\*\*make no commit and no push\.\*\*/);
});

test('Scenario: Branch with only the specification - fix stops and says to start again', () => {
  assert.match(body, /branch-work\.mjs --base <base> --change <change>/);
  assert.match(body, /change nothing, show the `line` of the recovery and stop \(never tell the person to apply relevo:ready again\)/);
  assert.match(body, /`<change>` is the name of the folder, `<issue>-<slug>`, not its path/);
});

test('the task list is checked before the developer and before the commit', () => {
  const before = body.indexOf('--stage before');
  const developer = body.indexOf('Launch the `relevo:dev` agent');
  const after = body.indexOf('--stage after');
  const commit = body.indexOf('commit-change.mjs --message');
  assert.ok(before > 0 && before < developer, 'the before check comes first');
  assert.ok(after > 0 && after < commit, 'the after check comes before the commit');
  assert.match(body, /must start with `Test:`/);
  assert.match(body, /\(device only\)/);
});

test('Scenario: The issue is already in a folder - fix chooses the folder before it switches, and changes nothing to make room', () => {
  const choose = body.indexOf('issue-folder.mjs resolve --issue <issue> --branch <branch> --json');
  assert.ok(choose > 0 && choose < body.indexOf('`git switch <branch>`'), 'the folder is chosen before the switch');
  assert.match(body, /references\/issue-folder\.md/);
  assert.match(body, /already holds the branch, in this checkout when it is not occupied, and otherwise in a worktree that Relevo makes/);
  assert.match(body, /with no question/);
  assert.doesNotMatch(body, /branch-worktree\.mjs/);
});

test('Scenario: Antigravity - fix stops with the path of the new worktree, and a folder the session cannot enter changes nothing', () => {
  assert.match(body, /Antigravity \(which stops with the path of a new worktree for the person to open there\)/);
  assert.match(body, /stop with the path and change nothing/);
});

test('Scenario: Fix ends well in a worktree it created - the worktree is removed when nothing would be lost', () => {
  assert.match(body, /leave it with `ExitWorktree` and `keep` and run `issue-folder\.mjs remove`/);
  assert.match(body, /otherwise it stays, you say why in one line/);
});

test('Scenario: fix launches the developer with the model plan, as go does', () => {
  assert.match(body, /Make the model plan as `go` does in its step 4/);
  assert.match(body, /with the `model` and `effort` of `dev` in that plan/);
  assert.doesNotMatch(body, /`effort` of `agents\.dev`/, 'it no longer reads agents directly');
});

test('Scenario: Corrections of an iteration - the developer is launched once, in the foreground, with a description that names the iteration', () => {
  assert.match(body, /one Agent call in the foreground, never in the background, and your turn does not end while it runs/);
  assert.match(body, /`description` `fix iteration <k>` \(for example `fix iteration 2`/);
  assert.match(body, /goes back to `relevo:dev` in \*\*fix\*\* mode with the end of its output/);
});

// ---------- local-tracker: a files project

test('Scenario: Files project - fix works on a local branch with no remote, no pull request and no gh', () => {
  const text = readFileSync(new URL('../skills/fix/SKILL.md', import.meta.url), 'utf8');
  assert.match(text, /## Files project/);
  const section = text.split('## Files project')[1].split('\n## ')[0];
  assert.match(section, /tracker.*is `files`/);
  assert.match(section, /never through `gh`/);
  assert.match(section, /git branch --list "feature\/<issue>-\*"/);
  assert.match(section, /Never push/);
  assert.match(section, /comment-add/);
  assert.match(text, /tracker\.mjs state-set <issue> --add <names> --remove <names>/);
  assert.match(text, /tracker\.mjs delivery-get <branch>/);
  assert.doesNotMatch(text, /gh issue edit/);
});

test('Scenario: Files project - the fix skill reads the local base and pushes nothing, with no remote', () => {
  const skill = readFileSync(new URL('../skills/fix/SKILL.md', import.meta.url), 'utf8');
  const section = skill.split('## Files project')[1].split('\n## ')[0];
  assert.match(section, /Local refs: this project has no remote/);
  assert.match(section, /use the local `<base>` and `<branch>`, and skip every `git fetch`, `git pull` and `git push`/);
});

test('Scenario: Every command shows the recovery - fix asks recovery.mjs and changes nothing unless it says fix', () => {
  assert.match(body, /scripts\/recovery\.mjs --issue <issue>/);
  assert.match(body, /On `kind` `fix`, or `none` with no `line`, go on as usual\. On any other kind change nothing, say its `line` once and stop/);
  assert.match(body, /A `none` with a `line` says that there is no such issue: change nothing, say that `line` once and stop too/);
  assert.doesNotMatch(body, /--resume|delete the remote branch/);
});

test('Scenario: Fix finishes - the comment gets the state, the assignee is told with no ask, and no step is written by hand', () => {
  assert.match(body, /`state` \(the `to` that `fix-state\.mjs` printed\)/);
  assert.match(body, /the issue's assignee as `recipient`, with no `ask`/);
  assert.doesNotMatch(body, /Your next step: \/relevo:/);
});

test('Scenario: Fix of an issue with a pull request - the report ends with the step read from the labels after the fix', () => {
  const report = body.split('## Report')[1];
  assert.match(report, /scripts\/next-step\.mjs --labels "<the issue's labels, comma separated>" --issue <issue>/);
  assert.match(report, /A fix that stopped keeps the instruction/);
});


test('Scenario: Each attempt of QA is recorded - the QA reference, go and fix pass one log of the run to the scripts and the message', () => {
  const read = (p) => readFileSync(root(p), 'utf8');
  const qa = read('skills/go/references/qa-run.md');
  assert.match(qa, /validation-gate\.mjs [^\n]*--log <qa_log>/);
  assert.match(qa, /qa-aggregate\.mjs [^\n]*--log <qa_log>/);
  assert.match(qa, /`review` gives no `<qa_log>`/);
  for (const skill of [read('skills/go/SKILL.md'), body]) {
    assert.match(skill, /--log <qa_log>/);
    assert.match(skill, /`qa_log` \(the path of the QA record/);
  }
});

test('Scenario: A defect, and the person disagrees - the skill names the five kinds, says the one it chose, takes the person\'s and passes it', () => {
  const decide = body.slice(body.indexOf('### 1. Understand the defect'), body.indexOf('### 2. Specification first'));
  for (const kind of ['defect', 'spec-gap', 'change', 'integration', 'unfinished']) assert.match(decide, new RegExp(`^- \`${kind}\`:`, 'm'));
  assert.match(decide, /Say it to the person/);
  assert.match(decide, /use theirs/);
  assert.match(body.slice(body.indexOf('### 7. The issue')), /`kind` \(the kind of step 1/);
});

test('Scenario: QA passes in fix - the last commit that passed QA is recorded, only when the lenses read the whole diff', () => {
  assert.match(body, /`qa_commit` \(the full hash of the commit of step 5/);
  assert.match(body, /the lenses read the whole diff of the branch against the base/);
  assert.match(body, /leave `qa_commit` out so that no commit is recorded that leaves earlier ones unread/);
  assert.match(body, /ship-local\.mjs record-qa --issue <issue>/);
});

test('Scenario: the local instance - fix hands over the preparation file and offers again before it saves the work away', () => {
  assert.match(body, /`<prepare_file>`/);
  assert.match(body, /checking the reservation of the local instance/);
  assert.match(body, /local-instance\.mjs notice/);
  assert.ok(body.indexOf('local-instance.mjs notice') < body.lastIndexOf('fix-stash.mjs save'), 'the offer comes before the work of a failed QA is saved away');
});

test('Scenario: the local instance - fix prepares before the developer and offers again after a no', () => {
  assert.ok(body.indexOf('before the first launch of `relevo:dev`') < body.indexOf('Launch the `relevo:dev` agent'));
  assert.match(body, /When the command fails here, launch no developer agent and use no attempt/);
  assert.match(body, /The notice does not change the retries/);
  assert.match(body, /Offer it even if the person had said no/);
});

test('Scenario: fix with no description, on a build that is not to be fixed - nothing is asked before the recovery', () => {
  assert.doesNotMatch(body, /before doing anything else/);
  const intro = body.slice(0, body.indexOf('## Files project'));
  assert.match(intro, /Ask nothing about the defect before step 0 has asked the recovery: on a recovery other than `fix` or `none`, or a `none` with a line, say its line and stop\./);
  assert.match(intro, /Only when the fix goes on with no description, ask the person what is wrong in step 1/);
  assert.ok(body.indexOf('scripts/recovery.mjs') < body.indexOf('### 1. Understand the defect'));
});

test('a fix notes when it started and gives it to the comment that ends it', () => {
  assert.match(body, /note when this fix started: `node -p "Date\.now\(\)"`/);
  assert.match(body, /`run_started_at` \(the number noted in step 0/);
});
