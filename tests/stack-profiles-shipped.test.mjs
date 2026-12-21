import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { loadConfig } from '../scripts/lib/config.mjs';
import { parseProfile, profileLookups } from '../scripts/lib/stack-profile.mjs';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
const profile = (stack) => {
  const { profile: p, errors } = parseProfile(readFileSync(`${ROOT}/stacks/${stack}.md`, 'utf8'));
  assert.deepEqual(errors, [], `${stack}: ${errors.join('; ')}`);
  return p;
};
const WRITES = /--fix\b|--write\b|\s-w\b|--force\b|\bformat\b(?!ter)|--update-snapshots\b|\s-u\b/;

test('Scenario: Vue profile - analyze type-checks and lints without a fix option, test runs once, format writes with Prettier, target web', () => {
  const p = profile('vue');
  assert.equal(p.commands.analyze, 'npx --no-install vue-tsc --build && npx --no-install eslint . --cache');
  assert.equal(p.commands.test, 'npx --no-install vitest run');
  assert.equal(p.commands.format, 'npx --no-install prettier --write src/');
  assert.deepEqual(p.targets, { web: '' });
  assert.deepEqual(p.tools, ['node', 'npm']);
});

test('Scenario: Defaults of Laravel - the review block has the log under storage/logs, php artisan test and no serve; the section Review is not in the body of dev and qa', () => {
  const p = profile('laravel');
  assert.deepEqual(p.review, { log: 'storage/logs/*.log', test: 'php artisan test' });
  assert.equal(p.review.serve, undefined);
  assert.match(p.reviewBody, /never read a restricted file/);
  assert.doesNotMatch(p.body, /feature test of its scenario/);
  assert.deepEqual(p.targets, {}, 'Targets: None is unchanged');
});

test('Scenario: Defaults of Supabase - the review block has the container log and supabase test db and no serve; the commands and tools are unchanged', () => {
  const p = profile('supabase');
  assert.deepEqual(p.review, { log: 'docker:supabase_db_{project_id}', test: 'supabase test db' });
  assert.equal(p.review.serve, undefined);
  assert.match(p.reviewBody, /pgTAP file of its scenario/);
  assert.match(p.reviewBody, /Never add `--linked` or `--db-url`/);
  assert.doesNotMatch(p.body, /pgTAP file of its scenario/);
  assert.deepEqual([p.commands.analyze, p.commands.test, p.tools], ['supabase db lint', 'supabase test db', ['supabase', 'docker']]);
});

test('Scenario: Laravel profile - analyze is Pint in test mode, test is php artisan test, format is Pint, no targets', () => {
  const p = profile('laravel');
  assert.equal(p.commands.analyze, 'vendor/bin/pint --test');
  assert.equal(p.commands.test, 'php artisan test');
  assert.equal(p.commands.format, 'vendor/bin/pint');
  assert.deepEqual(p.targets, {});
  assert.deepEqual(p.tools, ['php', 'composer']);
});

test('the commands QA runs write nothing: no fix, write or update option in analyze or test', () => {
  ['vue', 'laravel', 'flutter'].forEach((stack) => {
    const p = profile(stack);
    ['analyze', 'test'].forEach((name) => {
      const withoutPlaceholders = p.commands[name].replace(/\bflutter analyze\b/, '');
      assert.doesNotMatch(withoutPlaceholders, WRITES, `${stack} ${name}: ${p.commands[name]}`);
    });
    assert.ok(p.commands.analyze && p.commands.test && p.commands.format, `${stack} must define analyze, test and format`);
  });
});

test('a profile of the plugin requires no skill, and only Flutter lists skills by default', () => {
  ['vue', 'laravel', 'flutter'].forEach((stack) => {
    assert.deepEqual(profile(stack).requires_skills, [], stack);
  });
  ['vue', 'laravel'].forEach((stack) => {
    Object.values(profile(stack).skills).forEach((list) => assert.deepEqual(list, [], stack));
  });
});

// Sizes in bytes of the SKILL.md files of flutter/agent-plugins, read on 2026-10-29 (the full set is 211 KB).
const DEFAULT_SKILL_BYTES = { 'flutter-add-widget-test': 6381, 'dart-add-unit-test': 4709 };

