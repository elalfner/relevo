import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { NEXT_STEP_REASONS, NEXT_STEP_STATES, buildWarning, hereNotice, newConversationNote, nextStep, suggestsNewConversation } from '../scripts/lib/next-step.mjs';

const CLI = new URL('../scripts/next-step.mjs', import.meta.url).pathname;
// CI sets GITHUB_ACTIONS and a build with go-local sets RELEVO_UNATTENDED: every run here says what it is.
const { GITHUB_ACTIONS, RELEVO_UNATTENDED, ...watched } = process.env;
const run = (args, env = {}) => spawnSync('node', [CLI, ...args], { encoding: 'utf8', env: { ...watched, ...env } });
const NOTE = newConversationNote('en');

const every = NEXT_STEP_STATES.flatMap((state) => (NEXT_STEP_REASONS[state] ?? [null]).map((reason) => ({ state, reason })));

test('Scenario: A command to run / Nothing to run / Waiting for another person - the rule over every state and reason', () => {
  const without = every
    .filter(({ state, reason }) => !suggestsNewConversation(nextStep({ state, reason, issue: 42 })))
    .map(({ state, reason }) => (reason ? `${state}/${reason}` : state));
  assert.deepEqual(without.sort(), ['blocked', 'build-failed/stalled', 'building/agent', 'closed', 'go', 'local', 'needs-reviewer', 'pr-open', 'queued', 'ship', 'urgent']);
});

test('Scenario: A command to run later - a step with no command but one in its text carries the sentence', () => {
  ['stranded-protected', 'rebuild'].forEach((reason) => {
    const step = nextStep({ state: 'build-failed', reason, issue: 42 });
    assert.equal(step.command, null);
    assert.ok(suggestsNewConversation(step), reason);
  });
});

test('Scenario: A posted message - the line of the table never holds the sentence or the warning', () => {
  every.forEach(({ state, reason }) => {
    ['en', 'es'].forEach((language) => {
      const { line } = nextStep({ state, reason, issue: 42, language });
      assert.ok(!line.includes(newConversationNote(language)), `${state}/${reason}/${language}`);
      assert.doesNotMatch(line, /new conversation|conversación nueva/, `${state}/${reason}/${language}`);
    });
  });
  ['scripts/lib/messages.mjs', 'scripts/render-message.mjs'].forEach((file) => {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /newConversationNote|buildWarning|--conversation/, file);
  });
});

test('--conversation adds the sentence on its own line, only when the person can run the step', () => {
  const built = run(['--state', 'built', '--issue', '42', '--conversation']).stdout.trim().split('\n');
  assert.deepEqual(built.slice(1), [NOTE]);
  assert.ok(!run(['--state', 'built', '--issue', '42']).stdout.includes(NOTE), 'only when asked');
  ['queued', 'pr-open', 'closed'].forEach((state) => {
    assert.ok(!run(['--state', state, '--issue', '42', '--conversation']).stdout.includes(NOTE), state);
  });
  assert.ok(run(['--after', 'init', '--conversation']).stdout.includes(NOTE));
});

test('--conversation with labels prints the sentence once, and not for a pull request that waits', () => {
  const both = run(['--labels', 'relevo:built,relevo:needs-reviewer', '--issue', '42', '--conversation']).stdout;
  assert.equal(both.split(NOTE).length, 2);
  assert.ok(!run(['--labels', 'relevo:pr-open,relevo:needs-reviewer', '--issue', '42', '--conversation']).stdout.includes(NOTE));
});

test('--json is not changed by --conversation', () => {
  const args = ['--state', 'built', '--issue', '42', '--json'];
  assert.equal(run([...args, '--conversation']).stdout, run(args).stdout);
});

test('Scenario: Spanish repository - the sentence and the warning are in Spanish', () => {
  assert.equal(run(['--note', '--language', 'es']).stdout.trim(), newConversationNote('es'));
  assert.equal(run(['--build-warning', '--issue', '7', '--language', 'es']).stdout.trim(), buildWarning({ issue: 7, language: 'es' }));
});

test('Scenario: Interactive build - the warning is a condition and names --local and the model of the chat', () => {
  const out = run(['--build-warning', '--issue', '7', '--language', 'en']).stdout;
  assert.match(out, /^If this conversation already had history/);
  assert.match(out, /\/relevo:go 7 --local/);
  assert.match(out, /model of this chat/);
  assert.equal(run(['--build-warning']).status, 2);
});

test('Scenario: Nobody watching - the cloud and the process of --local print no sentence and no warning', () => {
  [{ RELEVO_UNATTENDED: '1' }, { GITHUB_ACTIONS: 'true' }].forEach((env) => {
    assert.equal(run(['--note'], env).stdout, '');
    assert.equal(run(['--build-warning', '--issue', '7'], env).stdout, '');
    const step = run(['--state', 'built', '--issue', '7', '--conversation'], env);
    assert.equal(step.status, 0);
    assert.ok(!step.stdout.includes(NOTE));
  });
});

