import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolvePlatform } from '../scripts/lib/platform-of.mjs';

const CLI = new URL('../scripts/platform-of.mjs', import.meta.url).pathname;
const ONE = { app: { stack: 'flutter', path: '.', targets: ['android'] } };
const TWO = { web: { stack: 'vue', path: 'apps/web', targets: [] }, api: { stack: 'laravel', path: 'apps/api', targets: [] } };

test('Scenario: One platform, no line - the platform is that one', () => {
  const r = resolvePlatform({ platforms: ONE, body: '## Scenarios\n' });
  assert.equal(r.ok, true);
  assert.equal(r.name, 'app');
  assert.equal(r.entry.stack, 'flutter');
});

test('Scenario: Several platforms, line present', () => {
  const r = resolvePlatform({ platforms: TWO, body: 'Summary\n\nPlatform: api\n' });
  assert.equal(r.ok, true);
  assert.equal(r.name, 'api');
  assert.equal(r.entry.path, 'apps/api');
  assert.equal(resolvePlatform({ platforms: TWO, body: '- Platform: `web`\n' }).name, 'web', 'a bullet and backticks are tolerated');
});

test('Scenario: Several platforms, no line - missing, with the names of the platforms', () => {
  const r = resolvePlatform({ platforms: TWO, body: '## Scenarios\n' });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'missing');
  assert.match(r.message, /Platform: line.*web, api/);
});

test('Scenario: Unknown name - names it and the platforms that exist', () => {
  const r = resolvePlatform({ platforms: TWO, body: 'Platform: mobile\n' });
  assert.equal(r.reason, 'unknown');
  assert.match(r.message, /Platform: mobile.*web, api/);
  assert.equal(resolvePlatform({ platforms: ONE, body: 'Platform: web\n' }).reason, 'unknown', 'with one platform a wrong name is still wrong');
});

test('Scenario: Two different lines - a conflict; the same name twice is not', () => {
  const r = resolvePlatform({ platforms: TWO, body: 'Platform: web\n\nlater...\n\nPlatform: api\n' });
  assert.equal(r.reason, 'conflict');
  assert.match(r.message, /web, api.*split it into one issue per platform/);
  assert.equal(resolvePlatform({ platforms: TWO, body: 'Platform: web\nPlatform: web\n' }).ok, true);
  assert.equal(resolvePlatform({ platforms: TWO, body: 'Platform: web, api\n' }).reason, 'conflict');
});

test('a Platform line inside a code block is only an example and does not count', () => {
  const body = 'Example:\n\n```markdown\nPlatform: api\n```\n';
  assert.equal(resolvePlatform({ platforms: TWO, body }).reason, 'missing');
});

// ---------- the command

const dir = mkdtempSync(join(tmpdir(), 'relevo-platform-of-'));
const CONFIG = (extra) => `limits:\n  run_max_cost: 5\n${extra}`;
const TWO_YML = CONFIG('platforms:\n  web:\n    stack: vue\n    path: apps/web\n  api:\n    stack: laravel\n    path: apps/api\n');
function run(config, body, ...extra) {
  const cfg = join(dir, `c-${Math.random().toString(36).slice(2)}.yml`);
  const input = join(dir, `i-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(cfg, config);
  writeFileSync(input, JSON.stringify({ body }));
  return spawnSync('node', [CLI, '--config', cfg, '--input', input, ...extra], { encoding: 'utf8' });
}

test('the command prints platform, stack, path and targets', () => {
  const r = run(TWO_YML, 'Platform: api\n');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { platform: 'api', stack: 'laravel', path: 'apps/api', targets: [] });
  assert.equal(JSON.parse(run(CONFIG('platform: flutter-android\n'), 'nothing here').stdout).platform, 'app');
});

test('the command exits 1 with the reason when the platform cannot be resolved, and 2 for bad usage', () => {
  const missing = run(TWO_YML, 'no line');
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /the issue has no Platform: line naming one of the platforms of relevo\.yml \(web, api\)/);
  assert.equal(run(TWO_YML, 'Platform: mobile\n').status, 1);
  assert.equal(run('oops: 1\n', 'x').status, 2, 'an invalid relevo.yml');
  assert.equal(spawnSync('node', [CLI], { encoding: 'utf8' }).status, 2);
});

import { resolvePlatformFromPaths } from '../scripts/lib/platform-of.mjs';

test('Scenario: check with one platform - it is that one, whatever the paths', () => {
  assert.equal(resolvePlatformFromPaths({ platforms: ONE, paths: ['lib/a.dart'] }).name, 'app');
});

test('Scenario: check with several platforms - the one that owns the changed paths', () => {
  assert.equal(resolvePlatformFromPaths({ platforms: TWO, paths: ['apps/api/app/User.php', 'apps/api/tests/UserTest.php'] }).name, 'api');
  assert.equal(resolvePlatformFromPaths({ platforms: TWO, paths: ['./apps/web/src/a.vue', ''] }).name, 'web');
});

test('Scenario: check on a change that touches two platforms - several, with the candidates', () => {
  const r = resolvePlatformFromPaths({ platforms: TWO, paths: ['apps/web/a.vue', 'apps/api/b.php'] });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'several');
  assert.deepEqual(r.candidates.sort(), ['api', 'web']);
});

test('Scenario: check on paths in no platform - none, naming the platforms', () => {
  const r = resolvePlatformFromPaths({ platforms: TWO, paths: ['README.md'] });
  assert.equal(r.reason, 'none');
  assert.match(r.message, /web, api/);
});

test('a platform at the root owns what no other folder holds, and the deepest folder wins', () => {
  const platforms = { root: { stack: 'flutter', path: '.', targets: [] }, api: { stack: 'laravel', path: 'api', targets: [] } };
  assert.equal(resolvePlatformFromPaths({ platforms, paths: ['lib/a.dart'] }).name, 'root');
  assert.equal(resolvePlatformFromPaths({ platforms, paths: ['api/a.php'] }).name, 'api');
});

test('the command resolves the platform from a file of paths', () => {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-pof-'));
  writeFileSync(join(dir, 'relevo.yml'), 'limits:\n  run_max_cost: 5\nplatforms:\n  web:\n    path: apps/web\n    stack: vue\n    targets: [web]\n  api:\n    path: apps/api\n    stack: laravel\n');
  writeFileSync(join(dir, 'paths.txt'), 'apps/api/a.php\n');
  const ok = spawnSync('node', [CLI, '--paths', join(dir, 'paths.txt'), '--config', join(dir, 'relevo.yml')], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).platform, 'api');
  writeFileSync(join(dir, 'paths.txt'), 'apps/api/a.php\napps/web/b.vue\n');
  const two = spawnSync('node', [CLI, '--paths', join(dir, 'paths.txt'), '--config', join(dir, 'relevo.yml')], { encoding: 'utf8' });
  assert.equal(two.status, 1);
  assert.match(two.stderr, /more than one platform/);
});
