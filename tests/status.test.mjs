import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildStatus, renderDigest, renderStatus } from '../scripts/lib/status.mjs';
import { loadConfig } from '../scripts/lib/config.mjs';
import { parse } from '../scripts/lib/yaml-lite.mjs';

const root = new URL('../', import.meta.url).pathname;
const tpl = readFileSync(`${root}templates/relevo.yml`, 'utf8')
  .replace('members: []', 'members: [ana, beto, luz]').replace('spec_writer: null', 'spec_writer: luz');
const { config } = loadConfig(tpl);
const NOW = new Date('2026-03-10T12:00:00Z'); // a Tuesday
const issue = (number, labels, assignee = 'ana', milestone = 1) => ({ number, title: `Issue ${number}`, labels, assignees: assignee ? [assignee] : [], milestone });
const pr = (extra) => ({ number: 40, issue: 12, url: 'https://x/pull/40', author: 'ana', reviewer: 'beto', requested_at: '2026-03-10T00:00:00Z', approved: false, behind_by: 0, ...extra });

test('Scenario: Assignee view - built issues first with their command, then reviews, then what waits on others', () => {
  const r = buildStatus({
    config, me: 'ana', now: NOW,
    issues: [issue(1, ['relevo:built']), issue(2, ['relevo:pr-open']), issue(3, ['relevo:build-failed'])],
    prs: [pr({ issue: 5, author: 'beto', reviewer: 'ana', number: 41 })],
  });
  assert.deepEqual(r.onMe.map((e) => e.command), ['/relevo:review 1', '/relevo:go 3']);
  assert.equal(r.toReview[0].number, 5);
  assert.deepEqual(r.waitingOnOthers.map((e) => e.number), [2]);
  const text = renderStatus(r);
  assert.ok(text.indexOf('Waiting on you') < text.indexOf('Pull requests to review'));
  assert.ok(text.indexOf('Pull requests to review') < text.indexOf('Waiting on others'));
});

test('Scenario: Returned specs - needs-spec and blocked come before anything else for the spec writer', () => {
  const r = buildStatus({ config, me: 'luz', now: NOW, issues: [issue(1, ['relevo:needs-spec']), issue(2, ['relevo:blocked']), issue(3, ['relevo:pr-open', 'relevo:needs-reviewer'])] });
  assert.equal(r.view, 'spec-writer');
  assert.equal(r.specWriter.needsSpec[0].number, 1);
  assert.equal(r.specWriter.blocked[0].number, 2);
  assert.equal(r.specWriter.needsReviewer[0].number, 3);
  assert.ok(renderStatus(r).startsWith('Back with the spec writer'));
});

test('approved pull requests appear for whoever runs ship', () => {
  const approved = pr({ approved: true });
  assert.equal(buildStatus({ config, me: 'beto', now: NOW, issues: [], prs: [approved] }).toShip[0].command, '/relevo:ship 12');
  assert.equal(buildStatus({ config, me: 'ana', now: NOW, issues: [], prs: [approved] }).toShip.length, 0);
});

test('Scenario: Overloaded milestone - a capacity warning when the work exceeds what can be reviewed', () => {
  const issues = Array.from({ length: 6 }, (_, i) => issue(i + 1, ['relevo:queued']));
  const r = buildStatus({ config, me: 'ana', now: NOW, issues, milestones: [{ number: 1, title: 'M1', due_on: '2026-03-12T00:00:00Z', closed_issues: 2 }] });
  assert.equal(r.milestones[0].capacity.workingDays, 2);
  assert.equal(r.milestones[0].capacity.reviews, 4); // two reviewers (the spec writer does not review) x 2 days
  assert.equal(r.milestones[0].warning, true);
  assert.match(renderStatus(r), /capacity warning/);
});

test('Scenario: No warning for an empty team - review mode none and nobody listed raise no capacity warning', () => {
  const { config: solo } = loadConfig(readFileSync(`${root}templates/relevo.yml`, 'utf8').replace(/mode: \w+/, 'mode: none'));
  assert.deepEqual(solo.team.members, []);
  const issues = Array.from({ length: 6 }, (_, i) => issue(i + 1, ['relevo:queued']));
  const r = buildStatus({ config: solo, me: 'ana', now: NOW, issues, milestones: [{ number: 1, title: 'M1', due_on: '2026-03-12T00:00:00Z', closed_issues: 0 }] });
  assert.equal(r.milestones[0].warning, false);
  assert.doesNotMatch(renderStatus(r), /capacity warning/);
});

test('Scenario: Milestone without a due date - no warning is computed and status says so', () => {
  const r = buildStatus({ config, me: 'ana', now: NOW, issues: [issue(1, ['relevo:queued'])], milestones: [{ number: 1, title: 'M1', due_on: null, closed_issues: 0 }] });
  assert.equal(r.milestones[0].warning, false);
  assert.match(renderStatus(r), /no due date/);
});

test('Scenario: Stale review - a pull request past the SLA is an alert with its age; far-behind branches too', () => {
  const r = buildStatus({ config, me: 'ana', now: NOW, issues: [], prs: [pr({ requested_at: '2026-03-09T20:00:00Z' }), pr({ number: 42, issue: 13, behind_by: 12, requested_at: '2026-03-10T10:00:00Z' })] });
  assert.deepEqual(r.alerts.map((a) => a.type), ['stale-review', 'stale-branch']);
  assert.equal(r.alerts[0].hours, 16);
});

test('Scenario: Digest posted - who waits on what and the alerts; nothing when nothing is waiting', () => {
  assert.equal(renderDigest(buildStatus({ config, now: NOW, issues: [], prs: [] })), null);
  const text = renderDigest(buildStatus({ config, now: NOW, issues: [issue(1, ['relevo:built'])], prs: [] }));
  assert.match(text, /@ana: #1 \(built\)/);
  assert.doesNotMatch(text, /Milestone/);
});

test('the Spanish text uses the language of relevo.yml', () => {
  const { config: es } = loadConfig(tpl.replace('language: en', 'language: es'));
  assert.match(renderStatus(buildStatus({ config: es, me: 'ana', now: NOW, issues: [issue(1, ['relevo:built'])] }), es.language), /Esperando por ti/);
});

test('Scenario: Running status - the report is read-only and the skill runs nothing that writes', () => {
  assert.equal(buildStatus({ config, now: NOW, issues: [] }).readOnly, true);
  const text = readFileSync(`${root}skills/status/SKILL.md`, 'utf8');
  const [, front, body] = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  assert.equal(parse(front).name, 'status');
  assert.equal(parse(front)['disable-model-invocation'], undefined);
  const scripts = [...body.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/([\w.-]+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(scripts)].sort(), ['gh-web.mjs', 'next-step.mjs', 'recovery.mjs', 'status.mjs', 'validate-config.mjs', 'worktree-cleanup.mjs']);
  scripts.forEach((s) => assert.ok(existsSync(`${root}scripts/${s}`)));
  assert.doesNotMatch(readFileSync(`${root}scripts/status.mjs`, 'utf8') + readFileSync(`${root}scripts/lib/status-data.mjs`, 'utf8')
    + ['recovery.mjs', 'lib/recovery.mjs', 'lib/recovery-facts.mjs'].map((f) => readFileSync(`${root}scripts/${f}`, 'utf8')).join(''), /issue (edit|comment)|--add-label|'-X'|POST|PATCH/);
});

test('the scripts work from a state file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'status-'));
  writeFileSync(join(dir, 'relevo.yml'), tpl);
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ issues: [issue(1, ['relevo:built'])], prs: [], milestones: [] }));
  const s = spawnSync('node', [`${root}scripts/status.mjs`, '--config', join(dir, 'relevo.yml'), '--input', join(dir, 'state.json'), '--me', 'ana'], { encoding: 'utf8' });
  assert.equal(s.status, 0, s.stderr);
  assert.match(s.stdout, /\/relevo:review 1/);
  const d = spawnSync('node', [`${root}scripts/digest.mjs`, '--config', join(dir, 'relevo.yml'), '--input', join(dir, 'state.json'), '--now', '2026-03-10T12:00:00Z'], { encoding: 'utf8' });
  assert.equal(d.status, 0, d.stderr);
  assert.match(d.stdout, /@ana/);
  const weekend = spawnSync('node', [`${root}scripts/digest.mjs`, '--config', join(dir, 'relevo.yml'), '--input', join(dir, 'state.json'), '--now', '2026-03-14T12:00:00Z'], { encoding: 'utf8' });
  assert.equal(weekend.stdout, '');
});

test('the digest workflow runs on weekdays and posts through the script', () => {
  const wf = readFileSync(`${root}templates/workflows/relevo-digest.yml`, 'utf8');
  assert.match(wf, /cron: '\d+ \d+ \* \* 1-5'/);
  assert.match(wf, /digest\.mjs/);
  assert.match(wf, /contents: read/);
});

