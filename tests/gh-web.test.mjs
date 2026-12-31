import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canEditIssue } from '../scripts/lib/can-edit-issue.mjs';
import { describeFailure, findRepo, githubAccess, isRemote, main, parseArgs, redact, repoFromUrl, shapeIssue } from '../scripts/lib/gh-web.mjs';

const fixture = (name) => readFileSync(new URL(`./fixtures/rest/${name}.json`, import.meta.url), 'utf8');
const REMOTE = { CLAUDE_CODE_REMOTE: 'true', GH_TOKEN: 'ghp_secrettokenvalue123456' };
const REPO = 'elalfner/relevo-sandbox';

// A fake `gh api` that answers from the recordings of a real web session and records what it was asked.
function world(extra = {}) {
  const calls = [];
  const api = (args, input) => {
    calls.push({ args, input });
    const path = args.find((a) => /^(repos|search|user)/.test(a));
    const method = args.includes('-X') ? args[args.indexOf('-X') + 1] : 'GET';
    if (extra[`${method} ${path}`]) {
      const answer = extra[`${method} ${path}`];
      if (answer instanceof Error) throw answer;
      return typeof answer === 'string' ? answer : JSON.stringify(answer);
    }
    const slurp = args.includes('--slurp');
    const wrap = (text) => (slurp ? `[${text}]` : text);
    if (path === `repos/${REPO}`) return fixture('repo');
    if (path === `repos/${REPO}/issues/20`) return fixture('issue');
    if (path.startsWith(`repos/${REPO}/issues/20/comments`)) return wrap(fixture('comments'));
    if (path.startsWith(`repos/${REPO}/issues?`)) return wrap(fixture('issues-list'));
    if (path === 'search/issues') return wrap(fixture('search'));
    throw Object.assign(new Error('Command failed'), { stderr: `gh: Not Found (HTTP 404)`, stdout: '{"message":"Not Found"}' });
  };
  return { api, calls };
}

function run(argv, { env = REMOTE, w = world(), files = {}, git = () => 'https://github.com/elalfner/relevo-sandbox\n' } = {}) {
  const out = [];
  const err = [];
  const passed = [];
  const code = main(argv, {
    env,
    api: w.api,
    git,
    passthrough: (args) => { passed.push(args); return 7; },
    readFile: (p) => { if (!(p in files)) throw new Error(`no ${p}`); return files[p]; },
    out: (t) => out.push(t),
    err: (t) => err.push(t),
  });
  return { code, out: out.join(''), err: err.join(''), passed, calls: w.calls };
}

// ---- web-sessions: the commands work over REST in a remote session

test('Scenario: Reading an issue - fields and comments over REST, no GraphQL request', () => {
  const r = run(['issue', 'view', '20', '--json', 'number,title,body,state,labels,assignees,milestone,comments']);
  assert.equal(r.code, 0);
  const issue = JSON.parse(r.out);
  assert.equal(issue.number, 20);
  assert.equal(issue.state, 'CLOSED');
  assert.deepEqual(issue.labels.map((l) => l.name), ['relevo:built']);
  assert.deepEqual(issue.assignees, [{ login: 'elalfner' }]);
  assert.deepEqual(issue.milestone, { number: 1, title: 'Pilot 1' });
  assert.equal(issue.comments.length, 1);
  assert.equal(typeof issue.comments[0].body, 'string');
  assert.ok(r.calls.every((c) => c.args[0] === 'api' && !c.args.includes('graphql')));
});

test('only the fields asked for are returned, and --jq with a path prints the raw value', () => {
  assert.deepEqual(Object.keys(JSON.parse(run(['issue', 'view', '20', '--json', 'title,url']).out)), ['title', 'url']);
  const jq = run(['issue', 'view', '20', '--json', 'title', '-q', '.title']);
  assert.equal(jq.out, 'Show a message when the counter reaches ten\n');
  assert.equal(run(['issue', 'view', '20', '--json', 'labels', '--jq', '.labels[].name']).out, 'relevo:built\n');
});

test('without --json the issue is shown as text, with its comments on request', () => {
  const plain = run(['issue', 'view', '20', '--comments']);
  assert.match(plain.out, /^title:\tShow a message/);
  assert.match(plain.out, /commented/);
  assert.doesNotMatch(run(['issue', 'view', '20']).out, /commented/);
});

