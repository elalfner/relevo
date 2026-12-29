import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { loadConfig } from '../scripts/lib/config.mjs';
import { renderReport } from '../scripts/lib/doctor.mjs';
import { checkIssueDraft } from '../scripts/lib/issue-check.mjs';
import { LABELS } from '../scripts/lib/labels.mjs';
import { NEXT_STEP_REASONS, NEXT_STEP_STATES, nextStep } from '../scripts/lib/next-step.mjs';

// The documentation must not name what does not exist, and must name everything that does. Prose is not judged here:
// only commands, labels, settings, scripts and files, which a test can check.
const root = new URL('../', import.meta.url).pathname;
const read = (p) => readFileSync(`${root}${p}`, 'utf8');

// Pages with a Spanish twin. The pilot findings and the action parameters are English-only logs and are not checked here.
const PAGES = ['get-started', 'install', 'upgrading', 'how-it-works', 'commands', 'configuration', 'stacks', 'execution', 'built-with', 'guide', 'security', 'issue-format', 'native-comparison'];
const FILES = ['README.md', 'README.es.md', 'docs/README.md', 'docs/README.es.md', ...PAGES.flatMap((n) => [`docs/${n}.md`, `docs/${n}.es.md`])];
const exists = (f) => existsSync(`${root}${f}`);

const COMMANDS = readdirSync(`${root}skills`).filter((d) => exists(`skills/${d}/SKILL.md`));
const NINE = ['init', 'think', 'issue', 'go', 'review', 'fix', 'ship', 'check', 'status', 'doctor'];

test('every documentation page exists in English and Spanish', () => {
  FILES.forEach((f) => assert.ok(exists(f), `${f} is missing`));
});

test('the commands of the plugin are the ten the documentation counts', () => {
  assert.deepEqual([...COMMANDS].sort(), [...NINE].sort());
});

test('every /relevo:<name> that a page names is one of the ten commands', () => {
  FILES.filter(exists).forEach((f) => {
    [...read(f).matchAll(/\/relevo:([a-z]+)/g)].forEach((m) => assert.ok(NINE.includes(m[1]), `${f} names /relevo:${m[1]}, which is not a command`));
  });
});

test('every script a page names exists', () => {
  FILES.filter(exists).forEach((f) => {
    [...read(f).matchAll(/`(?:scripts\/)?([a-z][a-z0-9-]*\.mjs)`/g)].forEach((m) => {
      assert.ok(exists(`scripts/${m[1]}`) || exists(`scripts/lib/${m[1]}`), `${f} names ${m[1]}, which does not exist`);
    });
  });
});

test('every relevo:<label> that a page names is a label of the plugin', () => {
  const names = new Set(LABELS.map((l) => l.name));
  FILES.filter(exists).forEach((f) => {
    [...read(f).matchAll(/`(relevo:[a-z-]+)`/g)].filter((m) => !NINE.includes(m[1].slice(7))).forEach((m) => {
      assert.ok(names.has(m[1]), `${f} names the label ${m[1]}, which does not exist`);
    });
  });
});

test('every documentation file a page links or names inside the repository exists', () => {
  FILES.filter(exists).forEach((f) => {
    [...read(f).matchAll(/`((?:docs|templates|stacks|scripts|skills|agents)\/[A-Za-z0-9_./-]+\.(?:md|yml|mjs))`/g)].forEach((m) => {
      assert.ok(exists(m[1]), `${f} names ${m[1]}, which does not exist`);
    });
  });
});

// ---------- configuration

const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? flat(v, `${p}${k}.`) : [`${p}${k}`]));
const SETTINGS = flat(loadConfig('limits:\n  run_max_cost: 5\n').config)
  .map((s) => (s.startsWith('platforms.') ? 'platforms' : s))
  .filter((s, i, all) => all.indexOf(s) === i);

test('Scenario: A new setting - the configuration page mentions every setting relevo.yml accepts, in both languages', () => {
  ['docs/configuration.md', 'docs/configuration.es.md'].filter(exists).forEach((f) => {
    const page = read(f);
    SETTINGS.forEach((s) => assert.ok(page.includes(`\`${s}\``), `${f} does not mention the setting ${s}`));
  });
});

