import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIssueBody } from '../scripts/lib/issue-parse.mjs';
import { branchName, changeId, slugify } from '../scripts/lib/branch.mjs';

const GOOD = `## Scenarios
- **WHEN** the user opens the screen
- **THEN** the total is shown

## Edge cases
- the list is empty
- the device is offline
`;

test('a complete issue has scenarios and edge cases and nothing missing', () => {
  const r = parseIssueBody(GOOD);
  assert.equal(r.scenarios, 1);
  assert.equal(r.edgeCases, 2);
  assert.deepEqual(r.missing, []);
});

test('Scenario: Spec incomplete - no scenarios', () => {
  const r = parseIssueBody('## Edge cases\n- empty\n');
  assert.equal(r.scenarios, 0);
  assert.ok(r.missing.some((m) => /WHEN\/THEN/.test(m)));
});

test('Scenario: Spec incomplete - no edge cases', () => {
  const r = parseIssueBody('- **WHEN** a\n- **THEN** b\n');
  assert.equal(r.edgeCases, 0);
  assert.ok(r.missing.some((m) => /edge cases/.test(m)));
});

test('a WHEN without a THEN is not a scenario', () => {
  assert.equal(parseIssueBody('- **WHEN** only a trigger\n## Edge cases\n- x\n').scenarios, 0);
});

test('plain WHEN/THEN lines and Spanish edge-case headings are understood', () => {
  const r = parseIssueBody('WHEN algo pasa\nTHEN se muestra\n\n### Casos borde\n1. lista vacía\n');
  assert.equal(r.scenarios, 1);
  assert.equal(r.edgeCases, 1);
});

test('edge cases only count under their own heading', () => {
  const r = parseIssueBody('## Edge cases\n- one\n\n## Notes\n- not an edge case\n');
  assert.equal(r.edgeCases, 1);
});

test('code blocks are ignored', () => {
  const r = parseIssueBody('```\n- **WHEN** x\n- **THEN** y\n```\n## Edge cases\n- z\n');
  assert.equal(r.scenarios, 0);
});

test('Depends-on lines list issue numbers, once each, in either language', () => {
  assert.deepEqual(parseIssueBody('Depends-on: #12, #13\nDepends on: #12\n').dependsOn, [12, 13]);
  assert.deepEqual(parseIssueBody('Depende de: #7\n').dependsOn, [7]);
  assert.deepEqual(parseIssueBody('no dependencies here, see #99').dependsOn, []);
});

test('an empty or missing body reports everything missing', () => {
  assert.equal(parseIssueBody('').missing.length, 2);
  assert.equal(parseIssueBody(null).missing.length, 2);
});

test('branch and change names come from the issue number and title', () => {
  assert.equal(slugify('Pantalla de Resumen: ¡nueva!'), 'pantalla-de-resumen-nueva');
  assert.equal(changeId(31, 'Summary screen'), 'i31-summary-screen');
  assert.equal(branchName(31, 'Summary screen'), 'feature/31-summary-screen');
  assert.equal(slugify('???'), 'task');
  const long = slugify('a very long title that keeps going well past the forty character limit');
  assert.ok(long.length <= 40);
  assert.ok(!long.endsWith('-'));
  assert.equal(long, 'a-very-long-title-that-keeps-going-well');
});

test('Allow-paths lines list the dependency files the change may touch, once each', () => {
  assert.deepEqual(parseIssueBody('Allow-paths: pubspec.yaml, pubspec.lock\n').allowPaths, ['pubspec.yaml', 'pubspec.lock']);
  assert.deepEqual(parseIssueBody('- Allow-paths: `package.json`,`package-lock.json`\nAllow-paths: package.json\n').allowPaths, ['package.json', 'package-lock.json']);
  assert.deepEqual(parseIssueBody('allow-paths:  apps/web/*  \n').allowPaths, ['apps/web/*']);
});

test('an issue without an Allow-paths line allows nothing, and the line inside a code block is only an example', () => {
  assert.deepEqual(parseIssueBody(GOOD).allowPaths, []);
  assert.deepEqual(parseIssueBody('```\nAllow-paths: pubspec.lock\n```\n').allowPaths, []);
  assert.deepEqual(parseIssueBody('').allowPaths, []);
});

test('an Allow-paths line does not count as a scenario, an edge case or a dependency', () => {
  const r = parseIssueBody(`${GOOD}\nAllow-paths: pubspec.yaml\n`);
  assert.deepEqual([r.scenarios, r.edgeCases, r.dependsOn, r.missing], [1, 2, [], []]);
});

