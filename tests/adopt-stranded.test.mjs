import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resumeState } from '../scripts/lib/resume-check.mjs';

const CLI = fileURLToPath(new URL('../scripts/adopt-stranded.mjs', import.meta.url));
const MARKER = ['NO', 'COMMIT'].join(''); // built here so that this file does not trip the scan it tests
const HASH = 'e'.repeat(64);
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const put = (dir, path, text) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};
const b64 = (d) => Buffer.from(JSON.stringify(d)).toString('base64');
const DECISION = { issue: 7, branch: 'feature/7-x', base: 'dev', change_id: '7-x', path: '.', allow_paths: [], issue_hash: HASH };

// The main checkout, its remote, and the kept worktree of issue 7 on the branch of the issue with the specification committed.
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'relevo-adopt-'));
  const origin = join(root, 'origin.git');
  const main = join(root, 'main');
  sh(root, 'init', '-q', '--bare', '-b', 'dev', origin);
  mkdirSync(main);
  sh(main, 'init', '-q', '-b', 'dev');
  sh(main, 'config', 'user.email', 'a@b');
  sh(main, 'config', 'user.name', 't');
  put(main, 'README.md', 'base\n');
  sh(main, 'add', '.');
  sh(main, 'commit', '-qm', 'base');
  sh(main, 'remote', 'add', 'origin', origin);
  sh(main, 'push', '-q', 'origin', 'dev');
  const work = join(root, '.relevo-worktrees', 'main-7');
  sh(main, 'worktree', 'add', '-q', '-b', 'feature/7-x', work, 'dev');
  put(work, 'openspec/changes/7-x/tasks.md', '- [ ] 1.1 a\n- [ ] 1.2 b\n');
  sh(work, 'add', '.');
  sh(work, 'commit', '-qm', 'docs: specification for #7');
  return { origin, main, work };
}
const adopt = (cwd, decision = DECISION) => {
  const r = spawnSync(process.execPath, [CLI, '--decision', b64(decision)], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout.trim() ? JSON.parse(r.stdout.trim().split('\n').pop()) : null, err: r.stderr };
};
const remoteSubjects = (f) => sh(f.origin, 'log', '--format=%s', 'dev..feature/7-x').trim().split('\n').filter(Boolean);

test('Scenario: Stranded work is adopted - one checkpoint with the hash and the checked tasks, pushed, and a resume check accepts it', () => {
  const f = fixture();
  put(f.work, 'src/a.js', 'export const a = 1;\n');
  put(f.work, 'openspec/changes/7-x/tasks.md', '- [x] 1.1 a\n- [ ] 1.2 b\n');
  const { code, out } = adopt(f.work);
  assert.equal(code, 0);
  assert.equal(out.state, 'kept');
  assert.deepEqual(remoteSubjects(f), ['wip: checkpoint 1/1 (#7)', 'docs: specification for #7']);
  const body = sh(f.origin, 'log', '-1', '--format=%B', 'feature/7-x');
  assert.match(body, new RegExp(`Issue-hash: ${HASH}`));
  assert.match(body, /Relevo-Tasks: 1\.1/);
  sh(f.main, 'fetch', '-q', 'origin');
  const check = resumeState({ git: (a) => sh(f.main, ...a), base: 'dev', branch: 'feature/7-x', issue: 7, issueHash: HASH });
  assert.equal(check.state, 'resume');
});

test('Scenario: The adopted work names no checked task - the commit has no tasks trailer', () => {
  const f = fixture();
  put(f.work, 'src/a.js', 'x\n');
  assert.equal(adopt(f.work).code, 0);
  assert.doesNotMatch(sh(f.origin, 'log', '-1', '--format=%B', 'feature/7-x'), /Relevo-Tasks/);
});

test('a task that an earlier commit names is not named again', () => {
  const f = fixture();
  put(f.work, 'src/a.js', 'x\n');
  put(f.work, 'openspec/changes/7-x/tasks.md', '- [x] 1.1 a\n- [x] 1.2 b\n');
  sh(f.work, 'add', '.');
  sh(f.work, 'commit', '-qm', 'wip: checkpoint 1/2 (#7)\n\nRelevo-Tasks: 1.1');
  put(f.work, 'src/b.js', 'y\n');
  assert.equal(adopt(f.work).code, 0);
  assert.match(sh(f.work, 'log', '-1', '--format=%B'), /Relevo-Tasks: 1\.2$/m);
});

test('Scenario: The safe commit refuses after all - nothing is pushed and the worktree keeps the file', () => {
  const f = fixture();
  put(f.work, 'src/a.js', `// ${MARKER}\n`);
  const { code, out } = adopt(f.work);
  assert.equal(code, 1);
  assert.equal(out.state, 'unsafe');
  assert.throws(() => sh(f.origin, 'rev-parse', '--verify', '-q', 'refs/heads/feature/7-x'));
  assert.ok(existsSync(join(f.work, 'src/a.js')));
  assert.match(readFileSync(join(f.work, 'src/a.js'), 'utf8'), new RegExp(MARKER));
});

test('it runs only in the kept worktree of the issue', () => {
  const f = fixture();
  put(f.main, 'src/a.js', 'x\n');
  assert.equal(adopt(f.main).code, 2);
  assert.equal(spawnSync(process.execPath, [CLI, '--decision', 'garbage'], { cwd: f.work }).status, 2);
});
