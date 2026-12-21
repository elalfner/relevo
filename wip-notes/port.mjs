// One-off: copies OpenSpec sources into the engine, dropping doc comments and unused declarations.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const [src, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const CREDIT = '// Ported from OpenSpec 2.4.1, (c) 2025 Fission AI Inc, MIT License';
const strip = (t) => t
  .replace(/^[ \t]*\/\*\*[\s\S]*?\*\/[ \t]*\n/gm, '')
  .replace(/^[ \t]*\/\/.*\n?/gm, '')
  .replace(/\uFEFF/g, '\\uFEFF');
const drop = (t, head) => {
  const lines = t.split('\n');
  const i = lines.findIndex((l) => l.startsWith(head) || (head.startsWith(' ') && l.includes(head)));
  if (i < 0) throw new Error(`not found: ${head}`);
  const indent = lines[i].match(/^\s*/)[0];
  let j = i;
  if (!/;(\s*\/\/.*)?$/.test(lines[i].trimEnd())) while (lines[j] !== `${indent}}`) j++;
  lines.splice(i, j - i + 1);
  return lines.join('\n');
};
const port = (from, to, about, drops = [], edit = (t) => t) => {
  let t = strip(readFileSync(`${src}/${from}`, 'utf8'));
  for (const head of drops) t = drop(t, head);
  t = edit(t).replace(/(from '\.\/[\w-]+)\.js'/g, "$1.mjs'").replace(/\n{3,}/g, '\n\n').trim();
  writeFileSync(`${out}/${to}`, `${CREDIT}\n// ${about}\n\n${t}\n`);
};
port('core/parsers/code-fence.js', 'code-fence.mjs', 'Which lines of a Markdown file are inside a fenced code block.');
port('core/parsers/requirement-text.js', 'requirement-text.mjs', 'The body and the scenarios of one requirement block.',
  ['const BOLD_TRIGGER_STEP', 'const BARE_TRIGGER_STEP', 'const BOLD_OUTCOME_STEP', 'const BARE_OUTCOME_STEP', 'export function scenarioStepCoverage', 'export function countEmptyScenarios'],
  (t) => t.replace("export { buildCodeFenceMask } from './code-fence.js';\n", ''));
port('core/parsers/requirement-blocks.js', 'requirement-blocks.mjs', 'Requirement blocks of a main specification and the delta sections of a change.',
  ['export function findMissingCurrentScenarios', 'export function isScenarioLabeledHeader']);
port('core/parsers/spec-structure.js', 'spec-structure.mjs', 'What makes a main specification impossible to update safely.');
port('core/parsers/markdown-parser.js', 'markdown-parser.mjs', 'A main specification as the validator of OpenSpec reads it.',
  ['    parseChange(name) {', '    parseDeltas(content) {']);
port('utils/line-endings.js', 'line-endings.mjs', 'A rewritten specification keeps the line ending it had.');
port('core/specs-apply.js', 'merge.mjs', 'The merge of the deltas of one capability into its main specification: text in, text out.',
  ['import { promises', 'import { randomUUID', "import path from", "import chalk", 'function isLexicallyWithin', 'function resolveTrustedSpecPath', 'function assertTrustedSpecPath',
    'export async function findSpecUpdates', 'export async function retireSpec', 'export async function finalizeRetiredSpec', 'async function isInsideRealDir',
    'export async function pruneEmptyDirs', 'export async function writeUpdatedSpec'],
  (t) => {
    const swap = (a, b) => { if (!t.includes(a)) throw new Error(`not found: ${a}`); t = t.replace(a, () => b); };
    const from = t.indexOf("import { findMainSpecStructureIssues }");
    const to = t.indexOf("export async function buildUpdatedSpec");
    t = `${t.slice(from, to).replace(/^import \{ (discoverSpecFiles|FileSystemUtils|assertSpecFileWithin|matchLineEnding) \}.*\n/gm, '')}${t.slice(to)}`;
    swap('export async function buildUpdatedSpec(update, changeName, options = {}) {', 'export function buildUpdatedSpec(update, changeName) {');
    const w0 = t.indexOf('    const warn = (message) => {');
    const w1 = t.indexOf('    const specName = update.id;');
    t = `${t.slice(0, w0)}    const warn = (message) => warnings.push(message);\n    const changeContent = update.source;\n    const plan = parseDeltaSpec(changeContent);\n${t.slice(w1)}`;
    const r0 = t.indexOf('    assertTrustedSpecPath(update.targetRoot, update.target);\n    try {');
    const r1 = t.indexOf('        if (deltaPurpose) {', r0);
    t = `${t.slice(0, r0)}    if (update.target !== undefined) {\n        targetContent = update.target;\n${t.slice(r1)}`;
    const c0 = t.indexOf('    catch (error) {\n        const code = error?.code;');
    const c1 = t.indexOf('        if (plan.modified.length > 0 || plan.renamed.length > 0) {', c0);
    t = `${t.slice(0, c0)}    else {\n${t.slice(c1)}`;
    swap('Edit ${update.target} directly to change it.', 'Edit openspec/specs/${specName}/spec.md directly to change it.');
    return t;
  });
