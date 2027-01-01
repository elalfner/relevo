import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pickLanguage, renderMessage } from '../scripts/lib/messages.mjs';
import { noticeFor } from '../scripts/lib/local-instance.mjs';

// A spawned script never reads or writes the ledger of the run that runs these tests.
process.env.RELEVO_PROGRESS_DIR = '';

// These tests describe the messages of a terminal and of the cloud, where a branch is deleted with git; in a session on the web they give the branches page (see next-step.test.mjs).
process.env.CLAUDE_CODE_REMOTE = '';

const BUILT = {
  assignee: 'persona-b',
  issue: 31,
  title: 'Summary screen',
  tasks_done: 4,
  tasks_total: 4,
  branch: 'feature/31-summary',
  scenarios: 7,
  risk: 'the payment flow',
  due: 'today 17:00',
  checklist: '- [ ] Shows the total',
};

test('Scenario: Successful build - mentions the assignee and states every required element', () => {
  const text = renderMessage('built', BUILT);
  assert.match(text, /^@persona-b #31 "Summary screen" is built/);
  assert.match(text, /4 of 4 tasks done, QA passed/);
  assert.match(text, /feature\/31-summary/);
  assert.match(text, /7 scenarios/);
  assert.match(text, /Riskiest area, check it first: the payment flow/);
  assert.match(text, /Your next step: \/relevo:review 31/);
  assert.match(text, /Expected by: today 17:00/);
  assert.match(text, /- \[ \] Shows the total/);
});

test('optional lines disappear when the data is unknown', () => {
  const { risk, due, checklist, ...rest } = BUILT;
  const text = renderMessage('built', rest);
  assert.doesNotMatch(text, /Riskiest/);
  assert.doesNotMatch(text, /Expected by/);
  assert.match(text, /Your next step: \/relevo:review 31/);
  assert.doesNotMatch(text, /\n\n\n/);
  assert.equal(text, text.trimEnd());
});

test('Scenario: Failed build - names the finding with file and line, says the branch is pushed, gives the fix command', () => {
  const text = renderMessage('build_failed', {
    assignee: 'persona-b',
    issue: 31,
    title: 'Summary screen',
    finding: 'the empty state is not handled',
    file: 'lib/summary.dart',
    line: 88,
    branch: 'feature/31-summary',
    log_url: 'https://example.invalid/report',
  });
  assert.match(text, /failed QA/);
  assert.match(text, /the empty state is not handled \(lib\/summary\.dart:88\)/);
  assert.match(text, /branch feature\/31-summary is pushed/);
  assert.match(text, /no pull request was opened/);
  assert.match(text, /Your next step: \/relevo:fix 31/);
  assert.match(text, /Full QA report: https:\/\/example\.invalid\/report/);
});

test('when a credential stopped the push, the message says the branch was NOT pushed', () => {
  const base = { assignee: 'b', issue: 1, title: 't', finding: 'possible credential in lib/a.dart', branch: 'feature/1-t' };
  const text = renderMessage('build_failed', { ...base, pushed: false });
  assert.match(text, /was NOT pushed/);
  assert.doesNotMatch(text, /is pushed/);
  assert.match(renderMessage('build_failed', { ...base, pushed: false }, 'es'), /NO se subió/);
  assert.match(renderMessage('build_failed', base), /is pushed/);
});

const classBase = { assignee: 'persona-b', issue: 48, title: 'Sign-in screen', finding: 'the key is the vendor test key', file: 'src/config.ts', line: 28, branch: 'feature/48-sign-in', branch_state: 'kept', tasks_done: 6, tasks_total: 8 };

test('Scenario: Nothing the developer can fix - the comment says the class, that the retries were skipped, and the next step', () => {
  const en = renderMessage('build_failed', { ...classBase, finding_class: 'input', retries_skipped: true });
  assert.match(en, /What kind of finding: it needs something the developer agent cannot supply: an input that the issue depends on, so the retries were skipped\./);
  assert.match(en, /What happened: QA rejected it and no finding can be corrected by the developer agent, so there were no retries\./);
  assert.match(en, /Your next step: \/relevo:fix 48 \(supply what is missing/);
  const es = renderMessage('build_failed', { ...classBase, finding_class: 'input', retries_skipped: true }, 'es');
  assert.match(es, /Qué tipo de hallazgo: necesita algo que el agente de desarrollo no puede aportar/);
  assert.match(es, /así que se omitieron los reintentos\./);
  assert.match(es, /Tu siguiente paso: \/relevo:fix 48/);
});

test('each class that the developer agent cannot fix has its own next step', () => {
  const step = (finding_class) => renderMessage('build_failed', { ...classBase, finding_class, retries_skipped: true });
  assert.match(step('spec'), /Your next step: \/relevo:issue 48 \(decide what the specification leaves open/);
  assert.match(step('policy'), /Your next step: \/relevo:issue 48 \(the work needs something an unattended run may not do/);
  assert.match(step('policy'), /Allow-paths:/);
});

test('Scenario: A mixed report - the class is named without saying that the retries were skipped', () => {
  const text = renderMessage('build_failed', { ...classBase, finding_class: 'input' });
  assert.match(text, /What kind of finding: it needs something the developer agent cannot supply: an input that the issue depends on\./);
  assert.doesNotMatch(text, /retries were skipped/);
});

test('a fixable class, or no class, adds no line and leaves the next step as it was', () => {
  const plain = renderMessage('build_failed', classBase);
  assert.doesNotMatch(plain, /What kind of finding/);
  assert.equal(renderMessage('build_failed', { ...classBase, finding_class: 'fixable' }), plain);
  assert.match(plain, /Your next step: \/relevo:fix 48 \(it checks and corrects the work that was kept/);
});

test('a class has a step of its own only when the work was kept on the branch', () => {
  const text = renderMessage('build_failed', { ...classBase, branch_state: 'pushed', finding_class: 'spec', retries_skipped: true });
  assert.match(text, /What kind of finding/);
  assert.match(text, /Your next step: \/relevo:fix 48/);
});

test('an unknown class is refused', () => {
  assert.throws(() => renderMessage('build_failed', { ...classBase, finding_class: 'urgent' }), /unknown finding_class "urgent"/);
});

test('budget failures carry their reason', () => {
  const text = renderMessage('build_failed', {
    assignee: 'b', issue: 1, title: 't', finding: 'stopped', branch: 'f', reason: 'budget exceeded',
  });
  // A reason that is not a QA rejection is named as the reason of a stop (issue #181), not as the end of the retries.
  assert.match(text, /The run stopped \(budget exceeded\)\./);
});

test('a finding without a file is still reported', () => {
  const text = renderMessage('build_failed', { assignee: 'b', issue: 1, title: 't', finding: 'stopped early', branch: 'f' });
  assert.match(text, /Finding: stopped early\n/);
  assert.doesNotMatch(text, /\(\)/);
});

test('long values are shortened: long logs are linked, never embedded', () => {
  const text = renderMessage('build_failed', {
    assignee: 'b', issue: 1, title: 't', finding: 'x'.repeat(5000), branch: 'f', log_url: 'https://example.invalid/log',
  });
  assert.ok(text.length < 1200);
  assert.match(text, /truncated; see the full log/);
});

test('Scenario: Spanish messages - same content in Spanish', () => {
  const text = renderMessage('built', BUILT, 'es');
  assert.match(text, /está construida/);
  assert.match(text, /Tu siguiente paso: \/relevo:review 31/);
  assert.match(text, /7 escenarios/);
});

test('unsupported languages fall back to English; regional tags use their base language', () => {
  assert.equal(pickLanguage('fr'), 'en');
  assert.equal(pickLanguage('es-MX'), 'es');
  assert.match(renderMessage('built', BUILT, 'fr'), /is built/);
});

test('missing required data is an error, not a silent gap', () => {
  assert.throws(() => renderMessage('built', { issue: 1 }), /needs "assignee"/);
  assert.throws(() => renderMessage('nope', {}), /unknown message kind/);
});

test('escalation and reminder messages mention only the person who must act', () => {
  const reminder = renderMessage('review_reminder', { reviewer: 'persona-c', issue: 31, pr: '#40', hours: 8 });
  assert.match(reminder, /^@persona-c reminder/);
  assert.doesNotMatch(reminder, /@persona-a/);
  const escalation = renderMessage('review_escalation', { spec_writer: 'persona-a', issue: 31, pr: '#40', reviewer: 'persona-c', hours: 16 });
  assert.match(escalation, /^@persona-a #31 has waited 16 hours/);
});

test('Scenario: Queued states its reason - for capacity and for the agent limit, in both languages, without a mention', () => {
  const cap = { issue: 9, title: 'Summary', assignee: 'persona-b', built: 2, limit: 2 };
  const en = renderMessage('queued_capacity', cap, 'en');
  assert.match(en, /persona-b already has 2 built issues waiting for review \(the limit is 2\)/);
  assert.match(en, /starts automatically/);
  assert.ok(!en.includes('@'));
  assert.match(renderMessage('queued_capacity', cap, 'es'), /ya tiene 2 issues construidos/);
  assert.match(renderMessage('queued_agents', { issue: 9, title: 'Summary' }, 'en'), /limit of concurrent agents/);
  assert.match(renderMessage('queued_agents', { issue: 9, title: 'Summary' }, 'es'), /agentes simult/);
});

test('Scenario: Applied without permission - urgent_denied names who applied it, in both languages and for a public repository', () => {
  const en = renderMessage('urgent_denied', { issue: 9, actor: 'stranger' }, 'en');
  assert.match(en, /^#9: the urgent label was removed because only people with write access/);
  assert.match(en, /keeps its place in the queue/);
  assert.match(en, /Applied by: @stranger/);
  assert.match(renderMessage('urgent_denied', { issue: 9, actor: 'stranger' }, 'es'), /se quitó la etiqueta de urgente.*Aplicada por: @stranger/s);
  assert.match(renderMessage('urgent_denied_maintainer', { issue: 9, actor: 'persona-w' }, 'en'), /this repository is public, so only maintainers/);
  assert.match(renderMessage('urgent_denied_maintainer', { issue: 9, actor: 'persona-w' }, 'es'), /repositorio es público/);
  const unknown = renderMessage('urgent_denied', { issue: 9 }, 'en');
  assert.ok(!unknown.includes('@'), 'without a known applier nobody is mentioned');
  assert.throws(() => renderMessage('urgent_denied', {}), /needs "issue"/);
});

test('Scenario: Built after an urgent start - the message says how many built issues wait for the assignee', () => {
  const en = renderMessage('built', { ...BUILT, urgent: true, built_waiting: 3 }, 'en');
  assert.match(en, /Started ahead of the queue \(urgent\): you now have 3 built issues waiting for your review\./);
  assert.match(renderMessage('built', { ...BUILT, urgent: true, built_waiting: 3 }, 'es'), /Empezó antes que la cola \(urgente\): ahora tienes 3 issues construidos/);
  assert.doesNotMatch(renderMessage('built', BUILT, 'en'), /ahead of the queue/, 'a normal build says nothing about it');
});

test('Scenario: Urgent and blocked - the notice says urgent does not skip dependencies, and nobody is mentioned', () => {
  const data = { issue: 9, title: 'Summary', blockers: '#7' };
  const urgent = renderMessage('blocked_notice', { ...data, urgent: true }, 'en');
  assert.match(urgent, /The urgent label does not skip dependencies/);
  assert.match(renderMessage('blocked_notice', { ...data, urgent: true }, 'es'), /no salta las dependencias/);
  assert.doesNotMatch(renderMessage('blocked_notice', data, 'en'), /urgent/);
  ['en', 'es'].forEach((lang) => {
    assert.ok(!urgent.includes('@') && !renderMessage('blocked_notice', { ...data, urgent: true }, lang).includes('@'), 'a waiting state does not notify');
  });
});

// ---------- Next step from one table, the recovery for an existing branch, the hash of the text it was built from

const FAILED = { assignee: 'persona-b', issue: 31, title: 'Summary', finding: 'branch already exists', branch: 'feature/31-summary' };
const BACK = { spec_writer: 'persona-a', issue: 31, title: 'Summary', missing: 'edge cases' };
const BUILT_DATA = { assignee: 'persona-b', issue: 31, title: 'Summary', tasks_done: 5, tasks_total: 5, branch: 'feature/31-summary', scenarios: 4 };

test('Scenario: Failed because the branch already exists with implementation commits - untouched, and /relevo:fix', () => {
  const text = renderMessage('build_failed', { ...FAILED, branch_state: 'existing', recovery: 'fix' });
  assert.match(text, /already existed on the remote, so it was not touched/);
  assert.doesNotMatch(text, /is pushed|NOT pushed/);
  assert.match(text, /Your next step: \/relevo:fix 31/);
});

test('Scenario: Failed because the branch already exists with only the specification - the retry that asks and deletes it', () => {
  const text = renderMessage('build_failed', { ...FAILED, branch_state: 'existing', recovery: 'delete-branch' });
  assert.match(text, /already existed on the remote/);
  assert.match(text, /Your next step: \/relevo:go 31 --retry \(the branch holds only the specification: it asks you once, deletes the branch and builds from the beginning\)/);
  assert.doesNotMatch(text, /\/relevo:fix|git push/);
});

test('the same recoveries in Spanish', () => {
  const fix = renderMessage('build_failed', { ...FAILED, branch_state: 'existing', recovery: 'fix' }, 'es');
  assert.match(fix, /ya existía en el remoto, así que no se tocó/);
  assert.match(fix, /Tu siguiente paso: \/relevo:fix 31/);
  assert.match(renderMessage('build_failed', { ...FAILED, branch_state: 'existing', recovery: 'delete-branch' }, 'es'), /Tu siguiente paso: \/relevo:go 31 --retry \(la rama solo tiene la especificación: te pregunta una vez, borra la rama/);
});

test('branch_state unsafe is the same as the older pushed: false, and now names a protected path too', () => {
  const unsafe = renderMessage('build_failed', { ...FAILED, branch_state: 'unsafe' });
  assert.equal(unsafe, renderMessage('build_failed', { ...FAILED, pushed: false }));
  assert.match(unsafe, /was NOT pushed \(a possible credential, a temporary marker, a protected path or a restricted file was found\)/);
  assert.match(renderMessage('build_failed', { ...FAILED, branch_state: 'unsafe' }, 'es'), /NO se subió \(se encontró una posible credencial, un marcador temporal, una ruta protegida o un archivo restringido\)/);
});

test('a plain failed build is unchanged: pushed branch and the fix command', () => {
  const text = renderMessage('build_failed', FAILED);
  assert.match(text, /is pushed/);
  assert.match(text, /Your next step: \/relevo:fix 31$/);
});

test('Scenario: Failure between the specification and the build - the branch is pushed, holds only the specification and names the retry, not fix', () => {
  for (const language of ['en', 'es']) {
    const text = renderMessage('build_failed', { ...FAILED, finding: 'profile not resolved', reason: 'profile not resolved', branch_state: 'pushed', recovery: 'delete-branch' }, language);
    assert.match(text, /\/relevo:go 31 --retry/);
    assert.doesNotMatch(text, /\/relevo:fix|git push origin --delete/);
  }
});

test('Scenario: Failure after work was kept - the next step is still the one for kept work', () => {
  const text = renderMessage('build_failed', { ...FAILED, branch_state: 'kept' });
  assert.match(text, /\/relevo:fix 31/);
  assert.doesNotMatch(text, /git push origin --delete/);
});

test('build_failed rejects an unknown branch state and reason, and an existing branch with nothing read about it names go', () => {
  assert.throws(() => renderMessage('build_failed', { ...FAILED, branch_state: 'gone' }), /unknown branch_state "gone"/);
  assert.match(renderMessage('build_failed', { ...FAILED, branch_state: 'existing' }), /Your next step: \/relevo:go 31 \(it chooses what follows/);
  assert.throws(() => renderMessage('build_failed', { ...FAILED, branch_state: 'existing', recovery: 'burn' }), /unknown reason "burn"/);
});

test('Scenario: Spec returned with a reason - missing gives /relevo:issue', () => {
  const text = renderMessage('needs_spec', BACK);
  assert.match(text, /What is missing:\n- edge cases\n\nYour next step/);
  assert.match(text, /Your next step: \/relevo:issue 31: complete what is missing, then approve it with ready again and request the build: relevo:go, or \/relevo:go 31 on your machine\./);
  assert.equal(renderMessage('needs_spec', { ...BACK, reason: 'missing' }), text, 'missing is the default');
});

test('Scenario: Spec returned with a reason - ambiguous asks for a decision and mentions /relevo:think', () => {
  const text = renderMessage('needs_spec', { ...BACK, missing: 'what happens when the list is empty?', reason: 'ambiguous' });
  assert.match(text, /Your next step: \/relevo:issue 31: decide the open question \(run \/relevo:think #31 first if you need to explore it\), then approve it with ready again and request the build: relevo:go, or \/relevo:go 31 on your machine\./);
  assert.match(renderMessage('needs_spec', { ...BACK, reason: 'ambiguous' }, 'es'), /Tu siguiente paso: \/relevo:issue 31: decide la pregunta abierta \(ejecuta antes \/relevo:think #31/);
  assert.throws(() => renderMessage('needs_spec', { ...BACK, reason: 'whim' }), /unknown reason "whim"/);
});

test('Scenario: Successful build - quotes the short hash of the issue text it was built from, and omits the line without one', () => {
  const hash = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
  const text = renderMessage('built', { ...BUILT_DATA, issue_hash: hash });
  assert.match(text, /Built from the issue text: abcdef01\n/);
  assert.doesNotMatch(text, /abcdef012/);
  assert.match(renderMessage('built', { ...BUILT_DATA, issue_hash: hash }, 'es'), /Construida con el texto del issue: abcdef01\n/);
  assert.doesNotMatch(renderMessage('built', BUILT_DATA), /issue text/);
  assert.match(renderMessage('built', BUILT_DATA), /Your next step: \/relevo:review 31/);
});

test('approved and changes_requested take their command from the same table', () => {
  assert.match(renderMessage('approved', { recipient: 'persona-b', issue: 31, reviewer: 'persona-c' }), /Your next step: \/relevo:ship 31/);
  assert.match(renderMessage('changes_requested', { author: 'persona-b', issue: 31, reviewer: 'persona-c', summary: 'x' }), /Your next step: \/relevo:fix 31/);
});

test('Scenario: Issue changed after ready - the branch was not pushed, for a reason that is neither a credential nor a marker', () => {
  const text = renderMessage('build_failed', { ...FAILED, finding: 'the issue was edited', reason: 'issue changed after ready', branch_state: 'not_pushed' });
  assert.match(text, /was not pushed; the state did not advance/);
  assert.match(text, /\(issue changed after ready\)/);
  assert.doesNotMatch(text, /credential|marker/);
  assert.match(renderMessage('build_failed', { ...FAILED, branch_state: 'not_pushed' }, 'es'), /no se subió; el estado no avanzó/);
});

test('Scenario: nothing pushed - unsafe and not_pushed end with the rebuild step, never /relevo:fix', () => {
  ['unsafe', 'not_pushed'].forEach((branch_state) => {
    const en = renderMessage('build_failed', { ...FAILED, branch_state });
    assert.match(en, /Your next step: nothing was pushed, so there is no branch to fix: .*\/relevo:go 31, or apply relevo:go so that the cloud builds it again\./);
    assert.doesNotMatch(en, /\/relevo:fix/);
    const es = renderMessage('build_failed', { ...FAILED, branch_state }, 'es');
    assert.match(es, /Tu siguiente paso: no se subió nada/);
    assert.doesNotMatch(es, /\/relevo:fix/);
  });
  assert.doesNotMatch(renderMessage('build_failed', { ...FAILED, pushed: false }), /\/relevo:fix/, 'the older pushed: false is the same');
});

test('Scenario: pushed, kept and existing keep their next step', () => {
  assert.match(renderMessage('build_failed', { ...FAILED, branch_state: 'pushed' }), /Your next step: \/relevo:fix /);
  assert.match(renderMessage('build_failed', { ...FAILED, branch_state: 'existing', recovery: 'fix' }), /\/relevo:fix /);
  assert.match(renderMessage('build_failed', { ...FAILED, branch_state: 'kept' }), /\/relevo:fix .*relevo:think/);
});

test('the platform message of the previous change no longer exists: a missing platform is a missing part of the spec', () => {
  assert.throws(() => renderMessage('platform', { issue: 1, actor: 'a', platforms: 'x' }), /unknown message kind "platform"/);
  const text = renderMessage('needs_spec', { spec_writer: 'a', issue: 3, title: 'T', missing: 'Platform: line naming one of the platforms of relevo.yml (web, api)', reason: 'missing' });
  assert.match(text, /What is missing:\n- Platform: line naming one of the platforms of relevo\.yml \(web, api\)\n\nYour next step/);
});

test('Scenario: No credential - the cloud_not_configured message names the local command and both secrets, in both languages', () => {
  const data = { issue: 42, actor: 'persona-a' };
  const en = renderMessage('cloud_not_configured', data);
  assert.match(en, /#42 is ready, but the cloud cannot build it: this repository has no model credential/);
  assert.match(en, /@persona-a your next step: run `\/relevo:go 42` on your machine/);
  assert.match(en, /ANTHROPIC_API_KEY or CLAUDE_CODE_OAUTH_TOKEN/);
  assert.match(en, /The issue stays ready/);
  const es = renderMessage('cloud_not_configured', data, 'es');
  assert.match(es, /#42 está listo, pero la nube no puede construirlo/);
  assert.match(es, /`\/relevo:go 42` en tu máquina/);
  assert.throws(() => renderMessage('cloud_not_configured', { issue: 1 }), /actor/);
});

test('the ship messages render in both languages and mention only the person who applied the label', () => {
  const data = { actor: 'persona-c', issue: 31, reasons: 'checks are failing: test', approvers: '@persona-b', base: 'dev', pr: '#40', commit: 'abcdef1', run: 'https://example.com/run/1', };
  ['ship_stopped', 'ship_retry', 'ship_not_approver', 'ship_no_ci', 'ship_needs_app', 'ship_held', 'ship_no_head_ci', 'ship_done', 'ship_failed'].forEach((kind) => {
    ['en', 'es'].forEach((language) => {
      const text = renderMessage(kind, data, language);
      assert.match(text, /#31/, `${kind} ${language}`);
      assert.doesNotMatch(text, /\{\{/, `${kind} ${language} left a placeholder`);
    });
  });
  // A stop that only needs time says that applying the label again retries; one that needs action does not.
  assert.match(renderMessage('ship_retry', data), /Nothing has to change first: apply the label again to retry/);
  assert.match(renderMessage('ship_retry', data, 'es'), /Nada tiene que cambiar antes: vuelve a poner la etiqueta para reintentar/);
  ['en', 'es'].forEach((language) => assert.doesNotMatch(renderMessage('ship_stopped', data, language), /apply the label again to retry|vuelve a poner la etiqueta para reintentar/));
  assert.match(renderMessage('ship_retry', data), /^@persona-c #31 was not shipped/);
  assert.match(renderMessage('ship_needs_app', data), /RELEVO_SHIP_APP_ID and RELEVO_SHIP_APP_KEY/);
  assert.match(renderMessage('ship_no_ci', data, 'es'), /review.ship_without_ci: true/);
  assert.match(renderMessage('ship_held', data), /Open pull request #40\.\n2\. Select \*\*Approve workflows to run\*\*\.\n3\. Apply the relevo:ship label again/);
  assert.match(renderMessage('ship_held', data, 'es'), /Selecciona \*\*Approve workflows to run\*\*/);
  assert.match(renderMessage('ship_held', data), /also has to be solved: checks are failing: test/);
  assert.doesNotMatch(renderMessage('ship_held', { actor: 'a', issue: 31, pr: '#40' }), /also has to be solved/);
  assert.match(renderMessage('ship_no_head_ci', data), /close and reopen pull request #40[^]*`\/relevo:ship 31`, which merges without checks only if you confirm it/);
  assert.match(renderMessage('ship_no_head_ci', data, 'es'), /cierra y vuelve a abrir el pull request #40[^]*fusiona sin checks solo si lo confirmas/);
  assert.match(renderMessage('ship_no_head_ci', data), /also has to be solved: checks are failing: test/);
  assert.doesNotMatch(renderMessage('ship_no_head_ci', { actor: 'a', issue: 31, pr: '#40' }), /also has to be solved/);
  assert.match(renderMessage('ship_failed', { issue: 31, run: 'https://example.com/run/1' }), /^#31 was not shipped[^]*\nRead the log/);
  assert.match(renderMessage('ship_failed', { issue: 31, run: 'https://example.com/run/1', actor: 'persona-c' }), /\n@persona-c read the log/);
});

test('Scenario: Approval - the label is named only when the ship workflow is installed', () => {
  const base = { recipient: 'persona-c', issue: 31, reviewer: 'persona-c' };
  assert.doesNotMatch(renderMessage('approved', base), /label/);
  assert.match(renderMessage('approved', { ...base, ship_label: 'relevo:ship' }), /Or apply the label relevo:ship/);
  assert.match(renderMessage('approved', { ...base, ship_label: 'relevo:ship' }, 'es'), /O pon la etiqueta relevo:ship/);
});

test('the progress messages render in each language, with the minutes as given and no attempt text without an attempt', () => {
  const en = renderMessage('run_progress', { phase: 'development', tasks_done: 0, tasks_total: 3, minutes: 0 });
  assert.match(en, /^Relevo build in progress: development\nTasks: 0 of 3\nRunning for 0 min/);
  const es = renderMessage('run_progress', { phase: 'qa', attempt: 1, of: 2, tasks_done: 3, tasks_total: 3, minutes: 12 }, 'es');
  assert.match(es, /^Construcción de Relevo en curso: QA \(intento 1 de 2\)\nTareas: 3 de 3\nLleva 12 min/);
  assert.throws(() => renderMessage('run_progress', { minutes: 1 }), /needs "phase"/);
  assert.match(renderMessage('run_progress_closed', { minutes: 3, run_url: 'https://example.invalid/r' }), /ended after 3 min\.[\s\S]*Run: https:\/\/example\.invalid\/r$/);
  assert.match(renderMessage('run_progress_closed', { outcome: 'none' }, 'es'), /terminó sin resultado\./);
});

test('build_failed for a restricted file on the base branch does not send the person to /relevo:fix', () => {
  const text = renderMessage('build_failed', { ...FAILED, branch_state: 'not_pushed', recovery: 'restricted', reason: 'restricted file in the diff' });
  assert.match(text, /versioned on the base branch/);
  assert.doesNotMatch(text, /\/relevo:fix/);
});

// ---- advisory notes of the QA lenses (specialist-review-lenses)
const NOTE_BUILT = { assignee: 'ana', issue: 7, title: 'Orders', tasks_done: 3, tasks_total: 3, branch: 'feature/7-orders', scenarios: 4, checklist: '- [ ] one\n- [ ] two' };

test('Scenario: Notes in the hand-off - the message says how many notes there are, names the lens of the first three, and carries all in a hidden marker', () => {
  const notes = [1, 2, 3, 4, 5].map((n) => ({ lens: n % 2 ? 'interface' : 'spec', text: `note ${n}` }));
  const en = renderMessage('built', { ...NOTE_BUILT, qa_notes: notes });
  assert.match(en, /QA left 5 advisory notes for you \(interface: note 1; spec: note 2; interface: note 3 and 2 more\); they are in the checklist\./);
  const marker = /<!-- relevo:qa-notes (\[.*\]) -->/.exec(en);
  assert.deepEqual(JSON.parse(marker[1]).map((n) => n.text), ['note 1', 'note 2', 'note 3', 'note 4', 'note 5']);
  assert.match(renderMessage('built', { ...NOTE_BUILT, qa_notes: notes }, 'es'), /QA dejó 5 notas para ti \(interface: note 1; spec: note 2; interface: note 3 y 2 más\); están en el checklist\./);
});

test('one note is singular, and a note cannot close the comment', () => {
  assert.match(renderMessage('built', { ...NOTE_BUILT, qa_notes: [{ lens: 'spec', text: 'x' }] }), /QA left 1 advisory note for you/);
  const t = renderMessage('built', { ...NOTE_BUILT, qa_notes: [{ lens: 'spec', text: 'a --> <script> b' }] });
  assert.equal((t.match(/-->/g) ?? []).length, 1, 'only the end of the marker closes the comment');
  assert.doesNotMatch(t, /<script>/);
});

test('Scenario: A build without notes - the message is unchanged', () => {
  const plain = renderMessage('built', NOTE_BUILT);
  assert.doesNotMatch(plain, /advisory|relevo:qa-notes/);
  assert.equal(renderMessage('built', { ...NOTE_BUILT, qa_notes: [] }), plain);
});

test('Scenario: The next step for `inputs` and `policy` reaches the needs-spec message in both languages', () => {
  const base = { spec_writer: 'ana', issue: 48, title: 'Sign-in screen', missing: 'the schema file cannot be read' };
  const inputs = renderMessage('needs_spec', { ...base, reason: 'inputs' });
  assert.match(inputs, /Your next step: \/relevo:issue 48: an input of the issue is not available/);
  const policy = renderMessage('needs_spec', { ...base, reason: 'policy', missing: 'task 3.2 changes CLAUDE.md' }, 'es');
  assert.match(policy, /Tu siguiente paso: \/relevo:issue 48: una tarea necesita algo/);
  assert.match(policy, /task 3\.2 changes CLAUDE\.md/);
});

test('Scenario: The install step is missing - the message names the path, says nothing was built and says to enable the step', () => {
  const data = { assignee: 'persona-b', issue: 12, title: 'Reports', paths: 'node_modules', platform: 'web' };
  const en = renderMessage('installed_missing', data);
  assert.match(en, /\bnode_modules\b/);
  assert.match(en, /no model turns were spent/);
  assert.match(en, /Your next step: enable the step that installs the dependencies/);
  const es = renderMessage('installed_missing', data, 'es');
  assert.match(es, /no se gastó ningún turno del modelo/);
  assert.match(es, /Tu siguiente paso: activa el paso que instala las dependencias/);
  assert.throws(() => renderMessage('installed_missing', { ...data, paths: '' }), /needs "paths"/);
});

test('Scenario: An input that a person confirms - the hand-off lists it, and a build without one is as it was', () => {
  const base = { assignee: 'persona-b', issue: 31, title: 'Sign-in', tasks_done: 4, tasks_total: 4, branch: 'feature/31-sign-in', scenarios: 6 };
  const text = renderMessage('built', { ...base, inputs_to_confirm: 'RECAPTCHA_SITE_KEY (the key of the login screen)' });
  assert.match(text, /Inputs to confirm before you test: RECAPTCHA_SITE_KEY \(the key of the login screen\)/);
  assert.match(renderMessage('built', { ...base, inputs_to_confirm: 'LLAVE (la llave)' }, 'es'), /Insumos que debes confirmar antes de probar: LLAVE \(la llave\)/);
  assert.doesNotMatch(renderMessage('built', base), /Inputs to confirm/);
});

test('Scenario: Entering the wait for a shared file - the comment names the file and the issue, mentions nobody and carries the marker', () => {
  const data = { issue: 15, title: 'Settings', file: 'src/router.ts', other: 12, hours: 24 };
  const en = renderMessage('queued_shared_files', data, 'en');
  assert.match(en, /#15 "Settings" is queued/);
  assert.match(en, /`src\/router\.ts`, which #12 also names/);
  assert.match(en, /after 24 hours at the latest/);
  assert.ok(!en.includes('@'));
  assert.match(en, /<!-- relevo:shared-wait file=src%2Frouter\.ts issue=12 -->/);
  const es = renderMessage('queued_shared_files', data, 'es');
  assert.match(es, /está en cola/);
  assert.match(es, /que #12 también nombra/);
  assert.ok(!es.includes('@'));
  assert.match(es, /relevo:shared-wait/);
  assert.throws(() => renderMessage('queued_shared_files', { issue: 1, title: 'T', file: 'a' }, 'en'), /needs "other"/);
});

test('Scenario: The first issue takes too long - the hand-off lists the files it shares with issues that were not merged', () => {
  const base = { assignee: 'persona-b', issue: 15, title: 'Settings', tasks_done: 2, tasks_total: 2, branch: 'feature/15-settings', scenarios: 3, command: '/relevo:review 15', due: 'tomorrow', checklist: '- [ ] a' };
  const en = renderMessage('built', { ...base, shared_files: [{ file: 'src/router.ts', issue: 12 }, { file: 'src/nav.ts', issue: 13 }] }, 'en');
  assert.match(en, /It shares files with issues that were not merged when it started: src\/router\.ts \(#12\), src\/nav\.ts \(#13\)\./);
  assert.match(renderMessage('built', { ...base, shared_files: [{ file: 'src/router.ts', issue: 12 }] }, 'es'), /Comparte archivos con issues que aún no se fusionaban cuando empezó: src\/router\.ts \(#12\)/);
  assert.doesNotMatch(renderMessage('built', base, 'en'), /shares files/);
});

test('Scenario: Another file conflicts - the failure comment says QA passed, lists the files and that the branch was pushed without the merge', () => {
  const data = { assignee: 'persona-b', issue: 15, title: 'Settings', finding: 'Conflict with the base branch in: src/router.ts, src/nav.ts', branch: 'feature/15-settings', reason: 'conflict with the base branch', branch_state: 'pushed' };
  const en = renderMessage('build_failed', data, 'en');
  assert.match(en, /QA passed, but the base branch could not be merged into this branch cleanly/);
  assert.match(en, /src\/router\.ts, src\/nav\.ts/);
  assert.match(en, /pushed without the merge/);
  assert.match(en, /\/relevo:fix 15/);
  assert.doesNotMatch(en, /rejected it after the retries/);
  assert.match(renderMessage('build_failed', data, 'es'), /QA aprobó, pero no se pudo fusionar la rama base/);
});

test('Scenario: The merged branch fails the gate - the failure comment says the failure came after merging the base', () => {
  const data = { assignee: 'persona-b', issue: 15, title: 'Settings', finding: 'analyze: 2 errors', branch: 'feature/15-settings', reason: 'automated validation failed after merging the base branch', branch_state: 'pushed' };
  assert.match(renderMessage('build_failed', data, 'en'), /the automated checks failed after the base branch was merged/);
  assert.match(renderMessage('build_failed', data, 'es'), /tras fusionar la rama base las comprobaciones automáticas fallaron/);
});

test('Scenario: A run that stopped at a limit says so - it does not say that QA rejected it, and the work kept is the work done before the stop', () => {
  const base = { issue: 97, title: 'Screen', assignee: 'persona-a', branch: 'feature/97-x', reason: 'run limit reached', branch_state: 'kept', tasks_done: 6, tasks_total: 9,
    finding: 'the minutes limit (50) was reached after 51.2 minutes; qa-code and qa-interface did not run' };
  const en = renderMessage('build_failed', base, 'en');
  assert.match(en, /^@persona-a #97 "Screen" stopped ❌/, 'a stop that is not a QA rejection says so in the title, and fix reads that title too');
  assert.match(en, /What happened: The run stopped at a limit before it finished \(run limit reached\)\./);
  assert.match(en, /holds the work done before the stop \(6 of 9 tasks done\)/);
  assert.match(en, /qa-code and qa-interface did not run/);
  assert.doesNotMatch(en, /QA still rejected|did not approve/);
  const es = renderMessage('build_failed', base, 'es');
  assert.match(es, /Qué pasó: La ejecución se detuvo en un límite antes de terminar \(run limit reached\)\./);
  assert.match(es, /tiene el trabajo hecho antes de detenerse/);
  // The messages of QA are unchanged.
  assert.match(renderMessage('build_failed', { ...base, reason: 'QA rejected after the retries' }, 'en'), /QA still rejected it after the retries/);
});

test('Scenario: The comment of the conflict - it quotes the missing text and the next step says a person settles which wins', () => {
  const missing = 'Out of scope says "export", but the rule at CLAUDE.md:3 says "Every list must offer export"';
  const text = renderMessage('needs_spec', { ...BACK, missing, reason: 'conflict' });
  assert.match(text, /CLAUDE\.md:3/);
  assert.match(text, /decide which one wins/);
});

test('Scenario: The commit guard refuses the rules file - the comment names the policy, not a QA rejection, and the next step rewrites the issue', () => {
  const data = { assignee: 'a', issue: 48, title: 'T', finding: 'CLAUDE.md is a protected path', file: 'CLAUDE.md', branch: 'feature/48-t', reason: 'protected path in the diff', branch_state: 'unsafe' };
  const text = renderMessage('build_failed', data);
  assert.match(text, /An unattended run cannot edit a protected path|an unattended run cannot edit a protected path/);
  assert.match(text, /QA did not reject the work/);
  assert.doesNotMatch(text, /QA still rejected it after the retries/);
  assert.match(text, /Your next step: \/relevo:issue 48 \(an unattended run cannot edit that protected path/);
  assert.doesNotMatch(text, /build it again on your machine/);
  const es = renderMessage('build_failed', data, 'es');
  assert.match(es, /QA no rechazó el trabajo/);
  assert.match(es, /Tu siguiente paso: \/relevo:issue 48 \(una corrida sin supervisión no puede editar esa ruta protegida/);
});

test('Scenario: QA rejected the work - the wording is unchanged', () => {
  const text = renderMessage('build_failed', { assignee: 'a', issue: 48, title: 'T', finding: 'x', branch: 'b', reason: 'QA rejected after the retries' });
  assert.match(text, /QA still rejected it after the retries \(QA rejected after the retries\)/);
});

test('the policy next step is true for the rules file as well as for a manifest', () => {
  const text = renderMessage('needs_spec', { spec_writer: 'a', issue: 48, title: 'T', missing: 'task changes CLAUDE.md', reason: 'policy' });
  assert.match(text, /a person makes that edit/);
  assert.match(text, /only a dependency manifest can be allowed, with an Allow-paths: line/);
});

test('Scenario: Assumptions in the hand-off - the line comes before the branch, in both languages; left out when empty', () => {
  const text = renderMessage('built', { ...BUILT, assumed: '"the permission `orders.export` exists" (not in the repository: `orders.export`)' });
  assert.match(text, /Assumed, not confirmed: "the permission `orders.export` exists"/);
  assert.ok(text.indexOf('Assumed, not confirmed') < text.indexOf('Branch:'));
  assert.match(renderMessage('built', { ...BUILT, assumed: 'x' }, 'es'), /Supuesto, sin confirmar: x\nRama:/);
  assert.doesNotMatch(renderMessage('built', BUILT), /Assumed, not confirmed/);
  assert.doesNotMatch(renderMessage('built', { ...BUILT, assumed: '' }), /Assumed, not confirmed/);
});

test('Scenario: Shared code in the hand-off - after the riskiest area, in both languages; left out when empty', () => {
  const text = renderMessage('built', { ...BUILT, risk: 'the table', shared_code: 'src/components/Table.vue (modified, used by 2 files)' });
  assert.match(text, /Shared code touched: src\/components\/Table\.vue \(modified, used by 2 files\)/);
  assert.ok(text.indexOf('Riskiest area') < text.indexOf('Shared code touched'));
  assert.match(renderMessage('built', { ...BUILT, shared_code: 'a' }, 'es'), /Código compartido tocado: a/);
  assert.doesNotMatch(renderMessage('built', BUILT), /Shared code touched/);
});

// ---------- A queued issue says its position and what it waits for (issue #127)

const QUEUE_DATA = { issue: 9, title: 'Summary', active: 2, active_issues: '#3, #4', ahead: 1, typical_minutes: 38, typical_samples: 6 };

test('Scenario: Slots full, issues ahead - queued_agents says the active runs, the issues ahead and the typical build, mentioning nobody', () => {
  const en = renderMessage('queued_agents', QUEUE_DATA, 'en');
  assert.match(en, /Running or starting now: 2 \(#3, #4\)/);
  assert.match(en, /Ahead of it in the queue: 1$/m);
  assert.match(en, /Recent builds: about 38 min \(median of the last 6 builds\)/);
  assert.ok(!en.includes('@'));
  const es = renderMessage('queued_agents', QUEUE_DATA, 'es');
  assert.match(es, /En ejecución o por arrancar ahora: 2 \(#3, #4\)/);
  assert.match(es, /Delante en la cola: 1$/m);
  assert.match(es, /mediana de las últimas 6 construcciones/);
});

test('Scenario: No recent runs - a figure that is not known is written unknown and no number is put in its place', () => {
  const none = renderMessage('queued_agents', { issue: 9, title: 'Summary' }, 'en');
  assert.match(none, /Running or starting now: unknown/);
  assert.match(none, /Ahead of it in the queue: unknown/);
  assert.match(none, /Recent builds: unknown/);
  assert.doesNotMatch(none, /\d+ min/);
  // The duration is given only with its sample size.
  assert.match(renderMessage('queued_agents', { ...QUEUE_DATA, typical_samples: undefined }, 'en'), /Recent builds: unknown/);
  assert.match(renderMessage('queued_agents', { issue: 9, title: 'Summary' }, 'es'), /Recent builds|Construcciones recientes: desconocido/);
  // Zero is a figure, not a missing one.
  assert.match(renderMessage('queued_agents', { ...QUEUE_DATA, ahead: 0 }, 'en'), /Ahead of it in the queue: 0/);
});

test('Scenario: Capacity of the assignee - queued_capacity lists the built issues that wait, when they are known', () => {
  const data = { issue: 9, title: 'Summary', assignee: 'persona-b', built: 2, limit: 2 };
  assert.match(renderMessage('queued_capacity', { ...data, built_issues: '#3, #4' }, 'en'), /Built issues waiting for review: #3, #4/);
  assert.match(renderMessage('queued_capacity', { ...data, built_issues: '#3, #4' }, 'es'), /Issues construidos esperando revisión: #3, #4/);
  assert.doesNotMatch(renderMessage('queued_capacity', data, 'en'), /Built issues waiting for review:/, 'the line is dropped when the issues are not known');
});

// ---------- The comments about a run that ended without telling anyone follow the language (issue #127)

const RUN = { issue: 12, run: 'https://example.test/run/1', assignee: 'persona-b' };

test('run_failed_early: the run failed before it decided, in both languages, with the labels of the English text', () => {
  const en = renderMessage('run_failed_early', { ...RUN, job_status: 'failure' }, 'en');
  assert.equal(en, '@persona-b The run failed before it could decide what to do (job status: failure), so nothing was built. Read the log to see why: https://example.test/run/1. When the cause is fixed, apply `relevo:go` so that the cloud builds it again, or run `/relevo:go 12` on your machine.');
  const es = renderMessage('run_failed_early', { ...RUN, job_status: 'failure' }, 'es');
  assert.match(es, /^@persona-b La ejecución falló antes de poder decidir/);
  assert.match(es, /`relevo:go`.*`\/relevo:go 12`/);
  assert.doesNotMatch(renderMessage('run_failed_early', { issue: 12, job_status: 'failure', run: 'u' }, 'en'), /@/, 'nobody is mentioned when there is no assignee');
});

test('run_no_outcome situation no_result: names the job status and which limit of the runner cut it', () => {
  const base = { ...RUN, situation: 'no_result', job_status: 'success' };
  const en = renderMessage('run_no_outcome', base, 'en');
  assert.match(en, /^@persona-b The run ended without a result \(job status: success\), so nothing was built or reported\. Read the log to see why: /);
  assert.match(renderMessage('run_no_outcome', { ...base, cut: 'turns' }, 'en'), /The runner stopped it at its turn limit \(--max-turns\)\./);
  assert.match(renderMessage('run_no_outcome', { ...base, cut: 'cost' }, 'en'), /cost limit \(--max-budget-usd\)/);
  assert.match(renderMessage('run_no_outcome', { ...base, cut: 'turns' }, 'es'), /límite de turnos \(--max-turns\)/);
  assert.match(renderMessage('run_no_outcome', base, 'es'), /^@persona-b La ejecución terminó sin resultado \(estado del job: success\)/);
  assert.throws(() => renderMessage('run_no_outcome', { ...RUN, situation: 'no_result' }, 'en'), /needs "job_status"/);
});

test('run_no_outcome situation usage_limit: says that nothing is wrong with the code, in both languages', () => {
  const data = { ...RUN, situation: 'usage_limit' };
  assert.match(renderMessage('run_no_outcome', data, 'en'), /usage limit \(or the credit\) of the model account was reached, so nothing was built\. Nothing is wrong with the code\./);
  assert.match(renderMessage('run_no_outcome', data, 'es'), /límite de uso \(o el crédito\).*El código no tiene ningún problema\./);
});

test('run_no_outcome: what the rescue did with the work goes after the sentence, quoted, in both languages', () => {
  const data = { ...RUN, situation: 'usage_limit', rescue_branch: 'feature/12-x' };
  assert.match(renderMessage('run_no_outcome', { ...data, rescue_state: 'unsafe', rescue_detail: 'a protected path' }, 'en'), /The work done before the stop was not kept: a protected path$/);
  assert.match(renderMessage('run_no_outcome', { ...data, rescue_state: 'not_pushed', rescue_detail: 'push refused' }, 'es'), /no se pudo subir: push refused$/);
  assert.match(renderMessage('run_no_outcome', { ...data, rescue_state: 'existing' }, 'en'), /The branch `feature\/12-x` is on the remote with commits this run does not have, so it was not touched\.$/);
  assert.match(renderMessage('run_no_outcome', { ...data, rescue_state: 'existing' }, 'es'), /La rama `feature\/12-x` está en el remoto/);
  const long = renderMessage('run_no_outcome', { ...data, rescue_state: 'unsafe', rescue_detail: 'x'.repeat(900) }, 'en');
  assert.match(long, /truncated; see the full log/, 'a long detail is cut, the rest of the comment is not');
  assert.match(long, /Nothing is wrong with the code/);
});

test('run_no_outcome situation kept: the next step is --resume, or the branch of its own when the run was not on the issue branch', () => {
  const kept = { ...RUN, situation: 'kept', rescue_branch: 'feature/12-x' };
  const en = renderMessage('run_no_outcome', kept, 'en');
  assert.match(en, /The run stopped before it finished \(the runner cut it, or the job was cancelled or timed out\)\./);
  assert.match(en, /kept on the branch `feature\/12-x` as a work-in-progress commit\. Run `\/relevo:go 12` to continue it/);
  assert.match(en, / https:\/\/example\.test\/run\/1$/);
  assert.match(renderMessage('run_no_outcome', { ...kept, cut: 'cost' }, 'en'), /\(the runner stopped it at its cost limit \(--max-budget-usd\)\)/);
  assert.match(renderMessage('run_no_outcome', { ...kept, cut: 'turns', usage_limit: true }, 'en'), /\(the usage limit \(or the credit\) of the model account was reached\)/, 'a usage limit wins over a cut');
  const own = renderMessage('run_no_outcome', { ...kept, rescue_branch: 'rescue/feature/12-x' }, 'en');
  assert.match(own, /not on the branch of the issue, so the work is on a branch of its own/);
  assert.doesNotMatch(own, /\/relevo:fix/);
  const es = renderMessage('run_no_outcome', kept, 'es');
  assert.match(es, /Ejecuta `\/relevo:go 12` para continuarlo/);
  assert.match(renderMessage('run_no_outcome', { ...kept, rescue_branch: 'rescue/x' }, 'es'), /una rama aparte/);
  assert.throws(() => renderMessage('run_no_outcome', { ...RUN, situation: 'kept' }, 'en'), /needs "rescue_branch"/);
  assert.throws(() => renderMessage('run_no_outcome', { ...RUN, situation: 'nothing' }, 'en'), /unknown situation/);
});

// ---------- Two texts that said something other than what happened (issue #167, real-run verification)

test('Scenario: An issue about to start holds the slot - the queue line does not say that it is running', () => {
  const data = { issue: 117, title: 'Summary', active: 1, active_issues: '#116', ahead: 0 };
  assert.match(renderMessage('queued_agents', data, 'en'), /^Running or starting now: 1 \(#116\)$/m);
  assert.match(renderMessage('queued_agents', data, 'es'), /^En ejecución o por arrancar ahora: 1 \(#116\)$/m);
  assert.doesNotMatch(renderMessage('queued_agents', data, 'en'), /Running now/);
  assert.doesNotMatch(renderMessage('queued_agents', data, 'es'), /En ejecución ahora/);
});

test('Scenario: The branch holds a checkpoint / no checkpoint - kept says that ready resumes, never "from the start"', () => {
  const kept = { ...RUN, situation: 'kept', rescue_branch: 'feature/12-x' };
  const fromStart = /from the start|desde el principio/;
  const withCheckpoints = renderMessage('run_no_outcome', { ...kept, checkpoints: 2 }, 'en');
  assert.match(withCheckpoints, /Run `\/relevo:go 12` to continue it \(in the cloud, apply `relevo:go`\): it will resume from the last checkpoint \(2 saved\) and build only the pending tasks/);
  assert.match(renderMessage('run_no_outcome', { ...kept, checkpoints: 2 }, 'es'), /Ejecuta `\/relevo:go 12` para continuarlo \(en la nube, pon `relevo:go`\): va a reanudar desde el último checkpoint \(2 guardados\) y construir solo las tareas pendientes/);
  const none = renderMessage('run_no_outcome', { ...kept, checkpoints: 0 }, 'en');
  assert.match(none, /resume from the work kept on the branch \(no checkpoint was saved yet\)/);
  assert.match(renderMessage('run_no_outcome', { ...kept, checkpoints: 0 }, 'es'), /reanudar desde el trabajo guardado en la rama \(todavía no hay ningún checkpoint\)/);
  const unknown = renderMessage('run_no_outcome', kept, 'en');
  assert.match(unknown, /resume from the last point saved on the branch/);
  assert.match(renderMessage('run_no_outcome', kept, 'es'), /reanudar desde el último punto guardado en la rama/);
  [withCheckpoints, none, unknown, renderMessage('run_no_outcome', kept, 'es'), renderMessage('run_no_outcome', { ...kept, checkpoints: 2 }, 'es')]
    .forEach((text) => {
      assert.doesNotMatch(text, fromStart);
      assert.doesNotMatch(text, /--resume|--retry/, 'go with no flag chooses');
      assert.match(text, /the same command says what to do|el mismo comando dice qué hacer/, 'the case that cannot be continued is named');
    });
  // The run that was not on the branch of the issue has nothing to resume from: there "from the start" is true.
  assert.match(renderMessage('run_no_outcome', { ...kept, rescue_branch: 'rescue/feature/12-x' }, 'en'), /build from the start/);
});

// ---------- A stop that is not a QA rejection is not reported as one (issue #181)

const STOP = { assignee: 'persona-b', issue: 31, title: 'Summary', finding: 'the text of the issue changed since the last checkpoint', branch: 'feature/31-summary' };

test('Scenario: The branch already exists - the title and the line say that the run stopped, not that QA rejected the work', () => {
  const data = { ...STOP, reason: 'branch already exists', branch_state: 'existing', recovery: 'fix' };
  const en = renderMessage('build_failed', data, 'en');
  assert.match(en, /^@persona-b #31 "Summary" stopped ❌/);
  assert.match(en, /What happened: The run stopped \(branch already exists\)\. QA did not reject the work\./);
  assert.doesNotMatch(en, /failed QA|QA still rejected/);
  assert.match(en, /Your next step: \/relevo:fix 31/, 'the next step is the one of the state of the branch');
  const es = renderMessage('build_failed', data, 'es');
  assert.match(es, /^@persona-b #31 "Summary" se detuvo ❌/);
  assert.match(es, /Qué pasó: La ejecución se detuvo \(branch already exists\)\. QA no rechazó el trabajo\./);
  assert.doesNotMatch(es, /no pasó QA|QA la rechazó/);
});

test('Scenario: Other reasons of the failure path that are not a QA rejection, and one the catalog does not know', () => {
  ['issue changed after ready', 'specification invalid', 'tasks left unfinished', 'lens report invalid', 'automated validation could not run', 'a reason added to the skill later'].forEach((reason) => {
    const en = renderMessage('build_failed', { ...STOP, reason }, 'en');
    assert.match(en, /^@persona-b #31 "Summary" stopped ❌/, reason);
    assert.match(en, new RegExp(`What happened: The run stopped \\(${reason}\\)\\. QA did not reject the work\\.`), reason);
    assert.doesNotMatch(en, /failed QA|QA still rejected/, reason);
    const es = renderMessage('build_failed', { ...STOP, reason }, 'es');
    assert.match(es, /se detuvo ❌/, reason);
    assert.doesNotMatch(es, /no pasó QA|QA la rechazó/, reason);
  });
});

test('Scenario: QA rejected the work, and a comment with no reason - the title and the line are as before', () => {
  ['QA rejected after the retries', 'QA rejected: nothing the developer agent can fix', 'QA rejected: the lenses contradict each other', undefined].forEach((reason) => {
    const en = renderMessage('build_failed', { ...STOP, reason }, 'en');
    assert.match(en, /^@persona-b #31 "Summary" failed QA ❌/, String(reason));
    assert.doesNotMatch(en, /QA did not reject/, String(reason));
    const es = renderMessage('build_failed', { ...STOP, reason }, 'es');
    assert.match(es, /^@persona-b #31 "Summary" no pasó QA ❌/, String(reason));
  });
  assert.match(renderMessage('build_failed', { ...STOP, reason: 'QA rejected after the retries' }, 'en'), /What happened: QA still rejected it after the retries \(QA rejected after the retries\)\./);
  assert.match(renderMessage('build_failed', { ...STOP }, 'en'), /What happened: QA still rejected it after the retries\./);
  assert.match(renderMessage('build_failed', { ...STOP, retries_skipped: true, finding_class: 'input', reason: 'QA rejected: nothing the developer agent can fix' }, 'en'), /QA rejected it and no finding can be corrected by the developer agent, so there were no retries\./);
});

test('the stops that already had their own wording keep it and take the title of a stop', () => {
  const limit = renderMessage('build_failed', { ...STOP, reason: 'run limit reached', branch_state: 'kept' }, 'en');
  assert.match(limit, /^@persona-b #31 "Summary" stopped ❌/);
  assert.match(limit, /What happened: The run stopped at a limit before it finished \(run limit reached\)\./);
  const policy = renderMessage('build_failed', { ...STOP, reason: 'protected path in the diff', branch_state: 'unsafe', file: 'CLAUDE.md' }, 'en');
  assert.match(policy, /^@persona-b #31 "Summary" stopped ❌/);
  assert.match(policy, /QA did not reject the work/);
  assert.match(policy, /Your next step: \/relevo:issue 31/);
});

// #150: the comment of two lenses that contradict each other shows both lenses and both findings.
const contradiction = { contradiction_first_lens: 'spec', contradiction_first_finding: 'read the dialog question from `DIALOG_QUESTION`', contradiction_then_lens: 'code', contradiction_then_finding: 'the assertions on `DIALOG_QUESTION` can no longer fail' };

test('Scenario: Two lenses contradict each other - the comment names both lenses, quotes both findings and says no retry was made', () => {
  const en = renderMessage('build_failed', { ...classBase, reason: 'QA rejected: the lenses contradict each other', ...contradiction });
  assert.match(en, /What happened: QA rejected it and the findings of two lenses contradict each other, so there were no more retries \(QA rejected: the lenses contradict each other\)\./);
  assert.match(en, /the spec lens asked for “read the dialog question from `DIALOG_QUESTION`” and, once that was done, the code lens rejected it with “the assertions on `DIALOG_QUESTION` can no longer fail”/);
  const es = renderMessage('build_failed', { ...classBase, ...contradiction }, 'es');
  assert.match(es, /el lente spec pidió “read the dialog question from `DIALOG_QUESTION`” y, hecho eso, el lente code lo rechazó con “the assertions/);
  assert.match(es, /Un reintento no puede cumplir las dos cosas\./);
  assert.doesNotMatch(renderMessage('build_failed', classBase), /contradict/);
  assert.throws(() => renderMessage('build_failed', { ...classBase, contradiction_first_lens: 'spec' }), /needs all of/);
});

// ---------- The count of checkpoints agrees in number (issue #167, seen in a real Spanish run)

test('Scenario: One checkpoint is saved / Several checkpoints are saved - the Spanish count agrees in number and the English one is unchanged', () => {
  const kept = { ...RUN, situation: 'kept', rescue_branch: 'feature/12-x' };
  const es1 = renderMessage('run_no_outcome', { ...kept, checkpoints: 1 }, 'es');
  assert.match(es1, /reanudar desde el último checkpoint \(1 guardado\) y construir solo las tareas pendientes/);
  assert.doesNotMatch(es1, /1 guardados/);
  assert.match(renderMessage('run_no_outcome', { ...kept, checkpoints: 2 }, 'es'), /último checkpoint \(2 guardados\)/);
  assert.match(renderMessage('run_no_outcome', { ...kept, checkpoints: 12 }, 'es'), /último checkpoint \(12 guardados\)/);
  assert.match(renderMessage('run_no_outcome', { ...kept, checkpoints: 1 }, 'en'), /last checkpoint \(1 saved\)/);
  assert.match(renderMessage('run_no_outcome', { ...kept, checkpoints: 2 }, 'en'), /last checkpoint \(2 saved\)/);
  // The other wordings do not change.
  assert.match(renderMessage('run_no_outcome', { ...kept, checkpoints: 0 }, 'es'), /todavía no hay ningún checkpoint/);
  assert.match(renderMessage('run_no_outcome', kept, 'es'), /reanudar desde el último punto guardado en la rama/);
});

// --- split-ready-and-go: the refusals of the go label and the texts that said ready starts a build

const GO = { issue: 42, actor: 'ana' };

test('Scenario: Request by someone without write access - go_denied says go needs the permission of ready, names who applied it', () => {
  const en = renderMessage('go_denied', GO, 'en');
  assert.match(en, /only people with write access can request a build/);
  assert.match(en, /The issue stays ready/);
  assert.match(en, /Applied by: @ana/);
  assert.match(renderMessage('go_denied', GO, 'es'), /solo quienes tienen acceso de escritura pueden pedir un build/);
});

test('Scenario: Public repository - go_denied_maintainer says only a maintainer may request a build', () => {
  assert.match(renderMessage('go_denied_maintainer', GO, 'en'), /only maintainers can request a build/);
  assert.match(renderMessage('go_denied_maintainer', GO, 'es'), /solo quienes mantienen el proyecto pueden pedir un build/);
});

test('Scenario: Draft - go_needs_ready says the issue needs ready first and gives the local command', () => {
  const en = renderMessage('go_needs_ready', GO, 'en');
  assert.match(en, /not ready/);
  assert.match(en, /approve it with the ready label/);
  assert.match(en, /\/relevo:go 42/);
  assert.match(renderMessage('go_needs_ready', GO, 'es'), /apruébalo con la etiqueta ready/);
});

test('Scenario: Already building - go_building says it is being built and the build was not touched', () => {
  assert.match(renderMessage('go_building', GO, 'en'), /being built already.*not touched/);
  assert.match(renderMessage('go_building', GO, 'es'), /ya se está construyendo.*no se tocó/);
});

test('Scenario: Already built - go_already_built says so', () => {
  assert.match(renderMessage('go_already_built', { ...GO, state: 'built' }, 'en'), /already built/);
  assert.match(renderMessage('go_already_built', { ...GO, state: 'built' }, 'es'), /ya está construido/);
});

test('Scenario: A resume with the same limits after a stall - go_resume_stalled says which limits to raise', () => {
  const en = renderMessage('go_resume_stalled', GO, 'en');
  assert.match(en, /without finishing a task/);
  assert.match(en, /limits\.run_max_turns.*limits\.run_max_minutes.*limits\.run_max_cost/);
  assert.match(renderMessage('go_resume_stalled', GO, 'es'), /sin terminar ninguna tarea/);
});

test('Scenario: Failed build with code - go_use_fix says to run /relevo:fix', () => {
  assert.match(renderMessage('go_use_fix', GO, 'en'), /run `\/relevo:fix 42`/);
  assert.match(renderMessage('go_use_fix', GO, 'es'), /ejecuta `\/relevo:fix 42`/);
});

test('the refusals name nobody when the applier is unknown', () => {
  ['go_denied', 'go_needs_ready', 'go_building', 'go_already_built', 'go_use_fix', 'go_resume_stalled'].forEach((kind) => {
    assert.doesNotMatch(renderMessage(kind, { issue: 42, state: 'built' }, 'en'), /@/, kind);
  });
});

test('ready_denied says that ready approves and that both labels were removed', () => {
  assert.match(renderMessage('ready_denied', GO, 'en'), /approve an issue with ready, so the ready and go labels were removed/);
  assert.match(renderMessage('ready_denied', GO, 'es'), /se quitaron las etiquetas ready y go/);
});

test('no message tells a person that applying ready alone builds an issue', () => {
  const samples = {
    no_assignee: { issue: 42, actor: 'ana' },
    run_failed_early: { ...RUN, job_status: 'failure' },
    run_no_outcome: { ...RUN, situation: 'usage_limit' },
  };
  Object.entries(samples).forEach(([kind, data]) => {
    ['en', 'es'].forEach((language) => {
      const text = renderMessage(kind, data, language);
      assert.match(text, /relevo:go|\bgo\b/, `${kind}/${language} names the request`);
      assert.doesNotMatch(text, /(label it|márcalo como) ready (again|otra vez)\./, `${kind}/${language}`);
    });
  });
  ['usage_limit_stopped', 'no_result'].forEach((situation) => {
    const text = renderMessage('run_no_outcome', { ...RUN, situation, job_status: 'failure' }, 'en');
    assert.match(text, /apply `relevo:go` so that the cloud builds it again, or run `\/relevo:go 12` on your machine/, situation);
  });
});

test('Scenario: No assignee and nobody can be assigned - no_assignee asks to assign and request again, with no new approval', () => {
  const en = renderMessage('no_assignee', { issue: 42, actor: 'ana' }, 'en');
  assert.match(en, /@ana your next step: assign the issue .*, then apply go or run `\/relevo:go 42` on your machine\. The approval stays\./);
  const es = renderMessage('no_assignee', { issue: 42, actor: 'ana' }, 'es');
  assert.match(es, /asigna el issue .* y luego pon go o ejecuta `\/relevo:go 42` en tu máquina\. La aprobación sigue\./);
  assert.doesNotMatch(`${en}\n${es}`, /ready/);
});

test('Scenario: No assignee - assigned_for_build says who was assigned and why, in both languages', () => {
  assert.match(renderMessage('assigned_for_build', { issue: 42, actor: 'ana' }, 'en'), /^#42 had no assignee, so it was assigned to @ana, who asked for the build\./);
  assert.match(renderMessage('assigned_for_build', { issue: 42, actor: 'ana' }, 'es'), /^#42 no tenía responsable, así que se asignó a @ana, que pidió el build\./);
});

test('Scenario: Body edited days after the approval - approval_withdrawn names the approver and asks for a new approval', () => {
  const en = renderMessage('approval_withdrawn', { issue: 42, edited: 'body', approver: 'ana' }, 'en');
  assert.match(en, /^#42 was not built: its body changed after it was approved, so the approval was withdrawn and the issue is a draft again/);
  assert.match(en, /Approved by: @ana/);
  assert.match(en, /approve it with ready, then apply go or run `\/relevo:go 42`/);
  const es = renderMessage('approval_withdrawn', { issue: 42, edited: 'title and body', approver: 'ana' }, 'es');
  assert.match(es, /su título y su descripción cambiaron después de que se aprobara/);
  assert.match(es, /Aprobado por: @ana/);
  assert.match(renderMessage('approval_withdrawn', { issue: 42, edited: 'title' }, 'en'), /its title changed/);
  assert.doesNotMatch(renderMessage('approval_withdrawn', { issue: 42, edited: 'title' }, 'en'), /Approved by/, 'an unknown approver drops the line');
  assert.throws(() => renderMessage('approval_withdrawn', { issue: 42, edited: 'labels' }, 'en'), /unknown edit/);
});

test('Scenario: A note from the bugs lens - the hand-off names the lens, shows how many notes there are and carries the label in the marker', () => {
  const notes = [{ lens: 'bugs', text: 'CONFIRMED: a valid zero is replaced by the default.' }, { lens: 'bugs', text: 'PLAUSIBLE: a reset can be called twice.' }];
  const en = renderMessage('built', { ...NOTE_BUILT, qa_notes: notes });
  assert.match(en, /QA left 2 advisory notes for you \(bugs: CONFIRMED: a valid zero is replaced by the default\.; bugs: PLAUSIBLE: a reset can be called twice\.\); they are in the checklist\./);
  const marker = /<!-- relevo:qa-notes (\[.*\]) -->/.exec(en);
  assert.deepEqual(JSON.parse(marker[1]).map((n) => n.lens), ['bugs', 'bugs']);
  assert.match(JSON.parse(marker[1])[0].text, /^CONFIRMED: /);
});

const PARTIAL = { ...FAILED, branch_state: 'unsafe', reason: 'outside the platform', finding: 'docs/x.md  outside the platform', pushed_groups: '1-3', refused_group: 4, of_groups: 4, refused_path: 'docs/x.md', refused_reason: 'outside the platform', allow_line: 'Allow-paths: docs/x.md' };

test('Scenario: Group 4 of 4 refused after three pushed - the comment names the groups, the path and go, which continues', () => {
  const en = renderMessage('build_failed', PARTIAL);
  assert.match(en, /groups 1-3 of 4 pushed as checkpoints; group 4 was NOT pushed/);
  assert.match(en, /uncommitted in the worktree of the run/);
  assert.match(en, /Refused path: docs\/x\.md \(outside the platform\)/);
  assert.match(en, /Allow-paths: docs\/x\.md/);
  assert.match(en, /Your next step: \/relevo:go 31 \(/);
  assert.doesNotMatch(en, /--retry|relevo:fix|nothing was pushed|BRANCH.*NOT pushed|was NOT pushed \(a possible/);
  const es = renderMessage('build_failed', PARTIAL, 'es');
  assert.match(es, /subidos como checkpoints los grupos 1-3 de 4; el grupo 4 NO se subió/);
  assert.match(es, /Ruta rechazada: docs\/x\.md/);
  assert.match(es, /Allow-paths: docs\/x\.md/);
  assert.match(es, /Tu siguiente paso: \/relevo:go 31 \(/);
  assert.doesNotMatch(es, /--retry|relevo:fix|no se subió nada/);
});

test('Scenario: The first checkpoint is refused - nothing was pushed, so the comment is the one it always was', () => {
  const { pushed_groups, refused_group, of_groups, refused_path, refused_reason, allow_line, ...first } = PARTIAL;
  const en = renderMessage('build_failed', first);
  assert.match(en, /was NOT pushed/);
  assert.match(en, /nothing was pushed, so there is no branch to fix/);
  assert.doesNotMatch(en, /\/relevo:fix/);
});

test('Scenario: A refusal that no Allow-paths line can fix - no Allow-paths line, still go for the pushed groups', () => {
  const { allow_line, ...restricted } = { ...PARTIAL, reason: 'restricted file in the diff', refused_path: '.env', refused_reason: 'restricted file' };
  const en = renderMessage('build_failed', restricted);
  assert.doesNotMatch(en, /Allow-paths/);
  assert.match(en, /Refused path: \.env \(restricted file\)/);
  assert.match(en, /Your next step: \/relevo:go 31 \(/);
});

test('a partial push after a protected-path refusal does not claim that nothing was pushed', () => {
  const en = renderMessage('build_failed', { ...PARTIAL, reason: 'protected path in the diff' });
  assert.doesNotMatch(en, /nothing was pushed/);
  assert.match(en, /groups 1-3 of 4 pushed/);
});

test('Scenario: a project with no GitHub - local true leaves every mention out and needs no assignee or spec writer', () => {
  const failed = renderMessage('build_failed', { local: true, issue: 1, title: 'Counter', finding: 'f', branch: 'b' });
  assert.doesNotMatch(failed, /@/);
  assert.match(failed, /^#1 "Counter" failed QA/);
  const back = renderMessage('needs_spec', { local: true, issue: 1, title: 'Counter', missing: 'x' }, 'es');
  assert.doesNotMatch(back, /@/);
  assert.match(back, /^#1 "Counter" regresa contigo/);
  assert.match(renderMessage('built', { local: true, issue: 1, title: 'Counter', tasks_done: 1, tasks_total: 1, branch: 'b', scenarios: 2 }), /^#1 "Counter" is built/);
});

test('without local, a missing assignee is still an error and the mention stays', () => {
  assert.throws(() => renderMessage('build_failed', { issue: 1, title: 'Counter', finding: 'f', branch: 'b' }), /needs "assignee"/);
  assert.match(renderMessage('build_failed', { assignee: 'ana', issue: 1, title: 'Counter', finding: 'f', branch: 'b' }), /^@ana #1/);
});

// --- resume-a-cut-build: a build that stopped before it finished says how to continue it ---
const LIMIT_STOP = { issue: 97, title: 'Screen', assignee: 'persona-a', branch: 'feature/97-x', reason: 'run limit reached', branch_state: 'kept', tasks_done: 4, tasks_total: 9,
  finding: 'the minutes limit (50) was reached after 51.2 minutes; qa-code did not run' };

test('Scenario: A run stopped at a limit - the next step is --resume with the tasks done, the cloud way, and no word of QA rejecting', () => {
  const en = renderMessage('build_failed', LIMIT_STOP, 'en');
  assert.match(en, /\(4 of 9 tasks done\)/);
  assert.match(en, /Your next step: \/relevo:go 97 \(it continues the build from where it stopped/);
  assert.match(en, /apply relevo:go/);
  assert.doesNotMatch(en, /Your next step: \/relevo:fix/);
  assert.doesNotMatch(en, /QA still rejected|did not approve/);
  const es = renderMessage('build_failed', LIMIT_STOP, 'es');
  assert.match(es, /\(4 de 9 tareas hechas\)/);
  assert.match(es, /Tu siguiente paso: \/relevo:go 97/);
});

test('Scenario: QA rejected the work - the next step is fix, as before', () => {
  assert.match(renderMessage('build_failed', { ...LIMIT_STOP, reason: 'QA rejected after the retries' }, 'en'), /Your next step: \/relevo:fix 97/);
  assert.match(renderMessage('build_failed', { ...LIMIT_STOP, reason: 'QA rejected after the retries' }, 'es'), /Tu siguiente paso: \/relevo:fix 97/);
  // Tasks left unfinished were never judged, so that stop is continued.
  assert.match(renderMessage('build_failed', { ...LIMIT_STOP, reason: 'tasks left unfinished' }, 'en'), /Your next step: \/relevo:go 97/);
});

test('a limit stop whose tasks are not known names the next step without a figure', () => {
  const { tasks_done, tasks_total, ...unknown } = LIMIT_STOP;
  const en = renderMessage('build_failed', unknown, 'en');
  assert.match(en, /Your next step: \/relevo:go 97/);
  assert.doesNotMatch(en, /tasks done/);
});

test('Scenario: A resume that made no progress - the comment says that resuming again will not help, names the limits and carries the marker', () => {
  const data = { ...LIMIT_STOP, stalled: true, limit_turns: 100, limit_minutes: 50, limit_cost: 5 };
  const en = renderMessage('build_failed', data, 'en');
  assert.match(en, /resumed run finished no task, so resuming again will not help/);
  assert.match(en, /limits\.run_max_turns \(100\).*limits\.run_max_minutes \(50\).*limits\.run_max_cost \(5\)/);
  assert.match(en, /split the issue/);
  assert.doesNotMatch(en, /--resume/);
  assert.match(en, /<!-- relevo:stalled \{"turns":100,"minutes":50,"cost":5\} -->$/);
  assert.match(renderMessage('build_failed', data, 'es'), /no terminó ninguna tarea, así que reanudar de nuevo no ayudará/);
  assert.throws(() => renderMessage('build_failed', { ...LIMIT_STOP, stalled: true }, 'en'), /needs "limit_turns"/);
  assert.doesNotMatch(renderMessage('build_failed', LIMIT_STOP, 'en'), /relevo:stalled/, 'a resume that did progress writes no marker');
});

test('Scenario: Stopped by time with turns and cost off - the comment names only the time limit and the marker keeps none', () => {
  const data = { ...LIMIT_STOP, stalled: true, limit_turns: 'none', limit_minutes: 50, limit_cost: 'none' };
  const en = renderMessage('build_failed', data, 'en');
  assert.match(en, /raise limits\.run_max_minutes \(50\) in relevo\.yml/);
  assert.doesNotMatch(en, /run_max_turns|run_max_cost|\bnone\b(?![^<]*-->)/);
  assert.match(en, /<!-- relevo:stalled \{"turns":"none","minutes":50,"cost":"none"\} -->$/);
  assert.match(renderMessage('build_failed', data, 'es'), /sube limits\.run_max_minutes \(50\) en relevo\.yml/);
  const one = renderMessage('build_failed', { ...data, limit_turns: 100 }, 'en');
  assert.match(one, /limits\.run_max_turns \(100\) or limits\.run_max_minutes \(50\)/);
});

test('Scenario: A refused resume with turns and cost off - go_resume_stalled names only the limits that can be raised', () => {
  const en = renderMessage('go_resume_stalled', { ...GO, raise: 'run_max_minutes' }, 'en');
  assert.match(en, /raise limits\.run_max_minutes in relevo\.yml/);
  assert.doesNotMatch(en, /run_max_turns|run_max_cost/);
});

test('Scenario: A run cut by the runner on the branch of the issue - the next step is --resume, and a branch of its own keeps the old text', () => {
  const kept = { ...RUN, situation: 'kept', rescue_branch: 'feature/12-x' };
  const en = renderMessage('run_no_outcome', kept, 'en');
  assert.match(en, /Run `\/relevo:go 12` to continue it/);
  assert.doesNotMatch(en, /\/relevo:fix/);
  assert.match(renderMessage('run_no_outcome', kept, 'es'), /Ejecuta `\/relevo:go 12` para continuarlo/);
  const own = renderMessage('run_no_outcome', { ...kept, rescue_branch: 'rescue/feature/12-x' }, 'en');
  assert.doesNotMatch(own, /--resume/);
});

test('the stop after the retries of a usage limit says --resume continues from the branch that kept the work', () => {
  const data = { ...RUN, situation: 'usage_limit_stopped', rescue_state: 'kept', rescue_branch: 'feature/12-x', max: 3 };
  assert.match(renderMessage('run_no_outcome', data, 'en'), /`\/relevo:go 12` continues from it/);
});

// ---------- the record of QA in the closing comment

const RECORD = { rounds: [{ gate: 'green', blocking: [{ lens: 'security', class: 'fixable', text: 'The token is logged' }], advisory: 2 }], withText: true };
const FIX_DATA = { issue: 31, title: 'Totals', summary: 'the total counts each client once', qa: 'QA PASSED', commit: 'abc1234', iteration: 1, state: 'built' };
const FAILED_DATA = { assignee: 'ana', issue: 31, title: 'Totals', finding: 'x', branch: 'feature/31-totals' };
const markerOf = (text) => JSON.parse(/^<!-- relevo:qa-record (.*) -->$/m.exec(text)[1]);
const without = (text) => text.split('\n').filter((l) => !l.startsWith('<!-- relevo:qa-record')).join('\n');

test('Scenario: A built issue - built, build_failed and fix_done carry the marker and their visible text is the same', () => {
  for (const language of ['en', 'es']) {
    for (const [kind, data, command, passed] of [['built', BUILT, 'go', true], ['build_failed', FAILED_DATA, 'go', false], ['fix_done', FIX_DATA, 'fix', true]]) {
      const plain = renderMessage(kind, data, language);
      assert.doesNotMatch(plain, /qa-record/);
      assert.equal(renderMessage(kind, { ...data, qa_record: { rounds: [] } }, language), plain);
      const text = renderMessage(kind, { ...data, qa_record: RECORD }, language);
      assert.equal(without(text), plain);
      assert.deepEqual([markerOf(text).command, markerOf(text).passed, markerOf(text).rounds.length], [command, passed, 1]);
    }
  }
});

test('a build that failed on the integration of the base branch says that QA passed', () => {
  for (const reason of ['conflict with the base branch', 'automated validation failed after merging the base branch']) {
    assert.equal(markerOf(renderMessage('build_failed', { ...FAILED_DATA, reason, qa_record: RECORD })).passed, true);
  }
  assert.equal(markerOf(renderMessage('build_failed', { ...FAILED_DATA, reason: 'QA rejected after the retries', qa_record: RECORD })).passed, false);
});

test('Scenario: A defect - fix_done says the kind of the correction and records it; none leaves the comment as it was', () => {
  const words = { defect: ['a defect', 'un defecto'], 'spec-gap': ['a gap in the specification', 'un vacío de la especificación'], change: ['a change of mind', 'un cambio de idea'], integration: ['an integration', 'una integración'], unfinished: ['the completion of unfinished work', 'completar trabajo sin terminar'] };
  for (const [kind, [en, es]] of Object.entries(words)) {
    assert.ok(renderMessage('fix_done', { ...FIX_DATA, kind }).includes(`\nKind of correction: ${en}\n`));
    assert.ok(renderMessage('fix_done', { ...FIX_DATA, kind }, 'es').includes(`\nTipo de corrección: ${es}\n`));
    assert.equal(markerOf(renderMessage('fix_done', { ...FIX_DATA, kind, qa_record: RECORD })).kind, kind);
  }
  assert.throws(() => renderMessage('fix_done', { ...FIX_DATA, kind: 'typo' }), /unknown kind "typo"/);
  assert.doesNotMatch(renderMessage('fix_done', FIX_DATA), /Kind of correction/);
  assert.equal(markerOf(renderMessage('fix_done', { ...FIX_DATA, qa_record: RECORD })).kind, undefined);
});

test('Scenario: Recording fails - render-message reads qa_log, keeps no text for a public or unknown trust, and adds nothing when the log is unreadable', () => {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-msg-'));
  const log = join(dir, 'qa.jsonl');
  writeFileSync(log, `${JSON.stringify(RECORD.rounds[0])}\n`);
  const cli = new URL('../scripts/render-message.mjs', import.meta.url).pathname;
  // `built` asks the tracker for the hand-off time: this `gh` answers nothing, so no test run reaches a real one.
  writeFileSync(join(dir, 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const env = { ...process.env, PATH: `${dir}:${process.env.PATH}` };
  const render = (data, trust) => {
    const config = join(dir, 'relevo.yml');
    if (trust) writeFileSync(config, `trust: ${trust}\nlimits:\n  run_max_cost: 5\nplatforms:\n  app:\n    path: .\n    stack: flutter\n    targets: [android]\n`);
    const r = spawnSync('node', [cli, 'built', '--config', trust ? config : join(dir, 'none.yml'), '--language', 'en'], { cwd: dir, env, encoding: 'utf8', input: JSON.stringify(data) });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trimEnd();
  };
  assert.equal(markerOf(render({ ...BUILT, qa_log: log }, 'private-team')).rounds[0].blocking[0].text, 'The token is logged');
  for (const trust of ['public', null]) assert.doesNotMatch(render({ ...BUILT, qa_log: log }, trust), /token is logged/);
  const plain = render(BUILT, 'private-team');
  assert.equal(render({ ...BUILT, qa_log: join(dir, 'missing') }, 'private-team'), plain);
  assert.equal(render({ ...BUILT, qa_record: RECORD }, 'private-team'), plain);
});

// --- resume-adopts-stranded-work: a refused first checkpoint of a local build keeps its work, and --resume adopts it ---
const STRANDED = { assignee: 'persona-a', issue: 31, title: 'Docs', branch: 'feature/31-docs', finding: 'docs/x.md  outside the platform', reason: 'outside the platform', branch_state: 'unsafe',
  stranded: true, refused_group: 1, of_groups: 3, refused_path: 'docs/x.md', refused_reason: 'outside the platform', allow_line: 'Allow-paths: docs/x.md' };

test('Scenario: The first checkpoint is refused for a path Allow-paths can allow - the comment recommends --resume, names the line, and never says to build again', () => {
  const en = renderMessage('build_failed', STRANDED);
  assert.match(en, /was NOT pushed: the first checkpoint was refused and its work stays uncommitted in the worktree of the run, where it is kept/);
  assert.match(en, /Refused path: docs\/x\.md \(outside the platform\)/);
  assert.match(en, /Allow-paths: docs\/x\.md/);
  assert.match(en, /Your next step: \/relevo:go 31/);
  assert.doesNotMatch(en, /--retry|build it again|nothing was pushed, so there is no branch to fix/);
  const es = renderMessage('build_failed', STRANDED, 'es');
  assert.match(es, /NO se subió: el primer checkpoint fue rechazado/);
  assert.match(es, /Tu siguiente paso: \/relevo:go 31/);
  assert.doesNotMatch(es, /--retry|de nuevo|no se subió nada/);
});

test('Scenario: The first checkpoint is refused for a hard-protected path - the comment explains the step of the person', () => {
  const { allow_line, ...hard } = { ...STRANDED, reason: 'protected path in the diff', refused_path: '.relevo/stacks/x.md', refused_reason: 'protected path' };
  const en = renderMessage('build_failed', hard);
  assert.match(en, /a person makes that edit on the base branch and reverts the change in the worktree, then runs \/relevo:go 31/);
  assert.doesNotMatch(en, /Allow-paths|--retry|build it again/);
  assert.match(renderMessage('build_failed', hard, 'es'), /una persona hace esa edición en la rama base y revierte el cambio en el worktree/);
});

test('a restricted file, a marker or a credential in the first checkpoint is never adopted, and the comment says so', () => {
  const { allow_line, ...never } = { ...STRANDED, reason: 'restricted file in the diff', refused_path: '.env', refused_reason: 'restricted file' };
  const en = renderMessage('build_failed', never);
  assert.match(en, /is never adopted/);
  assert.doesNotMatch(en, /Allow-paths|--retry|build it again/);
  assert.match(renderMessage('build_failed', never, 'es'), /nunca se adopta/);
});

test('without the stranded mark (a cloud run) the comment stays as it is, and a partial push still wins', () => {
  const { stranded, ...cloud } = STRANDED;
  assert.match(renderMessage('build_failed', cloud), /nothing was pushed, so there is no branch to fix/);
  assert.match(renderMessage('build_failed', { ...STRANDED, pushed_groups: '1-2' }), /Your next step: \/relevo:go 31 \(the pushed groups are on the branch/);
});

test('Scenario: What is missing is a list - one point per line, in both languages, with a ";" inside a point kept whole', () => {
  const missing = 'task "1.1 A" changes CLAUDE.md, a protected path; Allow-paths: never allows it, so a person makes that edit\nan answer to the open question "Which one?"';
  const en = renderMessage('needs_spec', { ...BACK, missing });
  assert.match(en, /What is missing:\n- task "1\.1 A" changes CLAUDE\.md, a protected path; Allow-paths: never allows it, so a person makes that edit\n- an answer to the open question "Which one\?"\n\nYour next step/);
  assert.match(renderMessage('needs_spec', { ...BACK, missing }, 'es'), /Qué falta:\n- task "1\.1 A".*\n- an answer to the open question/);
});

test('Scenario: What is missing is long - every point whole, no truncation note', () => {
  const points = Array.from({ length: 12 }, (_, i) => `point ${i} ${'x'.repeat(80)}`);
  const text = renderMessage('needs_spec', { ...BACK, missing: points.join('\n') });
  points.forEach((p) => assert.ok(text.includes(`- ${p}\n`) || text.includes(`- ${p}`), p));
  assert.doesNotMatch(text, /truncated/);
});

test('missing with no line break, or a single point, is one whole line of the list', () => {
  const one = 'y'.repeat(900);
  const text = renderMessage('needs_spec', { ...BACK, missing: one });
  assert.ok(text.includes(`What is missing:\n- ${one}\n\nYour next step`));
  assert.doesNotMatch(text, /truncated/);
});

test('Scenario: The next step is long - the line is whole in English and Spanish, the detail stays shortened', () => {
  const command = `/relevo:fix 31 ${'z'.repeat(500)}`;
  const finding = 'f'.repeat(600);
  ['en', 'es'].forEach((lang) => {
    const text = renderMessage('build_failed', { ...FAILED, command, finding }, lang);
    assert.ok(text.includes(command), `${lang}: next step whole`);
    assert.match(text, /truncated; see the full log/, `${lang}: the finding is still shortened`);
    assert.ok(!text.includes(finding));
  });
});

test('Scenario: Go - the failure comment carries the notice of the local instance whole, and no line without it', () => {
  const base = { assignee: 'persona-b', issue: 31, title: 'T', finding: 'tests failed', branch: 'feature/31-x' };
  [['en', 'declared'], ['es', 'declared'], ['en', 'manual'], ['es', 'manual']].forEach(([language, kind]) => {
    const note = noticeFor({ stack: 'supabase', review: kind === 'declared' ? { prepare: 'x' } : {}, receipt: { commands: [{ name: 'test', exit_code: 1 }] }, language });
    assert.ok(renderMessage('build_failed', { ...base, instance_note: note }, language).split('\n').includes(note), `${language} ${kind}`);
  });
  assert.doesNotMatch(renderMessage('build_failed', base), /outdated/);
});

test('Scenario: An approved issue is edited - approval_withdrawn_on_edit names the editor, the approver and the next step', () => {
  const en = renderMessage('approval_withdrawn_on_edit', { issue: 42, edited: 'body', editor: 'eva', approver: 'ana' }, 'en');
  assert.match(en, /^The body of #42 was edited by @eva after @ana approved it, so the approval was withdrawn and the issue is a draft again\./);
  assert.match(en, /approve it with ready, then apply go or run `\/relevo:go 42`/);
  assert.doesNotMatch(en, /was not built/);
  const es = renderMessage('approval_withdrawn_on_edit', { issue: 42, edited: 'title and body', editor: 'eva', approver: 'ana' }, 'es');
  assert.match(es, /^El título y la descripción de #42 se editaron por @eva después de que @ana lo aprobara/);
  assert.match(es, /apruébalo con ready/);
  assert.match(renderMessage('approval_withdrawn_on_edit', { issue: 42, edited: 'title', editor: 'eva' }, 'en'), /edited by @eva after it was approved/, 'an unknown approver is left out');
  assert.throws(() => renderMessage('approval_withdrawn_on_edit', { issue: 42, edited: 'labels', editor: 'eva' }, 'en'), /unknown edit/);
  assert.throws(() => renderMessage('approval_withdrawn_on_edit', { issue: 42, edited: 'body' }, 'en'), /needs "editor"/);
});

test('Scenario: A files project names no remote - in English and in Spanish, whatever the branch and the stop', () => {
  const base = { local: true, issue: 4, title: 'Counter', finding: 'f', branch: 'feature/4-counter' };
  const stops = [
    { branch_state: 'existing', reason: 'branch already exists' },
    { branch_state: 'not_pushed', reason: 'profile not resolved' },
    { branch_state: 'unsafe', reason: 'possible credential or temporary marker in the diff' },
    { branch_state: 'unsafe', reason: 'protected path in the diff' },
    { branch_state: 'unsafe', reason: 'outside the platform', pushed_groups: '1-2', of_groups: 3, refused_group: 3 },
    { branch_state: 'unsafe', reason: 'protected path in the diff', stranded: true, refused_path: 'CLAUDE.md' },
    { branch_state: 'unsafe', reason: 'outside the platform', stranded: true, allow_line: 'Allow-paths: a.txt' },
    { branch_state: 'pushed', reason: 'conflict with the base branch' },
    { branch_state: 'pushed', reason: 'automated validation failed after merging the base branch' },
  ];
  for (const stop of stops) {
    for (const language of ['en', 'es']) {
      const text = renderMessage('build_failed', { ...base, ...stop }, language);
      assert.doesNotMatch(text, /remote|remoto|push|subi|subió|sube\b/i, `${language} ${JSON.stringify(stop)}`);
      assert.match(text, /feature\/4-counter/);
    }
  }
  assert.match(renderMessage('build_failed', { ...base, ...stops[0] }), /The branch feature\/4-counter already existed, so it was not touched; the state did not advance\./);
  assert.match(renderMessage('build_failed', { ...base, ...stops[0] }, 'es'), /La rama feature\/4-counter ya existía, así que no se tocó; el estado no avanzó\./);
  // A run on GitHub with no login mentions nobody and still has a remote.
  assert.match(renderMessage('build_failed', { ...base, ...stops[1], remote: true }), /was not pushed/);
});

test('Scenario: A files project names no remote - render-message knows it from relevo.yml, with no `local` from the caller', () => {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-files-msg-'));
  const config = join(dir, 'relevo.yml');
  writeFileSync(config, 'tracker: files\ngit_provider: local\nplatforms:\n  app:\n    stack: node\n    path: .\nlimits:\n  run_max_cost: 5\n');
  const data = { issue: 4, title: 'Counter', finding: 'f', branch: 'feature/4-counter', branch_state: 'existing' };
  const r = spawnSync('node', [new URL('../scripts/render-message.mjs', import.meta.url).pathname, 'build_failed', '--config', config], { cwd: dir, encoding: 'utf8', input: JSON.stringify(data) });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /already existed, so it was not touched/);
  assert.doesNotMatch(r.stdout, /remote|push|@/);
});

test('Scenario: A stop at a limit says that QA did not judge - in both languages, with a remote and in a files project, whatever became of the branch', () => {
  const states = [
    {},
    { branch_state: 'pushed' },
    { branch_state: 'unsafe' },
    { branch_state: 'not_pushed' },
    { branch_state: 'existing' },
    { branch_state: 'unsafe', pushed_groups: '1', refused_group: 2 },
    { branch_state: 'unsafe', stranded: true },
    { stalled: true, limit_turns: 'none', limit_minutes: 50, limit_cost: 'none' },
  ];
  for (const extra of states) {
    for (const where of [{}, { local: true }]) {
      const values = { ...LIMIT_STOP, ...extra, ...where };
      const label = JSON.stringify({ ...extra, ...where });
      assert.match(renderMessage('build_failed', values, 'en'), /^What happened: .*QA did not judge the work\.$/m, label);
      assert.match(renderMessage('build_failed', values, 'es'), /^Qué pasó: .*QA no juzgó el trabajo\.$/m, label);
    }
  }
  // Only a stop at a limit says it: QA did judge the work it rejected.
  const rejected = { ...LIMIT_STOP, reason: 'QA rejected after the retries' };
  assert.doesNotMatch(renderMessage('build_failed', rejected, 'en'), /did not judge/);
  assert.doesNotMatch(renderMessage('build_failed', rejected, 'es'), /no juzgó/);
});

test('Scenario: A stop at a limit after a verdict of QA - neither after a rejection nor after a pass does it say that QA did not judge', () => {
  const rejection = { lens: 'code', class: 'fixable', text: 'No test' };
  const gate = { gate: 'red', advisory: 0, blocking: [] };
  const judged = {
    'a rejection': { qa_record: { rounds: [{ gate: 'green', advisory: 0, blocking: [rejection] }] } },
    'a pass': { qa_record: { rounds: [{ gate: 'green', advisory: 0, blocking: [] }] } },
    'a pass with notes only': { qa_record: { rounds: [{ gate: 'green', advisory: 2, blocking: [] }] } },
    'a rejection and then a red gate': { qa_record: { rounds: [{ gate: 'green', advisory: 0, blocking: [rejection] }, gate] } },
    'a report that was never added up': { lens_verdict: true },
    'a report that was never added up, as text': { lens_verdict: 'true', qa_record: { rounds: [gate] } },
  };
  const unjudged = { 'red gates only': { qa_record: { rounds: [gate, gate] } }, 'no record': {}, 'no verdict': { lens_verdict: false } };
  for (const [language, sentence, stopped] of [['en', /did not judge/, /before it finished \(run limit reached\)\.$/m], ['es', /no juzgó/, /antes de terminar \(run limit reached\)\.$/m]]) {
    for (const [name, extra] of Object.entries(judged)) {
      const text = renderMessage('build_failed', { ...LIMIT_STOP, ...extra }, language);
      assert.doesNotMatch(text, sentence, `${language}: ${name}`);
      assert.match(text, stopped, `${language}: ${name}`);
    }
    for (const [name, extra] of Object.entries(unjudged)) assert.match(renderMessage('build_failed', { ...LIMIT_STOP, ...extra }, language), sentence, `${language}: ${name}`);
  }
});

test('Scenario: A stop at a limit after a verdict of QA - render-message knows it from the QA record of the run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-limit-msg-'));
  const cli = new URL('../scripts/render-message.mjs', import.meta.url).pathname;
  const render = (rounds) => {
    const log = join(dir, 'qa.jsonl');
    writeFileSync(log, rounds.map((r) => `${JSON.stringify(r)}\n`).join(''));
    const r = spawnSync('node', [cli, 'build_failed', '--language', 'en'], { cwd: dir, encoding: 'utf8', input: JSON.stringify({ ...LIMIT_STOP, qa_log: log }) });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  assert.doesNotMatch(render(RECORD.rounds), /did not judge/);
  assert.match(render([{ gate: 'red', advisory: 0, blocking: [] }]), /did not judge the work/);
});

test('GLOSSARY Resume - a changed text stops a build from its branch, and uncommitted work of a worktree is continued once it is approved', () => {
  const glossary = readFileSync(new URL('../GLOSSARY.md', import.meta.url), 'utf8');
  const resume = /^\*\*Resume\*\*:\n(.*)$/m.exec(glossary)[1];
  assert.match(resume, /only while the text of the issue is the one its branch was built from\./);
  assert.match(resume, /uncommitted work kept in a worktree: it is continued with a changed text once that text is approved\.$/);
  assert.doesNotMatch(resume, /even when the text of the issue changed/);
});

test('checkpoints on the branch with no complete group: the comment says partial work is there, not that it was not pushed', () => {
  const { pushed_groups, refused_group, of_groups, ...rest } = PARTIAL;
  for (const [language, expected, denied] of [['en', /has partial work pushed as checkpoints/, /was NOT pushed|nothing was pushed/], ['es', /tiene parte del trabajo subido como checkpoints/, /NO se subió|no se subió nada/]]) {
    const text = renderMessage('build_failed', { ...rest, partial_work: true }, language);
    assert.match(text, expected);
    assert.doesNotMatch(text, denied);
  }
});
