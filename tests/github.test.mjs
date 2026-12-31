import test from 'node:test';
import assert from 'node:assert/strict';
import { issueHash } from '../scripts/lib/issue-hash.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../scripts/lib/config.mjs';
import { applyDecisions, commandsFor, gather, labelEvent, readLastEdited, readyEvent, realGhLinks, titleEditedAt } from '../scripts/lib/github.mjs';
import { planGo } from '../scripts/lib/plan.mjs';

// A spawned script never reads or writes the ledger of the run that runs these tests.
process.env.RELEVO_PROGRESS_DIR = '';

const BODY = '## Scenarios\n- **WHEN** a\n- **THEN** b\n\n## Edge cases\n- c\n';
const config = loadConfig('limits:\n  run_max_cost: 5\nteam:\n  spec_writer: persona-a\n').config;
const REPO = 'acme/app';

const rawIssue = (n, labels, extra = {}) => ({
  number: n, title: `Task ${n}`, body: BODY, state: 'open', labels: labels.map((name) => ({ name })),
  assignees: [{ login: 'persona-b' }], milestone: { number: 1, due_on: null }, ...extra,
});

// A fake `gh`: pages come back as an array of pages, as `--paginate --slurp` does.
function fakeGh(world) {
  const calls = [];
  const gh = (args) => {
    calls.push(args);
    const path = args[args.length - 1];
    if (args[0] === 'api') {
      const label = decodeURIComponent((path.match(/labels=(.*)$/) ?? [])[1] ?? '');
      if (path.includes('/issues?')) return JSON.stringify([world.issuesByLabel[label] ?? []]);
      if (path.includes('/timeline')) return JSON.stringify([world.timeline[Number(path.match(/issues\/(\d+)\/timeline/)[1])] ?? []]);
      if (path.includes('/permission')) {
        const login = path.match(/collaborators\/([^/]+)\//)[1];
        if (!(login in world.permissions)) throw new Error('HTTP 404');
        return JSON.stringify({ permission: world.permissions[login] });
      }
      const dep = path.match(/issues\/(\d+)$/);
      if (dep) return JSON.stringify(world.issueDetails[Number(dep[1])]);
    }
    return '';
  };
  gh.calls = calls;
  return gh;
}

const labeled = (name, by, at) => ({ event: 'labeled', label: { name }, actor: { login: by }, created_at: at });

test('readyEvent takes the last time the ready label was applied, and who applied it', () => {
  const timeline = [
    labeled('relevo:ready', 'persona-a', '2026-10-14T08:00:00Z'),
    { event: 'commented', created_at: '2026-10-14T08:30:00Z' },
    labeled('relevo:ready', 'persona-c', '2026-10-14T09:00:00Z'),
    labeled('bug', 'persona-a', '2026-10-14T10:00:00Z'),
  ];
  assert.deepEqual(readyEvent(timeline, 'relevo:ready'), { at: '2026-10-14T09:00:00Z', by: 'persona-c' });
  assert.deepEqual(readyEvent([], 'relevo:ready'), { at: null, by: null });
});

test('Scenario: Applied again after a denial - labelEvent takes the last of several labeled events of any label', () => {
  const timeline = [
    labeled('relevo:urgent', 'stranger', '2026-10-14T08:00:00Z'),
    labeled('relevo:urgent', 'persona-a', '2026-10-14T09:00:00Z'),
    labeled('relevo:ready', 'persona-c', '2026-10-14T10:00:00Z'),
  ];
  assert.deepEqual(labelEvent(timeline, 'relevo:urgent'), { at: '2026-10-14T09:00:00Z', by: 'persona-a' });
  assert.deepEqual(labelEvent(timeline, 'relevo:ship'), { at: null, by: null }, 'an issue without the label');
  assert.deepEqual(readyEvent(timeline, 'relevo:ready'), { at: '2026-10-14T10:00:00Z', by: 'persona-c' }, 'ready works as before');
});

test('gather reads who applied the urgent label, looks up their permission, and leaves it empty without the label', () => {
  const world = {
    issuesByLabel: {
      'relevo:queued': [rawIssue(1, ['relevo:queued', 'relevo:urgent']), rawIssue(2, ['relevo:queued'])],
    },
    timeline: {
      1: [labeled('relevo:ready', 'persona-a', '2026-10-14T08:00:00Z'), labeled('relevo:urgent', 'persona-d', '2026-10-14T09:00:00Z')],
      2: [labeled('relevo:ready', 'persona-a', '2026-10-14T08:00:00Z')],
    },
    permissions: { 'persona-a': 'write', 'persona-d': 'maintain' },
    issueDetails: {},
  };
  const state = gather({ gh: fakeGh(world), repo: REPO, config });
  assert.equal(state.issues.find((i) => i.number === 1).urgent_by, 'persona-d');
  assert.equal(state.issues.find((i) => i.number === 2).urgent_by, null);
  assert.deepEqual(state.permissions, { 'persona-a': 'write', 'persona-d': 'maintain' });
});

test('the timeline of an issue with both labels is read once, and one person is looked up once', () => {
  const world = {
    issuesByLabel: { 'relevo:ready': [rawIssue(1, ['relevo:ready', 'relevo:urgent'])] },
    timeline: { 1: [labeled('relevo:ready', 'persona-a', '2026-10-14T08:00:00Z'), labeled('relevo:urgent', 'persona-a', '2026-10-14T08:01:00Z')] },
    permissions: { 'persona-a': 'write' },
    issueDetails: {},
  };
  const gh = fakeGh(world);
  gather({ gh, repo: REPO, config });
  const text = gh.calls.map((c) => c.join(' '));
  assert.equal(text.filter((c) => c.includes('/issues/1/timeline')).length, 1);
  assert.equal(text.filter((c) => c.includes('/collaborators/persona-a/permission')).length, 1);
});

test('gather reads issues, ready time and author, permissions and merged dependencies', () => {
  const world = {
    issuesByLabel: {
      'relevo:ready': [rawIssue(1, ['relevo:ready'], { body: `${BODY}\nDepends-on: #7\n` }), rawIssue(2, ['relevo:ready'], { pull_request: {} })],
      'relevo:queued': [rawIssue(3, ['relevo:queued'])],
      'relevo:built': [rawIssue(4, ['relevo:built'])],
    },
    timeline: {
      1: [labeled('relevo:ready', 'persona-a', '2026-10-14T08:00:00Z')],
      3: [labeled('relevo:ready', 'stranger', '2026-10-14T07:00:00Z')],
    },
    permissions: { 'persona-a': 'write' },
    issueDetails: { 7: { number: 7, state: 'closed', state_reason: 'completed' } },
  };
  const gh = fakeGh(world);
  const state = gather({ gh, repo: REPO, config, running: [9] });

  assert.deepEqual(state.issues.map((i) => i.number).sort(), [1, 3, 4], 'pull requests are not issues');
  const one = state.issues.find((i) => i.number === 1);
  assert.equal(one.ready_at, '2026-10-14T08:00:00Z');
  assert.equal(one.ready_by, 'persona-a');
  assert.deepEqual(one.assignees, ['persona-b']);
  assert.deepEqual(one.labels, ['relevo:ready']);
  assert.deepEqual(state.completed, [7]);
  assert.deepEqual(state.permissions, { 'persona-a': 'write', stranger: 'none' }, 'a failed permission lookup means none');
  assert.deepEqual(state.running, [9]);
  assert.ok(!gh.calls.some((c) => c.join(' ').includes('/timeline') && c.join(' ').includes('/issues/4/')), 'built issues need no timeline');
});

test('an unmerged dependency is not reported as completed', () => {
  const world = {
    issuesByLabel: { 'relevo:ready': [rawIssue(1, ['relevo:ready'], { body: `${BODY}\nDepends-on: #7\n` })] },
    timeline: { 1: [labeled('relevo:ready', 'persona-a', '2026-10-14T08:00:00Z')] },
    permissions: { 'persona-a': 'write' },
    issueDetails: { 7: { number: 7, state: 'closed', state_reason: 'not_planned' } },
  };
  assert.deepEqual(gather({ gh: fakeGh(world), repo: REPO, config }).completed, []);
});

test('end to end: gathered state flows through the planner', () => {
  const world = {
    issuesByLabel: { 'relevo:ready': [rawIssue(1, ['relevo:ready', 'relevo:go'])] },
    timeline: { 1: [labeled('relevo:ready', 'persona-a', '2026-10-14T08:00:00Z'), labeled('relevo:go', 'persona-a', '2026-10-14T08:05:00Z')] },
    permissions: { 'persona-a': 'maintain' },
    issueDetails: {},
  };
  const plan = planGo({ config, ...gather({ gh: fakeGh(world), repo: REPO, config }) });
  assert.equal(plan.decisions[0].action, 'start');
});

test('gather asks GitHub whether who could take an issue with no assignee can be assigned', () => {
  const world = {
    issuesByLabel: { 'relevo:ready': [rawIssue(1, ['relevo:ready', 'relevo:go'], { assignees: [] })] },
    timeline: { 1: [labeled('relevo:ready', 'persona-a', '2026-10-14T08:00:00Z'), labeled('relevo:go', 'persona-c', '2026-10-14T08:05:00Z')] },
    permissions: { 'persona-a': 'maintain', 'persona-c': 'write', 'persona-e': 'write' },
    issueDetails: {},
  };
  const base = fakeGh(world);
  const asked = [];
  const gh = (args) => {
    const found = args[args.length - 1].match(new RegExp(`^repos/${REPO}/assignees/(.+)$`));
    if (!found) return base(args);
    asked.push(found[1]);
    if (found[1] === 'persona-e') throw new Error('HTTP 404');
    return '';
  };
  const state = gather({ gh, repo: REPO, config, person: 'persona-e' });
  assert.deepEqual(state.assignable, { 'persona-c': true, 'persona-e': false });
  assert.deepEqual(asked, ['persona-c', 'persona-e'], 'not who only approved');
  assert.deepEqual(planGo({ config, ...state }).decisions[0].assign, ['persona-c']);

  asked.length = 0;
  world.issuesByLabel['relevo:ready'] = [rawIssue(1, ['relevo:ready', 'relevo:go'])];
  assert.deepEqual(gather({ gh, repo: REPO, config, person: 'persona-e' }).assignable, {});
  assert.deepEqual(asked, [], 'an issue with an assignee asks nothing');
});

test('commandsFor assigns, and posts the comment that says so before the one of the decision', () => {
  const decision = {
    issue: 9, action: 'queue', labels: { add: ['relevo:queued'], remove: ['relevo:ready'] }, assign: ['persona-c'],
    assigned: 'persona-c', assigned_notice: { kind: 'assigned_for_build', data: { issue: 9, actor: 'persona-c' } },
    comment: { kind: 'queued_agents', data: { issue: 9, title: 'T' } },
  };
  const [edit, said, comment] = commandsFor(decision, { repo: REPO, config });
  assert.deepEqual(edit.slice(-2), ['--add-assignee', 'persona-c']);
  assert.match(said[6], /^#9 had no assignee, so it was assigned to @persona-c/);
  assert.match(comment[6], /is queued/);
});

test('commandsFor builds one label/assignee edit and one comment', () => {
  const decision = {
    issue: 31, action: 'needs-spec', labels: { add: ['relevo:needs-spec'], remove: ['relevo:ready'] }, assign: ['persona-a'],
    comment: { kind: 'needs_spec', data: { spec_writer: 'persona-a', issue: 31, title: 'T', missing: 'edge cases' } },
  };
  const [edit, comment] = commandsFor(decision, { repo: REPO, config });
  assert.deepEqual(edit, ['issue', 'edit', '31', '--repo', REPO, '--add-label', 'relevo:needs-spec', '--remove-label', 'relevo:ready', '--add-assignee', 'persona-a']);
  assert.deepEqual(comment.slice(0, 5), ['issue', 'comment', '31', '--repo', REPO]);
  assert.match(comment[6], /^@persona-a #31 "T" is back with you/);
});

test('Scenario: Applied without permission - commandsFor removes the urgent label and posts the notice after the decision comment', () => {
  const decision = {
    issue: 9, action: 'queue', reason: 'x', labels: { add: ['relevo:queued'], remove: ['relevo:ready', 'relevo:urgent'] }, assign: null,
    comment: { kind: 'queued_agents', data: { issue: 9, title: 'T' } },
    notice: { kind: 'urgent_denied', data: { issue: 9, actor: 'stranger' } },
  };
  const commands = commandsFor(decision, { repo: REPO, config });
  assert.equal(commands.length, 3);
  assert.ok(commands[0].includes('--remove-label') && commands[0].includes('relevo:urgent'));
  assert.match(commands[1][commands[1].indexOf('--body') + 1], /is queued/);
  assert.match(commands[2][commands[2].indexOf('--body') + 1], /the urgent label was removed/);
  assert.equal(commandsFor({ ...decision, notice: undefined }, { repo: REPO, config }).length, 2, 'no notice, no second comment');
});

test('commandsFor sends nothing when a decision changes nothing', () => {
  const noop = { issue: 1, action: 'queue', labels: { add: [], remove: [] }, assign: null, comment: null };
  assert.deepEqual(commandsFor(noop, { repo: REPO, config }), []);
});

test('comments use the language of relevo.yml', () => {
  const es = loadConfig('limits:\n  run_max_cost: 5\nlanguage: es\n').config;
  const d = { issue: 5, action: 'no-assignee', labels: { add: [], remove: [] }, comment: { kind: 'no_assignee', data: { issue: 5, actor: 'ana' } } };
  assert.match(commandsFor(d, { repo: REPO, config: es })[0][6], /no se inició: no tiene responsable/);
});

test('applyDecisions runs everything except start', () => {
  const sent = [];
  const decisions = [
    { issue: 1, action: 'start', labels: { add: ['relevo:building'], remove: ['relevo:ready'] }, comment: null },
    { issue: 2, action: 'queue', labels: { add: ['relevo:queued'], remove: ['relevo:ready'] }, comment: null },
  ];
  applyDecisions(decisions, { gh: (a) => sent.push(a), repo: REPO, config });
  assert.equal(sent.length, 1);
  assert.equal(sent[0][2], '2');
});

const CLI = (name) => new URL(`../scripts/${name}`, import.meta.url).pathname;

test('go-plan CLI: plans from a state file and rejects a missing configuration', () => {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-'));
  writeFileSync(join(dir, 'relevo.yml'), 'limits:\n  run_max_cost: 5\n');
  const state = { issues: [{ number: 31, title: 'Summary screen', body: BODY, state: 'open', labels: ['relevo:ready', 'relevo:go'], assignees: ['persona-b'], milestone: { number: 1 }, ready_at: '2026-10-14T08:00:00Z', ready_by: 'persona-a', go_by: 'persona-a' }], permissions: { 'persona-a': 'write' } };
  writeFileSync(join(dir, 'state.json'), JSON.stringify(state));
  const out = JSON.parse(execFileSync('node', [CLI('go-plan.mjs'), '--config', join(dir, 'relevo.yml'), '--input', join(dir, 'state.json')], { encoding: 'utf8' }));
  assert.equal(out.decisions[0].action, 'start');
  assert.equal(out.decisions[0].branch, 'feature/31-summary-screen');
  const missing = spawnSync('node', [CLI('go-plan.mjs'), '--config', join(dir, 'nope.yml'), '--input', join(dir, 'state.json')], { encoding: 'utf8' });
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /\/relevo:init/);
});

test('render-message CLI renders from stdin, with the language flag', () => {
  const data = JSON.stringify({ assignee: 'ana', issue: 31, title: 'T', tasks_done: 2, tasks_total: 2, branch: 'b', scenarios: 3 });
  const en = execFileSync('node', [CLI('render-message.mjs'), 'built'], { input: data, encoding: 'utf8', cwd: tmpdir() });
  assert.match(en, /is built/);
  const es = execFileSync('node', [CLI('render-message.mjs'), 'built', '--language', 'es'], { input: data, encoding: 'utf8', cwd: tmpdir() });
  assert.match(es, /está construida/);
  assert.equal(spawnSync('node', [CLI('render-message.mjs'), 'nope'], { encoding: 'utf8' }).status, 2);
});

test('label-change CLI prints the transition as JSON', () => {
  const out = execFileSync('node', [CLI('label-change.mjs'), '--to', 'built', '--current', 'relevo:building,bug'], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(out), { add: ['relevo:built'], remove: ['relevo:building'] });
});

test('applyDecisions marks only the claimed start decision when includeStart is set', () => {
  const sent = [];
  const decisions = [
    { issue: 1, action: 'start', labels: { add: ['relevo:building'], remove: ['relevo:ready'] }, comment: null },
  ];
  applyDecisions(decisions, { gh: (a) => sent.push(a), repo: REPO, config, includeStart: true });
  assert.equal(sent.length, 1);
  assert.ok(sent[0].includes('relevo:building'));
});

test('go-plan CLI: --only keeps one decision and --claim needs --only', () => {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-'));
  writeFileSync(join(dir, 'relevo.yml'), 'limits:\n  run_max_cost: 5\n');
  const mk = (n, at) => ({ number: n, title: `T${n}`, body: BODY, state: 'open', labels: ['relevo:ready', 'relevo:go'], assignees: [`p${n}`], milestone: { number: 1 }, ready_at: at, ready_by: 'persona-a', go_by: 'persona-a' });
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ issues: [mk(1, '2026-10-14T08:00:00Z'), mk(2, '2026-10-14T09:00:00Z')], permissions: { 'persona-a': 'write' } }));
  const base = [CLI('go-plan.mjs'), '--config', join(dir, 'relevo.yml'), '--input', join(dir, 'state.json')];
  const out = JSON.parse(execFileSync('node', [...base, '--only', '2'], { encoding: 'utf8' }));
  assert.deepEqual(out.decisions.map((d) => d.issue), [2]);
  assert.deepEqual(out.summary, { start: 1 });
  const claim = spawnSync('node', [...base, '--claim'], { encoding: 'utf8' });
  assert.equal(claim.status, 2);
  assert.match(claim.stderr, /--claim needs --only/);
});