const skill = (name) => readFileSync(new URL(`../skills/${name}/SKILL.md`, import.meta.url), 'utf8');

test('every command that a person runs asks the script for the sentence', () => {
  ['go', 'review', 'fix', 'ship', 'init'].forEach((name) => assert.match(skill(name), /next-step\.mjs.*--conversation/, name));
  ['go', 'review', 'fix', 'ship', 'issue', 'status', 'doctor', 'think'].forEach((name) => assert.match(skill(name), /next-step\.mjs --note/, name));
});

test('no call of a final report is left without --conversation', () => {
  ['go', 'review', 'fix', 'ship', 'init'].forEach((name) => {
    skill(name).split('\n').flatMap((line) => line.match(/next-step\.mjs[^`\n]*(--state|--labels|--after)[^`\n]*/g) ?? [])
      .forEach((call) => assert.match(call, /--conversation/, `${name}: ${call}`));
  });
});

test('the skills never write the sentence themselves', () => {
  ['go', 'review', 'fix', 'ship', 'init', 'issue', 'status', 'doctor'].forEach((name) => {
    assert.ok(!skill(name).includes(NOTE) && !skill(name).includes(newConversationNote('es')), name);
  });
});

test('Scenario: Interactive build / With --local - the warning is in the interactive path of go only', () => {
  const where = skill('go').split('## Where it runs')[1].split('\n## ')[0];
  const [, local, interactive] = where.split(/\n\*\*(?:When `\$ARGUMENTS` has `--local`|In an interactive session)/);
  assert.match(local, /Say no warning about the conversation here/);
  assert.doesNotMatch(local, /--build-warning/);
  assert.match(interactive, /--build-warning --issue <issue>/);
  assert.match(interactive, /go on without waiting/);
  assert.ok(interactive.indexOf('--build-warning') < interactive.indexOf('go-worktree.mjs create'), 'before it builds');
  assert.doesNotMatch(skill('go').split('## A session on the web')[1].split('\n## ')[0], /--note|--build-warning|--conversation/);
});

test('Scenario: English pages / Spanish pages - the guide and the commands page hold the paragraph word for word', () => {
  const paragraph = {
    en: '**One conversation per command.** Every turn of a conversation sends again everything said before it, so the longer a conversation is, the more tokens each step costs. Run each Relevo command in a new conversation: the issue, its branch and its comments hold what the next command needs. The one step that depends on the conversation is `think` followed by `issue`: save the agreement when `think` offers it, then run `/relevo:issue <path>`.',
    es: '**Una conversación por comando.** Cada turno de una conversación vuelve a enviar todo lo dicho antes, así que cuanto más larga es, más tokens cuesta cada paso. Ejecuta cada comando de Relevo en una conversación nueva: el issue, su rama y sus comentarios guardan lo que necesita el siguiente. El único paso que depende de la conversación es `think` seguido de `issue`: guarda el acuerdo cuando `think` lo ofrezca y luego ejecuta `/relevo:issue <ruta>`.',
  };
  const page = (name) => readFileSync(new URL(`../docs/${name}`, import.meta.url), 'utf8');
  ['guide', 'commands'].forEach((name) => {
    assert.ok(page(`${name}.md`).includes(`\n${paragraph.en}\n`), name);
    assert.ok(page(`${name}.es.md`).includes(`\n${paragraph.es}\n`), `${name} es`);
  });
  [['commands.md', paragraph.en], ['commands.es.md', paragraph.es]].forEach(([name, text]) => {
    const section = page(name).split('\n#### ').find((part) => part.includes('--local` |'));
    assert.ok(section.includes(text), `${name}: next to the comparison`);
  });
});

test('Scenario: the notice of a build with --here says the five facts, once, with no question', () => {
  const out = run(['--here-notice', '--language', 'en']).stdout;
  assert.equal(out.trim(), hereNotice({ language: 'en' }));
  assert.equal(out.trim().split('\n').length, 1);
  assert.match(out, /turn and cost limits[^,]*not enforced for the main agent/);
  assert.match(out, /no closed tool lists/);
  assert.match(out, /model and the context of this conversation/);
  assert.match(out, /budget guard of the subagents still applies/);
  assert.match(out, /depends on this session staying alive/);
  assert.doesNotMatch(out, /\?/);
  assert.equal(run(['--here-notice', '--language', 'es']).stdout.trim(), hereNotice({ language: 'es' }));
  assert.match(hereNotice({ language: 'es' }), /depende de que esta sesión siga viva/);
});

test('the notice is not printed in a run that nobody is watching', () => {
  [{ RELEVO_UNATTENDED: '1' }, { GITHUB_ACTIONS: 'true' }].forEach((env) => assert.equal(run(['--here-notice'], env).stdout, ''));
});