test('Scenario: Looking for similar issues - the search is limited and keeps number, title and labels', () => {
  const r = run(['issue', 'list', '--state', 'open', '--search', 'counter', '--json', 'number,title,labels', '--limit', '1']);
  assert.equal(r.code, 0);
  const found = JSON.parse(r.out);
  assert.equal(found.length, 1);
  assert.deepEqual(Object.keys(found[0]), ['number', 'title', 'labels']);
  const q = r.calls[0].args[r.calls[0].args.indexOf('-f') + 1];
  assert.match(q, /^q=counter repo:elalfner\/relevo-sandbox is:issue state:open$/);
});

test('a list drops the pull requests, as gh does, and honours --limit', () => {
  const all = JSON.parse(run(['issue', 'list', '--state', 'all', '--json', 'number']).out);
  assert.deepEqual(all.map((i) => i.number), [66], 'issues 68 and 67 of the recording are pull requests');
  assert.equal(run(['issue', 'list', '--state', 'all', '--limit', '0']).code, 1);
  assert.match(run(['issue', 'list', '--state', 'weird']).err, /--state must be/);
});

const MILESTONES = `GET repos/${REPO}/milestones?state=all&per_page=100`;
const CREATE = `POST repos/${REPO}/issues`;
const SET_MILESTONE = `PATCH repos/${REPO}/issues/99`;
const CREATED = { html_url: 'https://github.com/elalfner/relevo-sandbox/issues/99', number: 99 };
const writesOf = (calls) => calls.filter((c) => c.args.includes('-X')).map((c) => [c.args[2], c.args[3], JSON.parse(c.input)]);

test('Scenario: Creating with a milestone - created without it, a second call sets it, the URL comes back', () => {
  const w = world({ [MILESTONES]: [[{ number: 3, title: 'Pilot 2' }, { number: 1, title: 'Pilot 1' }]], [CREATE]: CREATED, [SET_MILESTONE]: CREATED });
  const r = run(['issue', 'create', '--title', 'Web test', '--body-file', 'draft.md', '--milestone', 'Pilot 2', '--assignee', 'elalfner'], { w, files: { 'draft.md': '## Summary\nx\n' } });
  assert.equal(r.code, 0);
  assert.equal(r.out, 'https://github.com/elalfner/relevo-sandbox/issues/99\n');
  assert.equal(r.err, '');
  assert.deepEqual(writesOf(r.calls), [
    ['POST', `repos/${REPO}/issues`, { title: 'Web test', body: '## Summary\nx\n', assignees: ['elalfner'] }],
    ['PATCH', `repos/${REPO}/issues/99`, { milestone: 3 }],
  ]);
});

const refusedMilestone = () => Object.assign(new Error('Command failed'), {
  stderr: 'gh: Validation Failed (HTTP 422)', stdout: `{"message":"Validation Failed for ${REMOTE.GH_TOKEN}"}`,
});

test('Scenario: Setting the milestone fails - the issue stays, its link is given and the person is told what, why and how', () => {
  const w = world({ [MILESTONES]: [[{ number: 3, title: 'Pilot 2' }]], [CREATE]: CREATED, [SET_MILESTONE]: refusedMilestone() });
  const r = run(['issue', 'create', '--title', 'T', '--body', 'b', '--milestone', 'Pilot 2'], { w });
  assert.equal(r.code, 0);
  assert.equal(r.out, 'https://github.com/elalfner/relevo-sandbox/issues/99\n');
  assert.match(r.err, /milestone "Pilot 2" is missing: HTTP 422: Validation Failed for \*\*\*\n/);
  assert.match(r.err, /gh api -X PATCH repos\/elalfner\/relevo-sandbox\/issues\/99 -F milestone=3\n/);
  assert.equal(r.err.includes(REMOTE.GH_TOKEN), false);
  assert.deepEqual(writesOf(r.calls).map((c) => c[0]), ['POST', 'PATCH'], 'the issue is neither deleted nor created again');
});

test('Scenario: The milestone does not exist - no issue is created and the message is the same', () => {
  const w = world({ [MILESTONES]: [[{ number: 1, title: 'Pilot 1' }]] });
  const r = run(['issue', 'create', '--title', 'T', '--body', 'b', '--milestone', 'Nope'], { w });
  assert.equal(r.code, 1);
  assert.equal(r.err, `no milestone "Nope" in ${REPO}; the issue was not created\n`);
  assert.deepEqual(writesOf(r.calls), []);
});