test('stage CLI refuses to stage everything and stages only the named files', () => {
  const repo = mkdtempSync(join(tmpdir(), 'relevo-'));
  const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
  git('init', '-q');
  git('config', 'user.email', 'a@b.c');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'a.txt'), 'a');
  writeFileSync(join(repo, 'b.txt'), 'b');
  const stage = (...paths) => spawnSync('node', [CLI('stage.mjs'), ...paths], { cwd: repo, encoding: 'utf8' });
  assert.equal(stage('.').status, 2);
  assert.equal(stage('-A').status, 2);
  assert.equal(stage().status, 2);
  assert.equal(stage('a.txt').status, 0);
  assert.equal(git('diff', '--cached', '--name-only').trim(), 'a.txt');
});

// ---------- linked repositories

const LINKED = loadConfig('limits:\n  run_max_cost: 5\nlinks: [acme/api]\n').config;
function linkedWorld(body) {
  return {
    issuesByLabel: { 'relevo:ready': [rawIssue(1, ['relevo:ready'], { body: `${BODY}\n${body}\n` })] },
    timeline: { 1: [labeled('relevo:ready', 'persona-a', '2026-10-14T08:00:00Z')] },
    permissions: { 'persona-a': 'write' },
    issueDetails: {},
  };
}
/** A fake client for the linked repositories: it answers `repos/<owner>/<repo>/issues/<n>` from `table`, 404 otherwise. */
function fakeLinks(table) {
  const calls = [];
  const gh = (args) => {
    const path = args[args.length - 1];
    calls.push(path);
    if (!(path in table)) throw new Error('HTTP 404');
    return JSON.stringify(table[path]);
  };
  gh.calls = calls;
  return gh;
}