test('Platform lines: one name, several names, a name in a code block ignored, none gives an empty list', () => {
  assert.deepEqual(parseIssueBody(`${GOOD}\nPlatform: web\n`).platform, ['web']);
  assert.deepEqual(parseIssueBody(`${GOOD}\n- Platform: \`api\`\n`).platform, ['api']);
  assert.deepEqual(parseIssueBody(`${GOOD}\nPlatform: web, api\n`).platform, ['web', 'api']);
  assert.deepEqual(parseIssueBody(`${GOOD}\n\`\`\`\nPlatform: web\n\`\`\`\n`).platform, []);
  assert.deepEqual(parseIssueBody(GOOD).platform, []);
});

test('Scenario: External reference - acme/api#12 is an issue of another repository, no longer local issue 12', () => {
  const p = parseIssueBody(`${GOOD}\nDepends-on: acme/api#12\n`);
  assert.deepEqual(p.dependsOn, [], 'the old defect: it was read as local #12');
  assert.deepEqual(p.dependsOnExternal, [{ repo: 'acme/api', number: 12 }]);
  assert.deepEqual(p.dependsOnInvalid, []);
});

test('Scenario: Local reference and Mixed line', () => {
  assert.deepEqual(parseIssueBody(`${GOOD}\nDepends-on: #12\n`).dependsOn, [12]);
  const mixed = parseIssueBody(`${GOOD}\nDepends-on: #3, acme/api#12 and other.org/web-app#4\n`);
  assert.deepEqual(mixed.dependsOn, [3]);
  assert.deepEqual(mixed.dependsOnExternal, [{ repo: 'acme/api', number: 12 }, { repo: 'other.org/web-app', number: 4 }]);
});

test('repeated references are collapsed, in either form', () => {
  const p = parseIssueBody(`${GOOD}\nDepends-on: #3, #3, acme/api#12\nDepends-on: acme/api#12, #3\n`);
  assert.deepEqual(p.dependsOn, [3]);
  assert.deepEqual(p.dependsOnExternal, [{ repo: 'acme/api', number: 12 }]);
});

test('a token that looks like a repository but has no #number is invalid; plain words are not', () => {
  assert.deepEqual(parseIssueBody(`${GOOD}\nDepends-on: acme/api 12\n`).dependsOnInvalid, ['acme/api']);
  assert.deepEqual(parseIssueBody(`${GOOD}\nDepends-on: https://github.com/acme/api/issues/12\n`).dependsOnInvalid.length, 1);
  assert.deepEqual(parseIssueBody(`${GOOD}\nDepends-on: #12 (the endpoint, already specified)\n`).dependsOnInvalid, []);
});

test('references inside a code fence are ignored, and Spanish keywords keep working', () => {
  const p = parseIssueBody(`${GOOD}\n\`\`\`\nDepends-on: acme/api#12\n\`\`\`\nDepende de: acme/api#5, #2\n`);
  assert.deepEqual(p.dependsOnExternal, [{ repo: 'acme/api', number: 5 }]);
  assert.deepEqual(p.dependsOn, [2]);
});

test('Code pointers: only linked files are references; local pointers and free text are left alone', () => {
  const body = '## Code pointers\n\n- `acme/api:src/billing/charge.ts`: how an order is charged\n- `src/app.ts`: the entry point\n- the cart lives in memory\n- `acme/api:../x.ts`: out\n';
  const { codePointers } = parseIssueBody(body);
  assert.deepEqual(codePointers.references.map((r) => [r.repo, r.path]), [['acme/api', 'src/billing/charge.ts']]);
  assert.deepEqual(codePointers.problems, ['"acme/api:../x.ts" leaves the repository: use a path inside it']);
  assert.deepEqual(parseIssueBody('## Summary\n\nx\n').codePointers, { references: [], problems: [] });
});

test('External inputs: the kinds, the names and the purpose are read, and code blocks are ignored', () => {
  const body = `${GOOD}

## External inputs

- file: \`design/logo.svg\`: the logo
- secret: \`SITE_KEY\`: the site key
- manual: the terms of use: the client sends them

\`\`\`
- credential: ignored: inside a code block
\`\`\`
`;
  const { present, inputs, problems } = parseIssueBody(body).externalInputs;
  assert.equal(present, true);
  assert.deepEqual(problems, []);
  assert.deepEqual(inputs.map((i) => [i.kind, i.name, i.purpose]), [
    ['file', 'design/logo.svg', 'the logo'],
    ['secret', 'SITE_KEY', 'the site key'],
    ['manual', 'the terms of use', 'the client sends them'],
  ]);
});