test('Scenario: No milestone - one call creates the issue', () => {
  const w = world({ [CREATE]: CREATED });
  const r = run(['issue', 'create', '--title', 'T', '--body', 'b'], { w });
  assert.equal(r.code, 0);
  assert.equal(r.calls.length, 1);
  assert.deepEqual(writesOf(r.calls), [['POST', `repos/${REPO}/issues`, { title: 'T', body: 'b' }]]);
});

test('Scenario: Changing the labels of an issue - one added, one removed, the others untouched', () => {
  const w = world({
    'PATCH repos/elalfner/relevo-sandbox/issues/5': { html_url: 'https://github.com/elalfner/relevo-sandbox/issues/5' },
    'POST repos/elalfner/relevo-sandbox/issues/5/labels': [],
    'DELETE repos/elalfner/relevo-sandbox/issues/5/labels/relevo%3Aneeds-spec': '',
  });
  const r = run(['issue', 'edit', '5', '--body-file', 'new.md', '--add-label', 'relevo:ready', '--remove-label', 'relevo:needs-spec'], { w, files: { 'new.md': 'new text' } });
  assert.equal(r.code, 0);
  assert.equal(r.out, 'https://github.com/elalfner/relevo-sandbox/issues/5\n');
  const sent = r.calls.map((c) => `${c.args[c.args.indexOf('-X') + 1] ?? 'GET'} ${c.args.find((a) => a.startsWith('repos/'))}`);
  assert.deepEqual(sent, ['PATCH repos/elalfner/relevo-sandbox/issues/5', 'POST repos/elalfner/relevo-sandbox/issues/5/labels', 'DELETE repos/elalfner/relevo-sandbox/issues/5/labels/relevo%3Aneeds-spec']);
  assert.deepEqual(JSON.parse(r.calls[0].input), { body: 'new text' });
  assert.deepEqual(JSON.parse(r.calls[1].input), { labels: ['relevo:ready'] });
});

test('removing a label the issue does not carry is not an error', () => {
  const gone = Object.assign(new Error('x'), { stderr: 'gh: Label does not exist (HTTP 404)', stdout: '{"message":"Label does not exist"}' });
  const w = world({ 'DELETE repos/elalfner/relevo-sandbox/issues/5/labels/x': gone });
  assert.equal(run(['issue', 'edit', '5', '--remove-label', 'x'], { w }).code, 0);
});

test('Scenario: A linked repository - --repo decides where the command acts', () => {
  const r = run(['issue', 'view', '20', '--repo', 'other/repo', '--json', 'title']);
  assert.equal(r.code, 1);
  assert.match(r.calls[0].args.join(' '), /repos\/other\/repo\/issues\/20/);
});

test('repo view reads the repository over REST and label create falls back to an update with --force', () => {
  assert.equal(run(['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']).out, `${REPO}\n`);
  const exists = Object.assign(new Error('x'), { stderr: 'gh: Validation Failed (HTTP 422)', stdout: '{"message":"Validation Failed"}' });
  const w = world({ 'POST repos/elalfner/relevo-sandbox/labels': exists, 'PATCH repos/elalfner/relevo-sandbox/labels/relevo%3Aready': {} });
  const r = run(['label', 'create', 'relevo:ready', '--color', '#0e8a16', '--description', 'ready', '--force'], { w });
  assert.equal(r.code, 0);
  const patch = r.calls.find((c) => c.args.includes('PATCH'));
  assert.deepEqual(JSON.parse(patch.input), { color: '0e8a16', description: 'ready' });
  assert.equal(run(['label', 'create', 'x'], { w }).code, 1, 'without --force an existing label is an error');
});

test('label edit sends only the description, and refuses to rename or recolor', () => {
  const w = world({ 'PATCH repos/elalfner/relevo-sandbox/labels/relevo%3Abuilt': {} });
  const r = run(['label', 'edit', 'relevo:built', '--repo', REPO, '--description', 'Next: /relevo:review <n>'], { w });
  assert.equal(r.code, 0);
  assert.equal(r.calls.length, 1);
  assert.deepEqual(JSON.parse(r.calls[0].input), { description: 'Next: /relevo:review <n>' });
  for (const flag of ['--color', '--name']) {
    const refused = run(['label', 'edit', 'relevo:built', flag, 'x'], { w: world() });
    assert.equal(refused.code, 1, flag);
    assert.deepEqual(refused.calls, [], flag);
  }
  assert.equal(run(['label', 'edit', 'relevo:built'], { w: world() }).code, 1, 'nothing to change');
});

