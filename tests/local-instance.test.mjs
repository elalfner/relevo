import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { actionFor, approve, commandId, decline, noticeFor, prepared } from '../scripts/lib/local-instance.mjs';

const SCRIPT = new URL('../scripts/local-instance.mjs', import.meta.url).pathname;

const project = ({ prepare = 'echo ran >> ../prepared.log', log = "'compose:'" } = {}) => {
  const outer = mkdtempSync(join(tmpdir(), 'relevo-instance-'));
  const dir = join(outer, 'repo');
  mkdirSync(join(dir, '.relevo', 'stacks'), { recursive: true });
  const profile = (command) => writeFileSync(join(dir, '.relevo/stacks/backend.md'), `---\nstack: backend\ncommands:\n  test: npm test\nreview:\n  adapter: api\n  log: ${log}\n  test: npm test\n${command ? `  prepare: ${command}\n` : ''}---\n\n# Backend\n`);
  profile(prepare);
  writeFileSync(join(dir, 'relevo.yml'), 'language: es\nlimits:\n  run_max_cost: 5\nplatforms:\n  api:\n    stack: backend\n    path: .\n');
  writeFileSync(join(dir, 'code.txt'), 'one\n');
  const git = (...a) => execFileSync('git', ['-c', 'user.email=a@b.c', '-c', 'user.name=a', ...a], { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'base');
  const newRun = () => spawnSync('node', [SCRIPT, 'new-run', '--dir', outer], { cwd: dir, encoding: 'utf8' }).stdout.trim();
  const runFile = newRun();
  const runAt = (file, ...a) => spawnSync('node', [SCRIPT, ...a, '--run', file], { cwd: dir, encoding: 'utf8' });
  const run = (...a) => runAt(runFile, ...a);
  const platform = ['--platform', 'api', '--base', 'main'];
  const status = () => JSON.parse(run('status', ...platform).stdout);
  const times = () => (existsSync(join(outer, 'prepared.log')) ? readFileSync(join(outer, 'prepared.log'), 'utf8').trim().split('\n').length : 0);
  return { dir, outer, newRun, runAt, profile, run, status, times, prepare: () => run('run', ...platform), change: (text) => writeFileSync(join(dir, 'code.txt'), text) };
};

test('Scenario: The person says yes - without a yes nothing runs, with one the command runs from the platform folder', () => {
  const p = project();
  assert.equal(p.status().action, 'ask');
  assert.equal(p.prepare().status, 4);
  assert.equal(p.times(), 0);
  p.run('approve', '--id', p.status().id);
  const r = p.prepare();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^prepared/);
  assert.equal(p.times(), 1);
});

test('Scenario: The diff did not change, then changed - it runs again only for a new diff, with no new yes', () => {
  const p = project();
  p.run('approve', '--id', p.status().id);
  p.prepare();
  assert.equal(p.status().action, 'current');
  assert.match(p.prepare().stdout, /^current/);
  assert.equal(p.times(), 1);
  p.change('two\n');
  assert.equal(p.status().action, 'run');
  p.prepare();
  assert.equal(p.times(), 2);
});

test('Scenario: The text changed - the new command does not run until the person says yes to it', () => {
  const p = project();
  p.run('approve', '--id', p.status().id);
  p.profile('echo other >> ../prepared.log');
  assert.equal(p.status().action, 'ask');
  assert.equal(p.prepare().status, 4);
  assert.equal(p.times(), 0);
});

test('Scenario: The person says no - declined, and nothing runs', () => {
  const p = project();
  p.run('decline', '--id', p.status().id);
  assert.equal(p.status().action, 'declined');
  assert.equal(p.prepare().status, 4);
  assert.equal(p.times(), 0);
});

test('a failed preparation shows the output, records nothing and runs again the next time', () => {
  const p = project({ prepare: 'echo broken-migration && exit 7' });
  p.run('approve', '--id', p.status().id);
  const r = p.prepare();
  assert.equal(r.status, 1);
  assert.match(r.stdout, /exited 7/);
  assert.match(r.stdout, /broken-migration/);
  assert.equal(p.status().action, 'run');
});