test('Scenario: The set - Flutter lists the same short set for dev and qa, and none for issue and review', () => {
  const { skills } = profile('flutter');
  const set = ['flutter-add-widget-test', 'dart-add-unit-test'];
  assert.deepEqual(skills.dev, set);
  assert.deepEqual(skills.qa, set);
  assert.deepEqual(skills.issue, []);
  assert.deepEqual(skills.review, []);
});

test('Scenario: Budget - the default set of each role is under 20 KB', () => {
  const { skills } = profile('flutter');
  ['dev', 'qa'].forEach((role) => {
    const bytes = skills[role].reduce((sum, name) => sum + DEFAULT_SKILL_BYTES[name], 0);
    assert.ok(bytes < 20 * 1024, `${role}: ${bytes} bytes`);
  });
});

test('Scenario: No imposed architecture - the set holds no skill that prescribes an architecture or a package', () => {
  const { skills } = profile('flutter');
  const imposing = ['flutter-apply-architecture-best-practices', 'flutter-use-http-package', 'flutter-setup-declarative-routing', 'flutter-implement-json-serialization', 'dart-generate-test-mocks', 'dart-run-static-analysis', 'flutter-fix-layout-issues'];
  imposing.forEach((name) => ['dev', 'qa'].forEach((role) => assert.ok(!skills[role].includes(name), `${role} lists ${name}`)));
});

// Sizes in bytes of the SKILL.md files, read on 2026-10-29: Laravel Boost 2.10 on a fresh Laravel 13 project, and vuejs-ai/skills.
const WHEN_INSTALLED_BYTES = { 'laravel-best-practices': 4644, 'testing-best-practices': 4225, 'vue-best-practices': 10475, 'vue-testing-best-practices': 2129 };
// The length of the body of the Vue profile before the checklist of the official documentation was added.
const VUE_BODY_BEFORE = 4057;

test('Scenario: The set - Laravel uses two Boost skills for dev and qa when installed, and requires or lists none', () => {
  const p = profile('laravel');
  const set = ['laravel-best-practices', 'testing-best-practices'];
  assert.deepEqual(p.skillsWhenInstalled.dev, set);
  assert.deepEqual(p.skillsWhenInstalled.qa, set);
  assert.deepEqual(p.skillsWhenInstalled.issue, []);
  assert.deepEqual(p.requires_skills, []);
  Object.values(p.skills).forEach((list) => assert.deepEqual(list, []));
  assert.ok(!JSON.stringify(p.skillsWhenInstalled).includes('livewire'), 'a skill that applies only when a package is used is not listed');
});

test('Scenario: The set - Vue uses two community skills for dev and qa when installed, and requires or lists none', () => {
  const p = profile('vue');
  const set = ['vue-best-practices', 'vue-testing-best-practices'];
  assert.deepEqual(p.skillsWhenInstalled.dev, set);
  assert.deepEqual(p.skillsWhenInstalled.qa, set);
  assert.deepEqual(p.requires_skills, []);
  Object.values(p.skills).forEach((list) => assert.deepEqual(list, []));
  assert.doesNotMatch(p.body, /official skills? of Vue/i, 'the profile does not call them official');
});

test('Scenario: Budget - the skills used when installed of each role are under 20 KB', () => {
  ['laravel', 'vue'].forEach((stack) => {
    const { skillsWhenInstalled } = profile(stack);
    ['dev', 'qa'].forEach((role) => {
      const bytes = skillsWhenInstalled[role].reduce((sum, name) => sum + WHEN_INSTALLED_BYTES[name], 0);
      assert.ok(bytes < 20 * 1024, `${stack} ${role}: ${bytes} bytes`);
    });
  });
});

test('Scenario: Security, performance and tests in the diff - the body of Vue names the points of the official documentation', () => {
  const body = profile('vue').body;
  const has = (re, what) => assert.match(body, re, what);
  has(/template.{0,60}user text/i, 'a template built from user text');
  has(/innerHTML/, 'innerHTML in a render function');
  has(/javascript:/, 'a javascript: URL');
  has(/:style/, ':style from a CSS string a user wrote');
  has(/:active-id/, 'a shared prop that changes for every item');
  has(/virtualiz/i, 'a long list that is not virtualized');
  has(/shallowRef/, 'shallowRef for large data');
  has(/snapshot/i, 'a snapshot as the only assertion');
  has(/host component/i, 'a composable tested through a host component');
  has(/not how|calling its methods/i, 'test what a component does, not how');
});