// ---- web-sessions: outside a remote session nothing changes

test('Scenario: A terminal - the arguments reach gh unchanged and its exit code comes back', () => {
  const argv = ['issue', 'view', '42', '--json', 'title,body', '--weird-flag', 'x'];
  const r = run(argv, { env: {} });
  assert.deepEqual(r.passed, [argv]);
  assert.equal(r.code, 7);
  assert.deepEqual(r.calls, []);
  assert.equal(r.out, '');
  assert.equal(isRemote({ CLAUDE_CODE_REMOTE: 'false' }), false);
  const create = ['issue', 'create', '--title', 'T', '--body-file', 'draft.md', '--milestone', 'Pilot 2'];
  const made = run(create, { env: {} });
  assert.deepEqual(made.passed, [create], 'the GitHub CLI creates the issue with its milestone');
  assert.deepEqual(made.calls, []);
});

// ---- web-sessions: the shape is the one gh gives

test('Scenario: The state of an issue - open becomes OPEN', () => {
  assert.equal(shapeIssue({ number: 1, title: 't', state: 'open' }).state, 'OPEN');
  assert.equal(shapeIssue({ number: 1, title: 't', state: 'closed' }).state, 'CLOSED');
});

test('an asked-for field with no value is present and empty, not missing', () => {
  const shaped = shapeIssue({ number: 1, title: 't', state: 'open', body: null, labels: [], assignees: [], milestone: null });
  assert.equal(shaped.body, '');
  assert.deepEqual(shaped.labels, []);
  assert.equal(shaped.milestone, null);
});

test('Scenario: A script that decides on the labels reaches the same decision with the REST output', () => {
  const rest = JSON.parse(run(['issue', 'view', '20', '--json', 'state,labels']).out);
  assert.equal(canEditIssue(rest).editable, false, 'a closed issue');
  assert.equal(canEditIssue({ ...rest, state: 'OPEN' }).editable, false, 'a built one');
  for (const names of [['relevo:needs-spec'], ['relevo:ready'], []]) {
    const cli = { state: 'OPEN', labels: names.map((name) => ({ name })) };
    const w = world({ 'GET repos/elalfner/relevo-sandbox/issues/7': { number: 7, title: 't', state: 'open', labels: names.map((name) => ({ name })) } });
    const viaRest = JSON.parse(run(['issue', 'view', '7', '--json', 'state,labels'], { w }).out);
    assert.deepEqual(canEditIssue(viaRest), canEditIssue(cli), names.join() || 'no labels');
  }
  assert.equal(canEditIssue({ state: 'OPEN', labels: [{ name: 'relevo:needs-spec' }] }).editable, true);
});

// ---- web-sessions: a failure is reported, never hidden

test('Scenario: A repository the token cannot see - the status and message of GitHub, nothing on stdout', () => {
  const r = run(['issue', 'view', '404', '--json', 'title']);
  assert.equal(r.code, 1);
  assert.equal(r.out, '');
  assert.match(r.err, /^HTTP 404: Not Found/);
});

test('Scenario: A flag that is not covered - it is named and no request is made', () => {
  const r = run(['issue', 'view', '20', '--web']);
  assert.equal(r.code, 1);
  assert.match(r.err, /--web of "gh issue view" is not covered/);
  assert.deepEqual(r.calls, []);
  const sub = run(['pr', 'merge', '5']);
  assert.match(sub.err, /"gh pr merge" is not covered/);
  assert.deepEqual(sub.calls, []);
  assert.match(run(['issue', 'view', '20', '--json', 'reactionGroups']).err, /reactionGroups/);
  assert.match(run(['issue', 'view', '20', '--json', 'title', '--jq', 'map(.x)']).err, /--jq expression "map\(\.x\)"/);
  assert.deepEqual(run(['issue', 'view', '20', '--json', 'title', '--jq', '.[] | .x']).calls, []);
});

