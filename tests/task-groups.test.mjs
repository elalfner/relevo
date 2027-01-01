import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { doneTaskIds, taskGroups } from '../scripts/lib/task-groups.mjs';

const CLI = fileURLToPath(new URL('../scripts/task-groups.mjs', import.meta.url));

const THREE_SECTIONS = `# Tasks

## 1. Configuration

- [x] 1.1 done already
- [ ] 1.2 add the setting
- [ ] 1.3 add the template

## 2. Guard

- [ ] 2.1 write the library
- [ ] 2.2 write the command

## 3. Docs

- [ ] 3.1 update the docs

## Workflow follow-up

- Commit on the branch.
`;

test('Scenario: A change with three sections - one group per section, in file order, with only the pending tasks', () => {
  const { groups, pending } = taskGroups(THREE_SECTIONS);
  assert.equal(pending, 5);
  assert.deepEqual(groups.map((g) => [g.section, g.title, g.tasks]), [
    ['1', 'Configuration', ['1.2', '1.3']],
    ['2', 'Guard', ['2.1', '2.2']],
    ['3', 'Docs', ['3.1']],
  ]);
});

test('Scenario: A small change - three tasks or fewer are one group', () => {
  const small = '## 1. A\n\n- [ ] 1.1 a\n\n## 2. B\n\n- [ ] 2.1 b\n- [x] 2.2 done\n\n## 3. C\n\n- [ ] 3.1 c\n';
  const { groups, pending } = taskGroups(small);
  assert.equal(pending, 3);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].tasks, ['1.1', '2.1', '3.1']);
  // Four pending tasks in two sections are two groups.
  assert.equal(taskGroups('## 1. A\n- [ ] 1.1 a\n- [ ] 1.2 a\n## 2. B\n- [ ] 2.1 b\n- [ ] 2.2 b\n').groups.length, 2);
});

test('a section with every task done has no group, and a change with nothing pending has none at all', () => {
  const done = '## 1. A\n- [x] 1.1 a\n## 2. B\n- [ ] 2.1 b\n- [ ] 2.2 b\n- [ ] 2.3 b\n- [ ] 2.4 b\n';
  assert.deepEqual(taskGroups(done).groups.map((g) => g.section), ['2']);
  const none = { groups: [], launches: [], pending: 0 };
  assert.deepEqual(taskGroups('## 1. A\n- [x] 1.1 a\n'), none);
  assert.deepEqual(taskGroups(''), none);
  assert.deepEqual(taskGroups(undefined), none);
});

test('a task under no section goes in a group of its own at the end', () => {
  const text = '- [ ] 0.1 loose\n- [ ] 0.2 loose\n## 1. A\n- [ ] 1.1 a\n- [ ] 1.2 a\n';
  const { groups } = taskGroups(text);
  assert.deepEqual(groups.map((g) => [g.section, g.tasks]), [['1', ['1.1', '1.2']], [null, ['0.1', '0.2']]]);
});

test('the command prints the groups as JSON and exits 2 without a readable file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-groups-'));
  const file = join(dir, 'tasks.md');
  writeFileSync(file, THREE_SECTIONS);
  const ok = spawnSync(process.execPath, [CLI, file], { encoding: 'utf8' });
  assert.equal(ok.status, 0);
  assert.equal(JSON.parse(ok.stdout).groups.length, 3);
  assert.equal(spawnSync(process.execPath, [CLI], { encoding: 'utf8' }).status, 2);
  assert.equal(spawnSync(process.execPath, [CLI, join(dir, 'missing.md')], { encoding: 'utf8' }).status, 2);
});

test('Scenario: Three replicas - each is a group of its own, flagged replica, and the small-change rule does not join them', () => {
  const text = `## 1. Template

- [ ] 1.1 build the orders screen

## 2. Replicas

- [ ] 2.1 [replica] Invoices screen
  - Rename: Orders -> Invoices
- [ ] 2.2 [replica] Payments screen
- [ ] 2.3 [replica] Refunds screen
`;
  const r = taskGroups(text);
  assert.equal(r.pending, 4);
  assert.deepEqual(r.groups.map((g) => [g.tasks.join(','), g.replica === true, g.section]), [['1.1', false, '1'], ['2.1', true, '2'], ['2.2', true, '2'], ['2.3', true, '2']]);
  assert.equal(r.groups[1].title, 'Invoices screen');
});

