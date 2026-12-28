import test from 'node:test';
import assert from 'node:assert/strict';
import { installDependencies, LOCK_FILES, planInstall, prepareDependencies } from '../scripts/lib/install-deps.mjs';

const FOLDER = '/w/shop';
/** A fake folder: `files` maps a path to its text, `links` and `present` list paths. */
const fake = ({ files = {}, links = [], present = [] } = {}) => ({
  kind: (p) => (links.includes(p) ? 'link' : present.includes(p) || p in files ? 'present' : 'missing'),
  readFile: (p) => (p in files ? files[p] : null),
});
const plan = (installed, f) => planInstall({ installed, folder: FOLDER, ...fake(f) });

test('Scenario: A path of the platform is missing - the frozen install of each lock file, scripts disabled', () => {
  const expected = {
    'package-lock.json': ['npm', ['ci', '--ignore-scripts']],
    'pnpm-lock.yaml': ['pnpm', ['install', '--frozen-lockfile', '--ignore-scripts']],
    'composer.lock': ['composer', ['install', '--no-scripts', '--no-interaction']],
    'pubspec.lock': ['flutter', ['pub', 'get']],
  };
  for (const [file, [cmd, args]] of Object.entries(expected)) {
    const p = plan(['node_modules'], { files: { [`${FOLDER}/${file}`]: '' } });
    assert.equal(p.action, 'install', file);
    assert.equal(p.cmd, cmd);
    assert.deepEqual(p.args, args);
  }
});

test('flutter keeps the versions of the lock with a plain pub get, and says nothing about scripts', () => {
  const p = plan(['.dart_tool/package_config.json'], { files: { [`${FOLDER}/pubspec.lock`]: '' } });
  assert.deepEqual(p.args, ['pub', 'get']);
  assert.ok(!p.args.includes('--enforce-lockfile'));
  const r = installDependencies({ plan: p, folder: FOLDER, capture: () => '', unlink: () => {} });
  assert.match(r.messages[0], /from its lock file: flutter pub get$/);
  assert.ok(!/scripts/.test(r.messages[0]));
});

test('yarn: Berry is told from the lock file, and each one skips scripts', () => {
  const berry = plan(['node_modules'], { files: { [`${FOLDER}/yarn.lock`]: '__metadata:\n  version: 8\n' } });
  assert.deepEqual(berry.args, ['install', '--immutable', '--mode=skip-build']);
  const classic = plan(['node_modules'], { files: { [`${FOLDER}/yarn.lock`]: '# yarn lockfile v1\n' } });
  assert.deepEqual(classic.args, ['install', '--frozen-lockfile', '--ignore-scripts']);
});

test('Scenario: The dependencies are already there - nothing is installed', () => {
  assert.equal(plan(['node_modules'], { present: [`${FOLDER}/node_modules`], files: { [`${FOLDER}/package-lock.json`]: '' } }).action, 'none');
});

test('Scenario: A stack with no installed path - nothing is installed', () => {
  assert.equal(plan([], {}).action, 'none');
});

test('Scenario: No lock file - it stops and names what is missing', () => {
  const p = plan(['node_modules'], {});
  assert.equal(p.action, 'stop');
  for (const file of LOCK_FILES) assert.ok(p.reason.includes(file));
});

test('Scenario: A link to the main checkout - it counts as missing and is listed to be replaced', () => {
  const p = plan(['node_modules'], { links: [`${FOLDER}/node_modules`], files: { [`${FOLDER}/package-lock.json`]: '' } });
  assert.equal(p.action, 'install');
  assert.deepEqual(p.links, [`${FOLDER}/node_modules`]);
});

test('a platform in a subfolder is looked at in that folder', () => {
  const p = planInstall({ installed: ['vendor'], folder: '/w/shop/api', ...fake({ files: { '/w/shop/api/composer.lock': '' } }) });
  assert.equal(p.action, 'install');
  assert.equal(p.cmd, 'composer');
});

const installPlan = { cmd: 'npm', args: ['ci', '--ignore-scripts'], links: [] };

test('installDependencies says the command, removes only the link, and runs in the folder', () => {
  const calls = [];
  const unlinked = [];
  const r = installDependencies({
    plan: { ...installPlan, links: ['/w/shop/node_modules'] },
    folder: FOLDER,
    capture: (cmd, args, o) => calls.push({ cmd, args, cwd: o.cwd }),
    unlink: (p) => unlinked.push(p),
  });
  assert.equal(r.ok, true);
  assert.match(r.messages[0], /installing the dependencies .* scripts disabled: npm ci --ignore-scripts/);
  assert.deepEqual(unlinked, ['/w/shop/node_modules']);
  assert.deepEqual(calls, [{ cmd: 'npm', args: ['ci', '--ignore-scripts'], cwd: FOLDER }]);
});