test('parseArgs takes --flag=value, repeated list flags and the short -q and -R', () => {
  const p = parseArgs(['issue', 'list', '--label=a', '--label', 'b', '-R', 'o/r', '-q', '.[].number']);
  assert.deepEqual(p.flags, { label: ['a', 'b'], repo: 'o/r', jq: '.[].number' });
  assert.throws(() => parseArgs(['issue', 'view']), /needs an argument/);
});

// ---- web-sessions: the token is used as it is and never shown

test('Scenario: A failed request - the error does not contain the token or the authorization header', () => {
  const leaky = Object.assign(new Error('x'), { stderr: `gh: Bad credentials (HTTP 401) token ghp_secrettokenvalue123456 Authorization: Bearer ghp_secrettokenvalue123456`, stdout: '{"message":"Bad credentials ghp_secrettokenvalue123456"}' });
  const w = world({ 'GET repos/elalfner/relevo-sandbox/issues/9': leaky });
  const r = run(['issue', 'view', '9', '--json', 'title'], { w });
  assert.equal(r.code, 1);
  assert.doesNotMatch(r.err, /ghp_secrettokenvalue123456/);
  assert.match(r.err, /HTTP 401/);
  assert.equal(redact('GH_TOKEN=abc Authorization: token abc123', { GH_TOKEN: 'abc123' }).includes('abc123'), false);
});

// ---- web-sessions: GitHub access is judged by reading the repository

test('Scenario: A remote session whose sign-in status fails but whose token works - access passes', () => {
  const a = githubAccess({ env: REMOTE, api: world().api, git: () => 'https://github.com/elalfner/relevo-sandbox.git\n' });
  assert.deepEqual(a, { ok: true, repo: REPO });
});

test('Scenario: A remote session with no usable token - the cause is named', () => {
  const denied = Object.assign(new Error('x'), { stderr: 'gh: Bad credentials (HTTP 401)', stdout: '{"message":"Bad credentials"}' });
  const a = githubAccess({ env: REMOTE, repo: REPO, api: () => { throw denied; }, git: () => '' });
  assert.equal(a.ok, false);
  assert.equal(a.status, 401);
  assert.match(a.message, /no usable GitHub token/);
  const missing = githubAccess({ env: {}, api: world().api, git: () => { throw new Error('no remote'); } });
  assert.match(missing.message, /no repository found/);
  const nf = githubAccess({ env: REMOTE, repo: 'a/b', api: world().api, git: () => '' });
  assert.match(nf.message, /not found or the token cannot see it/);
});

// ---- the repository of the session

test('the repository comes from --repo, GITHUB_REPOSITORY, then the origin remote in any common form', () => {
  assert.equal(findRepo({ flag: 'a/b', env: { GITHUB_REPOSITORY: 'c/d' }, git: () => 'x' }), 'a/b');
  assert.equal(findRepo({ env: { GITHUB_REPOSITORY: 'c/d' }, git: () => 'x' }), 'c/d');
  assert.equal(findRepo({ env: {}, git: () => 'https://github.com/elalfner/relevo\n' }), 'elalfner/relevo');
  assert.equal(repoFromUrl('git@github.com:elalfner/relevo.git'), 'elalfner/relevo');
  assert.equal(repoFromUrl('http://local_proxy@127.0.0.1:39843/git/elalfner/relevo/'), 'elalfner/relevo');
  assert.equal(repoFromUrl(''), null);
  assert.equal(run(['issue', 'view', '1', '--json', 'title'], { env: REMOTE, git: () => { throw new Error('no git'); } }).err, 'cannot tell which repository to use: pass --repo owner/name\n');
});

test('describeFailure reads the status from stderr and the message from the JSON body', () => {
  const d = describeFailure(Object.assign(new Error('x'), { stderr: 'gh: Not Found (HTTP 404)', stdout: '{"message":"Not Found"}' }));
  assert.deepEqual(d, { status: 404, text: 'HTTP 404: Not Found' });
});

