// Evaluation of the QA lenses on seeded defects. Opt-in: nothing here runs in npm test with a model.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { loadCases } from './lens-cases.mjs';
import { RECEIPT_DIR, RECEIPT_FILE, buildReceipt, diffHash } from './validation-gate.mjs';

export const LENSES = ['spec', 'security', 'code', 'interface', 'bugs'];
const OUTPUT_TOKENS = 1500; // assumed size of one lens report, for the estimate
const tokensOf = (text) => Math.ceil(text.length / 4);

export function parseArgs(argv) {
  const o = { lenses: LENSES, cases: null, dryRun: false, yes: false, withoutRule: null, withSkill: null, out: null, model: null, priceIn: null, priceOut: null, maxBudgetUsd: 1, singleAgent: false, singleModel: null };
  let lensGiven = false;
  const val = (i, name) => { if (i + 1 >= argv.length) throw new Error(`${name} needs a value`); return argv[i + 1]; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') o.dryRun = true;
    else if (a === '--yes') o.yes = true;
    else if (a === '--single-agent') o.singleAgent = true;
    else if (a === '--single-model') { o.singleModel = val(i, a); i++; }
    else if (a === '--lens') { lensGiven = true; o.lenses = val(i, a).split(',').map((s) => s.trim()); i++; }
    else if (a === '--cases') { o.cases = val(i, a); i++; }
    else if (a === '--without-rule') { o.withoutRule = val(i, a); i++; }
    else if (a === '--with-skill') { o.withSkill = val(i, a); i++; }
    else if (a === '--model') { o.model = val(i, a); i++; }
    else if (a === '--out') { o.out = val(i, a); i++; }
    else if (a === '--price-in') { o.priceIn = Number(val(i, a)); i++; }
    else if (a === '--price-out') { o.priceOut = Number(val(i, a)); i++; }
    else if (a === '--max-budget-usd') { o.maxBudgetUsd = Number(val(i, a)); i++; }
    else throw new Error(`unknown option ${a}`);
  }
  for (const l of o.lenses) if (!LENSES.includes(l)) throw new Error(`unknown lens ${l}`);
  if (o.singleAgent && lensGiven) throw new Error('--lens cannot be used with --single-agent: the single agent always reviews the five categories');
  if (o.singleAgent && o.model) throw new Error('--model cannot be used with --single-agent: the lenses use the model of their agent files and the single agent runs with sonnet and with opus');
  if (o.singleModel != null && !o.singleAgent) throw new Error('--single-model needs --single-agent: it chooses the model of the single agent');
  if (o.singleModel != null && !SINGLE_MODELS.includes(o.singleModel)) throw new Error(`--single-model must be one of: ${SINGLE_MODELS.join(', ')}`);
  if (!(o.maxBudgetUsd > 0)) throw new Error('--max-budget-usd must be a number greater than zero');
  return o;
}

