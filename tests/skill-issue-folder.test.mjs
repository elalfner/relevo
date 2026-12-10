import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const reference = read('skills/review/references/issue-folder.md');

test('the scripts that the reference and the skills name exist', () => {
  const texts = ['review', 'fix', 'ship', 'go', 'status'].map((s) => read(`skills/${s}/SKILL.md`)).concat(reference);
  const scripts = new Set(texts.flatMap((t) => [...t.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/([\w.-]+)/g)].map((m) => m[1])));
  ['issue-folder.mjs', 'worktree-cleanup.mjs'].forEach((s) => assert.ok(scripts.has(s), `${s} is used`));
  scripts.forEach((s) => assert.ok(existsSync(new URL(`../scripts/${s}`, import.meta.url)), `${s} exists`));
});

test('Scenario: Occupied checkout - the reference makes the worktree with no question, installs and says so in one line', () => {
  assert.match(reference, /issue-folder\.mjs resolve --issue <issue> --branch <branch> --json/);
  assert.match(reference, /with no question/);
  assert.match(reference, /installs the dependencies of the platform of the issue/);
  assert.match(reference, /Say in one line that the issue lives in that worktree, with its path/);
  assert.match(reference, /read from the base branch, never from the branch of the issue/);
});

test('Scenario: The session cannot enter the folder - it stops with the path and changes nothing', () => {
  assert.match(reference, /stop with the path for the person to open there, and change nothing/);
});

test('Scenario: Antigravity - a session that cannot change folders stops with the path', () => {
  assert.match(reference, /ANTIGRAVITY_AGENT/);
  assert.match(reference, /stop with the path for the person to open there/);
});

test('Scenario: Dependencies or setup fail - it stops, the new worktree is removed, no label or comment changes', () => {
  assert.match(reference, /Exit 3[^\n]*5[^\n]*6/);
  assert.match(reference, /on 5 and 6 it already removed the new worktree/);
  assert.match(reference, /change no label, comment or file/);
});

test('Scenario: Removal - never with --force, only what Relevo made, and the reasons are told in one line', () => {
  assert.match(reference, /without `--force`/);
  assert.match(reference, /A worktree that Relevo did not make is never touched/);
  assert.match(reference, /locked worktree and the one the session is in are never removed/);
  assert.doesNotMatch(reference, /git worktree remove --force/);
});

test('Scenario: Closed issue - status, go and review run the cleanup first and it never stops them', () => {
  assert.match(read('skills/status/SKILL.md'), /worktree-cleanup\.mjs/);
  assert.match(read('skills/go/SKILL.md'), /worktree-cleanup\.mjs[\s\S]*never stops this command/);
  assert.match(read('skills/review/SKILL.md'), /worktree-cleanup\.mjs/);
  assert.match(reference, /It never stops the command that ran it/);
});

test('Scenario: Setup command fails in go - exit 6 stops the build, records no failure', () => {
  assert.match(read('skills/go/SKILL.md'), /Exit 6: the setup command of the project/);
});