test('Scenario: Dependency completed / open / not planned / unreadable - external references are sorted into completed and unreadable', () => {
  const links = fakeLinks({
    'repos/acme/api/issues/12': { state: 'closed', state_reason: 'completed' },
    'repos/acme/api/issues/13': { state: 'open' },
    'repos/acme/api/issues/14': { state: 'closed', state_reason: 'not_planned' },
  });
  const body = 'Depends-on: acme/api#12, acme/api#13, acme/api#14, acme/api#15';
  const state = gather({ gh: fakeGh(linkedWorld(body)), ghLinks: links, repo: REPO, config: LINKED });
  assert.deepEqual(state.completedExternal, ['acme/api#12']);
  assert.deepEqual(state.unreadable, ['acme/api#15'], 'a 404 is unreadable; open and not planned are simply not completed');
  assert.deepEqual(state.completed, []);
});

test('Scenario: The notice of an unreadable dependency carries the answer of GitHub - gather keeps the status and message, bounded and harmless', () => {
  const token = `ghp_${'a'.repeat(36)}`;
  const errors = {
    12: { message: 'Command failed: gh api repos/acme/api/issues/12', stderr: '* Request to https://api.github.com\n> Authorization: token ****\ngh: Not Found (HTTP 404)\n' },
    13: { message: 'Command failed', stderr: `gh: Blocked @acme/all <!-- relevo:stalled --> #7 [x](https://evil.example) ${token} ${'long '.repeat(80)}(HTTP 403)\n` },
    14: { message: 'Command failed: gh api repos/acme/api/issues/14', stderr: 'error connecting to api.github.com\ncheck your internet connection\n' },
  };
  const links = (args) => {
    const failure = errors[args.at(-1).split('/').at(-1)];
    throw Object.assign(new Error(failure.message), { stderr: failure.stderr });
  };
  const state = gather({ gh: fakeGh(linkedWorld('Depends-on: acme/api#12, acme/api#13, acme/api#14')), ghLinks: links, repo: REPO, config: LINKED });
  const answers = state.unreadableAnswers;
  assert.deepEqual(answers['acme/api#12'], { status: '404', message: 'Not Found' });
  assert.deepEqual(answers['acme/api#14'], { status: null, message: 'error connecting to api.github.com' });
  const { status, message } = answers['acme/api#13'];
  assert.equal(status, '403');
  assert.match(message, /^Blocked acme\/all/);
  assert.ok(message.length <= 160, 'bounded');
  assert.doesNotMatch(message, /[\n@<>#!\[\]`]|:\/\/|ghp_/);
});

test('Scenario: Repository not linked - a repository outside links is never asked', () => {
  const links = fakeLinks({});
  const gh = fakeGh(linkedWorld('Depends-on: other/repo#4'));
  const state = gather({ gh, ghLinks: links, repo: REPO, config: LINKED });
  assert.deepEqual(links.calls, []);
  assert.ok(!gh.calls.some((c) => c.join(' ').includes('other/repo')), 'not with the ordinary client either');
  assert.deepEqual([state.completedExternal, state.unreadable], [[], []]);
});

test('one request per distinct reference, and the own repository in full is a local read through the ordinary client', () => {
  const links = fakeLinks({ 'repos/acme/api/issues/12': { state: 'closed', state_reason: 'completed' } });
  const world = linkedWorld('Depends-on: acme/api#12, acme/api#12, acme/app#7');
  world.issueDetails = { 7: { number: 7, state: 'closed', state_reason: 'completed' } };
  const state = gather({ gh: fakeGh(world), ghLinks: links, repo: REPO, config: LINKED });
  assert.deepEqual(links.calls, ['repos/acme/api/issues/12']);
  assert.deepEqual(state.completed, [7]);
  assert.deepEqual(state.completedExternal, ['acme/api#12']);
});

test('without a separate client the ordinary one reads public linked repositories', () => {
  const world = linkedWorld('Depends-on: acme/api#12');
  const gh = fakeGh(world);
  const state = gather({ gh, repo: REPO, config: LINKED });
  assert.deepEqual(state.unreadable, ['acme/api#12'], 'the fake ordinary client has no such issue');
  assert.ok(gh.calls.some((c) => c.join(' ').includes('repos/acme/api/issues/12')));
});

test('the client for linked repositories uses GH_LINKS_TOKEN as the token, and the ordinary environment without it', () => {
  const seen = [];
  const run = (cmd, args, options) => { seen.push({ cmd, args, env: options.env }); return '{}'; };
  realGhLinks({ env: { GH_TOKEN: 'push-token', GH_LINKS_TOKEN: 'read-token', PATH: '/bin' }, run })(['api', 'x']);
  assert.equal(seen[0].env.GH_TOKEN, 'read-token');
  assert.equal(seen[0].env.PATH, '/bin');
  realGhLinks({ env: { GH_TOKEN: 'push-token' }, run })(['api', 'x']);
  assert.equal(seen[1].env, undefined, 'the environment of the process is used as it is');
  assert.equal(seen[0].cmd, 'gh');
});

test('Scenario: gather reads a build-failed issue only for a retry, only the retried one, and the permission of the person', () => {
  const world = {
    issuesByLabel: { 'relevo:build-failed': [rawIssue(67, ['relevo:build-failed']), rawIssue(68, ['relevo:build-failed'])] },
    timeline: {},
    permissions: { 'persona-a': 'write' },
    issueDetails: {},
  };
  const without = gather({ gh: fakeGh(world), repo: REPO, config });
  assert.deepEqual(without.issues, [], 'without a retry build-failed is not read');
  const state = gather({ gh: fakeGh(world), repo: REPO, config, retry: { issue: 67, by: 'persona-a' } });
  assert.deepEqual(state.issues.map((i) => i.number), [67]);
  assert.equal(state.permissions['persona-a'], 'write');
  const decision = planGo({ config, repo: REPO, ...state, retry: { issue: 67, by: 'persona-a' } }).decisions[0];
  assert.equal(decision.action, 'start');
  assert.deepEqual(decision.labels, { add: ['relevo:building'], remove: ['relevo:build-failed'] });
});

test('gather reads the states after built as issues that are not candidates, and the marker of the wait for a shared file', () => {
  const marker = (file, other) => `<!-- relevo:shared-wait file=${encodeURIComponent(file)} issue=${other} -->`;
  const world = {
    issuesByLabel: {
      'relevo:queued': [rawIssue(15, ['relevo:queued'])],
      'relevo:in-review': [rawIssue(12, ['relevo:in-review'])],
      'relevo:pr-open': [rawIssue(13, ['relevo:pr-open'])],
      'relevo:changes-requested': [rawIssue(14, ['relevo:changes-requested'])],
    },
    timeline: {
      15: [
        labeled('relevo:ready', 'persona-a', '2026-10-14T08:00:00Z'),
        { event: 'commented', body: marker('router.ts', 11), created_at: '2026-10-14T09:00:00Z' },
        { event: 'commented', body: 'a person writes', created_at: '2026-10-14T09:30:00Z' },
        { event: 'commented', body: `later\n${marker('src/nav/items.ts', 12)}`, created_at: '2026-10-14T10:00:00Z' },
      ],
    },
    permissions: { 'persona-a': 'write' },
    issueDetails: {},
  };
  const state = gather({ gh: fakeGh(world), repo: REPO, config });
  assert.deepEqual(state.issues.map((i) => i.number).sort((a, b) => a - b), [12, 13, 14, 15]);
  assert.deepEqual(state.issues.find((i) => i.number === 15).shared_wait, { file: 'src/nav/items.ts', other: 12, at: '2026-10-14T10:00:00Z' });
  assert.equal(state.issues.find((i) => i.number === 12).shared_wait, null);
  assert.equal(state.issues.find((i) => i.number === 12).ready_at, null, 'an issue in review is not a candidate: its timeline is not read');
});

test('the marker of a wait round-trips, and a comment without one gives nothing', async () => {
  const { sharedWaitMarker, readSharedWaitMarker, lastSharedWait } = await import('../scripts/lib/shared-wait.mjs');
  assert.deepEqual(readSharedWaitMarker(sharedWaitMarker('src/a b/router.ts', 7)), { file: 'src/a b/router.ts', other: 7 });
  assert.equal(readSharedWaitMarker('no marker here'), null);
  assert.equal(lastSharedWait([{ event: 'commented', body: 'x' }, { event: 'labeled' }]), null);
  assert.equal(lastSharedWait(undefined), null);
});

// ---------- The minutes of the recent builds, for the queue comment (issue #127)

import { readRecentBuilds } from '../scripts/lib/github.mjs';

const at = (minute) => `2026-10-14T10:${String(minute).padStart(2, '0')}:00Z`;
function runsGh({ runs, jobs, fail = null }) {
  const calls = [];
  const gh = (args) => {
    calls.push(args[args.length - 1]);
    if (fail) throw new Error(fail);
    const path = args[args.length - 1];
    if (path.includes('/workflows/relevo-go.yml/runs')) return JSON.stringify({ workflow_runs: runs.map((id) => ({ id })) });
    const id = Number(path.match(/runs\/(\d+)\/jobs/)[1]);
    return JSON.stringify({ jobs: jobs[id] ?? [] });
  };
  gh.calls = calls;
  return gh;
}
const job = (name, start, end, conclusion = 'success') => ({ name, conclusion, started_at: start === null ? null : at(start), completed_at: end === null ? null : at(end) });

test('readRecentBuilds: the minutes of the build job of the last completed runs, and nothing for a run that only decided', () => {
  const gh = runsGh({ runs: [1, 2, 3, 4, 5], jobs: {
    1: [job('decide', 0, 1), job('build', 1, 31)],
    2: [job('decide', 0, 1), job('build', 1, 21, 'failure')],
    3: [job('decide', 0, 1), job('build', null, null, 'skipped')],
    4: [job('decide', 0, 1)],
    5: [job('build', 2, 3, 'cancelled'), job('build', 1, 6)],
  } });
  assert.deepEqual(readRecentBuilds({ gh, repo: REPO }), [30, 20, 5]);
  assert.match(gh.calls[0], /repos\/acme\/app\/actions\/workflows\/relevo-go\.yml\/runs\?status=completed&per_page=30$/);
});

test('readRecentBuilds: runs that only decided do not push the builds out of the window, and it stops at ten builds', () => {
  // 25 runs that only decided, then 12 builds: all of the 37 are asked for as far as the window of 30 allows.
  const ids = Array.from({ length: 30 }, (_, i) => i + 1);
  const jobs = Object.fromEntries(ids.map((id) => [id, id <= 20 ? [job('decide', 0, 1)] : [job('decide', 0, 1), job('build', 1, 1 + (id - 20))]]));
  const gh = runsGh({ runs: ids, jobs });
  const minutes = readRecentBuilds({ gh, repo: REPO });
  assert.deepEqual(minutes, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'ten builds, the ones of the most recent runs of the window');
  assert.equal(gh.calls.filter((c) => c.includes('/jobs')).length, 30, 'it asked for the jobs of runs 1 to 30 only until ten builds were found');
  const few = readRecentBuilds({ gh: runsGh({ runs: ids, jobs: { 29: [job('build', 0, 5)] } }), repo: REPO });
  assert.deepEqual(few, [5], 'fewer than ten builds in the window is what was found');
});

test('readRecentBuilds: a request for the jobs of one run that fails leaves that run out, and the builds of the others are kept', () => {
  const jobs = { 1: [job('build', 0, 5)], 3: [job('build', 0, 7)] };
  const base = runsGh({ runs: [1, 2, 3], jobs });
  const gh = (args) => {
    if (args[args.length - 1].includes('/runs/2/jobs')) throw new Error('HTTP 502');
    return base(args);
  };
  assert.deepEqual(readRecentBuilds({ gh, repo: REPO }), [5, 7]);
  // When every request for the jobs fails there is nothing to report: unknown, not an empty list that reads as "no builds".
  const allFail = (args) => { if (args[args.length - 1].includes('/jobs')) throw new Error('HTTP 403'); return base(args); };
  assert.equal(readRecentBuilds({ gh: allFail, repo: REPO }), null);
});

test('readRecentBuilds: no runs is an empty list, an unreadable repository (no actions: read) is null', () => {
  assert.deepEqual(readRecentBuilds({ gh: runsGh({ runs: [], jobs: {} }), repo: REPO }), []);
  assert.equal(readRecentBuilds({ gh: runsGh({ runs: [1], jobs: {}, fail: 'HTTP 403: Resource not accessible by integration' }), repo: REPO }), null);
  assert.equal(readRecentBuilds({ gh: () => 'not json', repo: REPO }), null);
});

test('gather hands the plan a reader of the recent builds that makes no request until it is called', () => {
  const world = { issuesByLabel: {}, timeline: {}, permissions: {}, issueDetails: {} };
  const gh = fakeGh(world);
  const state = gather({ gh, repo: REPO, config });
  assert.equal(typeof state.recentBuilds, 'function');
  assert.ok(!gh.calls.some((c) => c.join(' ').includes('/actions/')), 'nothing is read from the workflow runs while gathering');
});

// --- split-ready-and-go: what the planner reads ---

const renamed = (at, by = 'persona-a') => ({ event: 'renamed', actor: { login: by }, created_at: at, rename: { from: 'a', to: 'b' } });

test('gather gives each candidate go_by and go_at from the last labeled event of go, and its author permission', () => {
  const world = {
    issuesByLabel: { 'relevo:ready': [rawIssue(1, ['relevo:ready', 'relevo:go']), rawIssue(2, ['relevo:ready'])] },
    timeline: {
      1: [
        labeled('relevo:ready', 'persona-a', '2026-10-14T08:00:00Z'),
        labeled('relevo:go', 'stranger', '2026-10-14T08:30:00Z'),
        labeled('relevo:go', 'persona-d', '2026-10-14T09:00:00Z'),
      ],
      2: [labeled('relevo:ready', 'persona-a', '2026-10-14T08:00:00Z')],
    },
    permissions: { 'persona-a': 'write', 'persona-d': 'write' },
    issueDetails: {},
  };
  const state = gather({ gh: fakeGh(world), repo: REPO, config });
  const one = state.issues.find((i) => i.number === 1);
  assert.equal(one.go_by, 'persona-d');
  assert.equal(one.go_at, '2026-10-14T09:00:00Z');
  const two = state.issues.find((i) => i.number === 2);
  assert.equal(two.go_by, null);
  assert.equal(two.go_at, null);
  assert.equal(state.permissions['persona-d'], 'write');
});

test('gather gives title_edited_at from the last renamed event, and null when the title never changed', () => {
  const world = {
    issuesByLabel: { 'relevo:ready': [rawIssue(1, ['relevo:ready']), rawIssue(2, ['relevo:ready'])] },
    timeline: {
      1: [renamed('2026-10-13T08:00:00Z'), labeled('relevo:ready', 'persona-a', '2026-10-14T08:00:00Z'), renamed('2026-10-15T08:00:00Z')],
      2: [labeled('relevo:ready', 'persona-a', '2026-10-14T08:00:00Z')],
    },
    permissions: { 'persona-a': 'write' },
    issueDetails: {},
  };
  const state = gather({ gh: fakeGh(world), repo: REPO, config });
  assert.equal(state.issues.find((i) => i.number === 1).title_edited_at, '2026-10-15T08:00:00Z');
  assert.equal(state.issues.find((i) => i.number === 2).title_edited_at, null);
});

test('gather gives local_by for a building issue with local, and nothing for a cloud build', () => {
  const world = {
    issuesByLabel: { 'relevo:building': [rawIssue(1, ['relevo:building', 'relevo:local']), rawIssue(2, ['relevo:building'])] },
    timeline: { 1: [labeled('relevo:building', 'persona-c', '2026-10-14T08:00:00Z'), labeled('relevo:local', 'persona-c', '2026-10-14T08:00:01Z')] },
    permissions: {},
    issueDetails: {},
  };
  const gh = fakeGh(world);
  const state = gather({ gh, repo: REPO, config });
  assert.equal(state.issues.find((i) => i.number === 1).local_by, 'persona-c');
  assert.equal(state.issues.find((i) => i.number === 2).local_by, null);
  assert.ok(!gh.calls.some((c) => c.join(' ').includes('/issues/2/timeline')), 'a cloud build needs no timeline');
});

test('an issue named by --only that carries go is read whatever its state', () => {
  const world = {
    issuesByLabel: {},
    timeline: { 5: [labeled('relevo:go', 'persona-a', '2026-10-14T08:00:00Z')] },
    permissions: { 'persona-a': 'write' },
    issueDetails: { 5: rawIssue(5, ['relevo:build-failed', 'relevo:go']) },
  };
  const state = gather({ gh: fakeGh(world), repo: REPO, config, only: 5 });
  const five = state.issues.find((i) => i.number === 5);
  assert.ok(five, 'the issue of --only is read');
  assert.deepEqual(five.labels, ['relevo:build-failed', 'relevo:go']);
  assert.equal(five.go_by, 'persona-a');
  assert.equal(state.permissions['persona-a'], 'write');
});

test('an issue named by --only with no lifecycle label (a draft) is read too', () => {
  const world = { issuesByLabel: {}, timeline: {}, permissions: {}, issueDetails: { 6: rawIssue(6, ['relevo:go']) } };
  const state = gather({ gh: fakeGh(world), repo: REPO, config, only: 6 });
  assert.deepEqual(state.issues.find((i) => i.number === 6).labels, ['relevo:go']);
});

test('the person who runs a local build is looked up with the others', () => {
  const world = {
    issuesByLabel: { 'relevo:ready': [rawIssue(1, ['relevo:ready'])] },
    timeline: { 1: [labeled('relevo:ready', 'persona-a', '2026-10-14T08:00:00Z')] },
    permissions: { 'persona-a': 'write', 'persona-e': 'read' },
    issueDetails: {},
  };
  const state = gather({ gh: fakeGh(world), repo: REPO, config, only: 1, person: 'persona-e' });
  assert.equal(state.permissions['persona-e'], 'read');
});

test('readLastEdited: a body edited gives its time, and asks GitHub with one GraphQL query for that issue', () => {
  const calls = [];
  const gh = (args) => { calls.push(args); return JSON.stringify({ data: { repository: { issue: { lastEditedAt: '2026-10-15T08:00:00Z' } } } }); };
  assert.deepEqual(readLastEdited({ gh, repo: REPO, number: 42, env: {} }), { ok: true, at: '2026-10-15T08:00:00Z' });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].slice(0, 2), ['api', 'graphql']);
  assert.ok(calls[0].includes('owner=acme') && calls[0].includes('name=app') && calls[0].includes('number=42'));
  assert.ok(calls[0].some((a) => a.includes('lastEditedAt')));
});