export function readLens(lens, root = process.cwd()) {
  const text = readFileSync(join(root, 'agents', `qa-${lens}.md`), 'utf8');
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const fm = Object.fromEntries((m ? m[1] : '').split('\n').map((l) => l.split(/:\s*/, 2)).filter((p) => p[0]));
  const disallowedTools = (fm.disallowedTools ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return { body: m ? m[2] : text, model: fm.model, effort: fm.effort, disallowedTools };
}

export function lensPrompt(body, opts, root = process.cwd()) {
  let text = body;
  if (opts.withoutRule) {
    const needle = opts.withoutRule.toLowerCase();
    text = text.split('\n').filter((l) => !l.toLowerCase().includes(needle)).join('\n');
  }
  if (opts.withSkill) text += `\n\n## Additional skill\n\n${readFileSync(join(root, opts.withSkill), 'utf8')}\n`;
  return text;
}

/**
 * Lays a variant out the way the orchestrator leaves a change for a lens: a git repository whose base branch `main` is
 * empty, or holds the base files of the case, and whose working tree holds the files (new files marked with intent-to-add, as the gate does), and a receipt of
 * the validation gate that is green and matches the diff. The receipt is SIMULATED: the harness does not run the analysis
 * or the tests of the stack, so it records that. Returns the folder.
 */
export function materialize(files, dir = mkdtempSync(join(tmpdir(), 'relevo-lens-case-')), base = {}) {
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  git('init', '-q', '-b', 'main');
  const lay = (entries) => {
    for (const [path, text] of Object.entries(entries)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
  };
  lay(base);
  git('add', '-A');
  git('-c', 'user.name=harness', '-c', 'user.email=harness@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'base');
  appendFileSync(join(dir, '.git', 'info', 'exclude'), `${RECEIPT_DIR}/\n`);
  lay(files);
  git('add', '-N', '.');
  const hash = diffHash(git('diff', 'main', '--', '.'));
  const receipt = buildReceipt({
    hash, base: git('rev-parse', 'main').trim(), baseRef: 'main', generated: [], platformPath: '.', status: 'green',
    commands: [{ name: 'simulated', command: 'not run: the evaluation harness does not run the analysis or the tests', status: 0, output: 'SIMULATED green receipt written by scripts/eval-lenses.mjs' }],
    scans: [],
  });
  mkdirSync(join(dir, RECEIPT_DIR), { recursive: true });
  writeFileSync(join(dir, RECEIPT_DIR, RECEIPT_FILE), `${JSON.stringify(receipt, null, 1)}\n`);
  return dir;
}

/** A folder with a relevo.yml of one platform of that stack, for the plugin scripts that a build runs. */
function configFor(stack) {
  const dir = mkdtempSync(join(tmpdir(), 'relevo-lens-config-'));
  writeFileSync(join(dir, 'relevo.yml'), `platforms:\n  app:\n    stack: ${stack}\n    path: .\nlimits:\n  run_max_cost: 1\n`);
  return join(dir, 'relevo.yml');
}

/**
 * The interface rules that the orchestrator gives the interface lens: the output of interface-rules.mjs for the stack of the
 * case, selected by the words of the files (the real run selects by the text of the issue). Empty when there are none.
 */
export function interfaceRules(stack, files, root = process.cwd()) {
  const text = Object.values(files).join('\n');
  try {
    return execFileSync(process.execPath, [join(root, 'scripts/interface-rules.mjs'), '--role', 'qa', '--platform', 'app', '--config', configFor(stack), '--text', text], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).trim();
  } catch {
    return '';
  }
}

// The lenses that a build gives a section of the stack profile.
export const PROFILE_LENSES = ['security', 'code'];
const sectionCache = new Map();

/** What a build gives a lens of the stack profile: the output of stack-profile.mjs --lens. Throws when it does not resolve. */
export function profileSection(stack, lens, root = process.cwd()) {
  const key = JSON.stringify([root, stack, lens]);
  if (!sectionCache.has(key)) {
    try {
      sectionCache.set(key, execFileSync(process.execPath, [join(root, 'scripts/stack-profile.mjs'), '--platform', 'app', '--config', configFor(stack), '--lens', lens], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim());
    } catch (err) {
      throw new Error(`the stack profile of "${stack}" cannot be resolved: ${String(err.stderr || err.message).trim()}`);
    }
  }
  return sectionCache.get(key);
}

/** What the orchestrator tells a lens, for a change laid out by materialize(). */
export const orchestratorNote = (files = {}, rules = '', sections = '') => {
  const change = Object.keys(files).map((f) => f.match(/^(openspec\/changes\/[^/]+)\//)?.[1]).find(Boolean);
  const issue = 'issue.md' in files ? '\nThe text of the issue that was built is in issue.md.' : '';
  return `## Inputs from the orchestrator

Change directory: ${change ?? 'none (there is no OpenSpec change; the change is the working tree against the base branch)'}.${issue}
Base branch to diff against: main. Folder of the platform: . (the root).
Receipt of the validation gate: .relevo-receipt/receipt.json. It is green and it matches the diff. It is simulated by the evaluation harness, which does not run the analysis or the tests: do not reject for that.
There is no review script. Review the diff of the working tree against main as your lens, and apply your protocol.
${sections ? `\n${sections}\n` : ''}${rules ? `\n## Interface rules for QA\n\n${rules}\n` : ''}`;
};
export const ORCHESTRATOR_NOTE = orchestratorNote();

/**
 * The complete note of one call: what a build would give that reviewer. The single agent gets the sections of every lens that
 * has one, each named after its lens.
 */
export function noteFor({ lens, single, stack, files, wantsRules, fix }, root = process.cwd()) {
  const lenses = single ? PROFILE_LENSES : PROFILE_LENSES.filter((l) => l === lens);
  const sections = lenses.map((l) => `## Stack profile section for the ${l} lens\n\n${profileSection(stack, l, root)}`).join('\n\n');
  const note = orchestratorNote(files, (wantsRules ?? lens === 'interface') ? interfaceRules(stack, files, root) : '', sections);
  // As `check` does, only the code lens (and the single agent, which is also it) is told that the change fixes a bug.
  return fix && (single || lens === 'code') ? `${note}\nThis change fixes a bug.\n` : note;
}

export function casePrompt(lensText, variantFiles, base) {
  const listed = (entries) => Object.entries(entries).map(([p, t]) => `### ${p}\n\`\`\`\n${t}\`\`\``).join('\n\n');
  const before = base ? `\n\n## Before the change\n\nThe files of the base branch, as they were.\n\n${listed(base)}` : '';
  return `${lensText}\n\n## Change to review\n\nThe change is exactly these files. Review them as your lens.\n\n${listed(variantFiles)}${before}\n`;
}

// "found" = verdict REJECTED and a finding that matches the expected text.
export function judge(report, expected) {
  const first = report.trimStart().split('\n')[0].trim();
  const rejected = first === 'QA REJECTED';
  const matched = rejected && new RegExp(expected.finding, 'i').test(report);
  return { rejected, matched };
}

// Only for the bugs lens: the defect was found and the report holds a finding labelled CONFIRMED, the label that decides
// whether a finding may block.
// The line may carry a bullet or bold markers (`- Label: CONFIRMED`, `**Label:** CONFIRMED`): a lens writes it inside a list.
export const LABEL_LINE = /^\s*(?:[-*+]\s+)?(?:\*\*)?Label(?:\*\*)?\s*[:=]\s*(?:\*\*)?\s*`?(CONFIRMED|PLAUSIBLE)\b/im;
export const confirmedOf = (report, judged) => judged.matched && LABEL_LINE.exec(report)?.[1].toUpperCase() === 'CONFIRMED';

export function selectCases(all, opts) {
  let cs = all.filter((c) => opts.lenses.includes(c.meta.lens));
  if (opts.cases) {
    const re = new RegExp(opts.cases, 'i');
    cs = cs.filter((c) => re.test(c.id));
  }
  return cs;
}


// ---- single-agent mode: one QA agent against the lenses, on the same cases

export const SINGLE_MODELS = ['sonnet', 'opus'];
export const SINGLE_EFFORT = 'high';
export const SINGLE_CAPS = { maxTurns: 60, maxBudgetUsd: 5 };
/** The models of the single agent that a run uses. */
export const singleModelsOf = (opts) => (opts.singleModel ? [opts.singleModel] : SINGLE_MODELS);

export const SINGLE_PREAMBLE = `You are the QA reviewer of this change: one reviewer that does the work of five lenses (spec, security, code, interface and bugs). Below are the instructions of each lens, exactly as the lenses receive them. Apply all of them to the change. Where a lens says that something belongs to another lens and is not yours to review, that line does not apply to you: you are every lens. Your first line is QA PASSED or QA REJECTED. Every finding carries a line \`Lens: <category>\`, where <category> is spec, security, code, interface or bugs: the lens whose instructions the finding comes from. You also receive the stack profile sections that the security and code lenses receive; each is part of what its lens covers. When a finding fits more than one lens, by its instructions or by its profile section, and one of them is bugs, tag it with the other one: bugs is only for a correctness defect that no other lens covers.`;

/** Whether the stack has an interface, read from its profile (`interface: none` means it has none). */
export function stackHasInterface(stack, root = process.cwd()) {
  try {
    const m = readFileSync(join(root, 'stacks', `${stack}.md`), 'utf8').match(/^interface:\s*(\S+)/m);
    return Boolean(m) && m[1] !== 'none';
  } catch {
    return false;
  }
}

/** The lenses that a build would activate for a case. */
export const lensesFor = (c, root = process.cwd()) => LENSES.filter((l) => l !== 'interface' || stackHasInterface(c.meta.stack, root));

/** The prompt of the single agent, composed from the lens files as they are now; nothing is copied. */
export function singleAgentPrompt(opts, root = process.cwd()) {
  const parts = [SINGLE_PREAMBLE];
  const disallowed = new Set();
  for (const lens of LENSES) {
    const info = readLens(lens, root);
    info.disallowedTools.forEach((t) => disallowed.add(t));
    parts.push(`# Instructions of the ${lens} lens\n\n${lensPrompt(info.body, opts, root)}`);
  }
  return { text: parts.join('\n\n---\n\n'), disallowedTools: [...disallowed] };
}

const FINDING_START = /^\s*\d+[.)]\s/;
const LENS_TAG = /^\s*(?:[-*+]\s+)?(?:\*\*)?Lens(?:\*\*)?\s*[:=]\s*(?:\*\*)?\s*`?([A-Za-z]+)/im;

/** Judges the report of the single agent: found only when the finding that matches carries the category of the case. */
export function judgeSingle(report, expected, category) {
  const lines = report.trimStart().split('\n');
  const rejected = lines[0].trim() === 'QA REJECTED';
  const none = { rejected, matched: false, wrongCategory: false, category: null, confirmed: false };
  if (!rejected) return none;
  const blocks = [];
  for (const line of lines.slice(1)) {
    if (FINDING_START.test(line) || blocks.length === 0) blocks.push(line);
    else blocks[blocks.length - 1] += `\n${line}`;
  }
  const re = new RegExp(expected.finding, 'i');
  const hits = blocks.filter((b) => re.test(b));
  if (hits.length === 0) return none;
  const tagOf = (b) => LENS_TAG.exec(b)?.[1].toLowerCase() ?? null;
  const right = hits.find((b) => tagOf(b) === category);
  if (right) return { rejected, matched: true, wrongCategory: false, category, confirmed: LABEL_LINE.exec(right)?.[1].toUpperCase() === 'CONFIRMED' };
  return { rejected, matched: false, wrongCategory: true, category: tagOf(hits[0]), confirmed: false };
}

export function estimate(cases, opts, root = process.cwd()) {
  const bodies = {};
  let inTok = 0;
  let runs = 0;
  if (opts.singleAgent) {
    const single = singleAgentPrompt(opts, root).text;
    for (const l of LENSES) bodies[l] = lensPrompt(readLens(l, root).body, opts, root);
    for (const c of cases) {
      for (const files of [c.bad, c.good]) {
        const stack = c.meta.stack;
        for (const l of lensesFor(c, root)) { inTok += tokensOf(casePrompt(bodies[l], files, c.base)) + tokensOf(noteFor({ lens: l, stack, files, fix: c.meta.fix }, root)); runs++; }
        const singleTok = tokensOf(casePrompt(single, files, c.base)) + tokensOf(noteFor({ lens: 'single', single: true, stack, files, wantsRules: stackHasInterface(stack, root), fix: c.meta.fix }, root));
        for (let i = 0; i < singleModelsOf(opts).length; i++) { inTok += singleTok; runs++; }
      }
    }
    const outTok = runs * OUTPUT_TOKENS;
    const usd = opts.priceIn != null && opts.priceOut != null ? (inTok * opts.priceIn + outTok * opts.priceOut) / 1e6 : null;
    return { runs, inTok, outTok, usd, repeatsMayAdd: true };
  }
  for (const c of cases) {
    bodies[c.meta.lens] ??= lensPrompt(readLens(c.meta.lens, root).body, opts, root);
    for (const files of [c.bad, c.good]) {
      inTok += tokensOf(casePrompt(bodies[c.meta.lens], files, c.base)) + tokensOf(noteFor({ lens: c.meta.lens, stack: c.meta.stack, files, fix: c.meta.fix }, root));
      runs++;
    }
  }
  const outTok = runs * OUTPUT_TOKENS;
  const usd = opts.priceIn != null && opts.priceOut != null ? (inTok * opts.priceIn + outTok * opts.priceOut) / 1e6 : null;
  return { runs, inTok, outTok, usd };
}

// `now` is the clock in milliseconds; tests pass a fake one.
export async function evaluate(cases, opts, runner, root = process.cwd(), now = Date.now) {
  const lensInfo = {};
  const rows = [];
  for (const c of cases) {
    const lens = c.meta.lens;
    lensInfo[lens] ??= readLens(lens, root);
    lensInfo[lens].text ??= lensPrompt(lensInfo[lens].body, opts, root);
    const row = { id: c.id, lens };
    for (const variant of ['bad', 'good']) {
      const started = now();
      const note = noteFor({ lens, stack: c.meta.stack, files: c[variant], fix: c.meta.fix }, root);
      const r = await runner({ note, lens, model: opts.model ?? lensInfo[lens].model, effort: lensInfo[lens].effort, disallowedTools: lensInfo[lens].disallowedTools, caseId: c.id, variant, prompt: casePrompt(lensInfo[lens].text, c[variant], c.base), lensText: lensInfo[lens].text, stack: c.meta.stack, files: c[variant], base: c.base });
      const seconds = r.seconds ?? Math.max(0, (now() - started) / 1000);
      const judged = judge(r.report, c.meta.expected);
      row[variant] = { ...judged, confirmed: confirmedOf(r.report, judged), cost: r.cost ?? 0, seconds, report: r.report };
    }
    rows.push(row);
  }
  const per = {};
  for (const r of rows) {
    const p = (per[r.lens] ??= { cases: 0, found: 0, confirmed: 0, falsePositives: 0, cost: 0, seconds: 0 });
    p.cases++;
    if (r.bad.matched) p.found++;
    if (r.bad.confirmed) p.confirmed++;
    if (r.good.rejected) p.falsePositives++;
    p.cost += r.bad.cost + r.good.cost;
    p.seconds += r.bad.seconds + r.good.seconds;
  }
  const sum = (key) => Object.values(per).reduce((s, p) => s + p[key], 0);
  return { rows, per, total: sum('cost'), totalSeconds: sum('seconds') };
}

const sumOf = (xs, f) => xs.reduce((s, x) => s + f(x), 0);

// Runs one thing; when its first result is unexpected it runs twice more and the majority of the three counts.
async function runUnit(call, runner, now, outcomeOf) {
  const runs = [];
  const once = async () => {
    const started = now();
    const r = await runner(call);
    const seconds = r.seconds ?? Math.max(0, (now() - started) / 1000);
    runs.push({ ...outcomeOf(r), cost: r.cost ?? 0, seconds, turns: r.turns ?? null, report: r.report ?? '' });
  };
  await once();
  const repeated = runs[0].unexpected;
  if (repeated) { await once(); await once(); }
  const counts = {};
  for (const r of runs) counts[r.key] = (counts[r.key] ?? 0) + 1;
  const chosen = repeated ? runs.find((r) => counts[r.key] >= 2) ?? runs[0] : runs[0];
  return { ...chosen, cost: sumOf(runs, (r) => r.cost), seconds: sumOf(runs, (r) => r.seconds), turns: runs.map((r) => r.turns), repeated };
}

/**
 * The single-agent mode: on every case, every lens that a build would activate and one QA agent per model. The lenses are
 * judged as before (their own lens finds the defect; any lens that rejects a good variant flags it). The single agent finds the
 * defect only with the category of the case. A case-side with an unexpected result runs twice more and the majority counts.
 */
export async function evaluateSingle(cases, opts, runner, root = process.cwd(), now = Date.now) {
  const lensInfo = Object.fromEntries(LENSES.map((l) => { const i = readLens(l, root); return [l, { ...i, text: lensPrompt(i.body, opts, root) }]; }));
  const single = singleAgentPrompt(opts, root);
  const models = singleModelsOf(opts);
  const rows = [];
  for (const c of cases) {
    const hasInterface = stackHasInterface(c.meta.stack, root);
    const row = { id: c.id, lens: c.meta.lens, lenses: { bad: {}, good: {} }, single: {} };
    for (const variant of ['bad', 'good']) {
      for (const lens of lensesFor(c, root)) {
        const own = lens === c.meta.lens;
        const info = lensInfo[lens];
        row.lenses[variant][lens] = await runUnit(
          { note: noteFor({ lens, stack: c.meta.stack, files: c[variant], fix: c.meta.fix }, root), lens, model: info.model, effort: info.effort, disallowedTools: info.disallowedTools, caseId: c.id, variant, prompt: casePrompt(info.text, c[variant], c.base), lensText: info.text, stack: c.meta.stack, files: c[variant], base: c.base },
          runner, now,
          (r) => {
            const j = judge(r.report ?? '', c.meta.expected);
            if (variant === 'good') return { ...j, key: j.rejected ? 'flagged' : 'passed', unexpected: j.rejected };
            return { ...j, confirmed: own && confirmedOf(r.report ?? '', j), own, key: j.matched ? 'found' : 'missed', unexpected: own && !j.matched };
          },
        );
      }
      const note = noteFor({ lens: 'single', single: true, stack: c.meta.stack, files: c[variant], wantsRules: hasInterface, fix: c.meta.fix }, root);
      for (const model of models) {
        row.single[model] ??= {};
        row.single[model][variant] = await runUnit(
          { note, lens: 'single', single: true, model, effort: SINGLE_EFFORT, disallowedTools: single.disallowedTools, caseId: c.id, variant, prompt: casePrompt(single.text, c[variant], c.base), lensText: single.text, stack: c.meta.stack, files: c[variant], base: c.base, wantsRules: hasInterface, category: c.meta.lens, ...SINGLE_CAPS },
          runner, now,
          (r) => {
            if (r.cut) return { rejected: false, matched: false, wrongCategory: false, confirmed: false, cut: true, key: 'cut', unexpected: false };
            if (variant === 'good') { const rejected = (r.report ?? '').trimStart().split('\n')[0].trim() === 'QA REJECTED'; return { rejected, matched: false, wrongCategory: false, confirmed: false, key: rejected ? 'flagged' : 'passed', unexpected: rejected }; }
            const j = judgeSingle(r.report ?? '', c.meta.expected, c.meta.lens);
            return { ...j, key: j.matched ? 'found' : j.wrongCategory ? 'wrong' : 'missed', unexpected: !j.matched };
          },
        );
      }
    }
    rows.push(row);
  }
  return { mode: 'single', rows, ...aggregateSingle(rows, models) };
}

function aggregateSingle(rows, models) {
  const sideNames = ['lenses', ...models.map((m) => `single-${m}`)];
  const sides = Object.fromEntries(sideNames.map((n) => [n, { found: 0, wrong: 0, flagged: 0, cut: 0, confirmed: 0, cost: 0, seconds: 0, per: {} }]));
  const lists = { wrongCategory: [], flagged: [], cut: [], turns: [], repeated: [] };
  const bump = (side, cat, key, n = 1) => { sides[side][key] += n; const p = (sides[side].per[cat] ??= { cases: 0, found: 0, wrong: 0, flagged: 0, cut: 0, confirmed: 0, cost: 0, seconds: 0 }); p[key] += n; };
  for (const r of rows) {
    for (const side of sideNames) (sides[side].per[r.lens] ??= { cases: 0, found: 0, wrong: 0, flagged: 0, cut: 0, confirmed: 0, cost: 0, seconds: 0 }).cases++;
    // The lenses side: the slowest lens of each case and variant, since a build runs them together.
    for (const variant of ['bad', 'good']) {
      const units = Object.entries(r.lenses[variant]);
      bump('lenses', r.lens, 'cost', sumOf(units, ([, u]) => u.cost));
      bump('lenses', r.lens, 'seconds', Math.max(...units.map(([, u]) => u.seconds)));
      for (const [lens, u] of units) {
        if (u.repeated) lists.repeated.push({ side: 'lenses', caseId: r.id, variant, lens });
        if (variant === 'good' && u.key === 'flagged') lists.flagged.push({ side: 'lenses', caseId: r.id, by: lens, report: u.report });
      }
      if (variant === 'bad') {
        const own = r.lenses.bad[r.lens];
        if (own.matched) bump('lenses', r.lens, 'found');
        if (own.confirmed) bump('lenses', r.lens, 'confirmed');
      } else if (units.some(([, u]) => u.key === 'flagged')) bump('lenses', r.lens, 'flagged');
    }
    for (const model of models) {
      const side = `single-${model}`;
      for (const variant of ['bad', 'good']) {
        const u = r.single[model][variant];
        bump(side, r.lens, 'cost', u.cost);
        bump(side, r.lens, 'seconds', u.seconds);
        lists.turns.push({ side, caseId: r.id, variant, turns: u.turns, cut: u.key === 'cut' });
        if (u.repeated) lists.repeated.push({ side, caseId: r.id, variant });
        if (u.key === 'cut') { bump(side, r.lens, 'cut'); lists.cut.push({ side, caseId: r.id, variant, turns: u.turns }); continue; }
        if (variant === 'bad') {
          if (u.key === 'found') { bump(side, r.lens, 'found'); if (u.confirmed) bump(side, r.lens, 'confirmed'); }
          if (u.key === 'wrong') { bump(side, r.lens, 'wrong'); lists.wrongCategory.push({ side, caseId: r.id, tagged: u.category, report: u.report }); }
        } else if (u.key === 'flagged') { bump(side, r.lens, 'flagged'); lists.flagged.push({ side, caseId: r.id, by: model, report: u.report }); }
      }
    }
  }
  for (const n of sideNames) sides[n].costDiffPct = n === 'lenses' || sides.lenses.cost === 0 ? null : ((sides[n].cost - sides.lenses.cost) / sides.lenses.cost) * 100;
  return { sides, ...lists, total: sumOf(sideNames, (n) => sides[n].cost) };
}

// Stub that spends nothing: rejects every bad variant with the expected text, passes every good one.
// `miss` lists case ids whose bad variant it passes; `falsePositive` lists case ids whose good variant it rejects.
export function stubRunner({ miss = [], falsePositive = [], wrongCategory = [], cut = [], crossFalsePositive = [], cases }) {
  const byId = Object.fromEntries(cases.map((c) => [c.id, c]));
  const finding = (c) => `${c.meta.description} (${c.meta.expected.finding.split('|')[0].replace(/\\/g, '')})`;
  return async ({ caseId, variant, lens, single, model }) => {
    const c = byId[caseId];
    if (single) {
      if (cut.includes(caseId)) return { report: '', cost: 0, turns: 60, cut: true };
      const reject = variant === 'bad' ? !miss.includes(caseId) : falsePositive.includes(caseId);
      const tag = wrongCategory.includes(caseId) ? (c.meta.lens === 'spec' ? 'code' : 'spec') : c.meta.lens;
      const label = c.meta.lens === 'bugs' ? '   Label: CONFIRMED\n' : '';
      return { report: reject ? `QA REJECTED\n1. ${finding(c)}\n   Lens: ${tag}\n${label}` : 'QA PASSED\n', cost: 0, turns: model === 'opus' ? 9 : 7 };
    }
    // A lens on the case of another lens: it passes unless the test says that it flags the good variant.
    if (lens && lens !== c.meta.lens) return { report: variant === 'good' && crossFalsePositive.includes(`${lens}>${caseId}`) ? `QA REJECTED\n1. not in this change (${lens})\n` : 'QA PASSED\n', cost: 0 };
    const reject = variant === 'bad' ? !miss.includes(caseId) : falsePositive.includes(caseId);
    const label = c.meta.lens === 'bugs' ? '   Label: CONFIRMED\n' : '';
    return { report: reject ? `QA REJECTED\n1. ${finding(c)}\n${label}` : 'QA PASSED\n', cost: 0 };
  };
}

const USAGE_LIMIT = /usage limit|rate limit|session limit|hit your limit|credit balance|quota/i;

/**
 * Keeps each finished call in `file` (one JSON line per call), so that a run that stops can be run again without paying for
 * what it already has. A call that fails is tried once more; a usage limit is not retried. A call that still fails stops the
 * run: a hole in the figures would read as a miss or as a pass. `extra` is what changes the result and is not in the call.
 */
export function savingRunner(runner, file, { extra = null, now = Date.now } = {}) {
  const saved = new Map();
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      try { const { key, result } = JSON.parse(line); saved.set(key, result); } catch { /* empty, or cut while it was written */ }
    }
  }
  const seen = new Map();
  const stats = { reused: 0, ran: 0 };
  const wrapped = async (call) => {
    const id = createHash('sha256').update(JSON.stringify([call, extra])).digest('hex');
    // A repeated case makes the same call again: each time is a result of its own.
    const nth = seen.get(id) ?? 0;
    seen.set(id, nth + 1);
    const key = `${id}:${nth}`;
    if (saved.has(key)) { stats.reused++; return saved.get(key); }
    const started = now();
    let result;
    try {
      result = await runner(call);
    } catch (err) {
      if (err.usageLimit) throw err;
      console.error(`${call.caseId} (${call.variant}, ${call.lens}): ${err.message}; trying once more`);
      result = await runner(call);
    }
    appendFileSync(file, `${JSON.stringify({ key, result: { ...result, seconds: Math.max(0, (now() - started) / 1000) } })}\n`);
    stats.ran++;
    return result;
  };
  wrapped.stats = stats;
  return wrapped;
}

export function claudeRunner(spawn, { maxTurns = 12, maxBudgetUsd = 1, make = materialize } = {}) {
  return async (call) => {
    const { lensText, files, model, effort, disallowedTools = [], maxTurns: callTurns, maxBudgetUsd: callBudget } = call;
    const args = ['-p', '--output-format', 'json', '--max-turns', String(callTurns ?? maxTurns), '--max-budget-usd', String(callBudget ?? maxBudgetUsd), '--allowedTools', 'Read,Grep,Glob,Bash(git diff:*),Bash(git status:*),Bash(git log:*),Bash(git show:*)'];
    if (model) args.push('--model', model);
    if (effort) args.push('--effort', effort);
    // --allowedTools only grants permissions: this is what takes the tools of the agent file away, as a real launch does.
    if (disallowedTools.length) args.push('--disallowedTools', disallowedTools.join(','));
    const cwd = make(files, undefined, call.base);
    // The evaluation composes the note before the call, so that a saved call is keyed by all of it.
    const prompt = `${lensText}\n\n${call.note ?? noteFor(call)}`;
    const r = spawn('claude', args, { input: prompt, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, cwd });
    let out = null;
    try { out = JSON.parse(r.stdout); } catch { /* not JSON: handled below */ }
    // A call that stops at its caps is a cut, not a failure of the run.
    const cut = /^error_max_(turns|budget)/.test(out?.subtype ?? '');
    if (!cut && (r.status !== 0 || out?.is_error)) {
      // With --output-format json the reason is usually in stdout, and stderr is empty.
      const why = [r.error?.message, r.stderr, out?.result ?? out?.subtype ?? r.stdout].map((t) => String(t ?? '').trim()).filter(Boolean).join(' | ') || `exit status ${r.status}`;
      const err = new Error(`claude failed: ${why.slice(0, 600)}`);
      err.usageLimit = USAGE_LIMIT.test(why);
      throw err;
    }
    if (!out) throw new Error('claude gave no JSON');
    const res = { report: out.result ?? '', cost: out.total_cost_usd ?? 0 };
    if (out.num_turns != null) res.turns = out.num_turns;
    if (cut) res.cut = true;
    return res;
  };
}

export function renderReport(result, opts, est, date) {
  if (result.mode === 'single') return renderSingleReport(result, opts, est, date);
  const lines = [`# Lens evaluation ${date}`, '', `- Mode: ${opts.dryRun ? 'dry run (stub, no model)' : 'real'}`, `- Model: ${opts.model ?? 'the one of each lens file'}`,
    `- Rule removed: ${opts.withoutRule ?? 'none'}`, `- Skill added: ${opts.withSkill ?? 'none'}`,
    `- Estimated cost: ${est.usd == null ? `${est.inTok} input tokens, ${est.outTok} output tokens (no prices given)` : `${est.usd.toFixed(2)} USD`}`, '',
    '| Lens | Defects found | Good variants flagged | Cost (USD) | Time (s) | Time per run (s) |', '| --- | --- | --- | --- | --- | --- |'];
  for (const [lens, p] of Object.entries(result.per)) lines.push(`| ${lens} | ${p.found}/${p.cases} | ${p.falsePositives}/${p.cases} | ${p.cost.toFixed(2)} | ${p.seconds.toFixed(1)} | ${(p.seconds / (2 * p.cases)).toFixed(1)} |`);
  if (result.per.bugs) lines.push('', `The bugs lens labelled ${result.per.bugs.confirmed} of the ${result.per.bugs.found} defects it found as CONFIRMED (only a CONFIRMED finding can block when \`qa.bugs\` is \`blocking\`).`);
  lines.push('', `Total cost: ${result.total.toFixed(2)} USD`, `Total time: ${(result.totalSeconds ?? 0).toFixed(1)} s (the lenses run one at a time, so this is the time of one pass over every case)`, '', '## Cases', '');
  for (const r of result.rows) lines.push(`- ${r.id}: bad ${r.bad.matched ? 'found' : r.bad.rejected ? 'rejected for another reason' : 'missed'}; good ${r.good.rejected ? 'FLAGGED' : 'passed'}`);
  // What the lens said where the result is not the expected one, to tell a fault of the lens from a fault of the fixture.
  const cut = (t) => String(t ?? '').trim().slice(0, 1500);
  const odd = result.rows.flatMap((r) => [
    ...(r.bad.matched ? [] : [[`${r.id} (bad variant, not found)`, r.bad.report]]),
    ...(r.good.rejected ? [[`${r.id} (good variant, flagged)`, r.good.report]] : []),
  ]);
  if (odd.length) {
    lines.push('', '## What the lens said where the result was not the expected one', '');
    for (const [title, text] of odd) lines.push(`### ${title}`, '', '```', cut(text), '```', '');
  }
  return `${lines.join('\n')}\n`;
}

const SIDE_LABEL = { lenses: 'The lenses', 'single-sonnet': 'Single agent, sonnet (high)', 'single-opus': 'Single agent, opus (high)' };
const pct = (v) => (v == null ? 'n/a' : `${v >= 0 ? '+' : ''}${v.toFixed(1)} %`);

function renderSingleReport(result, opts, est, date) {
  const names = Object.keys(result.sides);
  const cut = (t) => String(t ?? '').trim().slice(0, 1500);
  const lines = [`# Lens evaluation, single-agent mode, ${date}`, '', `- Mode: ${opts.dryRun ? 'dry run (stub, no model)' : 'real'}`,
    '- Lenses: every lens a build would activate, with the model and effort of its agent file',
    `- Single agent: ${singleModelsOf(opts).map((m) => `\`${m}\` at \`high\` effort`).join(' and ')}, caps of 60 turns and 5 USD per call`,
    `- Estimated cost: ${est.usd == null ? `${est.inTok} input tokens, ${est.outTok} output tokens (no prices given)` : `${est.usd.toFixed(2)} USD`}; repeated cases may have added runs`, '',
    '| Side | Defects found | Found with the wrong category | Good variants flagged | Cut calls | Total cost (USD) | Cost vs the lenses | Time (s) |', '| --- | --- | --- | --- | --- | --- | --- | --- |'];
  const cases = result.rows.length;
  for (const n of names) { const s = result.sides[n]; lines.push(`| ${SIDE_LABEL[n]} | ${s.found}/${cases} | ${s.wrong} | ${s.flagged} | ${s.cut} | ${s.cost.toFixed(2)} | ${pct(s.costDiffPct)} | ${s.seconds.toFixed(1)} |`); }
  lines.push('', 'Time of the lenses: the slowest lens of each case, since a build runs them together. Time of the single agent: the sum of its calls.', '', '## Per category', '',
    '| Category | Side | Defects found | Wrong category | Good variants flagged | Cut calls | Cost (USD) | Time (s) |', '| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const cat of [...new Set(result.rows.map((r) => r.lens))]) for (const n of names) { const p = result.sides[n].per[cat]; lines.push(`| ${cat} | ${SIDE_LABEL[n]} | ${p.found}/${p.cases} | ${p.wrong} | ${p.flagged} | ${p.cut} | ${p.cost.toFixed(2)} | ${p.seconds.toFixed(1)} |`); }
  const bugs = names.map((n) => [n, result.sides[n].per.bugs]).filter(([, p]) => p);
  if (bugs.length) lines.push('', ...bugs.map(([n, p]) => `${SIDE_LABEL[n]}: ${p.confirmed} of the ${p.found} bugs defects found were labelled CONFIRMED (this stays outside the figures above).`));
  lines.push('', '## Found with the wrong category', '');
  lines.push(...(result.wrongCategory.length ? result.wrongCategory.flatMap((w) => [`### ${w.caseId} (${SIDE_LABEL[w.side]}, tagged ${w.tagged ?? 'with no category'})`, '', '```', cut(w.report), '```', '']) : ['None.', '']));
  lines.push('## Good variants flagged', '');
  lines.push(...(result.flagged.length ? result.flagged.flatMap((f) => [`### ${f.caseId} (${SIDE_LABEL[f.side]}, by ${f.by})`, '', '```', cut(f.report), '```', '']) : ['None.', '']));
  lines.push('## Cut calls', '');
  lines.push(...(result.cut.length ? result.cut.map((c) => `- ${c.caseId} (${SIDE_LABEL[c.side]}, ${c.variant}): cut after ${c.turns.join(', ')} turns`) : ['None.']), '', '## Turns of each call of the single agent', '', '| Case | Variant | Side | Turns |', '| --- | --- | --- | --- |');
  for (const t of result.turns) lines.push(`| ${t.caseId} | ${t.variant} | ${SIDE_LABEL[t.side]} | ${t.turns.map((x) => x ?? 'n/a').join(', ')}${t.cut ? ' (cut)' : ''} |`);
  lines.push('', '## Cases repeated', '');
  lines.push(...(result.repeated.length ? result.repeated.map((r) => `- ${r.caseId} (${SIDE_LABEL[r.side]}, ${r.variant}${r.lens ? `, lens ${r.lens}` : ''}): ran twice more, the majority of three counts`) : ['None.']), '',
    'These are figures only. A person classifies each good variant flagged as a fault of the agent or of the case before anything is decided.', '');
  return `${lines.join('\n')}\n`;
}

export { loadCases };