test('the configuration page covers the checks of a platform, the layers of a profile, and the limits by credential', () => {
  ['docs/configuration.md', 'docs/configuration.es.md'].filter(exists).forEach((f) => {
    const page = read(f);
    assert.ok(page.includes('platforms.<name>.checks'), `${f}: checks`);
    assert.ok(page.includes('.relevo/stacks/'), `${f}: the profile of the repository`);
    assert.ok(/subscription|suscripci/i.test(page) && /API/i.test(page), `${f}: the limits by credential`);
  });
});

// ---------- commands

test('Scenario: Argument of a command - the commands page shows the argument hint of each skill and an example', () => {
  ['docs/commands.md', 'docs/commands.es.md'].filter(exists).forEach((f) => {
    const page = read(f);
    COMMANDS.forEach((name) => {
      const hint = read(`skills/${name}/SKILL.md`).match(/^argument-hint: "(.*)"$/m)?.[1];
      if (hint) assert.ok(page.includes(`/relevo:${name} ${hint}`) || page.includes(hint.replace(/^\[/, '').replace(/\]$/, '')) || page.includes(hint), `${f} does not show the argument of ${name}: ${hint}`);
      assert.match(page, new RegExp(`\`/relevo:${name}[ \`]`), `${f} does not mention /relevo:${name}`);
    });
    assert.ok((page.match(/^```text$/gm) ?? []).length >= NINE.length, `${f} gives an example per command`);
  });
});

// ---------- the guide

const TABLE = /^\| `([a-z-]+)` \| (.+?) \| (.+?) \|$/gm;
const lifeRows = (page) => {
  const section = page.split(/^## /m).find((s) => /^(The life of an issue|La vida de un issue)/.test(s)) ?? '';
  return [...section.matchAll(TABLE)].map((m) => ({ state: m[1], command: m[2], who: m[3] }));
};

test('Scenario: the life of an issue in the guide says what the hand-off messages say', () => {
  ['docs/guide.md', 'docs/guide.es.md'].filter(exists).forEach((f) => {
    const rows = lifeRows(read(f));
    const covered = rows.map((r) => r.state);
    NEXT_STEP_STATES.forEach((state) => assert.ok(covered.includes(state), `${f}: the life of an issue has no row for ${state}`));
    rows.forEach((row) => {
      const variants = NEXT_STEP_REASONS[row.state] ?? [null];
      const commands = variants.map((reason) => nextStep({ state: row.state, reason, issue: 7 }).command).filter(Boolean);
      commands.forEach((c) => assert.ok(row.command.includes(c.replace('7', '<n>')), `${f}: the row ${row.state} does not give ${c.replace('7', '<n>')}`));
    });
  });
});

// ---------- what comes next, on the cover

// The states where a person acts have a line on the cover; the rest have none. A new state has to join one list.
const HAND_OFFS = ['draft', 'ready', 'built', 'in-review', 'pr-open', 'needs-spec', 'build-failed', 'changes-requested', 'needs-reviewer'];
const NO_LINE = ['queued', 'building', 'blocked', 'ship', 'urgent', 'go', 'local', 'closed'];
const NEXT_ON_COVER = {
  'README.md': { language: 'en', title: 'What comes next at each step', waits: /other states are waits/, none: /no command/, guide: 'docs/guide.md#the-life-of-an-issue' },
  'README.es.md': { language: 'es', title: 'Qué sigue en cada paso', waits: /demás estados son esperas/, none: /sin comando/, guide: 'docs/guide.es.md#la-vida-de-un-issue' },
};

test('Scenario: the cover says what comes next at each hand-off, with the command and the role of the table', () => {
  assert.deepEqual([...HAND_OFFS, ...NO_LINE].sort(), [...NEXT_STEP_STATES].sort(), 'every state of the table has a line on the cover or is listed as having none');
  for (const [f, { language, title, waits, none, guide }] of Object.entries(NEXT_ON_COVER)) {
    // Right below the cards: nothing but space between their table and the section, which is closed.
    const below = read(f).split(/relevo-state-review-white\.svg[\s\S]*?<\/table>/)[1]?.split(/^## /m)[0] ?? '';
    const block = below.match(/^\s*<details>\n<summary><b>(.+?)<\/b><\/summary>\n([\s\S]*?)<\/details>\s*$/);
    assert.ok(block, `${f}: no collapsed section right below the hand-off cards`);
    const [, summary, body] = block;
    assert.equal(summary, title, f);
    assert.doesNotMatch(body, /^\|/m, `${f}: the section links the guide, it copies no table`);
    assert.ok(body.split('\n').some((l) => waits.test(l) && l.includes(`](${guide})`)), `${f}: no sentence about the waits that links ${guide}`);

    const lines = [...body.matchAll(/^- `([a-z-]+)`(.*)$/gm)].map((m) => ({ state: m[1], text: m[2] }));
    assert.deepEqual(lines.map((l) => l.state), HAND_OFFS, `${f}: one line per hand-off`);
    for (const { state, text } of lines) {
      const step = nextStep({ state, issue: 7, language });
      const command = step.command?.replace('7', '<n>') ?? null;
      const given = [...text.matchAll(/`(\/relevo:[^`]+)`/g)].map((m) => m[1]);
      assert.deepEqual(given, command ? [command] : [], `${f}: the line of ${state} does not give the command of the table`);
      if (!command) assert.match(text, none, `${f}: the line of ${state} does not say that there is no command`);
      const who = command ? step.line.split(`${step.command} (`)[1].split(')')[0] : step.line.match(/\(([^()]+)\)\.$/)[1];
      assert.ok(text.endsWith(` · ${who}`), `${f}: the line of ${state} does not say that ${who} runs it`);
    }
  }
});

test('the guide answers the situations the plan listed, with the command of each', () => {
  const need = {
    'docs/guide.md': [/review found/i, /asks for changes|requested changes/i, /QA fail|build-failed/i, /quota|usage limit/i, /do not know|don't know/i, /fix or a new issue/i, /cloud, local or both/i, /public/i],
    'docs/guide.es.md': [/revisi[oó]n encontr/i, /pidi[oó] cambios|pide cambios/i, /fall[oó] QA|build-failed/i, /cuota|l[ií]mite de uso/i, /no s[eé]/i, /fix o un issue nuevo/i, /nube, local o ambos/i, /p[uú]blic/i],
  };
  Object.entries(need).filter(([f]) => exists(f)).forEach(([f, patterns]) => {
    const page = read(f);
    patterns.forEach((re) => assert.match(page, re, `${f} does not cover ${re}`));
    ['fix', 'review', 'go', 'ship'].forEach((c) => assert.ok(page.includes(`/relevo:${c}`), `${f} never names /relevo:${c}`));
  });
});

// ---------- security

test('the security page names the measures by files, settings and labels that exist, and the risks that remain', () => {
  ['docs/security.md', 'docs/security.es.md'].filter(exists).forEach((f) => {
    const page = read(f);
    ['trust', 'run_max_cost', 'RELEVO_LINKS_TOKEN', 'Allow-paths', 'allow_scripts', 'review.mode'].forEach((w) => assert.ok(page.includes(w), `${f} does not mention ${w}`));
    assert.match(page, /prompt injection|inyecci[oó]n de prompts/i, `${f}: the risk that has no complete defence`);
  });
});

test('Scenario: Reading the page for restricted files - the three levels, the rows per agent, the limits and the ignore files that are not a control', () => {
  const heading = { 'docs/security.md': '## Restricted files', 'docs/security.es.md': '## Archivos restringidos' };
  Object.entries(heading).filter(([f]) => exists(f)).forEach(([f, h]) => {
    const page = read(f);
    assert.ok(page.includes(h), `${f}: the section`);
    const section = page.slice(page.indexOf(h), page.indexOf('\n## ', page.indexOf(h) + 1));
    ['restricted_paths', '.env.example', '.claudeignore', '.claudecode.json', '.gitignore', 'grep -r', 'node -e', 'read_file', 'permissions.deny', 'sandbox.filesystem.denyRead', 'no such file', 'Claude Code', 'Antigravity']
      .forEach((w) => assert.ok(section.includes(w), `${f} does not mention ${w}`));
    // One row of the table per kind of read, with each agent in its own column.
    const rows = section.split('\n').filter((l) => l.startsWith('|'));
    ['cat .env', 'grep -r', 'node -e'].forEach((w) => assert.ok(rows.some((r) => r.includes(w) && r.split('|').length >= 5), `${f}: a row for ${w} with a column per agent`));
    const process = rows.find((r) => r.includes('node -e'));
    assert.match(process, /\*\*(not covered in the cloud|no cubierto en la nube)\*\*/, `${f}: a process that opens files itself is not covered in the cloud`);
    assert.ok(!/failIfUnavailable/.test(section), `${f}: the sandbox is not asked for in the cloud`);
    assert.ok(rows.some((r) => /\*\*(enforced|se cumple)\*\*/.test(r)), `${f}: enforced`);
    assert.ok(rows.some((r) => /\*\*(partial|parcial)\*\*/.test(r)), `${f}: partial`);
    assert.ok(rows.some((r) => /\*\*(not covered|no cubierto)\*\*/.test(r)), `${f}: not covered`);
  });
});

test('the security page lists the restricted files in its first table, and the configuration page links the section', () => {
  ['docs/security.md', 'docs/security.es.md'].filter(exists).forEach((f) => assert.match(read(f), /restricted file in the diff/, `${f}: the failure reason`));
  ['docs/configuration.md', 'docs/configuration.es.md'].filter(exists).forEach((f) => assert.match(read(f), /`restricted_paths`/, f));
});

// ---------- get started

const STEPS = {
  'docs/get-started.md': { before: /^## Before you start$/m, steps: /^## (\d+)\. .+$/gm, next: /^## What next$/m, trouble: /^## If something goes wrong$/m, see: '**You should see**', not: '**If not**' },
  'docs/get-started.es.md': { before: /^## Antes de empezar$/m, steps: /^## (\d+)\. .+$/gm, next: /^## Qué sigue$/m, trouble: /^## Si algo sale mal$/m, see: '**Deberías ver**', not: '**Si no**' },
};
const stepBodies = (page, re) => {
  const heads = [...page.matchAll(re)];
  return heads.map((h, i) => ({ n: Number(h[1]), title: h[0], text: page.slice(h.index, heads[i + 1]?.index ?? page.indexOf('\n## ', h.index + 1)) }));
};

test('Scenario: A step - the page has the sections in order, and eight numbered steps', () => {
  Object.entries(STEPS).filter(([f]) => exists(f)).forEach(([f, m]) => {
    const page = read(f);
    const at = (re) => page.search(re);
    assert.ok(at(m.before) > 0, `${f}: before you start`);
    const steps = stepBodies(page, m.steps);
    assert.deepEqual(steps.map((x) => x.n), [1, 2, 3, 4, 5, 6, 7, 8], `${f}: eight steps in order`);
    assert.ok(at(m.before) < page.indexOf(steps[0].title), `${f}: before you start comes first`);
    assert.ok(page.indexOf(steps[7].title) < at(m.next) && at(m.next) < at(m.trouble), `${f}: what next, then the problems`);
  });
});

test('every step has the command to copy, what you should see and what to do if not, and links the page that explains it', () => {
  Object.entries(STEPS).filter(([f]) => exists(f)).forEach(([f, m]) => {
    stepBodies(read(f), m.steps).forEach((step) => {
      assert.match(step.text, /```(?:bash|text)\n[\s\S]*?```/, `${f} step ${step.n}: a command to copy`);
      assert.ok(step.text.includes(`- ${m.see}`), `${f} step ${step.n}: ${m.see}`);
      assert.ok(step.text.includes(`- ${m.not}`), `${f} step ${step.n}: ${m.not}`);
    });
    const page = read(f);
    [8, 4, 3].forEach((n) => assert.match(stepBodies(page, m.steps)[n - 1].text, /\]\((?:[a-z-]+)(?:\.es)?\.md/, `${f} step ${n} links a page`));
  });
});

test('Scenario: the commands run in the order of the lifecycle', () => {
  ['docs/get-started.md', 'docs/get-started.es.md'].filter(exists).forEach((f) => {
    const page = read(f);
    const order = ['doctor', 'init', 'issue', 'review', 'ship'].map((c) => page.indexOf(`/relevo:${c}`));
    order.forEach((i, k) => assert.ok(i >= 0, `${f}: /relevo:${['doctor', 'init', 'issue', 'review', 'ship'][k]} is never named`));
    assert.deepEqual([...order].sort((a, b) => a - b), order, `${f}: the commands come in the order of the lifecycle`);
  });
});

test('Scenario: The credential - both secrets are named, the person creates them, and the value never goes in a file or the conversation', () => {
  ['docs/get-started.md', 'docs/get-started.es.md'].filter(exists).forEach((f) => {
    const page = read(f);
    ['ANTHROPIC_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN', 'gh secret set'].forEach((w) => assert.ok(page.includes(w), `${f}: ${w}`));
    assert.ok(/never|nunca/i.test(page.slice(page.indexOf('ANTHROPIC_API_KEY') - 600, page.indexOf('ANTHROPIC_API_KEY') + 1200)), `${f}: it says the value is never written down`);
  });
});

test('Scenario: The guide in both languages gives the command that stores the subscription token whole, the same one init prints', async () => {
  const { STORE_TOKEN_COMMAND } = await import('../scripts/lib/init.mjs');
  ['docs/get-started.md', 'docs/get-started.es.md'].filter(exists).forEach((f) => {
    assert.ok(read(f).includes(STORE_TOKEN_COMMAND), `${f}: the literal command`);
  });
  assert.ok(read('skills/init/SKILL.md').includes(STORE_TOKEN_COMMAND), 'the init skill gives it in the report');
});

test('the example issue of the page passes the check Relevo applies', () => {
  ['docs/get-started.md', 'docs/get-started.es.md'].filter(exists).forEach((f) => {
    const m = STEPS[f];
    const step5 = stepBodies(read(f), m.steps)[4].text;
    const title = step5.match(/^(?:Title|Título): (.+)$/m)?.[1];
    const body = step5.match(/```markdown\n([\s\S]*?)```/)?.[1];
    assert.ok(title && body, `${f}: step 5 gives a title and an issue in a markdown block`);
    const r = checkIssueDraft({ title, body });
    assert.deepEqual(r.problems, [], `${f}: the example issue fails its own check`);
    assert.ok(r.scenarios >= 1 && r.edgeCases >= 1, `${f}: scenarios and edge cases`);
  });
});

test('the output the page quotes is output the code produces', () => {
  const messages = read('scripts/lib/messages.mjs');
  const initSource = ['scripts/init.mjs', 'scripts/lib/init.mjs'].map((f) => read(f)).join('\n');
  const sample = [{ status: 'pass', message: 'a' }, { status: 'fail', message: 'b', fix: 'c' }, { status: 'warn', message: 'd', fix: 'e' }, { status: 'note', message: 'f' }];
  // The default report shows what needs action; the passes are listed only with --all, and the page says so.
  const doctor = `${renderReport(sample)}\n${renderReport(sample, { all: true })}`;
  [['docs/get-started.md', ['is built', 'Your next step']], ['docs/get-started.es.md', ['está construida', 'Tu siguiente paso']]].filter(([f]) => exists(f)).forEach(([f, quoted]) => {
    const page = read(f);
    [...quoted.map((q) => [q, messages]), ['[pass]', doctor], ['[FAIL]', doctor], ['[warn]', doctor], ['[note]', doctor], ['fix:', doctor], ['FAILURES', doctor], ['WARNINGS', doctor], ['NOTES', doctor], ['--all', doctor], ['[will do]', initSource], ['[by hand]', initSource]].forEach(([phrase, source]) => {
      assert.ok(page.includes(phrase), `${f} does not quote "${phrase}"`);
      const needle = source === initSource ? phrase.slice(1, -1) : phrase; // init writes the tag between brackets
      assert.ok(source.includes(needle), `the code never produces "${phrase}"`);
    });
  });
});

test('Scenario: A problem - the table names the causes and the fix, and What next links the other pages', () => {
  Object.entries(STEPS).filter(([f]) => exists(f)).forEach(([f, m]) => {
    const page = read(f);
    const trouble = page.slice(page.search(m.trouble));
    assert.ok((trouble.match(/^\|/gm) ?? []).length >= 7, `${f}: a table of at least five problems`);
    const next = page.slice(page.search(m.next), page.search(m.trouble));
    ['guide', 'security', 'stacks', 'execution'].forEach((p) => assert.ok(next.includes(`${p}`), `${f}: What next links ${p}`));
  });
});

test('the execution pages name the two toolchain actions that the go template runs, in both languages', () => {
  const template = read('templates/workflows/relevo-go.yml').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  ['subosito/flutter-action', 'shivammathur/setup-php'].forEach((action) => {
    assert.ok(template.includes(action), `the template runs ${action}`);
    ['docs/execution.md', 'docs/execution.es.md'].forEach((p) => assert.ok(read(p).includes(action), `${p} names ${action}`));
  });
});

const STARTS = [
  { file: 'docs/get-started.md', terms: ['rulesets (rules that GitHub applies to a branch', 'secret (a value that GitHub keeps hidden', 'milestone (a GitHub group of issues', 'QA is the second agent, which tries to reject the work', 'no `openspec/` folder, where the specifications live'] },
  { file: 'docs/get-started.es.md', terms: ['reglas de la rama (reglas que GitHub aplica a una rama', 'secreto (un valor que GitHub guarda oculto', 'hito (un grupo de issues de GitHub', 'QA es el segundo agente, que intenta rechazar el trabajo', 'carpeta `openspec/`, donde viven las especificaciones'] },
];

test('Get started gives one way to install the plugin, with the project scope written out', () => {
  STARTS.forEach(({ file }) => {
    const text = read(file);
    const blocks = [...text.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]).filter((b) => b.includes('claude plugin install'));
    assert.equal(blocks.length, 1, `${file} shows the install commands once`);
    assert.match(blocks[0], /claude plugin marketplace add elalfner\/relevo --scope project --sparse \.claude-plugin/);
    assert.match(blocks[0], /claude plugin install relevo@relevo --scope project/);
    assert.doesNotMatch(text, /npm install -g @elalfner\/relevo/, `${file} leaves the npm shortcut to the install page`);
  });
});

test('Get started says the build does not install the dependencies of a Vue or Laravel project', () => {
  STARTS.forEach(({ file }) => {
    const text = read(file);
    const step6 = text.slice(text.search(/^## 6\. /m), text.search(/^## 7\. /m));
    assert.ok(step6.includes('npm ci --ignore-scripts'), `${file} step 6 names the Vue command`);
    assert.ok(step6.includes('composer install --no-scripts'), `${file} step 6 names the Laravel command`);
    assert.ok(step6.includes('relevo-go.yml'), file);
    assert.match(text, /\| .*relevo:build-failed.*(dependencies|dependencias)/, `${file} table row mentions the dependencies`);
  });
});

test('Get started explains the technical terms where it first uses them', () => {
  STARTS.forEach(({ file, terms }) => {
    const text = read(file);
    terms.forEach((t) => assert.ok(text.includes(t), `${file} explains "${t}"`));
  });
});

test('the rare cases of the setup step live in the table of problems, not in the step', () => {
  STARTS.forEach(({ file }) => {
    const text = read(file);
    const step3 = text.slice(text.search(/^## 3\. /m), text.search(/^## 4\. /m));
    assert.doesNotMatch(step3, /openspec init/, `${file} keeps openspec init out of step 3`);
    const table = text.slice(text.search(/^## (If something goes wrong|Si algo sale mal)$/m));
    assert.match(table, /openspec init/, `${file} table says what to do without an OpenSpec root`);
    assert.match(table, /gh auth login/, file);
  });
});

test('Scenario: The plugin token - no page tells a new project to store RELEVO_PLUGIN_TOKEN, because the cloud agent loads the plugin from the pinned package', () => {
  FILES.filter(exists).forEach((f) => {
    const lines = read(f).split('\n').filter((l) => /RELEVO_PLUGIN_TOKEN/.test(l));
    lines.forEach((l) => assert.match(l, /needs no|no necesita|sin |without/i, `${f} mentions the plugin token other than to say it is not needed: ${l.slice(0, 80)}`));
  });
  assert.match(read('docs/execution.md'), /needs no `RELEVO_PLUGIN_TOKEN`/);
  assert.match(read('docs/execution.es.md'), /no necesita `RELEVO_PLUGIN_TOKEN`/);
  assert.match(read('docs/install.md'), /no token is needed to read it/);
});

test('Scenario: The section on your own stack - both pages show the same Go profile, which parses, and name the cloud step', async () => {
  const { parseProfile } = await import('../scripts/lib/stack-profile.mjs');
  const profiles = ['docs/stacks.md', 'docs/stacks.es.md'].map((f) => {
    const page = read(f);
    assert.match(page, /^## (Your own stack|Tu propio stack)$/m, `${f}: the section`);
    assert.ok(page.includes("needs.decide.outputs.stack == 'go'"), `${f}: the cloud step is guarded by the name of the stack`);
    assert.ok(page.includes('.relevo/stacks/go.md'), `${f}: the file`);
    const block = page.match(/ *```markdown\n( *---\n *stack: go[\s\S]*?)\n *```/)[1].split('\n').map((l) => l.replace(/^ {3}/, '')).join('\n');
    const parsed = parseProfile(block);
    assert.deepEqual(parsed.errors, [], `${f}: the example parses`);
    return parsed.profile.commands;
  });
  assert.deepEqual(profiles[0], profiles[1], 'both languages give the same commands');
  ['analyze', 'test', 'format'].forEach((c) => assert.ok(profiles[0][c], `the example defines ${c}`));
});

test('Scenario: The stacks page explains the Laravel and Vue skills, with the same commands in both languages', () => {
  ['docs/stacks.md', 'docs/stacks.es.md'].forEach((f) => {
    const page = read(f);
    ['composer require laravel/boost --dev', 'php artisan boost:install --skills --no-interaction', 'laravel-best-practices', 'testing-best-practices', 'boost.json', 'skills: { disable: [testing-best-practices] }'].forEach((s) => assert.ok(page.includes(s), `${f}: ${s}`));
    ['npx skills add vuejs-ai/skills --skill vue-best-practices --skill vue-testing-best-practices --agent claude-code --copy --yes', 'vue-best-practices', 'vue-testing-best-practices', 'skills: { disable: [vue-best-practices] }'].forEach((s) => assert.ok(page.includes(s), `${f}: ${s}`));
    assert.match(page, /early experiment|experimento temprano/, `${f}: the Vue skills are an experiment`);
    assert.match(page, /not official|No es oficial/, `${f}: and not official`);
    assert.ok(page.includes('skills_when_installed'), `${f}: the key`);
    assert.ok(page.includes('.claude/skills/'), `${f}: the folder to commit`);
  });
});

// ---------- split-ready-and-go: the guide tells the approval from the build request

test('Scenario: One person / Machines only / Upgrading - the guide describes the two labels, the local mark and the three kinds of user', () => {
  const en = read('docs/guide.md');
  assert.match(en, /`ready` approves the issue\.\*\* It says that the text is complete and is what should be built\. It starts nothing\./);
  assert.match(en, /The `go` label asks the cloud to build an approved issue/);
  assert.match(en, /`\/relevo:go <n>` builds an approved issue on your machine/);
  assert.match(en, /`relevo:local` next to `building`/);
  assert.match(en, /is a \*\*draft\*\*/);
  assert.match(en, /`\/relevo:think` explores it and `\/relevo:issue <n>` fills it in/);
  assert.match(en, /\*\*One person who writes and builds\.\*\* Answer "`ready` and `go`" in `issue`, or approve with `ready` and run `\/relevo:go <n>` yourself\. One step is enough\./);
  assert.match(en, /\*\*A team with machines only\*\*[^\n]*The `go` label has no effect there: approved issues are built with `\/relevo:go <n>`/);
  assert.match(en, /\*\*Upgrading from an earlier version\*\*[^\n]*`ready` no longer starts a build/);
  const es = read('docs/guide.es.md');
  assert.match(es, /`ready` aprueba el issue\.\*\*[^\n]*No inicia nada\./);
  assert.match(es, /\*\*Un equipo solo con máquinas\*\*/);
  assert.match(es, /`ready` ya no inicia un build/);
});

test('Scenario: The quota ran out - the guide says the issue stays recoverable and the build can be requested again with go, or run locally', () => {
  assert.match(read('docs/guide.md'), /The issue stays recoverable: the cloud retries it by itself until then, and afterwards you can request the build again later with the `go` label, or build it on your machine/);
  assert.match(read('docs/guide.es.md'), /El issue sigue siendo recuperable/);
});

test('no page says that applying ready starts a build, and the pause keeps a go label as a pending request', () => {
  const pages = PAGES.flatMap((p) => [`docs/${p}.md`, `docs/${p}.es.md`]).concat(['README.md', 'README.es.md']).filter(exists);
  const former = [
    /(labell?ing|applying)(?:(?!go\b)[^.]){0,40}`?relevo:ready`?[^.]{0,20} starts? (the|a) (cloud )?build/i,
    /a `ready` label (then )?starts/i,
    /(poner|al poner)[^.]{0,40}`?relevo:ready`?[^.]{0,30} (inicia|arranca) (la construcción|el build)/i,
    /una etiqueta `ready` (inicia|no inicia nada y la cola)/i,
    /apply `?relevo:ready`? again to each issue/i,
  ];
  pages.forEach((f) => former.forEach((re) => assert.doesNotMatch(read(f), re, `${f}: ${re}`)));
  assert.match(read('docs/execution.md'), /The label stays on the issue as a pending request/);
  assert.match(read('docs/execution.es.md'), /La etiqueta queda en el issue como una petición pendiente/);
  assert.match(read('docs/security.md'), /`lastEditedAt`/);
  assert.match(read('docs/security.es.md'), /`lastEditedAt`/);
});

test('Scenario: A stale statement - no page says a limit is refused with the other agent, and install pages name relevo init --tools antigravity and warn against raw agy plugin install', () => {
  const pages = PAGES.flatMap((p) => [`docs/${p}.md`, `docs/${p}.es.md`]).concat(['README.md', 'README.es.md']).filter(exists);
  const stale = [
    /limits\.run_max_cost[^\n]*refused with `?antigravity`?/i,
    /limits\.run_max_tokens[^\n]*refused with `?claude`?/i,
    /limits\.run_max_cost[^\n]*se rechaza con `?antigravity`?/i,
    /limits\.run_max_tokens[^\n]*se rechaza con `?claude`?/i,
  ];
  pages.forEach((f) => stale.forEach((re) => assert.doesNotMatch(read(f), re, `${f}: ${re}`)));
  for (const f of ['docs/install.md', 'docs/install.es.md']) {
    const text = read(f);
    assert.match(text, /relevo init --tools antigravity/, f);
    assert.match(text, /agy plugin install https:\/\/github\.com\/elalfner\/relevo/, f);
  }
});

test('Scenario: A person reads about the profile - review.prepare is described, safe to run more than once, in both languages', () => {
  [['docs/stacks.md', /safe to run more than once/], ['docs/stacks.es.md', /seguro ejecutarlo más de una vez/]].forEach(([f, safe]) => {
    const page = read(f);
    assert.ok(page.includes('`review.prepare`'), f);
    assert.match(page, safe, f);
  });
});