test('--access is the check the commands use: a REST read in a remote session, the sign-in status of gh elsewhere', () => {
  const ok = run(['--access']);
  assert.equal(ok.code, 0);
  assert.match(ok.out, /GitHub can be reached from this web session \(elalfner\/relevo-sandbox/);
  const denied = Object.assign(new Error('x'), { stderr: 'gh: Bad credentials (HTTP 401)', stdout: '{"message":"Bad credentials"}' });
  const bad = run(['--access'], { w: { api: () => { throw denied; }, calls: [] } });
  assert.equal(bad.code, 1);
  assert.match(bad.err, /no usable GitHub token/);
  const terminal = run(['--access'], { env: {} });
  assert.deepEqual(terminal.passed, [['auth', 'status']]);
});

// ---- the client the scripts use

import { ghClient } from '../scripts/lib/gh-client.mjs';
import { githubBackend } from '../scripts/lib/tracker/github.mjs';

test('the script client is the real gh on a terminal and the REST version in a remote session', () => {
  const calls = [];
  const run = (name, args, opts) => { calls.push({ name, args, input: opts?.input }); return 'real-output'; };
  assert.equal(ghClient({ env: {}, run })(['label', 'create', 'x', '--repo', 'o/r'], undefined), 'real-output');
  assert.deepEqual(calls[0], { name: 'gh', args: ['label', 'create', 'x', '--repo', 'o/r'], input: undefined });

  calls.length = 0;
  const remote = ghClient({ env: REMOTE, run });
  remote(['label', 'create', 'relevo:ready', '--repo', 'o/r', '--color', '0e8a16', '--description', 'd', '--force']);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].args.slice(0, 4), ['api', '-X', 'POST', 'repos/o/r/labels']);
  assert.throws(() => remote(['pr', 'merge', '5']), /"gh pr merge" is not covered/);
});

test('gh api goes to gh as it is in every session, so a skill that routes it through the script keeps working', () => {
  for (const env of [REMOTE, {}]) {
    const r = run(['api', 'repos/elalfner/relevo-sandbox/milestones', '--jq', '.[].title'], { env });
    assert.deepEqual(r.passed, [['api', 'repos/elalfner/relevo-sandbox/milestones', '--jq', '.[].title']]);
    assert.equal(r.code, 7, 'the exit code of gh comes back');
    assert.deepEqual(r.calls, [], 'the REST client of the script is not used for it');
    assert.equal(r.out + r.err, '');
  }
  assert.match(run(['pr', 'merge', '5']).err, /"gh pr merge" is not covered/, 'other subcommands are still refused');
});

test('a body sent on stdin with --body-file - reaches the REST version of issue create and issue edit', () => {
  const calls = [];
  const run = (name, args, opts) => { calls.push({ args, input: opts?.input }); return JSON.stringify({ html_url: 'https://github.com/o/r/issues/9', number: 9 }); };
  const remote = ghClient({ env: REMOTE, run });
  remote(['issue', 'create', '--title', 'T', '--body-file', '-', '--repo', 'o/r'], 'the body\n');
  assert.equal(JSON.parse(calls[0].input).body, 'the body\n');
  remote(['issue', 'edit', '9', '--body-file', '-', '--repo', 'o/r'], 'edited');
  assert.equal(JSON.parse(calls.at(-1).input).body, 'edited');
  remote(['issue', 'edit', '9', '--title', 'New title', '--body-file', '-', '--repo', 'o/r'], 'edited again');
  assert.deepEqual(JSON.parse(calls.at(-1).input), { title: 'New title', body: 'edited again' }, 'title and body in one REST patch');
});

test('the message of a missing milestone reaches the person through the tracker, which returns only the URL', (t) => {
  const shown = t.mock.method(process.stderr, 'write', () => true);
  const run = (name, args) => {
    if (args.includes('PATCH')) throw refusedMilestone();
    return JSON.stringify(args.includes('POST') ? CREATED : [[{ number: 3, title: 'Pilot 2' }]]);
  };
  const tracker = githubBackend({ gh: ghClient({ env: REMOTE, run }), repo: REPO });
  const url = tracker.issueCreate({ title: 'T', body: 'b', milestone: 'Pilot 2' });
  const message = shown.mock.calls.map((c) => c.arguments[0]).join('');
  shown.mock.restore();
  assert.equal(url, CREATED.html_url);
  assert.match(message, /milestone "Pilot 2" is missing/);
});

