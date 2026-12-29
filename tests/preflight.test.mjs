import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { formatPreflight, runPreflight } from '../scripts/lib/preflight.mjs';

// A spawned script never reads or writes the ledger of the run that runs these tests.
process.env.RELEVO_PROGRESS_DIR = '';

const VALID = 'limits:\n  run_max_cost: 5\n';
const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });
const bad = (stdout = '') => ({ status: 1, stdout, stderr: '' });
// A fake outside world: every command succeeds unless the test changes its answer.
const world = (over = {}) => (command, args) => {
  const key = [command, ...args].join(' ');
  const answers = {
    'openspec --version': ok('1.14.3'),
    'openspec list --json': ok('{"changes":[],"root":{"path":"/r","source":"nearest"}}'),
    'git status --porcelain=v1 -z --untracked-files=all': ok(''),
    'gh auth status': ok(),
    ...over,
  };
  return answers[key] ?? bad();
};
const check = (over, checks) => runPreflight({ checks, readConfig: () => VALID, run: world(over), env: {} });

test('all the default checks pass in a good environment', () => {
  const r = runPreflight({ readConfig: () => VALID, run: world() });
  assert.equal(r.ok, true);
  assert.deepEqual(r.results.map((x) => x.check), ['config', 'openspec', 'openspec-root', 'clean-tree']);
  assert.equal(formatPreflight(r), 'preflight ok (config, openspec, openspec-root, clean-tree)');
});

test('Scenario: Invalid configuration - the validation output is shown and the fix named', () => {
  const r = runPreflight({ checks: ['config'], readConfig: () => 'review:\n  mode: sometimes\n', run: world() });
  assert.equal(r.ok, false);
  assert.match(formatPreflight(r), /relevo\.yml is not valid:/);
  assert.match(formatPreflight(r), /review\.mode has invalid value "sometimes"/);
  assert.match(formatPreflight(r), /fix: fix it, and check it with node scripts\/validate-config\.mjs/);
});

test('a missing relevo.yml says to run /relevo:init', () => {
  const r = runPreflight({ checks: ['config'], readConfig: () => { throw new Error('ENOENT'); }, run: world() });
  assert.match(formatPreflight(r), /relevo\.yml was not found/);
  assert.match(formatPreflight(r), /\/relevo:init/);
});

test('Scenario: OpenSpec is missing - the run stops, gives the install command and forbids writing the change by hand', () => {
  const out = formatPreflight(check({ 'openspec --version': { status: 127, stdout: '', stderr: '' } }, ['openspec']));
  assert.match(out, /Stop here: do not go on from memory/);
  assert.match(out, /nothing under openspec\/changes\/ by hand|anything under openspec\/changes\/ by hand/);
  assert.match(out, /npm install --global @fission-ai\/openspec/);
});

test('Scenario: Too old - the openspec check fails and names both versions and the install command', () => {
  const r = check({ 'openspec --version': ok('1.6.0\n') }, ['openspec']);
  assert.equal(r.ok, false);
  assert.match(formatPreflight(r), /^openspec: OpenSpec 1\.6\.0 is older than 1\.13\.2/);
  assert.match(formatPreflight(r), /fix: upgrade it with `npm install --global @fission-ai\/openspec@latest`/);
});

test('Scenario: The minimum and newer, or an unreadable version - the openspec check passes', () => {
  for (const output of ['1.13.2', '1.14.3', '2.2.0', 'no version here']) assert.equal(check({ 'openspec --version': ok(output) }, ['openspec']).ok, true, output);
});

test('OpenSpec that does not run is reported with /relevo:doctor', () => {
  const r = check({ 'openspec --version': { status: 127, stdout: '', stderr: '' } }, ['openspec']);
  assert.equal(r.ok, false);
  assert.match(formatPreflight(r), /the OpenSpec command line does not run[\s\S]*\/relevo:doctor/);
});