test('External inputs: a link gives its repository and its path', () => {
  const { inputs } = parseIssueBody(`${GOOD}\n## External inputs\n\n- link: \`acme/api:lib/schema.graphqls\`: the schema\n`).externalInputs;
  assert.deepEqual([inputs[0].repo, inputs[0].path], ['acme/api', 'lib/schema.graphqls']);
});

import { namedFiles, sharedFiles } from '../scripts/lib/issue-parse.mjs';

const NAMING = [
  '## Code pointers',
  '',
  '- `templates/workflows/relevo-queue.yml` (the queue decision) and `Depends-on:` handling in `scripts/lib/issue-parse.mjs`.',
  '- `acme/api:src/server.ts`: a file of another repository',
  '- https://example.com/x.png',
  '',
  '## Design reference',
  '',
  '- `src/ui/Button.vue`: spacing and colour',
  '',
  '## External inputs',
  '',
  '- file: `assets/logo.svg`: the logo',
  '- secret: `API_KEY`: the key',
  '',
  'Allow-paths: package.json, `src/gen/**`',
].join('\n');

test('Scenario: Files named by an issue - each of the four places counts, other repositories and links do not', () => {
  assert.deepEqual(namedFiles(NAMING), [
    'templates/workflows/relevo-queue.yml',
    'scripts/lib/issue-parse.mjs',
    'src/ui/Button.vue',
    'assets/logo.svg',
    'package.json',
    'src/gen/**',
  ]);
});

test('Scenario: An issue that names no file - the list is empty', () => {
  assert.deepEqual(namedFiles('## Summary\n\nDo a thing in `prose`.\n'), []);
  assert.deepEqual(namedFiles(''), []);
});

test('Scenario: Shared files - equal paths and a glob against a path collide, two different globs do not', () => {
  assert.deepEqual(sharedFiles(['a/router.ts', 'b.ts'], ['router.ts', 'a/router.ts']), ['a/router.ts']);
  assert.deepEqual(sharedFiles(['src/**'], ['src/app/router.ts']), ['src/app/router.ts']);
  assert.deepEqual(sharedFiles(['src/app/router.ts'], ['src/**']), ['src/app/router.ts']);
  assert.deepEqual(sharedFiles(['src/**'], ['src/app/**']), []);
  assert.deepEqual(sharedFiles(['src/**'], ['src/**']), ['src/**']);
});

test('Scenario: Append-only and generated files - they are not compared, the others are', () => {
  const exclude = ['src/nav/items.ts', 'src/gql/**'];
  assert.deepEqual(sharedFiles(['src/nav/items.ts', 'router.ts'], ['src/nav/items.ts', 'router.ts'], { exclude }), ['router.ts']);
  assert.deepEqual(sharedFiles(['src/gql/types.ts'], ['src/gql/types.ts'], { exclude }), []);
  assert.deepEqual(sharedFiles(['src/gql/types.ts'], ['src/gql/types.ts']), ['src/gql/types.ts']);
});

test('Scenario: A valid pattern - the Pattern: line names an issue of this repository', () => {
  const r = parseIssueBody('## Summary\n\nPattern: #12\n');
  assert.equal(r.pattern, 12);
  assert.deepEqual(r.patternProblems, []);
  assert.equal(parseIssueBody('- Pattern: `#7`').pattern, 7);
  assert.equal(parseIssueBody('no line here').pattern, null);
});

test('Scenario: A pattern that cannot be used - another repository, several numbers, two lines, a code block', () => {
  ['Pattern: acme/api#12', 'Pattern: #12, #13', 'Pattern: like the orders screen'].forEach((line) => {
    const r = parseIssueBody(line);
    assert.equal(r.pattern, null, line);
    assert.equal(r.patternProblems.length, 1, line);
  });
  const two = parseIssueBody('Pattern: #1\nPattern: #2');
  assert.equal(two.pattern, null);
  assert.match(two.patternProblems[0], /more than one/);
  const fenced = parseIssueBody('```\nPattern: #9\n```\n');
  assert.equal(fenced.pattern, null);
  assert.deepEqual(fenced.patternProblems, []);
});

test('Scenario: A new change - the change id passes the naming rule of OpenSpec and starts with a letter', () => {
  // OpenSpec takes lowercase letters, digits and single hyphens; up to 1.6.0 it also refuses a leading digit.
  const rule = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
  for (const title of ['2FA for admins', '¡¿ … ?!', 'a very long title that keeps going well past the forty character limit']) {
    assert.match(changeId(7, title), rule, title);
  }
  assert.equal(changeId(7, '2FA for admins'), 'i7-2fa-for-admins');
  assert.equal(changeId(7, '???'), 'i7-task');
  assert.equal(branchName(7, '???'), 'feature/7-task');
});
