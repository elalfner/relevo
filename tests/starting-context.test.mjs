import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

// The record of what the agents start with (documentation spec, "The starting context of the agents is recorded").
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const record = () => read('docs/pilot-findings.md').split(/^# The starting context of each agent.*$/m)[1];
const agents = readdirSync(new URL('../agents/', import.meta.url)).map((f) => f.replace(/\.md$/, ''));
const rows = () => record().split(/^## What an agent starts with$/m)[1].split(/^### /m)[0].split('\n').filter((l) => l.startsWith('|'));
const cells = (line) => line.split('|').slice(1, -1).map((c) => c.replace(/[*`]/g, '').trim());
const number = (cell) => Number(cell.replace(/,/g, ''));

test('Scenario: the investigation ends, every agent has its parts and they add up', () => {
  const [head, , ...body] = rows().map(cells);
  assert.deepEqual(head.slice(1).sort(), [...agents].sort());
  for (const part of [/^Skills/, /tools$/, /^Instructions of the agent$/, /^Project files$/, /^Unexplained$/]) assert.ok(body.some((r) => part.test(r[0])), String(part));
  const total = body.find((r) => r[0] === 'Total');
  head.slice(1).forEach((agent, i) => {
    const sum = body.filter((r) => r !== total).reduce((n, r) => n + number(r[i + 1]), 0);
    assert.equal(sum, number(total[i + 1]), agent);
  });
  assert.match(record(), /## Environment and method/);
  assert.match(record(), /Claude Code \d+\.\d+\.\d+/);
});

test('Scenario: a candidate says the saving measured and what could stop working', () => {
  const section = record().split(/^## Candidates to be reduced$/m)[1].split(/^## /m)[0];
  const [head, , ...body] = section.split('\n').filter((l) => l.startsWith('|')).map(cells);
  assert.deepEqual(head, ['Candidate', 'Saving measured per agent', 'What could stop working']);
  assert.ok(body.length > 0);
  for (const [candidate, saving, risk] of body) {
    assert.match(saving, /\d/, candidate);
    assert.ok(risk.length > 0, candidate);
  }
});

test('Scenario: what is unexplained has its size, and the record names nothing identifying', () => {
  assert.match(record(), /\*\*Unexplained\*\* is what was left after every removal/);
  assert.doesNotMatch(record(), /\/Users\/|\/home\/|github\.com|[\w.-]+\/[\w.-]+#\d|@[a-z]/i);
});

test('Scenario: the tests end - the trial of the tool lists gives both builds, the evaluation and the tools applied', () => {
  const trial = read('docs/pilot-findings.md').split(/^# The tool lists of the agents.*$/m)[1].split(/^# /m)[0];
  const table = trial.split('\n').filter((l) => /^\| (Agent|Without|With the|Saved)/.test(l)).map(cells);
  const [head, without, withLists, saved] = table;
  assert.deepEqual(head.slice(1).sort(), [...agents].sort());
  head.slice(1).forEach((agent, i) => assert.equal(number(without[i + 1]) - number(withLists[i + 1]), number(saved[i + 1]), agent));
  const applied = read('agents/dev.md').match(/^disallowedTools: (.*)$/m)[1].split(', ');
  for (const tool of applied) assert.ok(trial.includes(`\`${tool}\``), tool);
  assert.match(trial, /^## The lens evaluation$/m);
  assert.match(trial, /ended `built`/);
  assert.doesNotMatch(trial, /\/Users\/|\/home\/|github\.com|[\w.-]+\/[\w.-]+#\d|@[a-z]/i);
});
