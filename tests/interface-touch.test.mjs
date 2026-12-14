import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addedByFile, touchesInterface } from '../scripts/lib/interface-touch.mjs';
import { planLenses } from '../scripts/lib/lens-plan.mjs';

const diff = (path, ...added) => `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n${added.map((l) => `+${l}`).join('\n')}\n`;
const touch = (stack, text) => touchesInterface({ stack, files: addedByFile(text) });

test('addedByFile lists the lines a diff adds, by file, and leaves the removed ones out', () => {
  const text = `${diff('lib/a.dart', 'one', 'two')}diff --git a/b.txt b/b.txt\n--- a/b.txt\n+++ b/b.txt\n@@ -1 +1 @@\n-gone\n+kept\n`;
  assert.deepEqual(addedByFile(text), [{ path: 'lib/a.dart', added: ['one', 'two'] }, { path: 'b.txt', added: ['kept'] }]);
  assert.deepEqual(addedByFile(''), []);
});

test('Scenario: A guard in a widget file - a Dart change with no interface marker is not an interface change', () => {
  const r = touch('flutter', diff('lib/main.dart', '      if (!mounted || info.buildNumber.trim().isEmpty) return;'));
  assert.equal(r.touched, false);
});

test('Scenario: A visual change - a button colour, a font size or a new widget is', () => {
  assert.equal(touch('flutter', diff('lib/main.dart', '                style: TextButton.styleFrom(foregroundColor: Colors.red),')).touched, true);
  assert.equal(touch('flutter', diff('lib/main.dart', '                    style: TextStyle(fontSize: 14),')).touched, true);
  assert.equal(touch('flutter', diff('lib/screens/home.dart', 'class Home extends StatelessWidget {')).touched, true);
});

test('a change to the tests alone is not an interface change, whatever it mentions', () => {
  const r = touch('flutter', diff('test/widget_test.dart', "  expect(find.byType(TextButton), findsOneWidget);  // Colors.red"));
  assert.equal(r.touched, false);
  assert.equal(touch('vue', diff('src/Header.spec.js', '<div class="x"></div>')).touched, false);
});

test('a description that sounds visual does not matter: only the diff is read', () => {
  // The text of the change is not an input at all, so a build label bug cannot switch the lens on.
  assert.equal(touchesInterface({ stack: 'flutter', files: addedByFile(diff('lib/main.dart', '  final trimmed = value.trim();')) }).touched, false);
});

test('web stacks: markup, templates and style files count, plain script logic does not', () => {
  assert.equal(touch('vue', diff('src/App.vue', '<template>')).touched, true);
  assert.equal(touch('vue', diff('src/style.css', 'a { color: red; }')).touched, true);
  assert.equal(touch('vue', diff('src/store.js', 'state.count += 1;')).touched, false);
  assert.equal(touch('vue', diff('src/render.js', 'el.innerHTML = `<button class="b">x</button>`;')).touched, true);
  assert.equal(touch('laravel', diff('resources/views/home.blade.php', '<h1>Hi</h1>')).touched, true);
  assert.equal(touch('laravel', diff('app/Models/User.php', 'return $this->name;')).touched, false);
});

test('a stack the table does not know is treated as touched, so the lens is not skipped without a reason', () => {
  const r = touch('somestack', diff('x/y.rs', 'let a = 1;'));
  assert.equal(r.touched, true);
  assert.match(r.reason, /not known/);
});

test('planLenses: touched decides the interface lens by itself when it is a boolean, and keeps the old rule when it is null', () => {
  const on = (plan) => plan.find((p) => p.lens === 'interface').active;
  assert.equal(on(planLenses({ interfaceKind: 'mobile', extraRules: 3, touched: false })), false, 'words matched, but the diff is not visual');
  assert.equal(on(planLenses({ interfaceKind: 'mobile', extraRules: 0, touched: true })), true, 'visual diff, no extra rule matched: the core rules still apply');
  assert.equal(on(planLenses({ interfaceKind: 'mobile', extraRules: 3, touched: null })), true);
  assert.equal(on(planLenses({ interfaceKind: 'mobile', extraRules: 0, touched: null })), false);
  assert.equal(on(planLenses({ interfaceKind: 'none', touched: true })), false, 'a stack with no interface never runs it');
  assert.match(planLenses({ interfaceKind: 'mobile', touched: false }).find((p) => p.lens === 'interface').reason, /no interface code outside the tests/);
});

test('the command reads the diff against --diff-base: a guard is skipped and a button colour runs the interface lens', () => {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-ui-'));
  const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'dev');
  git('config', 'user.email', 'a@b');
  git('config', 'user.name', 't');
  writeFileSync(join(dir, 'relevo.yml'), 'limits:\n  run_max_cost: 5\nplatforms:\n  app:\n    path: .\n    stack: flutter\n    targets: [android]\n');
  mkdirSync(join(dir, 'lib'));
  writeFileSync(join(dir, 'lib/main.dart'), 'void main() {}\n');
  git('add', '.');
  git('commit', '-qm', 'base');
  const run = () => JSON.parse(spawnSync('node', [new URL('../scripts/lens-plan.mjs', import.meta.url).pathname, '--config', join(dir, 'relevo.yml'), '--no-spec', '--diff-base', 'dev'], { cwd: dir, encoding: 'utf8' }).stdout);
  const interfaceOf = (out) => out.lenses.find((l) => l.lens === 'interface');
  writeFileSync(join(dir, 'lib/main.dart'), 'void main() {}\nbool ok(String s) => s.trim().isNotEmpty;\n');
  assert.equal(interfaceOf(run()).active, false);
  writeFileSync(join(dir, 'lib/main.dart'), 'void main() {}\nvar s = TextButton.styleFrom(foregroundColor: Colors.red);\n');
  const out = run();
  // The interface knowledge is installed in the plugin, so the lens is active for a mobile stack.
  assert.equal(interfaceOf(out).active, true, JSON.stringify(interfaceOf(out)));
  assert.deepEqual(out.batches[0].sort(), ['bugs', 'code', 'interface', 'security']);
});