test('Scenario: No OpenSpec root - "root": null is the answer, even when the command exits with an error', () => {
  const r = check({ 'openspec list --json': bad('{"changes":[],"root":null}') }, ['openspec-root']);
  assert.equal(r.ok, false);
  assert.match(formatPreflight(r), /OpenSpec finds no root for this repository/);
  assert.equal(check({ 'openspec list --json': bad('not json') }, ['openspec-root']).ok, false);
  assert.equal(check({ 'openspec list --json': ok('{}') }, ['openspec-root']).ok, false);
});

test('Scenario: Uncommitted changes - the first files are listed and the rest counted', () => {
  const dirty = Array.from({ length: 7 }, (_, i) => ` M file${i}.dart`).join('\0');
  const r = check({ 'git status --porcelain=v1 -z --untracked-files=all': ok(`${dirty}\0`) }, ['clean-tree']);
  assert.equal(r.ok, false);
  const text = formatPreflight(r);
  assert.match(text, /the working tree has uncommitted changes:/);
  assert.match(text, / M file0\.dart/);
  assert.match(text, /and 2 more/);
  assert.match(text, /commit or stash them first/);
});

test('Scenario: the install step rewrote files before the agent - they do not count as uncommitted work', () => {
  const dirty = ' M analysis_options.yaml\0 M pubspec.lock\0';
  const run = world({ 'git status --porcelain=v1 -z --untracked-files=all': ok(dirty) });
  const installed = (path) => path === 'analysis_options.yaml' || path === 'pubspec.lock';
  assert.equal(runPreflight({ checks: ['clean-tree'], readConfig: () => VALID, run, installed }).ok, true);
  assert.equal(runPreflight({ checks: ['clean-tree'], readConfig: () => VALID, run }).ok, false, 'without the hook every change counts');
});

test('Scenario: a file changed after the install step still stops the run, and only it is listed', () => {
  const run = world({ 'git status --porcelain=v1 -z --untracked-files=all': ok(' M pubspec.lock\0 M lib/main.dart\0') });
  const r = runPreflight({ checks: ['clean-tree'], readConfig: () => VALID, run, installed: (path) => path === 'pubspec.lock' });
  assert.equal(r.ok, false);
  const text = formatPreflight(r);
  assert.match(text, / M lib\/main\.dart/);
  assert.doesNotMatch(text, /pubspec\.lock/);
});

test('a rename is named by its new name, and a name with a line break stays on one line', () => {
  const r = check({ 'git status --porcelain=v1 -z --untracked-files=all': ok('R  new.dart\0old.dart\0?? a\nb\0') }, ['clean-tree']);
  const text = formatPreflight(r);
  assert.match(text, /R {2}new\.dart\n {2}\?\? "a\\nb"/);
  assert.doesNotMatch(text, /old\.dart/);
});

test('the GitHub login is only checked when asked for', () => {
  const signedOut = { 'gh auth status': bad() };
  assert.equal(runPreflight({ readConfig: () => VALID, run: world(signedOut) }).ok, true);
  const r = check(signedOut, ['gh']);
  assert.equal(r.ok, false);
  assert.match(formatPreflight(r), /gh auth login/);
});

test('every failing check is reported, not only the first', () => {
  const r = runPreflight({ readConfig: () => 'x: [', run: world({ 'git status --porcelain=v1 -z --untracked-files=all': ok(' M a\0'), 'openspec --version': bad() }) });
  assert.equal(r.results.filter((x) => !x.ok).length, 3);
});

test('an unknown check name is an error that lists the valid ones', () => {
  assert.throws(() => runPreflight({ checks: ['config', 'luck'], readConfig: () => VALID, run: world() }), /unknown check "luck": expected one of config, openspec, openspec-root, clean-tree, gh/);
});

// ---------- The command, with a fake OpenSpec in the PATH so the test needs nothing installed