test('a change with two small normal groups and a replica joins only the normal ones', () => {
  const r = taskGroups('## 1. A\n\n- [ ] 1.1 a\n\n## 2. B\n\n- [ ] 2.1 b\n\n## 3. R\n\n- [ ] 3.1 [replica] c\n');
  assert.deepEqual(r.groups.map((g) => [g.tasks.join(','), g.replica === true]), [['1.1,2.1', false], ['3.1', true]]);
  assert.equal(r.pending, 3);
});

test('a checked replica is not pending', () => {
  assert.deepEqual(taskGroups('## 1. R\n\n- [x] 1.1 [replica] done\n- [ ] 1.2 [replica] todo\n').groups.map((g) => g.tasks), [['1.2']]);
});

test('doneTaskIds lists the checked tasks in order, once each, and nothing else', () => {
  const text = `# Tasks

## 1. A

- [x] 1.1 done
- [X] 1.2 done too
- [ ] 1.3 pending
  - [x] a note that is not a task

## 2. B

- [x] 2.1 [replica] Invoices
  - Rename: Orders -> Invoices
- [x]  3.1 two spaces
- [x] 10.12 a big number
- [x] not-a-number
- [x] 1.1 again
`;
  assert.deepEqual(doneTaskIds(text), ['1.1', '1.2', '2.1', '3.1', '10.12']);
  assert.deepEqual(doneTaskIds(''), []);
  assert.deepEqual(doneTaskIds(undefined), []);
});

// A tasks.md with one section per number given, each with that many unchecked tasks.
const sections = (...sizes) => sizes.map((size, s) => `## ${s + 1}. S${s + 1}\n\n${Array.from({ length: size }, (_, t) => `- [ ] ${s + 1}.${t + 1} task\n`).join('')}`).join('\n');
const launched = (text, options) => taskGroups(text, options).launches.map((l) => l.groups);

test('Scenario: Eight tasks in three sections - one launch, with the tasks of the three in order', () => {
  assert.deepEqual(taskGroups(sections(3, 3, 2)).launches, [{ groups: [1, 2, 3], tasks: ['1.1', '1.2', '1.3', '2.1', '2.2', '2.3', '3.1', '3.2'] }]);
});

test('Scenario: Twenty tasks in six sections - three launches of two sections', () => {
  const { groups, launches, pending } = taskGroups(sections(4, 4, 3, 3, 4, 2));
  assert.equal(pending, 20);
  assert.equal(groups.length, 6);
  assert.deepEqual(launches.map((l) => l.groups), [[1, 2], [3, 4], [5, 6]]);
});

test('Scenario: A section with more than 8 tasks - it is whole in a launch of its own', () => {
  assert.deepEqual(launched(sections(2, 9, 2)), [[1], [2], [3]]);
  assert.equal(taskGroups(sections(2, 9, 2)).launches[1].tasks.length, 9);
});

test('Scenario: A resumed build - the launches are made from the pending tasks only', () => {
  const resumed = sections(4, 4, 4).replace(/\[ \] 1\./g, '[x] 1.');
  assert.deepEqual(taskGroups(resumed).launches, [{ groups: [1, 2], tasks: ['2.1', '2.2', '2.3', '2.4', '3.1', '3.2', '3.3', '3.4'] }]);
});

test('Scenario: Replicas and Antigravity - each launch is one group', () => {
  const replicated = `${sections(2, 2)}\n## 3. R\n\n- [ ] 3.1 [replica] a\n- [ ] 3.2 [replica] b\n`;
  assert.deepEqual(launched(replicated), [[1], [2], [3], [4]]);
  assert.deepEqual(launched(sections(2, 2), { tool: 'antigravity' }), [[1], [2]]);
  assert.deepEqual(launched(sections(2, 2)), [[1, 2]]);
});

test('the command prints the launches, one group each with --tool antigravity', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'relevo-launches-')), 'tasks.md');
  writeFileSync(file, sections(2, 2));
  const printed = (...args) => JSON.parse(spawnSync(process.execPath, [CLI, file, ...args], { encoding: 'utf8' }).stdout).launches.map((l) => l.groups);
  assert.deepEqual(printed(), [[1, 2]]);
  assert.deepEqual(printed('--tool', 'antigravity'), [[1], [2]]);
});
