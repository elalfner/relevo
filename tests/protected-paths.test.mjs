import test from 'node:test';
import assert from 'node:assert/strict';
import { checkProtected, formatViolations, hardPathsInAllow, matchesGlob, platformFolders } from '../scripts/lib/protected-paths.mjs';

test('Scenario: Workflow edited - refused even when the issue lists the path', () => {
  const r = checkProtected(['.github/workflows/ci.yml'], { allow: ['.github/workflows/ci.yml', '.github/**'] });
  assert.equal(r.ok, false);
  assert.deepEqual(r.violations, [{ path: '.github/workflows/ci.yml', tier: 'hard', rule: '.github/' }]);
});

test('the Relevo configuration, its stack folder and the folders of skills are hard-protected', () => {
  ['relevo.yml', '.relevo/stacks/vue.md', '.claude/skills/x/SKILL.md', '.agents/skills/y/SKILL.md'].forEach((path) => {
    const r = checkProtected([path], { allow: ['**'] });
    assert.equal(r.violations[0]?.tier, 'hard', path);
  });
});

test('the file with the project rules is hard-protected, so a defect cannot be fixed by rewriting the rule', () => {
  assert.equal(checkProtected(['CLAUDE.md'], { rulesFile: 'CLAUDE.md' }).violations[0].tier, 'hard');
  assert.equal(checkProtected(['CLAUDE.md']).violations[0].tier, 'hard', 'without a rules file it is still protected, at any depth');
  assert.equal(checkProtected(['README.md']).ok, true, 'without a rules file, an ordinary file');
  assert.equal(checkProtected(['docs/rules.md'], { rulesFile: './docs/rules.md' }).violations[0].tier, 'hard');
});

test('hard rules are anchored at the root: a similar name deeper in the tree is an ordinary file', () => {
  assert.equal(checkProtected(['lib/relevo.yml', 'docs/.github/x.md', 'lib/.claude/skills/a.md']).ok, true);
});

test('Scenario: Lock file without permission - refused', () => {
  const r = checkProtected(['pubspec.lock', 'lib/main.dart']);
  assert.deepEqual(r.violations, [{ path: 'pubspec.lock', tier: 'soft', rule: 'pubspec.lock' }]);
});

test('Scenario: Lock file with permission - the guard lets it pass', () => {
  assert.equal(checkProtected(['pubspec.yaml', 'pubspec.lock'], { allow: ['pubspec.yaml', 'pubspec.lock'] }).ok, true);
  assert.equal(checkProtected(['pubspec.lock'], { allow: ['pubspec.yaml'] }).ok, false, 'only the listed file');
});

test('manifests are found at any depth, and a glob can allow several', () => {
  assert.equal(checkProtected(['apps/web/package.json']).violations[0].tier, 'soft');
  assert.equal(checkProtected(['apps/web/package.json', 'apps/web/package-lock.json'], { allow: ['apps/web/*'] }).ok, true);
  assert.equal(checkProtected(['apps/web/package.json'], { allow: ['package.json'] }).ok, true, 'a name without a slash matches at any depth');
});