test('Scenario: Size - the checklist grew the body of Vue by less than 2 KB, and the rule not to repeat analyze stays', () => {
  const p = profile('vue');
  // The section Security for the developer is a later addition with its own sources; the guard is about the checklist.
  const body = p.body.replace(/## Security for the developer[\s\S]*?(?=\n## |$)/, '');
  assert.ok(body.length - VUE_BODY_BEFORE < 2048, `grew by ${body.length - VUE_BODY_BEFORE}`);
  assert.match(p.body, /Do not spend time re-checking what `analyze` already enforces/);
});

test('every profile has the three parts of the body and a section of questions that is not in the body', () => {
  ['vue', 'laravel', 'flutter'].forEach((stack) => {
    const p = profile(stack);
    assert.match(p.body, /^## Verification/m, stack);
    assert.match(p.body, /^## Hygiene for the developer/m, stack);
    assert.match(p.body, /^## What the auditor looks for in the diff/m, stack);
    assert.ok(p.questions.split('\n').filter((l) => l.startsWith('- ')).length >= 5, `${stack} has questions for the issue writer`);
    assert.doesNotMatch(p.body, /Questions for the issue writer/, stack);
  });
});

test('the bodies name the things the plan asked the auditor to look for', () => {
  const vue = profile('vue').body;
  ['destructur', 'v-for', ':key', 'v-html', 'loading', 'double submit', 'listener'].forEach((word) => assert.ok(vue.toLowerCase().includes(word.toLowerCase()), `vue: ${word}`));
  const laravel = profile('laravel').body;
  ['N+1', 'mass assignment', 'authoris', 'validat', 'migration', 'idempot'].forEach((word) => assert.ok(laravel.toLowerCase().includes(word.toLowerCase()), `laravel: ${word}`));
});

test('the Laravel questions cover the ones the plan listed', () => {
  const q = profile('laravel').questions;
  ['error', 'authorised', 'reversible', 'twice'].forEach((word) => assert.match(q, new RegExp(word, 'i'), word));
});

test('Scenario: Every shipped profile asks it / Laravel - the question of volume is in the questions, not in the body', () => {
  const p = profile('laravel');
  assert.match(p.questions, /How many rows can the collection[^\n]*hold, and does that number grow\?/);
  assert.doesNotMatch(p.body, /How many rows can the collection/);
});

test('Scenario: Every shipped profile asks it / The agents do not receive it - Vue and Flutter ask how many items a list can show, and their bodies do not carry the question', () => {
  ['vue', 'flutter'].forEach((stack) => {
    const p = profile(stack);
    assert.match(p.questions, /How many items can a list or grid on this screen show, and does that number grow\?/, stack);
    assert.doesNotMatch(p.body, /How many items can a list or grid/, stack);
  });
});

test('Scenario: Every shipped profile asks it - each of the four profiles has one question about volume and growth', () => {
  ['flutter', 'vue', 'laravel', 'supabase'].forEach((stack) => {
    const asked = profile(stack).questions.split('\n').filter((l) => /grow/i.test(l) && /how many/i.test(l));
    assert.equal(asked.length, 1, `${stack} asks one question about volume and growth`);
  });
});

test('Scenario: Client call in a loop / Unbounded query / Rule for the developer - the Supabase body asks for one query per set of related rows and for a limit on growing tables, and its review section is unchanged', () => {
  const p = profile('supabase');
  const hygiene = p.body.slice(p.body.indexOf('## Hygiene for the developer'), p.body.indexOf('## What the auditor looks for in the diff'));
  const auditor = p.body.slice(p.body.indexOf('## What the auditor looks for in the diff'));
  assert.match(hygiene, /Read related rows in one query[^\n]*embedded relation[^\n]*never by calling the client inside a loop/);
  assert.match(hygiene, /Give a query on a table that can grow a limit or a range[^\n]*a table the issue declares small and fixed needs none/);
  assert.match(hygiene, /joins-and-nesting\. Read: \d{4}-\d{2}-\d{2}\./);
  assert.match(hygiene, /using-modifiers-range\. Read: \d{4}-\d{2}-\d{2}\./);
  assert.match(auditor, /\*\*Client Call in a Loop\*\*:[^\n]*inside a loop or a `map`[^\n]*earlier call/);
  assert.match(auditor, /\*\*Unbounded Reads\*\*:[^\n]*can grow with no limit and no range/);
  assert.match(auditor, /\*\*Missing Indexes\*\*/, 'the old items stay');
  assert.match(p.reviewBody, /pgTAP file of its scenario/);
  assert.match(p.reviewBody, /Never add `--linked` or `--db-url`/);
});

test('Scenario: Rule for the developer / Rule for the auditor - the Laravel body asks for pagination and looks for an endpoint that returns every row', () => {
  const p = profile('laravel');
  assert.match(p.body, /Paginate a collection that a caller reads and that can grow/);
  assert.match(p.body, /`paginate\(\)`/);
  assert.match(p.body, /never return a whole table or relation to a caller/);
  assert.match(p.body, /Source: https:\/\/laravel\.com\/docs\/12\.x\/pagination\. Read: \d{4}-\d{2}-\d{2}\./);
  const auditor = p.body.slice(p.body.indexOf('## What the auditor looks for in the diff'));
  assert.match(auditor, /\*\*Queries\*\*:[^\n]*every row of a table or relation[^\n]*no limit or page[^\n]*can grow/);
  // A bounded collection: the rule says a collection the issue declares small and fixed needs no page.
  assert.match(p.body, /A collection the issue declares small and fixed needs no page/);
  ['## Verification', '## Hygiene for the developer', '## What the auditor looks for in the diff'].forEach((h) => assert.ok(p.body.includes(h), h));
});

test('the bodies carry nothing from a private origin', () => {
  ['vue', 'laravel', 'flutter'].forEach((stack) => {
    assert.doesNotMatch(readFileSync(`${ROOT}/stacks/${stack}.md`, 'utf8'), /jira|atlassian|urban|funcionario/i, stack);
  });
});

test('relevo.yml accepts platforms of both stacks and checks their targets against the profiles', () => {
  const lookups = profileLookups({ pluginRoot: ROOT, read });
  const ok = loadConfig('limits:\n  run_max_cost: 5\nplatforms:\n  web:\n    stack: vue\n    path: apps/web\n    targets: [web]\n  api:\n    stack: laravel\n    path: apps/api\n', lookups);
  assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  const bad = loadConfig('limits:\n  run_max_cost: 5\nplatforms:\n  api:\n    stack: laravel\n    path: apps/api\n    targets: [web]\n', lookups);
  assert.equal(bad.ok, false);
  assert.match(bad.errors.map((e) => e.message).join(' '), /unknown target "web".*laravel/);
  const badCheck = loadConfig('limits:\n  run_max_cost: 5\nplatforms:\n  web:\n    stack: vue\n    checks:\n      lint: npm run lint\n', lookups);
  assert.equal(badCheck.ok, false, 'a check the profile does not name is refused');
  const goodCheck = loadConfig('limits:\n  run_max_cost: 5\nplatforms:\n  api:\n    stack: laravel\n    checks:\n      analyze: vendor/bin/pint --test && vendor/bin/phpstan analyse\n', lookups);
  assert.equal(goodCheck.ok, true, JSON.stringify(goodCheck.errors));
});

test('Scenario: Flutter profile - the rules of the official docs are in the body, mocks are generated, and no architecture is imposed', () => {
  const p = profile('flutter');
  assert.deepEqual(p.generated, ['*.g.dart', '*.freezed.dart', '*.mocks.dart']);
  ['ListView', 'Column', 'TextField', 'Row', 'showDialog', 'ScrollController', 'builder constructors', 'Opacity', 'Isolate.run', 'dart:html', 'package:web', 'analyze_files', 'read_package_uris', 'run_tests', 'dart_format', 'dart_fix', 'hot_reload', 'launch_app', 'MissingPluginException', 'build_runner'].forEach((word) => assert.ok(p.body.includes(word), `flutter: ${word}`));
  assert.match(p.body, /Command and Result objects, and any state-management package, are not required by this profile/);
  assert.match(p.body, /report only what breaks a rule the project wrote down/);
  assert.doesNotMatch(p.body, /\b(must|always) use (Command|Result|provider|freezed)/i);
  assert.doesNotMatch(p.body, /AI rules/i);
  assert.ok(Buffer.byteLength(p.body) <= 8 * 1024, `the Flutter body is ${Buffer.byteLength(p.body)} bytes`);
});

test('Scenario: A plugin stack that installs dependencies - the profiles of Vue, Laravel and Flutter list the path that their install step creates, and Supabase lists none', () => {
  assert.deepEqual(profile('vue').installed, ['node_modules']);
  assert.deepEqual(profile('laravel').installed, ['vendor']);
  assert.deepEqual(profile('flutter').installed, ['.dart_tool/package_config.json']);
  assert.deepEqual(profile('supabase').installed, []);
});

test('Scenario: Node profile - test is npm test, nothing writes, the body has the sections of the Vue profile, no interface', () => {
  const p = profile('node');
  assert.equal(p.commands.test, 'npm test');
  assert.equal(p.commands.analyze, undefined);
  assert.doesNotMatch(p.commands.test, WRITES);
  assert.equal(p.interface, 'none');
  assert.deepEqual(p.tools, ['node', 'npm']);
  assert.deepEqual(p.requires_skills, []);
  ['## Verification', '## Hygiene for the developer', '## What the auditor looks for in the diff'].forEach((h) => assert.ok(p.body.includes(h), h));
});

test('Scenario: Astro profile - astro check and the build, interface web, a Verification section and no hygiene notes', () => {
  const p = profile('astro');
  assert.equal(p.commands.analyze, 'npx --no-install astro check');
  assert.equal(p.commands.test, 'npm run build');
  ['analyze', 'test'].forEach((name) => assert.doesNotMatch(p.commands[name], WRITES, name));
  assert.equal(p.interface, 'web');
  assert.deepEqual(p.installed, ['node_modules']);
  assert.ok(p.body.includes('## Verification'));
  assert.doesNotMatch(p.body, /## Hygiene for the developer|## What the auditor looks for/);
  assert.ok(Buffer.byteLength(p.body) < 2 * 1024, 'the profile stays minimal');
});

test('Scenario: Node and Astro carry nothing from a private origin and require no skill', () => {
  ['node', 'astro'].forEach((stack) => {
    assert.doesNotMatch(readFileSync(`${ROOT}/stacks/${stack}.md`, 'utf8'), /jira|atlassian|urban|funcionario/i, stack);
    assert.deepEqual(profile(stack).requires_skills, [], stack);
  });
});

test('Scenario: relevo.yml of this repository - two platforms by path, both rules files, valid, and website/CLAUDE.md exists', () => {
  const lookups = profileLookups({ pluginRoot: ROOT, read });
  const config = loadConfig(readFileSync(`${ROOT}/relevo.yml`, 'utf8'), lookups);
  assert.equal(config.ok, true, JSON.stringify(config.errors));
  const platforms = config.config.platforms;
  assert.deepEqual(Object.keys(platforms).sort(), ['relevo', 'website']);
  assert.deepEqual([platforms.relevo.stack, platforms.relevo.path], ['node', '.']);
  assert.deepEqual([platforms.website.stack, platforms.website.path], ['astro', 'website']);
  assert.equal(config.config.branches.base, 'dev');
  const rules = [].concat(config.config.qa.rules_from);
  assert.deepEqual(rules, ['CLAUDE.md', 'website/CLAUDE.md']);
  rules.forEach((f) => assert.ok(existsSync(`${ROOT}/${f}`), f));
  assert.doesNotMatch(readFileSync(`${ROOT}/relevo.yml`, 'utf8'), /(token|secret)\s*:\s*\S/i);
});

test('Scenario: the profiles accept a check of their own and refuse one they do not name', () => {
  const lookups = profileLookups({ pluginRoot: ROOT, read });
  const base = 'limits:\n  run_max_cost: 5\nplatforms:\n  site:\n    stack: astro\n    path: website\n';
  assert.equal(loadConfig(`${base}    checks:\n      analyze: npx astro check\n`, lookups).ok, true);
  assert.equal(loadConfig(`${base}    checks:\n      lint: npm run lint\n`, lookups).ok, false);
  assert.equal(loadConfig('limits:\n  run_max_cost: 5\nplatforms:\n  tools:\n    stack: node\n    checks:\n      test: node --test tests/\n', lookups).ok, true);
  assert.equal(loadConfig('limits:\n  run_max_cost: 5\nplatforms:\n  tools:\n    stack: node\n    checks:\n      lint: npx eslint .\n', lookups).ok, false);
});