test('digest.issue is a validated optional setting', () => {
  assert.equal(config.digest.issue, null);
  assert.equal(loadConfig(tpl.replace('issue: null', 'issue: 7')).config.digest.issue, 7);
  assert.equal(loadConfig(tpl.replace('issue: null', 'issue: 0')).ok, false);
});

// ---------- blocks that come from another repository

import { attemptOf, recordMarker } from '../scripts/lib/qa-record.mjs';
import { gatherRuns, gatherStatus, gatherUsage } from '../scripts/lib/status-data.mjs';

const LINKED = loadConfig(tpl.replace('links: []', 'links: [acme/api]')).config;

test('Scenario: Waiting on the back / Unreadable - a blocked issue shows what it waits for in another repository and its state', () => {
  const externalBlocks = {
    7: [{ ref: 'acme/api#12', state: 'open', lifecycle: 'in-review' }],
    8: [{ ref: 'acme/api#13', state: 'open', lifecycle: null }, { ref: 'acme/api#14', state: 'closed', lifecycle: null }],
    9: [{ ref: 'acme/api#15', state: 'unreadable', lifecycle: null }],
  };
  const r = buildStatus({ config, me: 'luz', now: NOW, externalBlocks, issues: [issue(7, ['relevo:blocked']), issue(8, ['relevo:blocked']), issue(9, ['relevo:blocked']), issue(10, ['relevo:blocked'])] });
  const text = renderStatus(r);
  assert.match(text, /#7 Issue 7 — waiting for acme\/api#12 \(in-review\)/);
  assert.match(text, /#8 Issue 8 — waiting for acme\/api#13 \(open\), waiting for acme\/api#14 \(closed, not completed\)/);
  assert.match(text, /#9 Issue 9 — waiting for acme\/api#15 \(could not be read\)/);
  assert.match(text, /#10 Issue 10$/m, 'a block inside this repository is shown as before');
});

test('the assignee sees the external block next to the state, and Spanish is translated', () => {
  const externalBlocks = { 7: [{ ref: 'acme/api#12', state: 'open', lifecycle: 'in-review' }, { ref: 'acme/api#15', state: 'unreadable', lifecycle: null }] };
  const r = buildStatus({ config, me: 'ana', now: NOW, externalBlocks, issues: [issue(7, ['relevo:blocked'])] });
  assert.match(renderStatus(r), /#7 Issue 7 \(blocked\) — waiting for acme\/api#12 \(in-review\)/);
  assert.match(renderStatus(r, 'es'), /esperando acme\/api#12 \(in-review\), esperando acme\/api#15 \(no se pudo leer\)/);
});

test('gatherStatus reads each external dependency of the blocked issues once through the links client, and skips completed and unlinked ones', () => {
  const issuesByLabel = {
    'relevo:blocked': [{ number: 7, title: 'T7', labels: [{ name: 'relevo:blocked' }], assignees: [], milestone: null, body: 'Depends-on: acme/api#12, acme/api#13, acme/api#14, other/repo#1, acme/app#2' }],
  };
  const gh = (args) => {
    const path = args[args.length - 1];
    if (path.includes('issues?')) return JSON.stringify([issuesByLabel[decodeURIComponent((path.match(/labels=(.*)$/) ?? [])[1] ?? '')] ?? []]);
    if (path.includes('/pulls?')) return '[]';
    throw new Error(`unexpected ${path}`);
  };
  const asked = [];
  const ghLinks = (args) => {
    const path = args[args.length - 1];
    asked.push(path);
    if (path.endsWith('/12')) return JSON.stringify({ state: 'open', labels: [{ name: 'relevo:in-review' }, { name: 'bug' }] });
    if (path.endsWith('/13')) return JSON.stringify({ state: 'closed', state_reason: 'completed', labels: [] });
    throw new Error('HTTP 404');
  };
  const data = gatherStatus({ gh, ghLinks, repo: 'acme/app', config: LINKED });
  assert.deepEqual(asked, ['repos/acme/api/issues/12', 'repos/acme/api/issues/13', 'repos/acme/api/issues/14']);
  assert.deepEqual(data.externalBlocks, { 7: [{ ref: 'acme/api#12', state: 'open', lifecycle: 'in-review' }, { ref: 'acme/api#14', state: 'unreadable', lifecycle: null }] });
  assert.equal('body' in data.issues[0], false, 'the text of the issue is not part of the status data');
});

// ---------- ready issues to build by hand, and builds that stopped reporting

const aged = (number, labels, updated_at, assignee = 'ana') => ({ ...issue(number, labels, assignee), updated_at });

test('Scenario: Cloud paused - the ready issues of the person are listed with the command to build them', () => {
  const issues = [issue(42, ['relevo:ready']), issue(43, ['relevo:ready'], 'beto'), issue(44, ['relevo:built'])];
  const r = buildStatus({ config, me: 'ana', now: NOW, issues, cloudBuilds: false });
  assert.deepEqual(r.readyForMe, [{ number: 42, title: 'Issue 42', command: '/relevo:go 42' }]);
  const text = renderStatus(r);
  assert.match(text, /Approved, waiting for you to build them:\n  #42 Issue 42 → \/relevo:go 42\n/);
  assert.doesNotMatch(text, /apply relevo:go/, 'the label is not offered while the cloud does not build');
  assert.match(renderStatus(r, 'es'), /Aprobadas, esperando a que las construyas:\n  #42 Issue 42 → \/relevo:go 42/);
});

test('Scenario: Cloud building - the ready issue with no go label is listed with both ways to build it', () => {
  const issues = [issue(42, ['relevo:ready']), issue(43, ['relevo:ready', 'relevo:go'])];
  const r = buildStatus({ config, me: 'ana', now: NOW, issues, cloudBuilds: true });
  assert.deepEqual(r.readyForMe, [{ number: 42, title: 'Issue 42', command: '/relevo:go 42', label: 'relevo:go' }], 'a ready issue with go was requested already');
  assert.deepEqual(buildStatus({ config, me: 'ana', now: NOW, issues }).readyForMe, r.readyForMe, 'the default is the cloud building');
  assert.match(renderStatus(r), /#42 Issue 42 → \/relevo:go 42, or apply relevo:go/);
  assert.match(renderStatus(r, 'es'), /#42 Issue 42 → \/relevo:go 42, o pon relevo:go/);
  assert.deepEqual(buildStatus({ config, now: NOW, issues, cloudBuilds: false }).readyForMe, [], 'the team view has no person');
});

test('Scenario: Stuck build / Recent activity - an alert after limits.building_alert_hours, with the way to restart', () => {
  const issues = [aged(7, ['relevo:building'], '2026-03-10T05:00:00Z'), aged(8, ['relevo:building'], '2026-03-10T10:30:00Z'), aged(9, ['relevo:built'], '2026-03-01T00:00:00Z')];
  const r = buildStatus({ config, me: 'ana', now: NOW, issues });
  assert.deepEqual(r.alerts, [{ type: 'stuck-build', issue: 7, hours: 7, command: '/relevo:go 7' }], 'default 3 hours; recent activity and other states give none');
  assert.match(renderStatus(r), /#7 build with no activity for 7h: remove relevo:building and apply relevo:ready again \(it starts nothing\), then apply relevo:go or run \/relevo:go 7/);
  assert.match(renderStatus(r, 'es'), /#7 construcción sin actividad desde hace 7h: quita relevo:building y vuelve a poner relevo:ready \(no inicia nada\), luego pon relevo:go o ejecuta \/relevo:go 7/);
  assert.match(renderDigest(r), /- #7 build with no activity for 7h/);
  assert.match(renderDigest(r, 'es'), /- #7 construcción sin actividad desde hace 7h/);
});

test('Scenario: Long wait - an issue past the alert time whose build has not started is reported as waiting for a runner, with the two ways forward and no restart hint', () => {
  const waiting = { ...aged(7, ['relevo:building'], '2026-03-10T08:00:00Z'), waiting_for_runner: true };
  const r = buildStatus({ config, me: 'ana', now: NOW, issues: [waiting] });
  assert.deepEqual(r.alerts, [{ type: 'waiting-runner', issue: 7, hours: 4, command: '/relevo:go 7' }]);
  const text = renderStatus(r);
  assert.match(text, /#7 has waited 4h for a runner: look at the runners that take the build job \(runner\.build_labels\), or build it on a machine with \/relevo:go 7/);
  assert.doesNotMatch(text, /remove relevo:building|no activity/, 'there is nothing to restart');
  assert.match(renderStatus(r, 'es'), /#7 espera un runner desde hace 4h: mira los runners que toman el job de build \(runner\.build_labels\), o constrúyelo en una máquina con \/relevo:go 7/);
  assert.match(renderDigest(r), /- #7 waiting for a runner for 4h/);
  assert.match(renderDigest(r, 'es'), /- #7 esperando un runner desde hace 4h/);
});

test('Scenario: A build that started and went silent - without the waiting marker the alert is the one of today', () => {
  const started = aged(7, ['relevo:building'], '2026-03-10T08:00:00Z');
  const r = buildStatus({ config, me: 'ana', now: NOW, issues: [started] });
  assert.equal(r.alerts[0].type, 'stuck-build');
});

test('Scenario: Short wait - before the alert time nothing is said', () => {
  const waiting = { ...aged(7, ['relevo:building'], '2026-03-10T10:30:00Z'), waiting_for_runner: true };
  assert.deepEqual(buildStatus({ config, me: 'ana', now: NOW, issues: [waiting] }).alerts, []);
});

const BOT = (body) => ({ id: 1, user: { type: 'Bot' }, body });
function waitGh(comments, calls = []) {
  return (args) => {
    const path = args[args.length - 1];
    calls.push(path);
    if (path.includes('issues?') && path.includes('labels=relevo%3Abuilding')) {
      return JSON.stringify([[{ number: 7, title: 'T', labels: [{ name: 'relevo:building' }], assignees: [], milestone: null, updated_at: '2026-03-10T08:00:00Z' }, { number: 8, title: 'U', labels: [{ name: 'relevo:building' }], assignees: [], milestone: null, updated_at: '2026-03-10T11:00:00Z' }]]);
    }
    if (path.includes('issues?') || path.includes('/pulls?')) return '[]';
    if (/issues\/\d+\/comments/.test(path)) return JSON.stringify([comments]);
    throw new Error('HTTP 404');
  };
}

test('gatherStatus reads the progress comment only of the issues past the alert time, and marks the one that waits', () => {
  const calls = [];
  const data = gatherStatus({ gh: waitGh([BOT('waits\n<!-- relevo:progress -->\n<!-- relevo:progress:waiting -->')], calls), repo: 'o/r', config, now: NOW });
  assert.deepEqual(data.issues.map((i) => [i.number, i.waiting_for_runner ?? false]), [[7, true], [8, false]]);
  assert.deepEqual(calls.filter((c) => /issues\/\d+\/comments/.test(c)).map((c) => c.match(/issues\/(\d+)\//)[1]), ['7'], 'issue 8 is before the alert time: no comment is read');
});

test('a comment without the marker, a closed one, or one typed by a person is not a wait', () => {
  [BOT('Running for 5 min\n<!-- relevo:progress -->'), BOT('x\n<!-- relevo:progress -->\n<!-- relevo:progress:waiting -->\n<!-- relevo:progress:closed -->'),
    { id: 1, user: { type: 'User' }, body: '<!-- relevo:progress -->\n<!-- relevo:progress:waiting -->' }].forEach((c) => {
    const data = gatherStatus({ gh: waitGh([c]), repo: 'o/r', config, now: NOW });
    assert.equal(data.issues.find((i) => i.number === 7).waiting_for_runner ?? false, false);
  });
});

test('the alert threshold comes from the configuration, and an issue without a date is never reported', () => {
  const strict = loadConfig(tpl.replace('building_alert_hours: 3', 'building_alert_hours: 1')).config;
  const issues = [aged(8, ['relevo:building'], '2026-03-10T10:30:00Z')];
  assert.equal(buildStatus({ config: strict, now: NOW, issues }).alerts.length, 1);
  assert.equal(buildStatus({ config, now: NOW, issues: [issue(5, ['relevo:building'])] }).alerts.length, 0);
});

test('gatherStatus reads whether the cloud builds: the workflow on the default branch and the variable', () => {
  const ghWith = ({ workflow, variable }) => (args) => {
    const path = args[args.length - 1];
    if (path.includes('issues?')) return JSON.stringify([[]]);
    if (path.includes('/pulls?')) return '[]';
    if (path.endsWith('.github/workflows/relevo-go.yml')) { if (!workflow) throw new Error('HTTP 404 Not Found'); return '{}'; }
    if (path.endsWith('/actions/variables/RELEVO_CLOUD_GO')) { if (variable === null) throw new Error('HTTP 404'); return JSON.stringify({ value: variable }); }
    throw new Error(`unexpected ${path}`);
  };
  const cloud = (over) => gatherStatus({ gh: ghWith(over), repo: 'acme/app', config }).cloudBuilds;
  assert.equal(cloud({ workflow: true, variable: null }), true);
  assert.equal(cloud({ workflow: true, variable: 'off' }), false);
  assert.equal(cloud({ workflow: false, variable: null }), false);
  const unreadable = gatherStatus({ gh: (args) => { const p = args[args.length - 1]; if (p.includes('issues?')) return JSON.stringify([[]]); if (p.includes('/pulls?')) return '[]'; throw new Error('HTTP 500 server error'); }, repo: 'acme/app', config });
  assert.equal(unreadable.cloudBuilds, true, 'when the answer cannot be read the cautious one is kept');
});

test('the status skill describes the new rows and the stuck-build alert', () => {
  const skill = readFileSync(`${root}skills/status/SKILL.md`, 'utf8');
  assert.match(skill, /the `ready` issues assigned to the person that carry no `go` label, with `\/relevo:go <n>` and, where the cloud builds, the `go` label/);
  assert.match(skill, /`RELEVO_CLOUD_GO` is `off`/);
  assert.match(skill, /`limits\.building_alert_hours`/);
});

// A fake gh whose reads can be refused one by one; every other read answers like an empty repository (one open pull request when asked).
const gatherWith = ({ refuse = [], workflow = true, variable = 'on', withPr = false } = {}) => {
  const gh = (args) => {
    const path = args[args.length - 1];
    const refused = refuse.find((k) => path.includes(k));
    if (refused) throw new Error('HTTP 403 Forbidden');
    if (path.includes('issues?')) return JSON.stringify([[]]);
    if (path.includes('/pulls?')) return withPr ? JSON.stringify([[{ number: 40, head: { ref: 'feature/12-x', sha: 'abc' }, base: { ref: 'dev' }, user: { login: 'ana' }, html_url: 'https://x/pull/40', requested_reviewers: [] }]]) : JSON.stringify([[]]);
    if (path.includes('/reviews')) return JSON.stringify([[]]);
    if (path.includes('/timeline')) return JSON.stringify([[]]);
    if (path.includes('/compare/')) return JSON.stringify({ ahead_by: 2 });
    if (path.endsWith('.github/workflows/relevo-go.yml')) { if (!workflow) throw new Error('HTTP 404 Not Found'); return '{}'; }
    if (path.endsWith('/actions/variables/RELEVO_CLOUD_GO')) { if (variable === null) throw new Error('HTTP 404 Not Found'); return JSON.stringify({ value: variable }); }
    throw new Error(`unexpected ${path}`);
  };
  return gatherStatus({ gh, repo: 'acme/app', config });
};

test('Scenario: The pause variable cannot be read - it is recorded with its reason, and the rest of the data is kept', () => {
  const data = gatherWith({ refuse: ['/actions/variables/'] });
  assert.deepEqual(data.unread, [{ what: 'variable', reason: 'HTTP 403 Forbidden' }]);
  assert.equal(data.cloudBuilds, true, 'the cautious answer is kept');
});

test('Scenario: A workflow that is not installed - that is the answer, and nothing is listed as unread', () => {
  const data = gatherWith({ workflow: false, variable: null });
  assert.deepEqual(data.unread, []);
  assert.equal(data.cloudBuilds, false);
  assert.deepEqual(gatherWith({ variable: null }).unread, [], 'a variable that does not exist is not a failure either');
});

test('the workflow file and the comparison of a pull request are recorded when they are refused', () => {
  assert.deepEqual(gatherWith({ refuse: ['relevo-go.yml'] }).unread, [{ what: 'workflow', reason: 'HTTP 403 Forbidden' }]);
  assert.deepEqual(gatherWith({ refuse: ['/compare/'], withPr: true }).unread, [{ what: 'compare', pr: 40, reason: 'HTTP 403 Forbidden' }]);
});

test('Scenario: Everything was read - no unread list, and the report is the same as before', () => {
  const data = gatherWith({ withPr: true });
  assert.deepEqual(data.unread, []);
  const text = renderStatus(buildStatus({ config, me: 'ana', now: NOW, ...data }));
  assert.doesNotMatch(text, /Could not read/);
  assert.equal(text, 'Nothing is waiting on you.');
});

test('Scenario: Nothing waits and a read failed - the empty answer is qualified and the failed read is listed, in both languages', () => {
  const data = gatherWith({ refuse: ['/actions/variables/'] });
  const en = renderStatus(buildStatus({ config, me: 'ana', now: NOW, ...data }));
  assert.match(en, /^Nothing is waiting on you\. \(from what could be read\)/);
  assert.match(en, /Could not read, so this report may be incomplete:\n {2}the variable RELEVO_CLOUD_GO \(HTTP 403 Forbidden\): the issues you could build by hand may be missing/);
  const es = renderStatus(buildStatus({ config, me: 'ana', now: NOW, ...data }), 'es');
  assert.match(es, /^Nada espera por ti\. \(con lo que se pudo leer\)/);
  assert.match(es, /No se pudo leer, así que este informe puede estar incompleto:\n {2}la variable RELEVO_CLOUD_GO \(HTTP 403 Forbidden\)/);
  assert.ok(JSON.parse(JSON.stringify(buildStatus({ config, me: 'ana', now: NOW, ...data }))).unread.length === 1, 'the JSON carries it');
});

test('a report with things waiting still lists what could not be read, after them', () => {
  const r = buildStatus({ config, me: 'ana', now: NOW, issues: [issue(1, ['relevo:built'])], unread: [{ what: 'compare', pr: 40, reason: 'HTTP 403' }, { what: 'workflow', reason: 'HTTP 500' }] });
  const text = renderStatus(r);
  assert.match(text, /^Waiting on you:/);
  assert.ok(text.indexOf('Waiting on you') < text.indexOf('Could not read'));
  assert.match(text, /the comparison of the branch of pull request #40 with the base \(HTTP 403\)/);
  assert.match(text, /the workflow relevo-go\.yml \(HTTP 500\): the cloud is assumed to build/);
  assert.doesNotMatch(text, /\(from what could be read\)/, 'something does wait, so the empty answer is not printed');
});

// ---------- the usage of the runs in the digest

const mark = (o) => `This run used 1 turn.\n\n<!-- relevo:usage ${JSON.stringify(o)} -->`;
const botComment = (created_at, body) => ({ user: { type: 'Bot' }, created_at, body });

test('Scenario: Digest with usage / Runs without a marker - one read of the comments of the repository, and only the markers of bots inside the window count', () => {
  const asked = [];
  const gh = (args) => {
    asked.push(args[args.length - 1]);
    return JSON.stringify([
      [
        botComment('2026-03-09T10:00:00Z', mark({ turns: 10, cost: 1, tokens: 100, notional: false })),
        botComment('2026-03-04T10:00:00Z', mark({ turns: 20, cost: 2, notional: true })),
        botComment('2026-03-08T10:00:00Z', 'This run used 5 turns, about $0.50.'),
        botComment('2026-02-20T10:00:00Z', mark({ turns: 99, cost: 9 })),
      ],
      [{ user: { type: 'User' }, created_at: '2026-03-09T11:00:00Z', body: mark({ turns: 50 }) }],
    ]);
  };
  const runs = gatherUsage({ gh, repo: 'acme/app', now: NOW });
  assert.equal(asked.length, 1, 'one call, however many issues there are');
  assert.match(asked[0], /^repos\/acme\/app\/issues\/comments\?since=2026-03-03T12%3A00%3A00\.000Z&per_page=100$/);
  assert.deepEqual(runs.map((r) => r.turns), [10, 20]);
});

test('a read of the comments that fails gives no runs, and the status data carries usage only when asked', () => {
  const failing = () => { throw new Error('HTTP 500'); };
  assert.deepEqual(gatherUsage({ gh: failing, repo: 'acme/app', now: NOW }), []);
  const gh = (args) => {
    const path = args[args.length - 1];
    if (path.includes('/issues/comments')) return JSON.stringify([[botComment('2026-03-09T10:00:00Z', mark({ turns: 3 }))]]);
    if (path.includes('issues?') || path.includes('/pulls?')) return '[]';
    throw new Error('HTTP 404');
  };
  assert.equal('usage' in gatherStatus({ gh, repo: 'acme/app', config, now: NOW }), false, 'status reads nothing it does not show');
  assert.deepEqual(gatherStatus({ gh, repo: 'acme/app', config, withUsage: true, now: NOW }).usage.map((r) => r.turns), [3]);
});

const RUNS = [
  { turns: 10, cost: 1, tokens: 100, notional: false },
  { turns: 20, cost: 2.5, tokens: 1200, notional: false },
  { turns: 5, cost: 0.25, tokens: 50, notional: false },
];
const digestWith = (usage, language = 'en', issues = [issue(1, ['relevo:built'])]) => renderDigest(buildStatus({ config, now: NOW, issues, prs: [], usage }), language);

test('Scenario: Digest with usage - one line with the runs and the sum of their turns, cost and tokens, after the alerts', () => {
  const text = digestWith(RUNS);
  assert.match(text, /@ana: #1 \(built\)/);
  assert.match(text, /\n\nUsage, last 7 days: 3 runs, 35 turns, about \$3\.75, 1,350 tokens\.$/);
  assert.match(digestWith(RUNS, 'es'), /\n\nUso, últimos 7 días: 3 ejecuciones, 35 turnos, unos \$3\.75, 1350 tokens\.$/);
  assert.match(digestWith(RUNS.slice(0, 1)), /: 1 run, 10 turns/);
});

test('Scenario: No usage to report - the digest is the same as before', () => {
  const without = digestWith([]);
  assert.doesNotMatch(without, /Usage/);
  assert.equal(without, renderDigest(buildStatus({ config, now: NOW, issues: [issue(1, ['relevo:built'])], prs: [] })));
  assert.equal(buildStatus({ config, now: NOW, issues: [] }).usage, null);
});

test('Scenario: Nothing waiting but usage exists - no digest is posted', () => {
  assert.equal(digestWith(RUNS, 'en', []), null);
});

test('a cost that is notional is said to be, for all the runs that report a cost or for some of them', () => {
  const all = RUNS.map((r) => ({ ...r, notional: true }));
  assert.match(digestWith(all), /about \$3\.75 \(notional\), 1,350 tokens/);
  assert.match(digestWith(all, 'es'), /unos \$3\.75 \(nocional\)/);
  const some = [{ ...RUNS[0], notional: true }, RUNS[1], { turns: 4, notional: false }];
  assert.match(digestWith(some), /about \$3\.50 \(notional for 1 of 2 runs\)/, 'the run without a cost is not part of the count');
  assert.match(digestWith(some, 'es'), /\(nocional en 1 de 2 ejecuciones\)/);
  assert.doesNotMatch(digestWith(RUNS), /notional|nocional/);
  assert.match(digestWith([{ turns: 4, notional: false }]), /Usage, last 7 days: 1 run, 4 turns\.$/, 'a figure no run reports is left out');
});

test('the digest script adds the usage of a state file, and posts nothing for usage alone', () => {
  const dir = mkdtempSync(join(tmpdir(), 'digest-usage-'));
  writeFileSync(join(dir, 'relevo.yml'), tpl);
  const run = (state) => {
    writeFileSync(join(dir, 'state.json'), JSON.stringify(state));
    return spawnSync('node', [`${root}scripts/digest.mjs`, '--config', join(dir, 'relevo.yml'), '--input', join(dir, 'state.json'), '--now', '2026-03-10T12:00:00Z'], { encoding: 'utf8' });
  };
  const waiting = run({ issues: [issue(1, ['relevo:built'])], prs: [], milestones: [], usage: RUNS });
  assert.equal(waiting.status, 0, waiting.stderr);
  assert.match(waiting.stdout, /@ana: #1 \(built\)[\s\S]*Usage, last 7 days: 3 runs, 35 turns/);
  assert.equal(run({ issues: [], prs: [], milestones: [], usage: RUNS }).stdout, '');
});

// ---------- the stage times in the digest

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const sample = (stage, ...ms) => ms.map((m) => ({ stage, ms: m }));
const STAGE_SAMPLES = [
  ...sample('gate', 10 * SEC, 12 * SEC, 14 * SEC, 16 * SEC),
  ...sample('build', 4 * MIN, 6 * MIN, 9 * MIN),
  ...sample('wait', 3 * HOUR, 3 * HOUR, 3 * HOUR),
  ...sample('device', 24 * HOUR, 24 * HOUR),
];
const digestStages = (stages, language = 'en', over = {}) => renderDigest(buildStatus({ config, now: NOW, issues: [issue(1, ['relevo:built'])], prs: [], stages, ...over }), language);

test('Scenario: Digest with stage times - one line with the median and the count of each stage, in the order of the lifecycle', () => {
  assert.match(digestStages(STAGE_SAMPLES), /\n\nStages, last 7 days \(median\): gate 13 s \(4\), build 6 min \(3\), waiting for you 3 h \(3\), device review 24 h \(2\)\.$/);
  assert.match(digestStages(STAGE_SAMPLES, 'es'), /\n\nEtapas, últimos 7 días \(mediana\): puerta 13 s \(4\), construcción 6 min \(3\), esperando por ti 3 h \(3\), revisión en dispositivo 24 h \(2\)\.$/);
});

test('Scenario: A stage with no sample - the stages that were skipped are not in the line', () => {
  const text = digestStages(sample('build', 6 * MIN));
  assert.match(text, /: build 6 min \(1\)\.$/);
  assert.doesNotMatch(text, /gate|device|peer|waiting for you/);
});

test('Scenario: No stage finished - the digest is the same as before, with and without usage', () => {
  const plain = renderDigest(buildStatus({ config, now: NOW, issues: [issue(1, ['relevo:built'])], prs: [] }));
  assert.equal(digestStages([]), plain);
  assert.doesNotMatch(digestStages([]), /Stages/);
  assert.equal(buildStatus({ config, now: NOW, issues: [] }).stages, null);
  const withUsage = digestWith(RUNS);
  assert.equal(digestStages([], 'en', { usage: RUNS }), withUsage);
});

test('Scenario: Nothing waiting but stage times exist - no digest is posted', () => {
  assert.equal(digestStages(STAGE_SAMPLES, 'en', { issues: [] }), null);
});

test('the stage line comes right after the usage line, so that the two read as one block', () => {
  const text = digestStages(STAGE_SAMPLES, 'en', { usage: RUNS });
  assert.match(text, /Usage, last 7 days: 3 runs, 35 turns, about \$3\.75, 1,350 tokens\.\nStages, last 7 days \(median\): gate/);
  const blocks = text.split('\n\n');
  assert.equal(blocks.length, 3, 'the header, who waits, and one block');
  assert.equal(blocks[2].split('\n').length, 2, 'the block holds the usage and the stages, with no blank line between');
});

test('Scenario: the alert on a branch behind the base says whether the merge would conflict - both languages', () => {
  const behind = (merge) => buildStatus({ config, me: 'ana', now: NOW, issues: [], prs: [pr({ behind_by: 12, requested_at: '2026-03-10T10:00:00Z', merge })] });
  const conflict = behind({ result: 'conflict', files: ['README.md', 'a.txt'] });
  assert.match(renderStatus(conflict, 'en'), /branch behind the base by 12 .*merging the base would conflict in README\.md, a\.txt/);
  assert.match(renderStatus(conflict, 'es'), /el merge tendría conflictos en README\.md, a\.txt/);
  assert.match(renderStatus(behind({ result: 'clean', files: [] }), 'en'), /merging the base would be clean/);
  assert.match(renderStatus(behind({ result: 'clean', files: [] }), 'es'), /no tendría conflictos/);
  assert.match(renderStatus(behind(undefined), 'en'), /not known whether merging the base would conflict/);
  assert.match(renderDigest(conflict, 'es'), /el merge tendría conflictos en README\.md/);
});

test('Scenario: the digest and status print the outcomes and the seconds per phase, and say how many runs have no record', () => {
  const usage = [
    { turns: 5, class: 'built', phases: [{ name: 'development', attempt: null, seconds: 120 }, { name: 'qa', attempt: 1, seconds: 40 }] },
    { turns: 2, class: 'inputs', phases: [{ name: 'planning', attempt: null, seconds: 8 }] },
    { turns: 9 },
  ];
  const report = buildStatus({ config, me: 'ana', now: NOW, issues: [], prs: [], usage });
  const en = digestWith(usage);
  assert.match(en, /Outcomes, last 7 days: 1 built, 1 stopped for missing inputs; seconds per phase: planning 8s, development 120s, QA 40s; 1 without a phase record\./);
  assert.match(digestWith(usage, 'es'), /Resultados, últimos 7 días: 1 construidas, 1 detenidas por entradas faltantes; segundos por fase: planificación 8s, desarrollo 120s, QA 40s; 1 sin registro de fases\./);
  assert.match(renderStatus(report, 'en'), /Outcomes, last 7 days: 1 built/);
  assert.doesNotMatch(renderStatus(buildStatus({ config, me: 'ana', now: NOW, issues: [], prs: [] }), 'en'), /Outcomes/);
});

test('the outcome class `limit` has a name in both languages in the usage line of the digest', async () => {
  const { OUTCOME_CLASSES } = await import('../scripts/lib/phase-log.mjs');
  const src = (await import('node:fs')).readFileSync(new URL('../scripts/lib/status.mjs', import.meta.url), 'utf8');
  OUTCOME_CLASSES.forEach((c) => {
    const key = /^[a-z]+$/.test(c) ? c : `'${c}'`;
    assert.ok(src.includes(`${key}: '`), `status.mjs names the class ${c}`);
  });
  assert.match(src, /limit: 'stopped at a limit'/);
  assert.match(src, /limit: 'detenidas en un límite'/);
});

// ---------- the share of the main agent in the digest

const detailed = (cost, mainCost, turns, mainTurns, extra = {}) => ({
  cost, turns, tokens: 100, notional: false,
  agents: [{ name: 'main', turns: mainTurns, cost: mainCost }, { name: 'dev', turns: turns - mainTurns, cost: cost - mainCost }],
  ...extra,
});

test('Scenario: Runs with the detail - the digest has a line with the share of the cost, the turns and the runs it covers, after the usage', () => {
  const text = digestWith([detailed(4, 2, 140, 100), detailed(3, 1.5, 120, 100), detailed(3, 1.5, 160, 100)]);
  const lines = text.split('\n');
  const usage = lines.findIndex((l) => l.startsWith('Usage, last 7 days:'));
  assert.ok(usage >= 0);
  assert.equal(lines[usage + 1], 'Main agent: about 50 % of the cost and 300 of 420 turns (3 of 3 runs).');
});

test('Scenario: Language of the line - Spanish gives the same figures', () => {
  const text = digestWith([detailed(4, 2, 140, 100), detailed(3, 1.5, 120, 100), detailed(3, 1.5, 160, 100)], 'es');
  assert.match(text, /^Agente principal: unos 50 % del costo y 300 de 420 turnos \(3 de 3 ejecuciones\)\.$/m);
});

test('Scenario: Share above half and at half - only above half says so, in words, and the figures are the same', () => {
  const above = digestWith([detailed(10, 5.5, 200, 150)]);
  assert.match(above, /^Main agent: about 55 % of the cost and 150 of 200 turns \(1 of 1 runs\)\. That is more than half of the cost: see "What a cloud run reports" in docs\/execution\.md\.$/m);
  assert.match(digestWith([detailed(10, 5.5, 200, 150)], 'es'), /Es más de la mitad del costo: ver "Qué reporta una ejecución en la nube" en docs\/execution\.es\.md\./);
  const half = digestWith([detailed(10, 5, 200, 150)]);
  assert.match(half, /^Main agent: about 50 % of the cost/m);
  assert.doesNotMatch(half, /more than half/);
  assert.doesNotMatch(digestWith([detailed(10, 2, 200, 50)]), /more than half/);
});

test('Scenario: Some runs without the detail - the share covers only the runs that have it, and the line says how many', () => {
  const runs = [detailed(4, 2, 140, 100), { turns: 10, cost: 9, tokens: 5, notional: false }, detailed(2, 1, 60, 40), RUNS[0]];
  const text = digestWith(runs);
  assert.match(text, /^Usage, last 7 days: 4 runs/m);
  assert.match(text, /^Main agent: about 50 % of the cost and 140 of 200 turns \(2 of 4 runs\)\.$/m);
});

test('Scenario: No run with the detail - no line about the main agent, and the line of usage is as it was', () => {
  const text = digestWith(RUNS);
  assert.doesNotMatch(text, /Main agent/);
  assert.match(text, /^Usage, last 7 days: 3 runs, 35 turns, about \$3\.75, 1,350 tokens\.$/m);
  assert.doesNotMatch(digestWith([{ turns: 3, cost: 2, notional: false, agents: [{ name: 'main', turns: 3 }] }]), /Main agent/);
});

test('Scenario: A notional cost - the share is still shown', () => {
  const text = digestWith([detailed(4, 3, 100, 90, { notional: true })]);
  assert.match(text, /\(notional\)/);
  assert.match(text, /^Main agent: about 75 % of the cost/m);
});

test('Scenario: Nothing waiting - no digest is posted, whatever the share', () => {
  assert.equal(digestWith([detailed(10, 8, 200, 150)], 'en', []), null);
});

test('Scenario: Share above half - the digest script prints the line and changes nothing: no gh call, no file, no setting', () => {
  const dir = mkdtempSync(join(tmpdir(), 'status-share-'));
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  // A `gh` that records any call: --input must never reach GitHub.
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\necho "$@" >> "${join(dir, 'gh-calls')}"\nexit 1\n`, { mode: 0o755 });
  writeFileSync(join(dir, 'relevo.yml'), tpl);
  const before = readFileSync(join(dir, 'relevo.yml'), 'utf8');
  const usage = [detailed(10, 6, 200, 150), detailed(10, 6, 200, 150)];
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ issues: [issue(1, ['relevo:built'])], prs: [], milestones: [], usage }));
  const d = spawnSync('node', [`${root}scripts/digest.mjs`, '--config', join(dir, 'relevo.yml'), '--input', join(dir, 'state.json'), '--now', '2026-03-10T12:00:00Z'], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  assert.equal(d.status, 0, d.stderr);
  assert.match(d.stdout, /^Main agent: about 60 % of the cost and 300 of 400 turns \(2 of 2 runs\)\. That is more than half of the cost/m);
  assert.equal(d.stderr, '');
  assert.equal(existsSync(join(dir, 'gh-calls')), false, 'no call to gh');
  assert.equal(readFileSync(join(dir, 'relevo.yml'), 'utf8'), before, 'relevo.yml is not touched');
  assert.deepEqual(readdirSync(dir).sort(), ['bin', 'relevo.yml', 'state.json'], 'no file is written');
});

// --- split-ready-and-go: what waits for a decision, requests nothing answers, and local builds

test('Scenario: Request with no workflow - status says the go label has no effect and lists the request with the command', () => {
  const issues = [issue(42, ['relevo:ready', 'relevo:go'], 'beto')];
  const r = buildStatus({ config, me: 'ana', now: NOW, issues, cloudBuilds: false, cloudReason: 'no_workflow' });
  assert.deepEqual(r.cloud, { builds: false, reason: 'no_workflow' });
  assert.deepEqual(r.unanswered, [{ number: 42, title: 'Issue 42', command: '/relevo:go 42' }]);
  const text = renderStatus(r);
  assert.match(text, /The go label has no effect in this repository: the go workflow is not installed\. Approved issues are built with \/relevo:go <n>\./);
  assert.match(text, /#42 Issue 42 → \/relevo:go 42/);
  assert.equal(text.match(/has no effect/g).length, 1, 'said once');
  assert.match(renderStatus(r, 'es'), /La etiqueta go no tiene efecto en este repositorio/);
});

test('Scenario: Request during a pause - status says the cloud is paused and the request is served when it resumes', () => {
  const r = buildStatus({ config, me: 'ana', now: NOW, issues: [issue(42, ['relevo:ready', 'relevo:go'])], cloudBuilds: false, cloudReason: 'paused' });
  const text = renderStatus(r);
  assert.match(text, /The cloud is paused \(RELEVO_CLOUD_GO is off\)/);
  assert.match(text, /#42 Issue 42: served when the cloud resumes/);
  assert.match(renderStatus(r, 'es'), /#42 Issue 42: se atiende cuando la nube se reanude/);
});

test('no credential: the go label only gets the comment of a local run, and the requests are listed with the command', () => {
  const r = buildStatus({ config, me: 'ana', now: NOW, issues: [issue(42, ['relevo:ready', 'relevo:go'])], cloudBuilds: false, cloudReason: 'no_credential' });
  assert.match(renderStatus(r), /The cloud has no model credential/);
  assert.match(renderStatus(r), /#42 Issue 42 → \/relevo:go 42/);
});

test('while the cloud builds there is no notice and no request is listed as unanswered', () => {
  const r = buildStatus({ config, me: 'ana', now: NOW, issues: [issue(42, ['relevo:ready', 'relevo:go'])] });
  assert.deepEqual(r.unanswered, []);
  assert.doesNotMatch(renderStatus(r), /no effect|paused|credential/);
});

test('Scenario: Stuck local build - the alert says it is a local build, who started it, and that ready starts nothing', () => {
  const issues = [{ ...aged(7, ['relevo:building', 'relevo:local'], '2026-03-10T05:00:00Z'), local_by: 'ana' }];
  const r = buildStatus({ config, me: 'beto', now: NOW, issues });
  assert.deepEqual(r.alerts, [{ type: 'stuck-build', issue: 7, hours: 7, command: '/relevo:go 7', local: true, by: 'ana' }]);
  assert.match(renderStatus(r), /#7 local build started by @ana with no activity for 7h: remove relevo:building and relevo:local and apply relevo:ready again \(it starts nothing\), then apply relevo:go or run \/relevo:go 7/);
  assert.match(renderStatus(r, 'es'), /#7 build local iniciado por @ana sin actividad desde hace 7h/);
  assert.match(renderDigest(r), /- #7 local build \(@ana\) with no activity for 7h/);
});

test('gatherStatus reads why the cloud does not build and who started a local build', () => {
  const gh = (args) => {
    const path = args[args.length - 1];
    if (path.includes('labels=relevo%3Abuilding')) return JSON.stringify([[{ number: 7, title: 'T', labels: [{ name: 'relevo:building' }, { name: 'relevo:local' }], assignees: [], updated_at: '2026-03-10T05:00:00Z' }]]);
    if (path.includes('issues?')) return JSON.stringify([[]]);
    if (path.includes('/pulls?')) return JSON.stringify([[]]);
    if (path.includes('/issues/7/timeline')) return JSON.stringify([[{ event: 'labeled', label: { name: 'relevo:local' }, actor: { login: 'ana' }, created_at: '2026-03-10T05:00:00Z' }]]);
    if (path.endsWith('.github/workflows/relevo-go.yml')) return '{}';
    if (path.endsWith('/actions/variables/RELEVO_CLOUD_GO')) throw new Error('HTTP 404 Not Found');
    if (path.endsWith('/actions/secrets')) return JSON.stringify({ secrets: [] });
    throw new Error(`unexpected ${path}`);
  };
  const data = gatherStatus({ gh, repo: 'acme/app', config });
  assert.equal(data.cloudBuilds, false);
  assert.equal(data.cloudReason, 'no_credential');
  assert.equal(data.issues.find((i) => i.number === 7).local_by, 'ana');
});

// ---------- the builds running on this machine (go-visibility)

const LOCAL = (extra = {}) => ({ issue: 42, phase: { phase: 'development', attempt: null, of: null }, group: { group: 2, of: 3 }, tasks: { done: 3, total: 6 }, minutes: 12, lastChangeMinutes: 1, ...extra });

test('Scenario: A build running here - a section shows the issue with its phase, "group 2 of 3", its tasks, its minutes and its last change', () => {
  const r = buildStatus({ config, me: 'ana', now: NOW, issues: [issue(42, ['relevo:building'])], localBuilds: [LOCAL()] });
  assert.equal(r.localBuilds.length, 1);
  const text = renderStatus(r);
  assert.match(text, /Building on this machine:\n  #42 \[12 min\] development · group 2 of 3 · tasks 3 of 6 \(last change 1 min ago\)/);
  assert.doesNotMatch(text, /Building, no progress/);
  assert.match(renderStatus(r, 'es'), /En construcción en esta máquina:\n  #42 \[12 min\] desarrollo · grupo 2 de 3 · tareas 3 de 6 \(último cambio hace 1 min\)/);
});

test('Scenario: Nothing running here - the section is not shown', () => {
  const r = buildStatus({ config, me: 'ana', now: NOW, issues: [issue(1, ['relevo:built'])], localBuilds: [] });
  assert.deepEqual(r.localBuilds, []);
  assert.doesNotMatch(renderStatus(r), /Building on this machine|Building, no progress/);
  const none = buildStatus({ config, me: 'ana', now: NOW, issues: [issue(1, ['relevo:built'])] });
  assert.doesNotMatch(renderStatus(none), /Building on this machine|Building, no progress/);
});

test('Scenario: A build on another machine - a local build (`building` with `local`) whose state is not here is listed without progress', () => {
  const issues = [issue(42, ['relevo:building', 'relevo:local']), issue(43, ['relevo:building', 'relevo:local']), issue(44, ['relevo:building'])];
  const r = buildStatus({ config, me: 'ana', now: NOW, issues, localBuilds: [LOCAL()] });
  assert.deepEqual(r.buildingElsewhere.map((e) => e.number), [43], 'a cloud build (#44, no local label) has no state on any machine and is not listed');
  const text = renderStatus(r);
  assert.match(text, /Building on another machine, no progress here:\n  #43 Issue 43/);
  assert.doesNotMatch(text, /#43 .*min/);
  assert.match(renderStatus(r, 'es'), /En construcción en otra máquina, sin progreso aquí:\n  #43 Issue 43/);
});

test('the builds of this machine are read from the state folders beside the worktrees, and only the ones still running', async () => {
  const { readLocalBuilds } = await import('../scripts/lib/status-local.mjs');
  const { realState, writeBuildEnd, writeBuildStart } = await import('../scripts/lib/build-state.mjs');
  const { realpathSync } = await import('node:fs');
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'relevo-st-')));
  const repo = join(parent, 'shop');
  mkdirSync(repo);
  const states = join(parent, '.relevo-worktrees', '.state');
  const T0 = Date.parse('2026-11-17T10:00:00Z');
  const make = (name, { worktree = true, ended = false } = {}) => {
    mkdirSync(join(states, name), { recursive: true });
    if (worktree) mkdirSync(join(parent, '.relevo-worktrees', name), { recursive: true });
    writeBuildStart(join(states, name), { issue: Number(name.split('-').pop()), changeId: null, now: T0 });
    if (ended) writeBuildEnd(join(states, name), { status: 0, now: T0 + 1000 });
  };
  make('shop-42');
  make('shop-43', { ended: true });
  make('shop-44', { worktree: false });
  make('other-45');
  const builds = readLocalBuilds({ repoRoot: repo, state: realState, now: T0 + 5 * 60000 });
  assert.deepEqual(builds.map((b) => b.issue), [42]);
  assert.equal(builds[0].minutes, 5);
  assert.deepEqual(readLocalBuilds({ repoRoot: join(parent, 'nowhere'), state: realState, now: T0 }), []);
});

test('the status skill says that it shows the builds of this machine, from the state beside the worktrees, and not those of other machines', () => {
  const skill = readFileSync(`${root}skills/status/SKILL.md`, 'utf8');
  assert.match(skill, /the builds running on this machine[^)]*the group, the tasks done, the minutes and when its progress last changed/);
  assert.match(skill, /state beside the worktrees, only for this machine/);
  assert.match(skill, /listed without progress/);
});

// ---------- what QA stopped, in the digest

const qaComment = (over) => ({ user: { type: 'Bot' }, created_at: NOW.toISOString(), body: recordMarker({ command: 'go', passed: true, rounds: [attemptOf()], ...over }) });
const caught = [attemptOf({ findings: [{ lens: 'spec', class: 'fixable', text: 'x' }] }), attemptOf()];

test('Scenario: A week with records - four runs, two stopped by QA and one defect corrected by a person, from one read of the comments', () => {
  const comments = [
    qaComment({ rounds: caught }), qaComment({ rounds: [attemptOf({ gate: 'red' }), attemptOf()] }), qaComment({}),
    qaComment({ command: 'fix', kind: 'defect' }),
    { ...qaComment({ rounds: caught }), created_at: new Date(NOW.getTime() - 8 * 24 * 3600 * 1000).toISOString() },
  ];
  const calls = [];
  const { qaRecords, usage } = gatherRuns({ gh: (args) => { calls.push(args); return JSON.stringify([comments]); }, repo: 'acme/app', now: NOW });
  assert.equal(calls.length, 1);
  assert.deepEqual(usage, []);
  const text = (language) => renderDigest(buildStatus({ config, now: NOW, issues: [issue(1, ['relevo:built'])], prs: [], qaRecords }), language);
  assert.match(text('en'), /\n\nQA, last 7 days: 4 runs recorded, 2 stopped by QA, 1 defect corrected by a person\.$/);
  assert.match(text('es'), /\n\nQA, últimos 7 días: 4 ejecuciones con registro, 2 detenidas por QA, 1 defecto corregido por una persona\.$/);
});

test('Scenario: A week without records - the digest has no line about QA', () => {
  assert.doesNotMatch(digestWith([]), /QA,/);
  assert.doesNotMatch(digestWith(RUNS), /QA,/);
});

// ---------- the Build report of a local build of another machine (#260)

import { renderReport } from '../scripts/lib/build-report.mjs';
import { usageMarker, parseLocalUsage } from '../scripts/lib/run-usage.mjs';

const PROGRESS = { phase: { phase: 'development', attempt: 1, of: 3 }, group: { group: 2, of: 3 }, tasks: { done: 4, total: 9 }, minutes: 12 };
const reportBody = (over = {}) => renderReport({ attempts: [{ result: 'running' }], progress: PROGRESS, login: 'ana', now: Date.parse('2026-03-10T11:55:00Z'), ...over });
const reportGh = (comments) => (args) => {
  const path = args[args.length - 1];
  if (path.includes('labels=relevo%3Abuilding')) return JSON.stringify([[{ number: 7, title: 'T', labels: [{ name: 'relevo:building' }, { name: 'relevo:local' }], assignees: [], updated_at: '2026-03-10T11:55:00Z' }]]);
  if (path.includes('issues?') || path.includes('/pulls?')) return '[]';
  if (path.includes('/issues/7/timeline')) return '[[]]';
  if (path.includes('/issues/7/comments')) { if (comments === null) throw new Error('HTTP 500'); return JSON.stringify([comments]); }
  throw new Error('HTTP 404');
};
const person = (body, updated = '2026-03-10T11:55:00Z') => ({ user: { login: 'ana', type: 'User' }, created_at: '2026-03-10T11:00:00Z', updated_at: updated, body });

test('gatherStatus reads the Build report of a local build: who, when it was last edited, attempts and progress', () => {
  const issue7 = gatherStatus({ gh: reportGh([person('hello'), person(reportBody())]), repo: 'o/r', config, now: NOW }).issues.find((i) => i.number === 7);
  assert.equal(issue7.build_report.by, 'ana');
  assert.equal(issue7.build_report.updatedAt, '2026-03-10T11:55:00Z');
  assert.deepEqual(issue7.build_report.progress, PROGRESS);
  assert.equal(issue7.build_report.attempts[0].result, 'running');
});

test('a local build with no Build report, or whose comments cannot be read, has no report and nothing is said as unread', () => {
  const none = gatherStatus({ gh: reportGh([person('hello')]), repo: 'o/r', config, now: NOW });
  assert.equal(none.issues.find((i) => i.number === 7).build_report, undefined);
  const failing = gatherStatus({ gh: reportGh(null), repo: 'o/r', config, now: NOW });
  assert.equal(failing.issues.find((i) => i.number === 7).build_report, null);
  assert.deepEqual(failing.unread, []);
});

test('parseLocalUsage: a Build report by a person with the usage marker of a local run counts; otherwise it does not', () => {
  const marker = usageMarker({ turns: 5, cost: 1.5, tokens: 900 }, { subscription: true, local: { by: 'ana' } });
  const ended = renderReport({ attempts: [{ result: 'ok', status: 0, turns: 5, cost: 1.5, tokens: 900 }], login: 'ana', now: NOW.getTime(), final: true, usage: { turns: 5, cost: 1.5, tokens: 900 } });
  const run = parseLocalUsage(person(ended));
  assert.deepEqual([run.turns, run.cost, run.tokens, run.notional], [5, 1.5, 900, false]);
  assert.equal(parseLocalUsage(person(reportBody())), null, 'still running: no usage marker');
  assert.equal(parseLocalUsage(person(marker)), null, 'a usage marker typed by a person without a Build report');
  assert.equal(parseLocalUsage(person(`${reportBody()}\n${usageMarker({ turns: 5 })}`)), null, 'a marker that is not of a local run');
});

test('gatherRuns keeps the local runs apart from the cloud usage', () => {
  const ended = renderReport({ attempts: [{ result: 'ok', status: 0, turns: 5 }], login: 'ana', now: NOW.getTime(), final: true, usage: { turns: 5, cost: 1.5, tokens: 900 } });
  const gh = () => JSON.stringify([[{ ...person(ended), created_at: '2026-03-09T10:00:00Z' }, botComment('2026-03-09T10:00:00Z', mark({ turns: 3 }))]]);
  const r = gatherRuns({ gh, repo: 'o/r', now: NOW });
  assert.deepEqual(r.usage.map((u) => u.turns), [3]);
  assert.deepEqual(r.localUsage.map((u) => u.turns), [5]);
});

const elsewhereAt = (minutesAgo, attempts = [{ result: 'running' }], extra = {}) => {
  const updatedAt = new Date(NOW.getTime() - minutesAgo * 60000).toISOString();
  const issues = [{ ...issue(43, ['relevo:building', 'relevo:local']), build_report: { by: 'beto', updatedAt, attempts, progress: PROGRESS, ...extra } }];
  return buildStatus({ config, me: 'ana', now: NOW, issues, localBuilds: [] });
};

test('Scenario: a build on another machine with a Build report edited 5 minutes ago shows its progress and who runs it', () => {
  const text = renderStatus(elsewhereAt(5));
  assert.match(text, /Building on another machine:\n  #43 \[12 min\] development.*group 2 of 3.*tasks 4 of 9 \(@beto, last edit 5 min ago\)/);
  assert.doesNotMatch(text, /no progress here|may have stopped/);
  assert.match(renderStatus(elsewhereAt(5), 'es'), /En construcción en otra máquina:\n  #43 .*\(@beto, última edición hace 5 min\)/);
});

test('Scenario: more than 15 minutes without an edit is "no news"; exactly 15, or an ended build, is not', () => {
  assert.match(renderStatus(elsewhereAt(20)), /@beto, no news for 20 min, may have stopped\)/);
  assert.match(renderStatus(elsewhereAt(20), 'es'), /sin noticias hace 20 min, puede haberse detenido/);
  assert.equal(elsewhereAt(15).buildingElsewhere[0].report.quiet, false);
  assert.equal(elsewhereAt(16).buildingElsewhere[0].report.quiet, true);
  assert.equal(elsewhereAt(60, [{ result: 'ok', status: 0 }]).buildingElsewhere[0].report.quiet, false);
  assert.doesNotMatch(renderStatus(elsewhereAt(60, [{ result: 'failed', status: 1 }])), /may have stopped/);
});

test('Scenario: a Build report that cannot be read leaves the line without progress', () => {
  const issues = [{ ...issue(43, ['relevo:building', 'relevo:local']), build_report: null }];
  const r = buildStatus({ config, me: 'ana', now: NOW, issues, localBuilds: [] });
  assert.match(renderStatus(r), /Building on another machine, no progress here:\n  #43 Issue 43/);
});

test('Scenario: the digest has one separate line for local builds, notional when a subscription, and the cloud line is as it was', () => {
  const issues = [issue(1, ['relevo:built'])];
  const cloud = [{ turns: 10, cost: 2, tokens: 1000, notional: false }];
  const local = [{ turns: 5, cost: 1.5, tokens: 900, notional: true }, { turns: 3, cost: 0.5, tokens: 100, notional: true }];
  const base = renderDigest(buildStatus({ config, now: NOW, issues, usage: cloud }));
  const both = renderDigest(buildStatus({ config, now: NOW, issues, usage: cloud, localUsage: local }));
  assert.ok(both.startsWith(base), 'the cloud line and what follows are unchanged');
  assert.match(both, /Usage, last 7 days: 1 run, 10 turns, about \$2\.00, 1,000 tokens\./);
  assert.match(both, /Local builds, last 7 days: 2 runs, 8 turns, about \$2\.00 \(notional\), 1,000 tokens\./);
  const only = renderDigest(buildStatus({ config, now: NOW, issues, localUsage: local }), 'es');
  assert.match(only, /Builds locales, últimos 7 días: 2 ejecuciones, 8 turnos, unos \$2\.00 \(nocional\)/);
  assert.doesNotMatch(only, /Uso, últimos/);
  assert.doesNotMatch(renderDigest(buildStatus({ config, now: NOW, issues, usage: cloud })), /Local builds/);
});

// --- withdraw-approval-on-edit: an approved issue whose text changed is waiting on the person

const READY = '2026-03-09T09:00:00Z';
const approvedIssue = (number, labels, over = {}) => ({ ...issue(number, labels), ready_at: READY, ...over });

test('Scenario: The text changed after ready - the issue is waiting on the person to approve it again, not approved', () => {
  const r = buildStatus({ config, me: 'ana', now: NOW, issues: [approvedIssue(1, ['relevo:ready'], { body_edited_at: '2026-03-10T08:00:00Z' }), approvedIssue(2, ['relevo:ready'])] });
  assert.deepEqual(r.onMe.map((e) => [e.number, e.approveAgain]), [[1, true]]);
  assert.deepEqual(r.readyForMe.map((e) => e.number), [2], 'only the unedited issue is approved to build');
  assert.deepEqual(r.waitingOnOthers.map((e) => e.number), [2]);
  const text = renderStatus(r);
  assert.match(text, /Waiting on you:\n {2}#1 Issue 1 → approve it again with ready/);
  assert.doesNotMatch(text.split('Approved, waiting for you to build them')[1] ?? '', /#1 /);
  assert.match(renderStatus(r, 'es'), /#1 Issue 1 → apruébalo de nuevo con ready/);
});

test('a title changed after ready counts the same, and an edit before ready does not', () => {
  const r = buildStatus({ config, me: 'ana', now: NOW, issues: [approvedIssue(1, ['relevo:ready'], { title_edited_at: '2026-03-10T08:00:00Z' }), approvedIssue(2, ['relevo:ready'], { body_edited_at: '2026-03-08T08:00:00Z', title_edited_at: '2026-03-08T08:00:00Z' })] });
  assert.deepEqual(r.onMe.map((e) => e.number), [1]);
  assert.deepEqual(r.readyForMe.map((e) => e.number), [2]);
});

test('Scenario: A queued or blocked issue - listed under waiting on you with the same line, and not under waiting on others', () => {
  const r = buildStatus({ config, me: 'ana', now: NOW, issues: [approvedIssue(1, ['relevo:queued'], { body_edited_at: '2026-03-10T08:00:00Z' }), approvedIssue(2, ['relevo:blocked'], { body_edited_at: '2026-03-10T08:00:00Z' }), approvedIssue(3, ['relevo:queued'])] });
  assert.deepEqual(r.onMe.map((e) => e.number), [1, 2]);
  assert.deepEqual(r.waitingOnOthers.map((e) => e.number), [3]);
});

test('Scenario: The edit cannot be read - the issue is not listed as approved and the report says what it could not read', () => {
  const unread = [{ what: 'edit', issue: 1, reason: 'GraphQL is blocked in a session on the web' }];
  const r = buildStatus({ config, me: 'ana', now: NOW, unread, issues: [approvedIssue(1, ['relevo:ready']), approvedIssue(2, ['relevo:ready'])] });
  assert.deepEqual(r.readyForMe.map((e) => e.number), [2]);
  assert.match(renderStatus(r), /Could not read, so this report may be incomplete:\n {2}the last edit of #1 \(GraphQL is blocked in a session on the web\): it is not listed as approved/);
  assert.match(renderStatus(r, 'es'), /la última edición de #1 .*no se lista como aprobado/);
});

// A fake GitHub for the gather: one approved issue of ana, its timeline and the answer of the GraphQL request.
function editGh({ edited = '2026-03-10T08:00:00Z', renamed = null, graphql = 'ok', calls = [] } = {}) {
  return (args) => {
    calls.push(args);
    if (args.includes('graphql')) {
      if (graphql === 'error') throw new Error('HTTP 403');
      return JSON.stringify({ data: { repository: { issue: { lastEditedAt: edited } } } });
    }
    const path = args[args.length - 1];
    if (path.includes('issues?') && path.includes('labels=relevo%3Aready')) return JSON.stringify([[{ number: 7, title: 'T', labels: [{ name: 'relevo:ready' }], assignees: [{ login: 'ana' }], milestone: null, updated_at: edited }]]);
    if (path.includes('issues?') || path.includes('/pulls?')) return '[]';
    if (/issues\/7\/timeline/.test(path)) return JSON.stringify([[{ event: 'labeled', label: { name: 'relevo:ready' }, actor: { login: 'luz' }, created_at: READY }, ...(renamed ? [{ event: 'renamed', created_at: renamed }] : [])]]);
    throw new Error('HTTP 404');
  };
}

test('gatherStatus reads when ready was applied and the last edit, only for the approved issues of the person, and buildStatus uses them', () => {
  const calls = [];
  const data = gatherStatus({ gh: editGh({ calls }), repo: 'o/r', config, me: 'ana', now: NOW, env: {} });
  const i = data.issues.find((x) => x.number === 7);
  assert.equal(i.ready_at, READY);
  assert.equal(i.body_edited_at, '2026-03-10T08:00:00Z');
  assert.equal(buildStatus({ config, me: 'ana', now: NOW, ...data }).onMe[0].number, 7);
  const other = [];
  gatherStatus({ gh: editGh({ calls: other }), repo: 'o/r', config, me: 'beto', now: NOW, env: {} });
  assert.equal(other.some((a) => a.includes('graphql') || /timeline/.test(a.at(-1))), false, 'nothing is read for the issues of someone else');
});

test('gatherStatus reads a renamed title, and a body never edited is not an edit', () => {
  const data = gatherStatus({ gh: editGh({ edited: null, renamed: '2026-03-10T07:00:00Z' }), repo: 'o/r', config, me: 'ana', now: NOW, env: {} });
  const i = data.issues.find((x) => x.number === 7);
  assert.equal(i.body_edited_at, null);
  assert.equal(i.title_edited_at, '2026-03-10T07:00:00Z');
  assert.equal(buildStatus({ config, me: 'ana', now: NOW, ...data }).onMe[0].number, 7);
});

test('Scenario: A session on the web - GraphQL is not asked, and the issue is reported as not read, never as approved', () => {
  const calls = [];
  const data = gatherStatus({ gh: editGh({ calls }), repo: 'o/r', config, me: 'ana', now: NOW, env: { CLAUDE_CODE_REMOTE: 'true' } });
  assert.equal(calls.some((a) => a.includes('graphql')), false);
  assert.deepEqual(data.unread.filter((u) => u.what === 'edit').map((u) => u.issue), [7]);
  assert.deepEqual(buildStatus({ config, me: 'ana', now: NOW, ...data }).readyForMe, []);
});

test('a request for the last edit that fails is reported as not read', () => {
  const data = gatherStatus({ gh: editGh({ graphql: 'error' }), repo: 'o/r', config, me: 'ana', now: NOW, env: {} });
  assert.equal(data.unread.filter((u) => u.what === 'edit').length, 1);
  assert.deepEqual(buildStatus({ config, me: 'ana', now: NOW, ...data }).readyForMe, []);
});

test('Scenario: Every command shows the recovery - status shows the command of the recovery, or its line, and go when none was read', () => {
  const config = { labels: {}, team: { members: [], spec_writer: 'w' }, review: {}, limits: { building_alert_hours: 3, review_sla_hours: 24 } };
  const issues = [1, 2, 3].map((number) => ({ number, title: `t${number}`, labels: ['relevo:build-failed'], assignees: ['ana'] }));
  const recoveries = { 1: { command: '/relevo:go 1 --retry', line: 'l1' }, 2: { command: null, line: 'raise the limit' } };
  const report = buildStatus({ config, issues, recoveries, me: 'ana' });
  assert.deepEqual(report.onMe.map((e) => e.command), ['/relevo:go 1 --retry', null, '/relevo:go 3']);
  assert.deepEqual(report.waiting.ana.map((w) => w.command), ['/relevo:go 1 --retry', null, '/relevo:go 3']);
  assert.match(renderStatus(report, 'en'), /#2 t2 → raise the limit/);
});