test('readLastEdited: an issue never edited gives null, which is not a failure', () => {
  const gh = () => JSON.stringify({ data: { repository: { issue: { lastEditedAt: null } } } });
  assert.deepEqual(readLastEdited({ gh, repo: REPO, number: 42, env: {} }), { ok: true, at: null });
});

test('readLastEdited: a failed request is a failure, never "not edited", and it does not throw', () => {
  const gh = () => { throw new Error('HTTP 403: Resource not accessible by integration\nmore'); };
  const r = readLastEdited({ gh, repo: REPO, number: 42, env: {} });
  assert.equal(r.ok, false);
  assert.match(r.reason, /HTTP 403/);
  assert.equal('at' in r, false);
});

test('readLastEdited: a malformed answer is a failure, never "not edited"', () => {
  const answers = [
    'not json',
    JSON.stringify({}),
    JSON.stringify({ data: { repository: null } }),
    JSON.stringify({ data: { repository: { issue: {} } } }),
    JSON.stringify({ data: { repository: { issue: { lastEditedAt: 'yesterday' } } } }),
    JSON.stringify({ data: { repository: { issue: { lastEditedAt: 12 } } } }),
    JSON.stringify({ errors: [{ message: 'Could not resolve to an Issue' }] }),
  ];
  answers.forEach((answer) => {
    const r = readLastEdited({ gh: () => answer, repo: REPO, number: 42, env: {} });
    assert.equal(r.ok, false, answer);
    assert.ok(r.reason.length > 0);
  });
  assert.equal(readLastEdited({ gh: () => '{}', repo: 'nope', number: 42 }).ok, false, 'a repository without owner');
});