function sandbox({ config = VALID, rootNull = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-pre-'));
  execFileSync('git', ['init', '-q', '-b', 'dev'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'a@b'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 't'], { cwd: dir });
  writeFileSync(join(dir, 'relevo.yml'), config);
  execFileSync('git', ['add', '.'], { cwd: dir });
  execFileSync('git', ['commit', '-qm', 'base'], { cwd: dir });
  const bin = join(dir, '..', `bin-${Math.random().toString(36).slice(2)}`);
  mkdirSync(bin);
  writeFileSync(join(bin, 'openspec'), `#!/bin/sh\nif [ "$1" = "--version" ]; then echo 1.14.3; exit 0; fi\n${rootNull ? 'echo \'{"changes":[],"root":null}\'; exit 1' : 'echo \'{"changes":[],"root":{"path":"/r"}}\'; exit 0'}\n`);
  chmodSync(join(bin, 'openspec'), 0o755);
  return { dir, env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } };
}
const CLI = new URL('../scripts/preflight.mjs', import.meta.url).pathname;
const cli = (s, ...args) => spawnSync('node', [CLI, ...args], { cwd: s.dir, env: s.env, encoding: 'utf8' });

test('the command exits 0 when everything is in order', () => {
  const r = cli(sandbox());
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^preflight ok/);
});

test('the command exits 1 and prints each failure with its fix', () => {
  const s = sandbox({ rootNull: true });
  writeFileSync(join(s.dir, 'new.txt'), 'x\n');
  const r = cli(s);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /openspec-root: OpenSpec finds no root/);
  assert.match(r.stderr, /clean-tree: the working tree has uncommitted changes/);
});

test('the command exits 2 for an unknown check', () => {
  const r = cli(sandbox(), '--checks', 'config,luck');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /unknown check "luck"/);
});

test('the command tolerates the files recorded by the baseline, and still stops for any other change', () => {
  const s = sandbox();
  const progress = mkdtempSync(join(tmpdir(), 'relevo-pre-progress-'));
  const env = { ...s.env, RELEVO_PROGRESS_DIR: progress };
  writeFileSync(join(s.dir, 'relevo.yml'), VALID + '# touched by the install step\n');
  const recorded = spawnSync('node', [new URL('../scripts/tree-baseline.mjs', import.meta.url).pathname, 'record'], { cwd: s.dir, env, encoding: 'utf8' });
  assert.equal(recorded.status, 0);
  assert.deepEqual(JSON.parse(recorded.stdout), { recorded: 1 });
  const same = spawnSync('node', [CLI, '--checks', 'clean-tree'], { cwd: s.dir, env, encoding: 'utf8' });
  assert.equal(same.status, 0, same.stderr);
  writeFileSync(join(s.dir, 'relevo.yml'), VALID + '# changed again by someone\n');
  const again = spawnSync('node', [CLI, '--checks', 'clean-tree'], { cwd: s.dir, env, encoding: 'utf8' });
  assert.equal(again.status, 1);
  assert.match(again.stderr, /relevo\.yml/);
  writeFileSync(join(s.dir, 'relevo.yml'), VALID + '# touched by the install step\n');
  const noBaseline = spawnSync('node', [CLI, '--checks', 'clean-tree'], { cwd: s.dir, env: { ...s.env, RELEVO_PROGRESS_DIR: '' }, encoding: 'utf8' });
  assert.equal(noBaseline.status, 1, 'a local run has no baseline: every change counts');
});

test('Scenario: The preparation made a link - a linked node_modules passes the preflight until it names another target', () => {
  const s = sandbox();
  const progress = mkdtempSync(join(tmpdir(), 'relevo-pre-progress-'));
  const env = { ...s.env, RELEVO_PROGRESS_DIR: progress };
  writeFileSync(join(s.dir, '.gitignore'), 'node_modules/\n');
  execFileSync('git', ['add', '.gitignore'], { cwd: s.dir });
  execFileSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=t', 'commit', '-qm', 'ignore'], { cwd: s.dir });
  const link = join(s.dir, 'node_modules');
  symlinkSync(mkdtempSync(join(tmpdir(), 'relevo-pre-deps-')), link);
  assert.equal(spawnSync('node', [new URL('../scripts/tree-baseline.mjs', import.meta.url).pathname, 'record'], { cwd: s.dir, env, encoding: 'utf8' }).status, 0);
  const check = () => spawnSync('node', [CLI, '--checks', 'clean-tree'], { cwd: s.dir, env, encoding: 'utf8' });
  const same = check();
  assert.equal(same.status, 0, same.stderr);
  unlinkSync(link);
  symlinkSync(mkdtempSync(join(tmpdir(), 'relevo-pre-other-')), link);
  const again = check();
  assert.equal(again.status, 1);
  assert.match(again.stderr, /node_modules/);
});