test('in a remote session a comment is created and edited with the real gh api, and a refusal comes back with its reason', () => {
  const calls = [];
  const run = (name, args, opts) => { calls.push({ name, args, input: opts?.input }); return '{"id":5}'; };
  const remote = ghClient({ env: REMOTE, run });
  assert.equal(remote(['api', '-X', 'POST', 'repos/o/r/issues/9/comments', '--input', '-'], '{"body":"a"}'), '{"id":5}');
  remote(['api', '-X', 'PATCH', 'repos/o/r/issues/comments/5', '--input', '-'], '{"body":"b"}');
  assert.deepEqual(calls.map((c) => [c.name, c.args[2], c.input]), [['gh', 'POST', '{"body":"a"}'], ['gh', 'PATCH', '{"body":"b"}']]);
  const refused = ghClient({ env: REMOTE, run: () => { throw Object.assign(new Error('Command failed: gh: Resource not accessible (HTTP 403)'), { stderr: 'gh: Resource not accessible (HTTP 403)' }); } });
  assert.throws(() => refused(['api', '-X', 'PATCH', 'repos/o/r/issues/comments/5', '--input', '-'], '{}'), /HTTP 403/);
});

test('Scenario: comment-add in a web session - `gh issue comment` posts the comment over REST', () => {
  const w = world({ [`POST repos/${REPO}/issues/20/comments`]: { html_url: 'https://github.com/x/y/issues/20#issuecomment-1' } });
  const r = run(['issue', 'comment', '20', '--body-file', '-'], { w, files: { '-': 'a comment' } });
  assert.equal(r.code, 0);
  assert.match(r.out, /issuecomment-1/);
  assert.equal(JSON.parse(w.calls[0].input).body, 'a comment');
});

test('Scenario: delivery-get in a web session - `gh pr view <branch> --json` is read over REST in the shape of gh', () => {
  const pull = { number: 5, state: 'open', draft: true, merged_at: null, mergeable_state: 'clean', title: 'T', user: { login: 'persona-a' }, head: { ref: 'feature/7-x' }, base: { ref: 'dev' }, html_url: 'https://github.com/x/y/pull/5' };
  const w = world({
    [`GET repos/${REPO}/pulls?state=all&head=elalfner%3Afeature%2F7-x&per_page=100`]: [pull],
    [`GET repos/${REPO}/pulls/5`]: pull,
    [`GET repos/${REPO}/pulls/5/reviews?per_page=100`]: [{ user: { login: 'persona-b' }, state: 'CHANGES_REQUESTED', body: 'no', submitted_at: '2026-10-01T00:00:00Z' }],
  });
  const r = run(['pr', 'view', 'feature/7-x', '--json', 'number,state,isDraft,mergeable,reviews,headRefName'], { w });
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(JSON.parse(r.out), { number: 5, state: 'OPEN', isDraft: true, mergeable: 'MERGEABLE', reviews: [{ author: { login: 'persona-b' }, state: 'CHANGES_REQUESTED', body: 'no', submittedAt: '2026-10-01T00:00:00Z' }], headRefName: 'feature/7-x' });
});

test('a branch with no pull request says so, the way the tracker recognises it', () => {
  const w = world({ [`GET repos/${REPO}/pulls?state=all&head=elalfner%3Afeature%2F9-x&per_page=100`]: [] });
  const r = run(['pr', 'view', 'feature/9-x', '--json', 'number'], { w });
  assert.equal(r.code, 1);
  assert.match(r.err, /no pull requests found/);
});

test('Scenario: claiming an issue in a web session - labels, assignee and comment of a decision go over REST (go-plan --claim)', () => {
  const w = world({
    [`PATCH repos/${REPO}/issues/20`]: { html_url: 'u' },
    [`POST repos/${REPO}/issues/20/labels`]: [],
    [`POST repos/${REPO}/issues/20/assignees`]: {},
    [`DELETE repos/${REPO}/issues/20/labels/relevo%3Aready`]: {},
    [`POST repos/${REPO}/issues/20/comments`]: { html_url: 'c' },
  });
  const edit = run(['issue', 'edit', '20', '--repo', REPO, '--add-label', 'relevo:building', '--remove-label', 'relevo:ready', '--add-assignee', 'persona-a'], { w });
  assert.equal(edit.code, 0, edit.err);
  assert.deepEqual(JSON.parse(w.calls.find((c) => c.args.includes(`repos/${REPO}/issues/20/assignees`)).input), { assignees: ['persona-a'] });
  const comment = run(['issue', 'comment', '20', '--repo', REPO, '--body', 'built it'], { w });
  assert.equal(comment.code, 0, comment.err);
  assert.equal(JSON.parse(w.calls.at(-1).input).body, 'built it');
});