test('titleEditedAt takes the last renamed event', () => {
  assert.equal(titleEditedAt([renamed('2026-10-13T08:00:00Z'), renamed('2026-10-14T08:00:00Z')]), '2026-10-14T08:00:00Z');
  assert.equal(titleEditedAt([labeled('relevo:ready', 'a', '2026-10-13T08:00:00Z')]), null);
});

test('applyDecisions applies nothing for a report, even with --claim', () => {
  const calls = [];
  const report = { issue: 42, action: 'report', report: 'blocked', reason: 'waiting for #12', labels: { add: ['relevo:blocked'], remove: [] }, comment: { kind: 'blocked_notice', data: {} }, assign: null };
  assert.deepEqual(applyDecisions([report], { gh: (a) => calls.push(a), repo: REPO, config, includeStart: true }), []);
  assert.equal(calls.length, 0);
});

test('applyDecisions carries out the claim of a local build: building and local in one edit', () => {
  const calls = [];
  const start = { issue: 42, action: 'start', labels: { add: ['relevo:building', 'relevo:local'], remove: ['relevo:ready'] }, comment: null, assign: null };
  applyDecisions([start], { gh: (a) => calls.push(a), repo: REPO, config, includeStart: true });
  assert.deepEqual(calls, [['issue', 'edit', '42', '--repo', REPO, '--add-label', 'relevo:building', '--add-label', 'relevo:local', '--remove-label', 'relevo:ready']]);
});