test('Scenario: the sign-in status fails but the token reads the repository - the gh check passes in a web session', () => {
  const run = world({ 'gh auth status': bad(), 'gh api repos/o/r --jq .full_name': ok('o/r\n'), 'git remote get-url origin': ok('https://github.com/o/r.git\n') });
  const r = runPreflight({ checks: ['gh'], readConfig: () => VALID, run, env: { CLAUDE_CODE_REMOTE: 'true' } });
  assert.equal(r.ok, true);
});

test('Scenario: a web session with no usable token - the check fails with the cause', () => {
  const run = world({ 'gh api repos/o/r --jq .full_name': { status: 1, stdout: '', stderr: 'gh: Bad credentials (HTTP 401)' }, 'git remote get-url origin': ok('git@github.com:o/r.git\n') });
  const r = runPreflight({ checks: ['gh'], readConfig: () => VALID, run, env: { CLAUDE_CODE_REMOTE: 'true' } });
  assert.equal(r.ok, false);
  assert.match(formatPreflight(r), /this web session cannot reach GitHub: the session has no usable GitHub token/);
});

test('Scenario: a terminal - gh auth status is still the check', () => {
  const r = runPreflight({ checks: ['gh'], readConfig: () => VALID, run: world({ 'gh auth status': bad() }), env: {} });
  assert.equal(r.ok, false);
  assert.match(formatPreflight(r), /not signed in/);
});

test('Scenario: A name with accents - it is compared with the record, and a folder with more than 1 MiB of names is reported as changes', () => {
  const s = sandbox();
  const progress = mkdtempSync(join(tmpdir(), 'relevo-pre-progress-'));
  const env = { ...s.env, RELEVO_PROGRESS_DIR: progress };
  mkdirSync(join(s.dir, 'conf'));
  writeFileSync(join(s.dir, 'conf', 'configuración "a".json'), '{}\n');
  assert.equal(spawnSync('node', [new URL('../scripts/tree-baseline.mjs', import.meta.url).pathname, 'record'], { cwd: s.dir, env, encoding: 'utf8' }).status, 0);
  const check = () => spawnSync('node', [CLI, '--checks', 'clean-tree'], { cwd: s.dir, env, encoding: 'utf8' });
  const same = check();
  assert.equal(same.status, 0, same.stderr);
  mkdirSync(join(s.dir, 'vendor'));
  for (let i = 0; i < 5000; i += 1) writeFileSync(join(s.dir, 'vendor', `${'n'.repeat(230)}${i}`), '');
  const big = check();
  assert.equal(big.status, 1);
  assert.match(big.stderr, /the working tree has uncommitted changes/);
  assert.match(big.stderr, /and 4995 more/);
});

test('Scenario: A restricted file that the configuration allows - the preflight compares it with the record', () => {
  const s = sandbox();
  const progress = mkdtempSync(join(tmpdir(), 'relevo-pre-progress-'));
  const env = { ...s.env, RELEVO_PROGRESS_DIR: progress };
  writeFileSync(join(s.dir, 'relevo.yml'), `${VALID}restricted_paths_allow: [google-services.json]\n`);
  writeFileSync(join(s.dir, 'google-services.json'), '{}\n');
  assert.equal(spawnSync('node', [new URL('../scripts/tree-baseline.mjs', import.meta.url).pathname, 'record'], { cwd: s.dir, env, encoding: 'utf8' }).status, 0);
  const check = () => spawnSync('node', [CLI, '--checks', 'clean-tree'], { cwd: s.dir, env, encoding: 'utf8' });
  const same = check();
  assert.equal(same.status, 0, same.stderr);
  writeFileSync(join(s.dir, 'google-services.json'), '{"a":1}\n');
  const edited = check();
  assert.equal(edited.status, 1);
  assert.match(edited.stderr, /google-services\.json/);
});
