// `go --only` on a number that a GitHub project has no issue for, over a fake `gh`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = new URL('../scripts/go-plan.mjs', import.meta.url).pathname;
const dir = mkdtempSync(join(tmpdir(), 'relevo-goplan-missing-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
writeFileSync(join(dir, 'relevo.yml'), 'limits:\n  run_max_cost: 5\n');
// `rest` is what `gh api` says of the issue, `view` what `gh issue view` says.
writeFileSync(join(dir, 'gh'), `#!${process.execPath}
const args = process.argv.slice(2);
const say = (value) => { process.stdout.write(JSON.stringify(value)); process.exit(0); };
const refuse = (text, body = '') => { process.stdout.write(body); process.stderr.write(text + '\\n'); process.exit(1); };
if (args[0] === 'issue' && args[1] === 'view') refuse(process.env.GH_VIEW);
if (args.includes('user')) say({ login: 'ana' });
if (args.includes('--slurp')) say([[]]);
if (String(args[1]).startsWith('repos/o/r/issues/')) refuse(process.env.GH_REST, process.env.GH_BODY);
if (String(args[1]).endsWith('/permission')) say({ permission: 'write' });
refuse('not answered');
`);
chmodSync(join(dir, 'gh'), 0o755);

const MISSING = { GH_REST: 'gh: Not Found (HTTP 404)', GH_VIEW: 'GraphQL: Could not resolve to an issue or pull request with the number of 99. (repository.issue)' };
const call = (answers, only, flags, web = '') => {
  const env = { ...process.env, ...answers, PATH: `${dir}:/usr/bin:/bin`, CLAUDE_CODE_REMOTE: web };
  return spawnSync(process.execPath, [script, '--repo', 'o/r', '--only', only, '--place', 'local', ...flags], { cwd: dir, env, encoding: 'utf8' });
};
const plan = (answers, ...flags) => planOf('99', answers, ...flags);
const planOf = (only, answers, ...flags) => {
  const r = call(answers, only, flags);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout).decisions.map((d) => [d.issue, d.action, d.reason]);
};

test('Scenario: An issue that does not exist - the planner skips it with the line of the recovery, with no flag, --retry and --resume', () => {
  for (const flags of [[], ['--retry'], ['--resume']]) {
    assert.deepEqual(plan(MISSING, ...flags), [[99, 'skip', '#99: there is no such issue, or this session cannot see it']], flags.join(' '));
  }
});

test('an issue that cannot be read for another reason is answered as before', () => {
  const broken = { GH_REST: 'gh: Server Error (HTTP 502)', GH_VIEW: 'HTTP 502: Bad Gateway' };
  assert.deepEqual(plan(broken), []);
  assert.deepEqual(plan(broken, '--retry'), [[99, 'skip', 'only an open issue labelled build-failed can be retried']]);
  assert.deepEqual(plan(broken, '--resume'), [[99, 'skip', 'only an open issue labelled build-failed can be resumed']]);
});

test('a number that no issue can have is answered as before, with no error of the recovery', () => {
  for (const only of ['0', '-1']) {
    assert.deepEqual(planOf(only, MISSING), [], only);
    assert.deepEqual(planOf(only, MISSING, '--retry'), [[Number(only), 'skip', 'only an open issue labelled build-failed can be retried']], only);
    assert.deepEqual(planOf(only, MISSING, '--resume'), [[Number(only), 'skip', 'only an open issue labelled build-failed can be resumed']], only);
  }
});

test('Scenario: An issue that does not exist - --retry in a session on the web says so, not that it needs a new ready', () => {
  // What `gh api` leaves of a 404: the answer of GitHub on stdout, the status on stderr.
  const missing = call({ GH_REST: 'gh: Not Found (HTTP 404)', GH_BODY: '{"message":"Not Found"}' }, '99', ['--retry'], 'true');
  assert.deepEqual([missing.status, missing.stderr.trim()], [2, '#99: there is no such issue, or this session cannot see it']);
  const unread = call({ GH_REST: 'gh: Server Error (HTTP 502)' }, '99', ['--retry'], 'true');
  assert.equal(unread.status, 2);
  assert.match(unread.stderr, /^--retry is not available in a session on the web/);
});