test('Scenario: A yes lasts one run - another run asks again, and a file new-run did not make is refused', () => {
  const p = project();
  p.run('approve', '--id', p.status().id);
  const other = p.newRun();
  assert.equal(JSON.parse(p.runAt(other, 'status', '--platform', 'api', '--base', 'main').stdout).action, 'ask');
  const chosen = p.runAt(join(p.outer, 'prepare-run.json'), 'approve', '--id', p.status().id);
  assert.equal(chosen.status, 3);
  assert.match(chosen.stderr, /new-run/);
});

test('Scenario: Nothing declared - the action is none and run is refused', () => {
  const p = project({ prepare: null });
  assert.equal(p.status().action, 'none');
  assert.equal(p.status().local_instance, true);
  assert.equal(p.prepare().status, 4);
});

test('a later yes clears a no, and a yes to another text does not cover this one', () => {
  const id = commandId('make db');
  assert.equal(actionFor({ command: 'make db', state: approve(decline({}, id), id), hash: 'h' }), 'run');
  assert.equal(actionFor({ command: 'make db --all', state: prepared(approve({}, id), id, 'h'), hash: 'h' }), 'ask');
});

const receipt = (...commands) => ({ commands, scans: [] });
const red = { name: 'test', exit_code: 1 };

test('Scenario: the notice - each kind of local instance, with and without prepare, in both languages', () => {
  const kinds = [{ stack: 'backend', review: { log: 'compose:db' } }, { stack: 'backend', review: { adapter: 'api' } }, { stack: 'supabase', review: { log: 'docker:x' } }, { stack: 'nhost', review: {} }];
  kinds.forEach(({ stack, review }) => {
    assert.match(noticeFor({ stack, review, receipt: receipt(red) }), /may be outdated: update it by hand/);
    const declared = noticeFor({ stack, review: { ...review, prepare: 'make db' }, receipt: receipt(red) });
    assert.match(declared, /may be outdated: `review\.prepare`/);
    assert.doesNotMatch(declared, /make db/);
    assert.match(noticeFor({ stack, review, receipt: receipt(red), language: 'es' }), /puede estar desactualizada/);
  });
});

test('Scenario: Only other checks fail, or no local instance - no notice', () => {
  const at = { stack: 'supabase', review: {} };
  assert.equal(noticeFor({ ...at, receipt: receipt({ name: 'analyze', exit_code: 1 }, { name: 'test', exit_code: 0 }) }), '');
  assert.equal(noticeFor({ ...at, receipt: { commands: [{ name: 'test', exit_code: 0 }], scans: [{ ok: false }] } }), '');
  assert.equal(noticeFor({ ...at, receipt: receipt({ name: 'test', exit_code: 127, could_not_start: 'npm' }) }), '');
  assert.equal(noticeFor({ ...at, receipt: null }), '');
  assert.equal(noticeFor({ stack: 'laravel', review: { log: 'storage/logs/*.log', prepare: 'php artisan migrate' }, receipt: receipt(red) }), '');
});

test('the notice command reads the receipt of the gate and speaks the language of relevo.yml', () => {
  const p = project();
  mkdirSync(join(p.dir, '.relevo-receipt'));
  writeFileSync(join(p.dir, '.relevo-receipt/receipt.json'), JSON.stringify(receipt(red)));
  assert.match(p.run('notice', '--platform', 'api').stdout, /puede estar desactualizada/);
});

const skill = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the QA reference asks with the whole command, the warning and the data in one question, and stops without an attempt', () => {
  const ref = skill('skills/go/references/qa-run.md');
  assert.match(ref, /show the whole command/);
  assert.match(ref, /can change or delete local data/);
  assert.match(ref, /in one question/);
  assert.match(ref, /not production/);
  assert.match(ref, /`off` included/);
  assert.match(ref, /check the reservation first/);
  assert.match(ref, /changed no file in this run\*\*: stop before the gate/);
  assert.match(ref, /With no `<prepare_file>` \(`go` and `check`\) skip this section and never run `review\.prepare`/);
});
