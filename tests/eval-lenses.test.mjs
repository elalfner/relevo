import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, loadCases, selectCases, estimate, evaluate, stubRunner, lensPrompt, readLens, judge, confirmedOf, casePrompt } from '../scripts/lib/lens-eval.mjs';

const run = (args, opts = {}) => spawnSync(process.execPath, ['scripts/eval-lenses.mjs', ...args], { encoding: 'utf8', input: '', ...opts });

test('npm test never runs the evaluation', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.equal(pkg.scripts.test, 'node --test');
  for (const f of readdirSync('tests').filter((n) => n.endsWith('.test.mjs') && n !== 'eval-lenses.test.mjs')) {
    assert.ok(!/eval-lenses\.mjs/.test(readFileSync(join('tests', f), 'utf8')), `${f} runs the evaluation`);
  }
});

test('without --dry-run and without confirmation it spends nothing', () => {
  const r = run(['--lens', 'code']);
  assert.equal(r.status, 3);
  assert.match(r.stderr, /Nothing was spent/);
  assert.match(r.stdout, /Estimated/);
});

test('it rejects an unknown option or lens', () => {
  assert.equal(run(['--nope']).status, 2);
  assert.equal(run(['--lens', 'style', '--dry-run']).status, 2);
});

test('a dry run writes a dated report and spends nothing', () => {
  const out = mkdtempSync(join(tmpdir(), 'lens-eval-test-'));
  const r = run(['--dry-run', '--out', out, '--price-in', '3', '--price-out', '15']);
  assert.equal(r.status, 0, r.stderr);
  const files = readdirSync(out);
  assert.ok(files.some((f) => /^lens-evaluation-\d{4}-\d{2}-\d{2}-dry-run\.md$/.test(f)));
  const md = readFileSync(join(out, files.find((f) => f.endsWith('.md'))), 'utf8');
  assert.match(md, /dry run/);
  assert.match(md, /\| code \| 5\/5 \| 0\/5 \| 0\.00 \|/);
  assert.match(md, /USD/);
});

test('the report counts misses and false positives', async () => {
  const opts = parseArgs(['--lens', 'code,security']);
  const cases = selectCases(loadCases(), opts);
  const runner = stubRunner({ cases, miss: ['code/flutter/state-update-after-await'], falsePositive: ['security/laravel/unescaped-output'] });
  const result = await evaluate(cases, opts, runner);
  assert.equal(result.per.code.found, 4);
  assert.equal(result.per.security.falsePositives, 1);
  assert.equal(result.per.security.found, cases.filter((c) => c.meta.lens === 'security').length);
});

test('the time of each run is measured per lens and shown in the report', async () => {
  const opts = parseArgs(['--lens', 'code,security']);
  const cases = selectCases(loadCases(), opts);
  let t = 0;
  const clock = () => (t += 2000); // every run appears to take 2 seconds
  const result = await evaluate(cases, opts, stubRunner({ cases }), process.cwd(), clock);
  const nCode = cases.filter((c) => c.meta.lens === 'code').length;
  assert.equal(result.per.code.seconds, nCode * 2 * 2);
  assert.equal(result.totalSeconds, cases.length * 2 * 2);
  const { renderReport } = await import('../scripts/lib/lens-eval.mjs');
  const md = renderReport(result, opts, estimate(cases, opts), '2026-11-04');
  assert.match(md, /Time \(s\)/);
  assert.match(md, new RegExp(`Total time: ${(cases.length * 4).toFixed(1)} s`));
});