test('Scenario: The installation fails - the error of the tool is shown, last lines only', () => {
  const log = Array.from({ length: 40 }, (_, i) => `line ${i}`).join('\n');
  const r = installDependencies({ plan: installPlan, folder: FOLDER, capture: () => { throw Object.assign(new Error('x'), { stderr: `${log}\nnpm ERR! 404 not found` }); }, unlink: () => {} });
  assert.equal(r.ok, false);
  const last = r.messages.at(-1);
  assert.match(last, /`npm ci --ignore-scripts` failed/);
  assert.match(last, /npm ERR! 404 not found/);
  assert.ok(!last.includes('line 0\n'));
});

test('Scenario: The tool is not installed - it is named and not installed', () => {
  const r = installDependencies({ plan: installPlan, folder: FOLDER, capture: () => { throw Object.assign(new Error('spawn npm ENOENT'), { code: 'ENOENT' }); }, unlink: () => {} });
  assert.equal(r.ok, false);
  assert.match(r.messages.at(-1), /npm is not installed on this machine/);
});

test('a link that cannot be removed stops before the install runs', () => {
  let ran = false;
  const r = installDependencies({ plan: { ...installPlan, links: ['/l'] }, folder: FOLDER, capture: () => { ran = true; }, unlink: () => { throw new Error('EPERM'); } });
  assert.equal(r.ok, false);
  assert.equal(ran, false);
});

// prepareDependencies: the platform of the issue, then the plan.
const config = { platforms: { web: { stack: 'vue', path: '.' }, api: { stack: 'laravel', path: 'api' } } };
const profiles = {
  '/p/stacks/vue.md': '---\nstack: vue\ninstalled: [node_modules]\n---\nbody\n',
  '/p/stacks/laravel.md': '---\nstack: laravel\ninstalled: [vendor]\n---\nbody\n',
};
const step = (body, f, extra = {}) => {
  const calls = [];
  const r = prepareDependencies({
    issue: '42', worktree: '/w', config, pluginRoot: '/p', issueBody: () => body, read: (p) => profiles[p] ?? null,
    capture: (cmd, args, o) => calls.push({ cmd, cwd: o.cwd }), unlink: () => {}, ...fake(f), ...extra,
  });
  return { r, calls };
};

test('Scenario: Several platforms - only the platform of the issue is installed, in its folder', () => {
  const { r, calls } = step('Platform: api\n', { files: { '/w/api/composer.lock': '', '/w/package-lock.json': '' } });
  assert.equal(r.status, 'installed');
  assert.deepEqual(calls, [{ cmd: 'composer', cwd: '/w/api' }]);
});

test('Scenario: the platform cannot be resolved - nothing is installed and the build goes on', () => {
  assert.equal(step('no platform line', {}).r.status, 'none');
  assert.equal(step('Platform: nope\n', {}).r.status, 'none');
  assert.equal(step('x', {}, { issueBody: () => { throw new Error('offline'); } }).r.status, 'none');
});

test('a stop names how to build the issue again', () => {
  const { r } = step('Platform: web\n', {}, { env: {} });
  assert.equal(r.status, 'stop');
  assert.match(r.messages.join('\n'), /no lock file/);
  assert.match(r.messages.at(-1), /\/relevo:go 42: with no flag it chooses/);
});

test('Scenario: a tool of the project is missing in a web session - nothing is claimed and the message names the go label and the own machine', () => {
  const { r } = step('Platform: web\n', {}, { env: { CLAUDE_CODE_REMOTE: 'true' } });
  assert.equal(r.status, 'stop');
  const last = r.messages.at(-1);
  assert.match(last, /nothing was claimed/);
  assert.match(last, /`go` label to #42/);
  assert.match(last, /\/relevo:go 42 in a session on your own machine/);
  assert.doesNotMatch(last, /--retry/);
});

test('outside a web session the stop is the same as before', () => {
  const { r } = step('Platform: web\n', {}, { env: {} });
  assert.match(r.messages.at(-1), /with no flag it chooses how a failed build continues/);
});

test('Scenario: A worktree moved to a newer base - the dependencies are installed again when the lock file differs', () => {
  const files = { '/w/api/composer.lock': '' };
  const present = { files, links: [], present: ['/w/api/vendor'] };
  const moved = (diff, extra = {}) => {
    const asked = [];
    const r = prepareDependencies({
      issue: '42', worktree: '/w', since: 'abc', config, pluginRoot: '/p', issueBody: () => 'Platform: api\n', read: (p) => profiles[p] ?? null,
      kind: () => 'present', readFile: (p) => present.files[p] ?? null, unlink: () => {},
      capture: (cmd, args) => { asked.push([cmd, ...args].join(' ')); return cmd === 'git' ? diff : ''; }, ...extra,
    });
    return { r, asked };
  };
  const changed = moved('api/composer.lock\n');
  assert.equal(changed.r.status, 'installed');
  assert.match(changed.asked[0], /^git diff --name-only abc HEAD -- .*api\/composer\.lock/);
  assert.match(changed.asked[1], /^composer install /);
  const same = moved('');
  assert.deepEqual([same.r.status, same.asked.length], ['none', 1]);
  const missing = moved('', { kind: () => 'missing' });
  assert.equal(missing.r.status, 'installed');
});