test('readLastEdited in a web session: reads updated_at over REST, with no GraphQL, and marks it as any change', () => {
  const calls = [];
  const gh = (args) => { calls.push(args); return JSON.stringify({ number: 42, updated_at: '2026-10-15T08:00:00Z' }); };
  assert.deepEqual(readLastEdited({ gh, repo: REPO, number: 42, env: { CLAUDE_CODE_REMOTE: 'true' } }), { ok: true, at: '2026-10-15T08:00:00Z', any_change: true });
  assert.deepEqual(calls, [['api', 'repos/acme/app/issues/42']]);
});

test('readLastEdited in a web session: a failed or malformed read is a failure, never "not changed"', () => {
  const env = { CLAUDE_CODE_REMOTE: 'true' };
  const refused = readLastEdited({ gh: () => { throw new Error('HTTP 404: Not Found'); }, repo: REPO, number: 42, env });
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /HTTP 404/);
  assert.equal(readLastEdited({ gh: () => '{}', repo: REPO, number: 42, env }).ok, false);
});

// --- the record of the approved text, read in a session on the web

const WEB = { CLAUDE_CODE_REMOTE: 'true' };
const APPROVED = { title: 'Counter', body: 'Count.', readyAt: '2026-10-15T08:00:00Z' };
const recordOf = (over = {}) => ({
  user: { login: 'github-actions[bot]', type: 'Bot' }, created_at: '2026-10-15T08:00:20Z', updated_at: '2026-10-15T08:00:20Z',
  body: `<!-- relevo:approved-text hash=${issueHash(APPROVED)} at=${APPROVED.readyAt} -->\nRecorded.`, ...over,
});
const readRecord = (comments, approved = APPROVED) => {
  const calls = [];
  const gh = (args) => {
    calls.push(args.at(-1));
    return args.at(-1).includes('/comments') ? JSON.stringify([comments]) : JSON.stringify({ number: 42, updated_at: '2026-10-15T08:00:20Z' });
  };
  const read = readLastEdited({ gh, repo: REPO, number: 42, env: WEB, approved });
  return { read, calls };
};