test('every manifest and lock file of the supported ecosystems is soft-protected', () => {
  ['pubspec.yaml', 'package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'composer.json', 'composer.lock', 'Gemfile', 'Gemfile.lock']
    .forEach((file) => assert.equal(checkProtected([file]).violations[0]?.tier, 'soft', file));
});

test('ordinary files, repeated paths and ./ prefixes are handled', () => {
  assert.equal(checkProtected(['lib/main.dart', './lib/main.dart', 'test/main_test.dart']).ok, true);
  assert.equal(checkProtected(['./pubspec.lock', 'pubspec.lock']).violations.length, 1);
  assert.equal(checkProtected([]).ok, true);
});

test('globs: * stays inside a folder, ** crosses folders, a trailing slash means the whole folder', () => {
  assert.equal(matchesGlob('apps/web/package.json', 'apps/*/package.json'), true);
  assert.equal(matchesGlob('apps/web/src/package.json', 'apps/*/package.json'), false);
  assert.equal(matchesGlob('apps/web/src/package.json', 'apps/**/package.json'), true);
  assert.equal(matchesGlob('apps/package.json', 'apps/**/package.json'), true);
  assert.equal(matchesGlob('docs/a/b.md', 'docs/'), true);
  assert.equal(matchesGlob('docs.md', 'docs/'), false);
  assert.equal(matchesGlob('a.lock', '?.lock'), true);
});

test('Scenario: Allow-paths names a path that can never be allowed - found by the check', () => {
  assert.deepEqual(hardPathsInAllow(['pubspec.yaml', '.github/workflows/ci.yml', 'relevo.yml']), ['.github/workflows/ci.yml', 'relevo.yml']);
  assert.deepEqual(hardPathsInAllow(['**']), ['**'], 'a glob that would cover a hard path is refused as well');
  assert.deepEqual(hardPathsInAllow(['CLAUDE.md'], { rulesFile: 'CLAUDE.md' }), ['CLAUDE.md']);
  assert.deepEqual(hardPathsInAllow(['pubspec.yaml', 'pubspec.lock']), []);
});

test('the report names the path and the reason, and what to do', () => {
  const text = formatViolations(checkProtected(['.github/a.yml', 'composer.lock']).violations);
  assert.match(text, /\.github\/a\.yml {2}protected path/);
  assert.match(text, /composer\.lock {2}dependency file: the issue must list it in an Allow-paths: line/);
});

test('Scenario: Lock file in the diff - skills-lock.json is hard-protected even when the issue lists it', () => {
  const r = checkProtected(['skills-lock.json'], { allow: ['skills-lock.json'] });
  assert.equal(r.ok, false);
  assert.equal(r.violations[0].tier, 'hard');
  assert.deepEqual(hardPathsInAllow(['skills-lock.json']), ['skills-lock.json']);
});

test('Scenario: Several rules files - every listed file is protected, a single name still works', () => {
  const list = ['CLAUDE.md', '.ai/rules/backend.md'];
  assert.equal(checkProtected(['.ai/rules/backend.md'], { rulesFile: list }).violations[0].tier, 'hard');
  assert.equal(checkProtected(['CLAUDE.md'], { rulesFile: list }).violations[0].tier, 'hard');
  assert.equal(checkProtected(['README.md'], { rulesFile: list }).ok, true);
  assert.equal(checkProtected(['CLAUDE.md'], { rulesFile: 'CLAUDE.md' }).ok, false);
  assert.equal(checkProtected(['CLAUDE.md'], { rulesFile: [] }).ok, false, 'CLAUDE.md is protected with no rules file too');
  assert.equal(checkProtected(['docs/guide.md'], { rulesFile: [] }).ok, true);
  assert.deepEqual(hardPathsInAllow(['.ai/rules/backend.md'], { rulesFile: list }), ['.ai/rules/backend.md']);
});

test('Scenario: A run edits its own plugin - what carries the instructions or permissions of another agent is protected, whatever the issue allows', () => {
  const paths = [
    '.agents/plugins/relevo/skills/go/SKILL.md',
    '.agents/skills/mine/SKILL.md',
    '.agents/rules/style.md',
    '.gemini/settings.json',
    '.gemini/antigravity-cli/settings.json',
    'AGENTS.md',
    'GEMINI.md',
    'packages/api/AGENTS.md',
    'src/GEMINI.md'
  ];
  for (const path of paths) {
    const r = checkProtected([path], { allow: ['**', path] });
    assert.equal(r.ok, false, `${path} must be refused`);
    assert.equal(r.violations[0].tier, 'hard');
  }
  assert.match(formatViolations(checkProtected(['.agents/plugins/relevo/skills/go/SKILL.md']).violations), /\.agents\/plugins\/relevo\/skills\/go\/SKILL\.md {2}protected path/);
  assert.equal(checkProtected(['docs/agents.md', 'src/agents/list.dart', 'README.md']).ok, true, 'ordinary files with similar names are not caught');
  assert.deepEqual(hardPathsInAllow(['AGENTS.md', '.agents/**', 'lib/**']), ['AGENTS.md', '.agents/**'], 'an Allow-paths entry that names them is reported');
});

const APP = { platformPaths: ['app'] };

test('Scenario: Skill of a platform edited - refused even when the issue lists the path', () => {
  const r = checkProtected(['app/.claude/skills/dart-add-unit-test/SKILL.md'], { ...APP, allow: ['app/.claude/skills/**'] });
  assert.deepEqual(r.violations, [{ path: 'app/.claude/skills/dart-add-unit-test/SKILL.md', tier: 'hard', rule: 'app/.claude/skills/' }]);
});

test('Scenario: Skill added to a platform - a folder under the agents folder of the platform is refused', () => {
  assert.equal(checkProtected(['app/.agents/skills/new/SKILL.md'], APP).violations[0].tier, 'hard');
});

test('Scenario: Lock file of a platform edited - refused', () => {
  assert.equal(checkProtected(['app/skills-lock.json'], APP).violations[0].rule, 'app/skills-lock.json');
});

test('the code of a platform stays free, and so does a similar name outside its folder', () => {
  assert.equal(checkProtected(['app/lib/main.dart', 'other/.claude/skills/a.md', 'application/.agents/x'], APP).ok, true);
});

test('Scenario: Platform at the root - only the root rules apply and nothing else becomes protected', () => {
  assert.deepEqual(platformFolders({ app: { path: '.' }, web: { path: './' }, api: {} }), []);
  assert.equal(checkProtected(['lib/.claude/skills/a.md'], { platformPaths: platformFolders({ app: { path: '.' } }) }).ok, true);
});

test('platform folders are read from the registry, once each, without slashes at the ends', () => {
  assert.deepEqual(platformFolders({ a: { path: 'apps/web/' }, b: { path: './apps/web' }, c: { path: 'backend' } }), ['apps/web', 'backend']);
});

test('an Allow-paths entry that would cover the skills of a platform can never be allowed', () => {
  assert.deepEqual(hardPathsInAllow(['app/.claude/skills/x/SKILL.md', 'app/lib/main.dart', 'app/**'], APP), ['app/.claude/skills/x/SKILL.md', 'app/**']);
  assert.deepEqual(hardPathsInAllow(['app/.claude/skills/x/SKILL.md']), [], 'without the platform folder it is an ordinary path');
});

test('Scenario: CLAUDE.md is protected at any depth - with or without qa.rules_from, in any letter case, and no Allow-paths line allows it', () => {
  for (const path of ['CLAUDE.md', 'website/CLAUDE.md', 'a/b/c/CLAUDE.md', 'claude.md', 'docs/Claude.MD']) {
    const r = checkProtected([path], { allow: ['**', path] });
    assert.equal(r.ok, false, `${path} must be refused`);
    assert.deepEqual(r.violations, [{ path, tier: 'hard', rule: 'CLAUDE.md' }]);
  }
  assert.match(formatViolations(checkProtected(['website/CLAUDE.md']).violations), /^website\/CLAUDE\.md {2}protected path \(CLAUDE\.md\)/);
  assert.equal(checkProtected(['CLAUDE.md'], { rulesFile: 'CLAUDE.md' }).violations[0].rule, 'CLAUDE.md', 'listed in qa.rules_from: still refused');
  assert.equal(checkProtected(['NOTCLAUDE.md', 'claude.md.bak', 'docs/CLAUDE.md.bak', 'MYCLAUDE.md', 'CLAUDE.mdx', 'docs/claude.txt']).ok, true, 'a name that only contains the text is not protected');
  assert.deepEqual(hardPathsInAllow(['CLAUDE.md', 'website/CLAUDE.md', 'claude.md', '**', 'lib/**', 'NOTCLAUDE.md']), ['CLAUDE.md', 'website/CLAUDE.md', 'claude.md', '**']);
});