test('options are recorded and change the prompt', () => {
  const opts = parseArgs(['--without-rule', 'Untrusted', '--with-skill', 'README.md', '--cases', 'flutter']);
  assert.equal(opts.withoutRule, 'Untrusted');
  const body = readLens('code').body;
  const text = lensPrompt(body, opts);
  assert.ok(!/untrusted/i.test(text.split('## Additional skill')[0]));
  assert.match(text, /## Additional skill/);
  assert.ok(selectCases(loadCases(), opts).every((c) => c.meta.stack === 'flutter'));
});

test('the estimate counts a bad and a good run per case', () => {
  const opts = parseArgs(['--price-in', '3', '--price-out', '15']);
  const cases = selectCases(loadCases(), opts);
  const e = estimate(cases, opts);
  assert.equal(e.runs, cases.length * 2);
  assert.ok(e.usd > 0);
  assert.equal(estimate(cases, parseArgs([])).usd, null);
});

test('a verdict counts as found only with the expected finding', () => {
  const expected = { finding: 'mounted|async gap' };
  assert.deepEqual(judge('QA REJECTED\n1. no mounted check', expected), { rejected: true, matched: true });
  assert.deepEqual(judge('QA REJECTED\n1. naming', expected), { rejected: true, matched: false });
  assert.deepEqual(judge('QA PASSED', expected), { rejected: false, matched: false });
});

test('the budget of each call can be lowered, and must be a number above zero', () => {
  assert.equal(parseArgs([]).maxBudgetUsd, 1);
  assert.equal(parseArgs(['--max-budget-usd', '0.2']).maxBudgetUsd, 0.2);
  assert.throws(() => parseArgs(['--max-budget-usd', '0']), /greater than zero/);
  assert.equal(run(['--max-budget-usd', 'x', '--dry-run']).status, 2);
});

test('the report keeps what the lens said where a good variant was flagged or a defect was missed, and only there', async () => {
  const opts = parseArgs(['--lens', 'code']);
  const cases = selectCases(loadCases(), opts);
  const id = cases[0].id;
  const clean = await evaluate(cases, opts, stubRunner({ cases }));
  assert.ok(clean.rows[0].bad.report.startsWith('QA REJECTED'), 'the text is kept in the rows');
  const { renderReport } = await import('../scripts/lib/lens-eval.mjs');
  const est = estimate(cases, opts);
  assert.doesNotMatch(renderReport(clean, opts, est, '2026-11-02'), /What the lens said/);
  const odd = await evaluate(cases, opts, stubRunner({ cases, falsePositive: [id] }));
  const md = renderReport(odd, opts, est, '2026-11-02');
  assert.match(md, /What the lens said where the result was not the expected one/);
  assert.match(md, new RegExp(`${id} \\(good variant, flagged\\)`));
});

import { materialize, claudeRunner, ORCHESTRATOR_NOTE } from '../scripts/lib/lens-eval.mjs';

test('a variant is laid out as the orchestrator leaves a change: a repository, the diff against main, and a valid green receipt', () => {
  const c = loadCases().find((x) => x.id === 'code/flutter/state-update-after-await');
  const dir = materialize(c.bad);
  const check = spawnSync(process.execPath, [join(process.cwd(), 'scripts/receipt-check.mjs'), '--root', dir], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stdout + check.stderr);
  const receipt = JSON.parse(readFileSync(join(dir, '.relevo-receipt/receipt.json'), 'utf8'));
  assert.equal(receipt.status, 'green');
  assert.match(receipt.commands[0].command, /does not run the analysis/, 'the receipt says that it is simulated');
  const diff = spawnSync('git', ['diff', 'main', '--stat'], { cwd: dir, encoding: 'utf8' }).stdout;
  assert.match(diff, /lib\/profile_page\.dart/);
  assert.ok(!diff.includes('.relevo-receipt'), 'the receipt is not part of the diff');
  assert.match(ORCHESTRATOR_NOTE, /simulated/);
});

test('the real runner works in the folder of the case and gives the lens its inputs, without calling a model here', async () => {
  const c = loadCases().find((x) => x.id === 'security/laravel/unescaped-output');
  const seen = [];
  const spawn = (cmd, args, o) => { seen.push({ cmd, args, o }); return { status: 0, stdout: JSON.stringify({ result: 'QA PASSED', total_cost_usd: 0.01 }) }; };
  const r = await claudeRunner(spawn, { maxBudgetUsd: 0.2 })({ lensText: 'LENS', files: c.bad, model: 'sonnet' });
  assert.deepEqual(r, { report: 'QA PASSED', cost: 0.01 });
  assert.match(seen[0].o.cwd, /relevo-lens-case-/);
  assert.match(seen[0].o.input, /^LENS[\s\S]*Inputs from the orchestrator/);
  assert.ok(seen[0].args.includes('0.2') && seen[0].args.includes('sonnet'));
  const allowed = seen[0].args[seen[0].args.indexOf('--allowedTools') + 1];
  assert.ok(!allowed.includes('Write') && !allowed.includes('Edit'), 'no tool that changes files is allowed');
});

test('Scenario: a lens with a disallow list is not offered those tools in the evaluation', async () => {
  const cases = selectCases(loadCases(), parseArgs(['--lens', 'code']));
  const seen = [];
  const spawn = (cmd, args) => { seen.push(args); return { status: 0, stdout: JSON.stringify({ result: 'QA PASSED' }) }; };
  await evaluate(cases, parseArgs([]), claudeRunner(spawn));
  const { disallowedTools } = readLens('code');
  assert.ok(disallowedTools.includes('Write') && disallowedTools.includes('Edit'));
  assert.ok(seen.length > 0);
  for (const args of seen) assert.equal(args[args.indexOf('--disallowedTools') + 1], disallowedTools.join(','));
});

import { orchestratorNote } from '../scripts/lib/lens-eval.mjs';

test('the note names the change folder or the issue file when the case has one', () => {
  const spec = loadCases().find((x) => x.id === 'spec/vue/scenario-without-code');
  assert.match(orchestratorNote(spec.bad), /Change directory: openspec\/changes\/counter-reset\./);
  const decision = loadCases().find((x) => x.id === 'spec/vue/broken-decision');
  assert.match(orchestratorNote(decision.bad), /issue that was built is in issue\.md/);
  assert.match(orchestratorNote({ 'a.txt': 'x' }), /Change directory: none/);
});

import { interfaceRules } from '../scripts/lib/lens-eval.mjs';

test('the interface lens gets the rules that interface-rules.mjs selects for the stack, and the others do not', async () => {
  const rules = interfaceRules('vue', { 'a.vue': '<button><svg/></button> <input placeholder="Email">' });
  assert.match(rules, /Every control has an accessible name/);
  assert.match(rules, /Inputs have a visible label/);
  assert.match(orchestratorNote({}, rules), /## Interface rules for QA/);
  assert.doesNotMatch(orchestratorNote({}), /Interface rules for QA/);
  const c = loadCases().find((x) => x.id === 'interface/vue/form-labels');
  const seen = [];
  const spawn = (cmd, args, o) => { seen.push(o.input); return { status: 0, stdout: JSON.stringify({ result: 'QA PASSED' }) }; };
  await claudeRunner(spawn)({ lens: 'interface', stack: 'vue', lensText: 'LENS', files: c.bad });
  await claudeRunner(spawn)({ lens: 'code', stack: 'vue', lensText: 'LENS', files: c.bad });
  assert.match(seen[0], /Interface rules for QA/);
  assert.doesNotMatch(seen[1], /Interface rules for QA/);
});

test('--model overrides the model of every lens and is named in the report', async () => {
  assert.equal(parseArgs([]).model, null);
  const opts = parseArgs(['--model', 'haiku', '--dry-run', '--lens', 'code']);
  assert.equal(opts.model, 'haiku');
  assert.throws(() => parseArgs(['--model']), /needs a value/);
  const seen = [];
  const cases = selectCases(loadCases(), opts).slice(0, 1);
  const stub = stubRunner({ cases });
  await evaluate(cases, opts, async (call) => { seen.push(call.model); return stub(call); }, process.cwd());
  assert.ok(seen.length > 0 && seen.every((m) => m === 'haiku'));
});

// ---- the bugs lens (add-qa-bugs-lens)

test('the harness accepts the bugs lens, finds its five seeded cases and reads its agent file', () => {
  const opts = parseArgs(['--lens', 'bugs']);
  const cases = selectCases(loadCases(), opts);
  assert.equal(cases.length, 5);
  assert.ok(cases.every((c) => c.meta.lens === 'bugs'));
  assert.match(readLens('bugs').body, /You are the bugs lens of QA/);
});

test('the bugs lens is counted like the others: a miss, a false positive, and how many findings it labelled CONFIRMED', async () => {
  const opts = parseArgs(['--lens', 'bugs']);
  const cases = selectCases(loadCases(), opts);
  const clean = await evaluate(cases, opts, stubRunner({ cases }));
  assert.equal(clean.per.bugs.found, 5);
  assert.equal(clean.per.bugs.confirmed, 5);
  assert.equal(clean.per.bugs.falsePositives, 0);
  const odd = await evaluate(cases, opts, stubRunner({ cases, miss: [cases[0].id], falsePositive: [cases[1].id] }));
  assert.equal(odd.per.bugs.found, 4);
  assert.equal(odd.per.bugs.confirmed, 4);
  assert.equal(odd.per.bugs.falsePositives, 1);
});

test('Scenario: The seeded case (#388)', async () => {
  const id = 'bugs/vue/retry-after-lost-answer';
  const root = fileURLToPath(new URL('..', import.meta.url));
  const found = loadCases(root).find((c) => c.id === id);
  assert.deepEqual(Object.keys(found.bad), Object.keys(found.good));
  const changed = Object.keys(found.bad).filter((file) => found.bad[file] !== found.good[file]);
  assert.deepEqual(changed, ['src/lib/reminderForm.js', 'src/lib/reminderForm.spec.js']);

  // The defect is real in the bad variant and gone in the good one: the answer of the first save is lost,
  // the person changes the text and saves again.
  const retried = async (variant) => {
    const from = (file) => import(pathToFileURL(join(found.folder, variant, 'src/lib', file)).href);
    const { createReminderForm } = await from('reminderForm.js');
    const { createReminderServer } = await from('reminderServer.js');
    const server = createReminderServer();
    let lost = false;
    const form = createReminderForm(async (key, text) => {
      const record = await server.save(key, text);
      if (lost) return record;
      lost = true;
      throw new Error('no answer');
    });
    form.type('first');
    await form.save();
    form.type('second');
    await form.save();
    return { message: form.message, saved: server.list().map((r) => r.text) };
  };
  assert.deepEqual(await retried('bad'), { message: 'Reminder saved.', saved: ['first'] });
  const good = await retried('good');
  assert.deepEqual(good.saved, ['first']);
  assert.match(good.message, /Only your earlier text was saved: "first"/);
});

test('a finding that matches but is labelled PLAUSIBLE is found and not confirmed', () => {
  const expected = { finding: 'zero' };
  const check = (report) => { const j = judge(report, expected); return { ...j, confirmed: confirmedOf(report, j) }; };
  assert.deepEqual(check('QA REJECTED\n1. a valid zero is replaced\n   Label: PLAUSIBLE\n'), { rejected: true, matched: true, confirmed: false });
  assert.deepEqual(check('QA REJECTED\n1. a valid zero is replaced\n   Label: CONFIRMED\n'), { rejected: true, matched: true, confirmed: true });
  assert.deepEqual(check('QA PASSED\n'), { rejected: false, matched: false, confirmed: false });
});

test('the report says how many findings of the bugs lens were confirmed', async () => {
  const opts = parseArgs(['--lens', 'bugs', '--dry-run']);
  const cases = selectCases(loadCases(), opts);
  const { renderReport } = await import('../scripts/lib/lens-eval.mjs');
  const result = await evaluate(cases, opts, stubRunner({ cases }));
  assert.match(renderReport(result, opts, estimate(cases, opts), '2026-11-19'), /labelled 5 of the 5 defects it found as CONFIRMED/);
});

test('the label line is read with a bullet or bold markers, as a lens writes it inside a list', () => {
  const j = judge('QA REJECTED\n1. a valid zero is replaced\n   - Class: fixable\n   - Label: CONFIRMED\n', { finding: 'zero' });
  assert.equal(confirmedOf('QA REJECTED\n1. a valid zero is replaced\n   - Label: CONFIRMED\n', j), true);
  assert.equal(confirmedOf('QA REJECTED\n1. a valid zero is replaced\n   **Label:** CONFIRMED\n', j), true);
  assert.equal(confirmedOf('QA REJECTED\n1. a valid zero is replaced\n   - Label: `PLAUSIBLE`\n', j), false);
});

// ---- the single-agent mode (single-agent-lens-evaluation)

import { evaluateSingle, singleAgentPrompt, judgeSingle, lensesFor, renderReport, SINGLE_PREAMBLE } from '../scripts/lib/lens-eval.mjs';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';

const singleOpts = (extra = []) => parseArgs(['--single-agent', ...extra]);
const singleCases = (extra = []) => selectCases(loadCases(), singleOpts(extra));

test('the single-agent mode refuses --lens and --model, and a dry run of it spends nothing', () => {
  assert.equal(singleOpts().singleAgent, true);
  assert.throws(() => parseArgs(['--single-agent', '--lens', 'code']), /the single agent always reviews the five categories/);
  assert.throws(() => parseArgs(['--single-agent', '--model', 'haiku']), /--model cannot be used/);
  const refused = run(['--single-agent', '--lens', 'code', '--dry-run']);
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /always reviews the five categories/);
  const out = mkdtempSync(join(tmpdir(), 'lens-eval-single-'));
  const r = run(['--single-agent', '--dry-run', '--out', out]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /repeated cases may add runs/);
  const md = readFileSync(join(out, readdirSync(out).find((f) => f.endsWith('.md'))), 'utf8');
  assert.match(md, /Single agent, sonnet/);
  assert.match(md, /Single agent, opus/);
  assert.match(md, /\| bugs \| The lenses \|/);
  assert.doesNotMatch(md, /verdict:|passes the rule|meets the rule/i);
});

test('--cases selects the same cases for both sides', async () => {
  const opts = singleOpts(['--cases', 'vue']);
  const cases = selectCases(loadCases(), opts);
  const result = await evaluateSingle(cases, opts, stubRunner({ cases }));
  assert.deepEqual(result.rows.map((r) => r.id), cases.map((c) => c.id));
  assert.ok(result.rows.every((r) => r.single.sonnet && r.single.opus && Object.keys(r.lenses.bad).length > 0));
});

test('every lens a build would activate runs on every case, the interface lens only for a stack with an interface', async () => {
  const cases = singleCases();
  const seen = [];
  const stub = stubRunner({ cases });
  await evaluateSingle(cases, singleOpts(), async (call) => { seen.push(call); return stub(call); });
  for (const c of cases) {
    const lenses = lensesFor(c);
    assert.equal(lenses.includes('interface'), c.meta.stack !== 'supabase' && c.meta.stack !== 'nhost');
    const ran = seen.filter((s) => s.caseId === c.id && s.variant === 'bad' && !s.single).map((s) => s.lens);
    assert.deepEqual(ran, lenses);
    const singles = seen.filter((s) => s.caseId === c.id && s.variant === 'bad' && s.single);
    assert.deepEqual(singles.map((s) => [s.model, s.effort, s.maxTurns, s.maxBudgetUsd, s.wantsRules]), ['sonnet', 'opus'].map((m) => [m, 'high', 60, 5, lenses.includes('interface')]));
  }
  assert.ok(cases.some((c) => !lensesFor(c).includes('interface')), 'a case without an interface exists');
});

test('the prompt of the single agent is the five lens files after a preamble, and follows a change of a lens file', () => {
  const opts = singleOpts();
  const { text, disallowedTools } = singleAgentPrompt(opts);
  assert.ok(text.startsWith(SINGLE_PREAMBLE));
  assert.match(SINGLE_PREAMBLE, /one reviewer/);
  assert.match(SINGLE_PREAMBLE, /does not apply/);
  assert.match(SINGLE_PREAMBLE, /Lens: <category>/);
  for (const lens of ['spec', 'security', 'code', 'interface', 'bugs']) assert.ok(text.includes(readLens(lens).body), `${lens} is there as it is`);
  assert.ok(disallowedTools.includes('Write') && disallowedTools.includes('Edit'));
  const root = mkdtempSync(join(tmpdir(), 'lens-eval-root-'));
  cpSync('agents', join(root, 'agents'), { recursive: true });
  writeFileSync(join(root, 'agents/qa-code.md'), `${readFileSync('agents/qa-code.md', 'utf8')}\nA NEW LINE OF THE CODE LENS\n`);
  assert.ok(!text.includes('A NEW LINE OF THE CODE LENS'));
  assert.ok(singleAgentPrompt(opts, root).text.includes('A NEW LINE OF THE CODE LENS'));
});

test('the single agent finds a defect only with the category of the case', () => {
  const expected = { finding: 'zero' };
  assert.equal(judgeSingle('QA REJECTED\n1. a valid zero is replaced\n   Lens: bugs\n   Label: CONFIRMED\n', expected, 'bugs').matched, true);
  assert.equal(judgeSingle('QA REJECTED\n1. a valid zero is replaced\n   Lens: bugs\n   Label: CONFIRMED\n', expected, 'bugs').confirmed, true);
  const wrong = judgeSingle('QA REJECTED\n1. a valid zero is replaced\n   Lens: code\n', expected, 'bugs');
  assert.deepEqual([wrong.matched, wrong.wrongCategory, wrong.category], [false, true, 'code']);
  assert.equal(judgeSingle('QA REJECTED\n1. a valid zero is replaced\n', expected, 'bugs').wrongCategory, true, 'no tag is not the category');
  assert.deepEqual(judgeSingle('QA REJECTED\n1. naming\n   Lens: bugs\n', expected, 'bugs').matched, false);
  assert.equal(judgeSingle('QA PASSED', expected, 'bugs').rejected, false);
});

test('a wrong category counts as missed and is listed apart; a cut is not a miss and its turns are reported', async () => {
  const cases = singleCases(['--cases', 'security']);
  const [a, b] = cases.map((c) => c.id);
  const opts = singleOpts(['--cases', 'security']);
  const result = await evaluateSingle(cases, opts, stubRunner({ cases, wrongCategory: [a], cut: [b] }));
  const s = result.sides['single-sonnet'];
  assert.equal(s.found, cases.length - 2);
  assert.equal(s.wrong, 1);
  assert.equal(s.cut, 2, 'both variants of the cut case');
  assert.deepEqual(result.wrongCategory.filter((w) => w.side === 'single-sonnet').map((w) => w.caseId), [a]);
  assert.ok(result.cut.every((c) => c.caseId === b && c.turns[0] === 60));
  const md = renderReport(result, opts, estimate(cases, opts), '2026-12-11');
  assert.match(md, /## Found with the wrong category[\s\S]*Lens: |## Found with the wrong category[\s\S]*tagged /);
  assert.match(md, new RegExp(`${b} \\(Single agent, sonnet \\(high\\), bad\\): cut after 60 turns`));
  assert.match(md, /\| Case \| Variant \| Side \| Turns \|/);
});

test('a good variant flagged counts on both sides, across lenses, with the report that flagged it', async () => {
  const cases = singleCases();
  const code = cases.find((c) => c.meta.lens === 'code');
  const sec = cases.find((c) => c.meta.lens === 'security');
  const opts = singleOpts();
  const result = await evaluateSingle(cases, opts, stubRunner({ cases, falsePositive: [sec.id], crossFalsePositive: [`security>${code.id}`] }));
  assert.equal(result.sides.lenses.flagged, 2);
  assert.equal(result.sides['single-opus'].flagged, 1);
  const cross = result.flagged.find((f) => f.caseId === code.id);
  assert.equal(cross.by, 'security');
  assert.match(cross.report, /QA REJECTED/);
  assert.match(renderReport(result, opts, estimate(cases, opts), '2026-12-11'), /### .* \(The lenses, by security\)/);
});

test('an unexpected result runs twice more and the majority of three counts, and the report names the case', async () => {
  const cases = singleCases(['--cases', 'state-update']);
  const id = cases[0].id;
  const opts = singleOpts(['--cases', 'state-update']);
  const stub = stubRunner({ cases });
  const calls = {};
  const flaky = async (call) => {
    const key = `${call.model}|${call.variant}|${call.lens}`;
    calls[key] = (calls[key] ?? 0) + 1;
    // the single agent on sonnet misses the bad variant once, then finds it twice
    if (call.single && call.model === 'sonnet' && call.variant === 'bad' && calls[key] === 1) return { report: 'QA PASSED\n', cost: 0.5, turns: 3 };
    return { ...(await stub(call)), cost: 1 };
  };
  const result = await evaluateSingle(cases, opts, flaky);
  assert.equal(calls['sonnet|bad|single'], 3);
  assert.equal(calls['opus|bad|single'], 1);
  assert.equal(result.sides['single-sonnet'].found, 1, 'the majority found it');
  assert.ok(result.repeated.some((r) => r.side === 'single-sonnet' && r.caseId === id && r.variant === 'bad'));
  const md = renderReport(result, opts, estimate(cases, opts), '2026-12-11');
  assert.match(md, new RegExp(`- ${id} \\(Single agent, sonnet \\(high\\), bad\\): ran twice more`));
  // a two-to-one majority for the miss counts as a miss
  const always = async (call) => (call.single && call.model === 'sonnet' && call.variant === 'bad' ? { report: 'QA PASSED\n', cost: 0 } : stub(call));
  assert.equal((await evaluateSingle(cases, opts, always)).sides['single-sonnet'].found, 0);
});

test('the report gives the figures of the rule, the cost difference in percent and the seconds, and no verdict', async () => {
  const cases = singleCases(['--cases', 'code/|spec/vue']);
  const opts = singleOpts(['--cases', 'code/|spec/vue']);
  let t = 0;
  const stub = stubRunner({ cases });
  const costs = async (call) => ({ ...(await stub(call)), cost: call.single ? 0.5 : 0.1 });
  const result = await evaluateSingle(cases, opts, costs, process.cwd(), () => (t += 1000));
  const lensCost = result.sides.lenses.cost;
  const single = result.sides['single-sonnet'];
  assert.equal(single.cost, cases.length * 2 * 0.5);
  assert.ok(Math.abs(single.costDiffPct - ((single.cost - lensCost) / lensCost) * 100) < 1e-9);
  const md = renderReport(result, opts, estimate(cases, opts), '2026-12-11');
  assert.match(md, /Cost vs the lenses/);
  assert.match(md, /\+\d+\.\d %/);
  assert.match(md, /the slowest lens of each case/);
  assert.doesNotMatch(md, /verdict:|passes the rule|meets the rule/i);
});

test('the estimate counts the runs of both sides and says repeated cases may add runs', () => {
  const cases = singleCases();
  const e = estimate(cases, singleOpts());
  const expected = cases.reduce((n, c) => n + 2 * (lensesFor(c).length + 2), 0);
  assert.equal(e.runs, expected);
  assert.equal(e.repeatsMayAdd, true);
  assert.equal(cases.length, 20);
  assert.equal(estimate(cases, parseArgs([])).repeatsMayAdd, undefined);
});

test('the real runner gives the single agent its caps, its effort and the interface rules, and reports a cut call', async () => {
  const c = loadCases().find((x) => x.id === 'interface/vue/form-labels');
  const seen = [];
  const spawn = (cmd, args, o) => {
    seen.push({ args, input: o.input });
    return seen.length === 2
      ? { status: 1, stdout: JSON.stringify({ subtype: 'error_max_turns', num_turns: 61, total_cost_usd: 2 }) }
      : { status: 0, stdout: JSON.stringify({ result: 'QA PASSED', total_cost_usd: 0.3, num_turns: 8 }) };
  };
  const call = { lens: 'single', single: true, stack: 'vue', lensText: 'LENS', files: c.bad, model: 'opus', effort: 'high', disallowedTools: ['Write'], wantsRules: true, maxTurns: 60, maxBudgetUsd: 5 };
  const ok = await claudeRunner(spawn)(call);
  assert.deepEqual(ok, { report: 'QA PASSED', cost: 0.3, turns: 8 });
  const a = seen[0].args;
  assert.equal(a[a.indexOf('--max-turns') + 1], '60');
  assert.equal(a[a.indexOf('--max-budget-usd') + 1], '5');
  assert.equal(a[a.indexOf('--effort') + 1], 'high');
  assert.match(seen[0].input, /Interface rules for QA/);
  const cutResult = await claudeRunner(spawn)(call);
  assert.deepEqual(cutResult, { report: '', cost: 2, turns: 61, cut: true });
  const none = await claudeRunner((cmd, args, o) => { seen.push({ input: o.input }); return { status: 0, stdout: JSON.stringify({ result: 'QA PASSED' }) }; })({ ...call, wantsRules: false });
  assert.ok(none.report);
  assert.doesNotMatch(seen.at(-1).input, /Interface rules for QA/);
});

import { savingRunner } from '../scripts/lib/lens-eval.mjs';

const callsFile = () => join(mkdtempSync(join(tmpdir(), 'lens-eval-calls-')), 'calls.jsonl');
const aCall = { caseId: 'c', variant: 'bad', lens: 'code' };

test('a finished call is kept and reused, and a repeated call is a result of its own', async () => {
  const file = callsFile();
  let n = 0;
  const runner = async () => ({ report: `run ${++n}`, cost: 1 });
  const first = savingRunner(runner, file);
  await first(aCall);
  await first(aCall);
  const again = savingRunner(runner, file);
  assert.equal((await again(aCall)).report, 'run 1');
  assert.equal((await again(aCall)).report, 'run 2');
  assert.equal((await again(aCall)).report, 'run 3');
  assert.deepEqual(again.stats, { reused: 2, ran: 1 });
});

test('a changed call or budget is not reused', async () => {
  const file = callsFile();
  await savingRunner(async () => ({ report: 'old' }), file, { extra: 1 })(aCall);
  assert.equal((await savingRunner(async () => ({ report: 'new' }), file, { extra: 2 })(aCall)).report, 'new');
  assert.equal((await savingRunner(async () => ({ report: 'new' }), file, { extra: 1 })({ ...aCall, lensText: 'x' })).report, 'new');
});

test('a failed call is tried once more; a second failure stops the run and saves nothing for it', async () => {
  let n = 0;
  const flaky = savingRunner(async () => { if (++n === 1) throw new Error('boom'); return { report: 'ok' }; }, callsFile());
  assert.equal((await flaky(aCall)).report, 'ok');
  const file = callsFile();
  let m = 0;
  await assert.rejects(savingRunner(async () => { m++; throw new Error('boom'); }, file)(aCall), /boom/);
  assert.equal(m, 2);
  assert.throws(() => readFileSync(file, 'utf8'));
});

test('a usage limit is read from stdout and is not retried', async () => {
  let n = 0;
  const spawn = () => { n++; return { status: 1, stderr: '', stdout: JSON.stringify({ is_error: true, result: 'Claude AI usage limit reached' }) }; };
  const c = loadCases()[0];
  const runner = savingRunner(claudeRunner(spawn), callsFile());
  await assert.rejects(runner({ ...aCall, stack: c.meta.stack, lensText: 'LENS', files: c.bad }), (err) => err.usageLimit === true && /usage limit reached/.test(err.message));
  assert.equal(n, 1);
});

test('a second run with the same --out reuses every call', () => {
  const out = mkdtempSync(join(tmpdir(), 'lens-eval-test-'));
  const args = ['--dry-run', '--lens', 'code', '--out', out];
  assert.equal(run(args).status, 0);
  assert.match(run(args).stdout, /10 calls were reused/);
});

// ---- the inputs of a build, the priority of the category and one model (lens-eval-profile-sections)

import { noteFor, profileSection, singleModelsOf } from '../scripts/lib/lens-eval.mjs';

const configOf = (stack) => {
  const file = join(mkdtempSync(join(tmpdir(), 'lens-eval-config-')), 'relevo.yml');
  writeFileSync(file, `platforms:\n  app:\n    stack: ${stack}\n    path: .\nlimits:\n  run_max_cost: 1\n`);
  return file;
};
const sectionTitle = (lens) => `## Stack profile section for the ${lens} lens`;

test('each lens gets what a build gives it of the stack profile, and the single agent both sections, named', async () => {
  const cases = singleCases(['--cases', 'state-update']);
  const c = cases[0];
  const inputs = [];
  const spawn = (cmd, args, o) => { inputs.push(o.input); return { status: 0, stdout: JSON.stringify({ result: 'QA PASSED' }) }; };
  const real = claudeRunner(spawn);
  const seen = [];
  await evaluateSingle(cases, singleOpts(['--cases', 'state-update', '--single-model', 'sonnet']), async (call) => { await real(call); seen.push({ call, input: inputs.at(-1) }); return { report: 'QA REJECTED\n1. mounted\n   Lens: code\n' }; });
  const sent = (lens) => seen.find((s) => s.call.lens === lens && s.call.variant === 'bad').input;
  const build = (lens) => spawnSync(process.execPath, ['scripts/stack-profile.mjs', '--config', configOf(c.meta.stack), '--lens', lens], { encoding: 'utf8' }).stdout.trim();
  for (const lens of ['security', 'code']) {
    assert.ok(sent(lens).includes(`${sectionTitle(lens)}\n\n${build(lens)}`));
    assert.ok(sent('single').includes(`${sectionTitle(lens)}\n\n${build(lens)}`));
  }
  assert.ok(!sent('security').includes(sectionTitle('code')) && !sent('code').includes(sectionTitle('security')));
  for (const lens of ['spec', 'interface', 'bugs']) assert.doesNotMatch(sent(lens), /Stack profile section/);
  for (const s of seen) assert.doesNotMatch(s.input, /no stack profile section/i);
});

test('a stack whose profile does not resolve stops the run before the confirmation and any call', () => {
  assert.throws(() => profileSection('cobol', 'code'), /the stack profile of "cobol" cannot be resolved/);
  const root = mkdtempSync(join(tmpdir(), 'lens-eval-root-'));
  for (const d of ['agents', 'stacks', 'scripts']) cpSync(d, join(root, d), { recursive: true });
  const dir = join(root, 'tests/fixtures/lens-defects/code/cobol/unknown-stack');
  for (const variant of ['bad', 'good']) { mkdirSync(join(dir, variant), { recursive: true }); writeFileSync(join(dir, variant, 'a.txt'), 'x\n'); }
  writeFileSync(join(dir, 'case.json'), JSON.stringify({ lens: 'code', stack: 'cobol', expected: { finding: 'x' } }));
  // Without --yes a run that passed the estimate would ask, and exit 3 here.
  for (const mode of [[], ['--single-agent']]) {
    const r = spawnSync(process.execPath, [join(root, 'scripts/eval-lenses.mjs'), ...mode], { encoding: 'utf8', input: '', cwd: root });
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, /cobol.*cannot be resolved/);
    assert.match(r.stderr, /Nothing was spent/);
    assert.doesNotMatch(r.stdout, /Finished calls/);
  }
});

test('a saved call is reused for the same prompt and runs again when the note, a section or the rules differ', async () => {
  const cases = selectCases(loadCases(), parseArgs(['--cases', 'state-update']));
  const file = callsFile();
  let call;
  await evaluate(cases, parseArgs([]), savingRunner(async (x) => { call ??= x; return { report: 'QA PASSED' }; }, file));
  assert.equal(call.note, noteFor(call));
  assert.match(call.note, /Stack profile section for the code lens/);
  assert.equal((await savingRunner(async () => ({ report: 'new' }), file)(call)).report, 'QA PASSED');
  for (const note of [`${call.note} `, call.note.replace('Stack profile section', 'Profile'), `${call.note}\n## Interface rules for QA\n`]) {
    assert.equal((await savingRunner(async () => ({ report: 'new' }), file)({ ...call, note })).report, 'new');
  }
});

test('the preamble gives bugs the lowest priority and names no defect of a case', () => {
  assert.match(SINGLE_PREAMBLE, /one of them is bugs, tag it with the other one/);
  assert.match(SINGLE_PREAMBLE, /only for a correctness defect that no other lens covers/);
  assert.doesNotMatch(SINGLE_PREAMBLE, /mounted|await|FutureBuilder|initState|listener|onMounted/i);
  for (const c of loadCases()) assert.ok(!SINGLE_PREAMBLE.includes(c.meta.case));
});

test('--single-model runs and names one model; without it both run', async () => {
  assert.deepEqual(singleModelsOf(singleOpts()), ['sonnet', 'opus']);
  const opts = singleOpts(['--single-model', 'sonnet', '--cases', 'state-update']);
  const cases = selectCases(loadCases(), opts);
  const seen = [];
  const stub = stubRunner({ cases });
  const result = await evaluateSingle(cases, opts, async (call) => { seen.push(call); return stub(call); });
  assert.deepEqual([...new Set(seen.filter((s) => s.single).map((s) => s.model))], ['sonnet']);
  assert.deepEqual(Object.keys(result.sides), ['lenses', 'single-sonnet']);
  const e = estimate(cases, opts);
  assert.equal(e.runs, 2 * (lensesFor(cases[0]).length + 1));
  const md = renderReport(result, opts, e, '2026-12-13');
  assert.match(md, /Single agent, sonnet/);
  assert.doesNotMatch(md, /opus`|Single agent, opus/);
});

test('--single-model is refused with another value or without --single-agent', () => {
  assert.throws(() => parseArgs(['--single-agent', '--single-model', 'haiku']), /must be one of: sonnet, opus/);
  assert.throws(() => parseArgs(['--single-model', 'sonnet']), /needs --single-agent/);
  for (const args of [['--single-agent', '--single-model', 'haiku', '--dry-run'], ['--single-model', 'sonnet', '--dry-run']]) {
    const r = run(args);
    assert.equal(r.status, 2);
    assert.equal(r.stdout, '');
  }
});

test('a dry run of one model covers the 20 cases, spends nothing and names that model only', () => {
  const out = mkdtempSync(join(tmpdir(), 'lens-eval-one-'));
  const r = run(['--single-agent', '--single-model', 'sonnet', '--dry-run', '--out', out]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /over 20 cases/);
  assert.match(r.stdout, /Single agent: sonnet\./);
  const md = readFileSync(join(out, readdirSync(out).find((f) => f.endsWith('.md'))), 'utf8');
  assert.match(md, /20\/20/);
  assert.doesNotMatch(md, /opus`|Single agent, opus/);
});

test('a fix case tells only the code lens and the single agent, and its diff is the change alone', () => {
  const c = loadCases().find((x) => x.id === 'code/vue/fix-without-regression-test');
  const call = { stack: c.meta.stack, files: c.bad, fix: c.meta.fix };
  assert.match(noteFor({ ...call, lens: 'code' }), /This change fixes a bug\./);
  assert.match(noteFor({ ...call, lens: 'single', single: true }), /This change fixes a bug\./);
  assert.doesNotMatch(noteFor({ ...call, lens: 'security' }), /fixes a bug/);
  assert.doesNotMatch(noteFor({ ...call, lens: 'code', fix: undefined }), /fixes a bug/);
  assert.match(casePrompt('LENS', c.bad, c.base), /## Before the change/);
  const dir = materialize(c.bad, undefined, c.base);
  const diff = spawnSync('git', ['diff', 'main', '--stat'], { cwd: dir, encoding: 'utf8' }).stdout;
  assert.match(diff, /src\/discount\.js/);
  assert.doesNotMatch(diff, /discount\.spec\.js/);
});