test('readLastEdited in a web session: says whether the record matches, reading the comments after the issue', () => {
  const { read, calls } = readRecord([recordOf()]);
  assert.deepEqual(read, { ok: true, at: '2026-10-15T08:00:20Z', any_change: true, record: 'match' });
  assert.deepEqual(calls, ['repos/acme/app/issues/42', 'repos/acme/app/issues/42/comments?per_page=100']);
  assert.equal(readRecord([recordOf()], { ...APPROVED, body: 'Count twice.' }).read.record, 'mismatch');
});

test('readLastEdited in a web session: the latest ready decides which record counts', () => {
  assert.equal(readRecord([recordOf()], { ...APPROVED, readyAt: '2026-10-16T08:00:00Z' }).read.record, 'none');
});

test('readLastEdited in a web session: comments that cannot be read are no record, and a match needs no last change', () => {
  const noComments = (args) => {
    if (args.at(-1).includes('/comments')) throw new Error('HTTP 502');
    return JSON.stringify({ updated_at: '2026-10-15T09:00:00Z' });
  };
  assert.equal(readLastEdited({ gh: noComments, repo: REPO, number: 42, env: WEB, approved: APPROVED }).record, 'none');
  const noIssue = (args) => {
    if (args.at(-1).includes('/comments')) return JSON.stringify([[recordOf()]]);
    throw new Error('HTTP 502');
  };
  const read = readLastEdited({ gh: noIssue, repo: REPO, number: 42, env: WEB, approved: APPROVED });
  assert.deepEqual([read.ok, read.record], [false, 'match']);
});
