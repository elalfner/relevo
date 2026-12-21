import test from 'node:test';
import assert from 'node:assert/strict';
import { detectStack } from '../scripts/lib/detect-stack.mjs';

// a fake project: { 'path': 'text' } where a path ending in '/' is a folder
const project = (files) => {
  const paths = Object.keys(files);
  const folders = new Set(['.']);
  paths.forEach((p) => p.split('/').slice(0, -1).forEach((_, i, a) => folders.add(a.slice(0, i + 1).join('/'))));
  paths.filter((p) => p.endsWith('/')).forEach((p) => folders.add(p.slice(0, -1)));
  const norm = (p) => p.replace(/\/$/, '');
  return {
    exists: (p) => folders.has(norm(p)) || paths.some((f) => norm(f) === norm(p)),
    read: (p) => files[p] ?? '',
    listDir: (p) => {
      if (!folders.has(norm(p))) throw new Error('ENOTDIR');
      const prefix = p === '.' ? '' : `${norm(p)}/`;
      return [...new Set([...paths.map(norm), ...folders].filter((f) => f.startsWith(prefix) && f !== norm(p)).map((f) => f.slice(prefix.length).split('/')[0]))];
    },
  };
};

test('Scenario: One shipped stack detected - Flutter with its targets', () => {
  const r = detectStack(project({ 'pubspec.yaml': 'name: a\nflutter:\n  uses-material-design: true\n', 'android/': '', 'ios/': '' }));
  assert.equal(r.shipped, true);
  assert.deepEqual(r.platforms, { flutter: { stack: 'flutter', path: '.', targets: ['android', 'ios'] } });
});

test('a Vue, Astro, Laravel or plain Node project is told apart by its files', () => {
  assert.equal(Object.values(detectStack(project({ 'package.json': '{"dependencies":{"vue":"3"}}' })).platforms)[0].stack, 'vue');
  assert.equal(Object.values(detectStack(project({ 'package.json': '{"devDependencies":{"astro":"4"}}' })).platforms)[0].stack, 'astro');
  assert.equal(Object.values(detectStack(project({ 'composer.json': '{}', artisan: '' })).platforms)[0].stack, 'laravel');
  assert.equal(Object.values(detectStack(project({ 'package.json': '{}' })).platforms)[0].stack, 'node');
});

test('Scenario: Several stacks in different folders - one list with the folders', () => {
  const r = detectStack(project({ 'app/pubspec.yaml': 'flutter:\n', 'backend/supabase/config.toml': '' }));
  assert.deepEqual(Object.fromEntries(Object.entries(r.platforms).map(([n, p]) => [n, [p.stack, p.path]])), { app: ['flutter', 'app'], backend: ['supabase', 'backend'] });
});

test('Scenario: Another stack detected - each marker names its stack and no shipped stack exists', () => {
  const cases = { 'pyproject.toml': 'python', 'go.mod': 'go', 'Cargo.toml': 'rust', Gemfile: 'ruby', 'pom.xml': 'java' };
  Object.entries(cases).forEach(([file, stack]) => {
    const r = detectStack(project({ [file]: '' }));
    assert.equal(r.shipped, false);
    assert.deepEqual(r.others.map((o) => o.stack), [stack]);
  });
});

test('Scenario: Nothing detected - empty result so init asks what the project is', () => {
  const r = detectStack(project({ 'README.md': '' }));
  assert.deepEqual(r, { platforms: {}, shipped: false, others: [] });
});

test('node_modules and hidden folders are not searched', () => {
  const r = detectStack(project({ 'node_modules/x/package.json': '{}', '.git/pubspec.yaml': 'flutter:' }));
  assert.equal(r.shipped, false);
});

test('A Laravel project with a package.json (Vite) is one platform, not also a node one', () => {
  const r = detectStack(project({ 'composer.json': '{}', artisan: '', 'package.json': '{"devDependencies":{"vite":"5"}}' }));
  assert.deepEqual(Object.values(r.platforms).map((p) => p.stack), ['laravel']);
});

test('Folders of support code with a package.json (docs, scripts, tests) are not platforms', () => {
  const r = detectStack(project({ 'pubspec.yaml': 'flutter:\n', 'docs/package.json': '{}', 'scripts/package.json': '{}', 'tests/package.json': '{}' }));
  assert.deepEqual(Object.values(r.platforms).map((p) => p.stack), ['flutter']);
});
