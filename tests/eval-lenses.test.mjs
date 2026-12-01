import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs, loadCases, selectCases, estimate, evaluate, stubRunner, lensPrompt, readLens, judge, confirmedOf } from '../scripts/lib/lens-eval.mjs';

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
  assert.match(md, /\| code \| 1\/1 \| 0\/1 \| 0\.00 \|/);
  assert.match(md, /USD/);
});

test('the report counts misses and false positives', async () => {
  const opts = parseArgs(['--lens', 'code,security']);
  const cases = selectCases(loadCases(), opts);
  const runner = stubRunner({ cases, miss: ['code/flutter/state-update-after-await'], falsePositive: ['security/laravel/unescaped-output'] });
  const result = await evaluate(cases, opts, runner);
  assert.equal(result.per.code.found, 0);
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

test('the harness accepts the bugs lens, finds its four seeded cases and reads its agent file', () => {
  const opts = parseArgs(['--lens', 'bugs']);
  const cases = selectCases(loadCases(), opts);
  assert.equal(cases.length, 4);
  assert.ok(cases.every((c) => c.meta.lens === 'bugs'));
  assert.match(readLens('bugs').body, /You are the bugs lens of QA/);
});

test('the bugs lens is counted like the others: a miss, a false positive, and how many findings it labelled CONFIRMED', async () => {
  const opts = parseArgs(['--lens', 'bugs']);
  const cases = selectCases(loadCases(), opts);
  const clean = await evaluate(cases, opts, stubRunner({ cases }));
  assert.equal(clean.per.bugs.found, 4);
  assert.equal(clean.per.bugs.confirmed, 4);
  assert.equal(clean.per.bugs.falsePositives, 0);
  const odd = await evaluate(cases, opts, stubRunner({ cases, miss: [cases[0].id], falsePositive: [cases[1].id] }));
  assert.equal(odd.per.bugs.found, 3);
  assert.equal(odd.per.bugs.confirmed, 3);
  assert.equal(odd.per.bugs.falsePositives, 1);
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
  assert.match(renderReport(result, opts, estimate(cases, opts), '2026-11-19'), /labelled 4 of the 4 defects it found as CONFIRMED/);
});

test('the label line is read with a bullet or bold markers, as a lens writes it inside a list', () => {
  const j = judge('QA REJECTED\n1. a valid zero is replaced\n   - Class: fixable\n   - Label: CONFIRMED\n', { finding: 'zero' });
  assert.equal(confirmedOf('QA REJECTED\n1. a valid zero is replaced\n   - Label: CONFIRMED\n', j), true);
  assert.equal(confirmedOf('QA REJECTED\n1. a valid zero is replaced\n   **Label:** CONFIRMED\n', j), true);
  assert.equal(confirmedOf('QA REJECTED\n1. a valid zero is replaced\n   - Label: `PLAUSIBLE`\n', j), false);
});
