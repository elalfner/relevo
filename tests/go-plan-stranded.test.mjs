// `go --resume` on a files project (no remote, no gh) with the kept worktree of an issue whose first checkpoint was refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const S = (name) => new URL(`../scripts/${name}`, import.meta.url).pathname;
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'relevo-stranded-flow-')));
const bin = join(scratch, 'bin');
mkdirSync(bin);
symlinkSync(process.execPath, join(bin, 'node'));
writeFileSync(join(bin, 'gh'), '#!/bin/sh\nexit 1\n');
chmodSync(join(bin, 'gh'), 0o755);
const dir = join(scratch, 'project');
mkdirSync(dir);
const env = {
  ...process.env, PATH: `${bin}:/usr/bin:/bin`, HOME: scratch, GITHUB_REPOSITORY: '', GH_TOKEN: '',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null',
};
const runIn = (cwd, cmd, args) => spawnSync(cmd, args, { cwd, encoding: 'utf8', env });
const node = (script, ...args) => runIn(dir, 'node', [S(script), ...args]);
const nodeIn = (cwd, script, ...args) => runIn(cwd, 'node', [S(script), ...args]);
const git = (...a) => { const r = runIn(dir, 'git', a); assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
const BODY = '## Summary\n\nA counter.\n\n## Scenarios\n\n- **WHEN** the user taps\n- **THEN** the counter goes up\n\n## Edge cases\n\n- at 99: shows 100\n\n## Out of scope\n\n- saving it\n';
const labelsOf = () => JSON.parse(node('tracker.mjs', 'issue-get', '1', '--fields', 'labels').stdout).labels.map((l) => l.name).sort();

test('--resume adopts the stranded work, or refuses before claiming and leaves the worktree', () => {
  writeFileSync(join(scratch, 'answers.json'), JSON.stringify({ platforms: { web: { stack: 'vue', path: '.', targets: ['web'] } }, cost: 5, language: 'en' }));
  assert.equal(node('init-local.mjs', 'apply', '--answers', join(scratch, 'answers.json')).status, 0);
  writeFileSync(join(scratch, 'body.md'), BODY);
  node('tracker.mjs', 'issue-create', '--title', 'Counter', '--body-file', join(scratch, 'body.md'));
  mkdirSync(join(dir, 'node_modules'), { recursive: true });
  writeFileSync(join(dir, 'node_modules/.gitkeep'), '');
  git('add', '-f', '.relevo/issues/1.md', 'node_modules/.gitkeep');
  git('commit', '-q', '-m', 'issue #1: Counter', '--', '.relevo/issues/1.md', 'node_modules/.gitkeep');
  node('tracker.mjs', 'state-set', '1', '--add', 'relevo:ready');
  const decision = JSON.parse(node('go-plan.mjs', '--place', 'local', '--only', '1', '--claim').stdout).decisions[0];
  const wt = JSON.parse(node('go-worktree.mjs', 'create', '1').stdout).worktree;
  assert.equal(runIn(wt, 'git', ['switch', '-q', '-c', decision.branch]).status, 0);
  writeFileSync(join(wt, 'spec.txt'), 'spec\n');
  runIn(wt, 'git', ['add', 'spec.txt']);
  runIn(wt, 'git', ['commit', '-q', '-m', 'docs: specification for #1']);

  // The build failed on its first checkpoint: the work is in the worktree, the issue is build-failed.
  mkdirSync(join(wt, 'src'));
  writeFileSync(join(wt, 'src/counter.txt'), 'counter\n');
  mkdirSync(join(wt, '.relevo/stacks'), { recursive: true });
  writeFileSync(join(wt, '.relevo/stacks/x.md'), 'x\n');
  node('tracker.mjs', 'state-set', '1', '--add', 'relevo:build-failed', '--remove', 'relevo:building,relevo:local');

  // A hard-protected path: refused before the issue is claimed, nothing changes.
  const refused = node('go-plan.mjs', '--place', 'local', '--only', '1', '--resume', '--claim');
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /\.relevo\/stacks\/x\.md/);
  assert.match(refused.stderr, /reverts the change in the worktree before running \/relevo:go 1 --resume again/);
  assert.deepEqual(labelsOf(), ['relevo:build-failed']);
  assert.ok(existsSync(join(wt, 'src/counter.txt')) && existsSync(join(wt, '.relevo/stacks/x.md')), 'the worktree stays as it is');

  // The person reverts it: the resume is planned and claimed, and the decision says the work is stranded.
  rmSync(join(wt, '.relevo/stacks'), { recursive: true });
  const claim = node('go-plan.mjs', '--place', 'local', '--only', '1', '--resume', '--claim');
  assert.equal(claim.status, 0, claim.stderr);
  const started = JSON.parse(claim.stdout).decisions[0];
  assert.equal(started.action, 'start');
  assert.deepEqual(started.stranded, { worktree: wt, files: 1 });
  assert.deepEqual(labelsOf(), ['relevo:building', 'relevo:local']);

  // The adoption: one checkpoint, and the resume check accepts it.
  const decisionB64 = Buffer.from(JSON.stringify({ issue: 1, branch: started.branch, base: 'main', change_id: started.change_id, path: '.', allow_paths: [], issue_hash: started.issue_hash })).toString('base64');
  const adopted = nodeIn(wt, 'adopt-stranded.mjs', '--decision', decisionB64);
  assert.equal(adopted.status, 0, adopted.stderr + adopted.stdout);
  assert.equal(JSON.parse(adopted.stdout).state, 'committed', 'no remote: the commit is kept here');
  assert.match(runIn(wt, 'git', ['log', '-1', '--format=%s']).stdout, /^wip: checkpoint 1\/1 \(#1\)/);
  assert.equal(runIn(wt, 'git', ['status', '--porcelain']).stdout.trim(), '');
  assert.equal(nodeIn(wt, 'resume-check.mjs', 'main', started.branch, '1', started.issue_hash).stdout.includes('"resume"'), true);
});

test('--resume with no stranded work answers as before', () => {
  node('tracker.mjs', 'state-set', '1', '--add', 'relevo:build-failed', '--remove', 'relevo:building,relevo:local');
  const wt = join(scratch, '.relevo-worktrees', 'project-1');
  runIn(dir, 'git', ['worktree', 'remove', '--force', wt]);
  const r = node('go-plan.mjs', '--place', 'local', '--only', '1', '--resume', '--claim');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).decisions[0].stranded, undefined);
});
