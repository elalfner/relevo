import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { assessStranded } from '../scripts/lib/stranded-work.mjs';
import { commitChange } from '../scripts/lib/commit-change.mjs';

const MARKER = ['NO', 'COMMIT'].join(''); // built here so that this file does not trip the scan it tests
const KEY = `${['AK', 'IA'].join('')}ABCDEFGHIJKLMNOP`;
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const put = (dir, path, text) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};

// A kept worktree: the base on the remote, the branch of the issue with the specification commit, and nothing else committed.
function kept({ subjects = ['docs: specification for #7'], branch = 'feature/7-x' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'relevo-stranded-'));
  const origin = join(root, 'origin.git');
  const work = join(root, 'work');
  sh(root, 'init', '-q', '--bare', '-b', 'dev', origin);
  mkdirSync(work);
  sh(work, 'init', '-q', '-b', 'dev');
  sh(work, 'config', 'user.email', 'a@b');
  sh(work, 'config', 'user.name', 't');
  put(work, 'README.md', 'base\n');
  sh(work, 'add', '.');
  sh(work, 'commit', '-qm', 'base');
  sh(work, 'remote', 'add', 'origin', origin);
  sh(work, 'push', '-q', 'origin', 'dev');
  sh(work, 'fetch', '-q', 'origin');
  sh(work, 'checkout', '-q', '-b', branch);
  subjects.forEach((s, i) => {
    put(work, `spec/${i}.md`, `${s}\n`);
    sh(work, 'add', '.');
    sh(work, 'commit', '-qm', s);
  });
  return work;
}
const assess = (work, extra = {}) => assessStranded({ git: (a) => sh(work, ...a), issue: 7, base: 'dev', within: 'app', allow: [], ...extra });

test('Scenario: Stranded work is adopted - the guard now accepts it', () => {
  const work = kept();
  put(work, 'app/lib/a.dart', 'x\n');
  put(work, 'docs/x.md', 'x\n');
  assert.equal(assess(work).state, 'refuse'); // docs/x.md is outside the platform
  const ok = assess(work, { allow: ['docs/x.md'] });
  assert.equal(ok.state, 'adopt');
  assert.deepEqual(ok.paths.sort(), ['app/lib/a.dart', 'docs/x.md']);
  assert.equal(sh(work, 'diff', '--cached', '--name-only').trim(), '', 'the index is restored');
  assert.equal(sh(work, 'log', '--format=%s', 'origin/dev..HEAD').trim(), 'docs: specification for #7', 'nothing was committed');
});

test('a clean worktree has no stranded work', () => {
  assert.equal(assess(kept()).state, 'none');
});

test('Scenario: A hard-protected path - the whole adoption is refused with the step of a person', () => {
  const work = kept();
  put(work, 'app/lib/a.dart', 'x\n');
  put(work, '.relevo/stacks/nhost.md', 'x\n');
  const r = assess(work, { allow: ['.relevo/stacks/nhost.md'] });
  assert.equal(r.state, 'refuse');
  assert.equal(r.path, '.relevo/stacks/nhost.md');
  assert.match(r.message, /\.relevo\/stacks\/nhost\.md/);
  assert.match(r.message, /person makes that edit on the base branch and reverts the change in the worktree before running \/relevo:go 7 --resume again/);
});

test('Scenario: A restricted file, a marker or a credential is never adopted', () => {
  for (const [file, text, reason] of [['app/.env', 'A=1\n', /restricted file/], ['app/a.dart', `// ${MARKER}\n`, /temporary marker/], ['app/b.dart', `const k = "${KEY}";\n`, /possible credential/]]) {
    const work = kept();
    put(work, file, text);
    const r = assess(work);
    assert.equal(r.state, 'refuse', file);
    assert.match(r.message, reason);
    assert.match(r.message, /never adopted/);
    assert.ok(!r.message.includes(KEY));
  }
});

test('Scenario: A path the issue does not allow - names the Allow-paths line to add', () => {
  const work = kept();
  put(work, 'docs/x.md', 'x\n');
  put(work, 'app/package.json', '{}\n');
  const r = assess(work);
  assert.equal(r.state, 'refuse');
  assert.match(r.message, /Allow-paths: docs\/x\.md/);
  assert.match(r.message, /Allow-paths: app\/package\.json/);
  assert.match(r.message, /\/relevo:issue 7/);
});

test('Scenario: A branch rejected by QA belongs to fix', () => {
  const work = kept({ subjects: ['docs: specification for #7', 'wip: rejected by QA (#7)'] });
  put(work, 'app/a.dart', 'x\n');
  const r = assess(work);
  assert.equal(r.state, 'refuse');
  assert.match(r.message, /\/relevo:fix 7/);
});

test('a commit that is not Relevo\'s is not adopted', () => {
  const work = kept({ subjects: ['docs: specification for #7', 'feat: by hand'] });
  put(work, 'app/a.dart', 'x\n');
  assert.match(assess(work).message, /not one of Relevo's/);
});

test('Scenario: The worktree or the branch cannot be read - nothing is claimed', () => {
  const work = kept();
  put(work, 'app/a.dart', 'x\n');
  sh(work, 'checkout', '-q', '--detach');
  assert.match(assess(work).message, /no branch/);
  const broken = assess(work, { git: () => { throw new Error('fatal: not a git repository'); } });
  assert.equal(broken.state, 'refuse');
  assert.match(broken.message, /could not be read/);
});

test('the dry run agrees with the real commit on the same files', () => {
  const work = kept();
  put(work, 'app/a.dart', 'x\n');
  put(work, 'docs/x.md', 'x\n');
  const paths = ['app/a.dart', 'docs/x.md'];
  const git = (a) => sh(work, ...a);
  const dry = commitChange({ git, message: 'm', paths, within: 'app', dryRun: true });
  const real = commitChange({ git, message: 'm', paths, within: 'app' });
  assert.equal(dry.ok, real.ok);
  assert.deepEqual(dry.violations, real.violations);
});
