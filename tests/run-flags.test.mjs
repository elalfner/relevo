import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadConfig } from '../scripts/lib/config.mjs';
import { ALLOWED_TOOLS, DISALLOWED_TOOLS, runFlags } from '../scripts/lib/run-flags.mjs';

const root = new URL('../', import.meta.url).pathname;
const { config } = loadConfig(readFileSync(`${root}templates/relevo.yml`, 'utf8'));

test('the flags carry the limits of relevo.yml and the closed lists of tools', () => {
  assert.deepEqual(runFlags(config), ['--max-turns', '100', '--max-budget-usd', '5', '--allowedTools', ALLOWED_TOOLS, '--disallowedTools', DISALLOWED_TOOLS]);
  const custom = loadConfig('limits:\n  run_max_cost: 2.5\n  run_max_turns: 40\n').config;
  assert.deepEqual(runFlags(custom).slice(0, 4), ['--max-turns', '40', '--max-budget-usd', '2.5']);
});

test('Scenario: Both limits off - the run is started without --max-turns and --max-budget-usd', () => {
  const off = loadConfig('limits:\n  run_max_turns: none\n  run_max_cost: none\n').config;
  assert.deepEqual(runFlags(off), ['--allowedTools', ALLOWED_TOOLS, '--disallowedTools', DISALLOWED_TOOLS]);
});

test('Scenario: Only one limit off - the other flag stays', () => {
  const noCost = loadConfig('limits:\n  run_max_cost: none\n').config;
  assert.deepEqual(runFlags(noCost).slice(0, 2), ['--max-turns', '100']);
  assert.ok(!runFlags(noCost).includes('--max-budget-usd'));
  const noTurns = loadConfig('limits:\n  run_max_turns: none\n  run_max_cost: 3\n').config;
  assert.deepEqual(runFlags(noTurns).slice(0, 2), ['--max-budget-usd', '3']);
});

test('the local run asks for the stream with its rate-limit events and the workflow does not', () => {
  assert.deepEqual(runFlags(config, { json: true }).slice(0, 3), ['--output-format', 'stream-json', '--verbose']);
  assert.ok(!runFlags(config).includes('--output-format'));
});

test('Scenario: Template and local run agree - the claude_args of the go workflow carry the same tools and no literal limit', () => {
  const workflow = readFileSync(`${root}templates/workflows/relevo-go.yml`, 'utf8');
  const args = workflow.match(/claude_args: >-\n([\s\S]*?)\n\n/)?.[1] ?? '';
  const flags = runFlags(config);
  assert.ok(args.includes(`--allowedTools "${flags[flags.indexOf('--allowedTools') + 1]}"`), 'allowed tools');
  assert.ok(args.includes(`--disallowedTools "${flags[flags.indexOf('--disallowedTools') + 1]}"`), 'disallowed tools');
  assert.doesNotMatch(args, /--max-turns \d|--max-budget-usd \d/, 'no number is written in the workflow');
});

test('the lists are closed: no web access and no downloader in the allowed list', () => {
  assert.doesNotMatch(ALLOWED_TOOLS, /Web|curl|wget/);
  assert.match(DISALLOWED_TOOLS, /WebFetch/);
  assert.match(DISALLOWED_TOOLS, /Bash\(curl:\*\)/);
});
