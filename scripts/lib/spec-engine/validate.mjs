// Ported from OpenSpec 2.4.1, (c) 2025 Fission AI Inc, MIT License
// The errors of OpenSpec's validator that make an archive stop. Its warnings never stop one and are not ported.

import { join } from 'node:path';
import { fileAt } from './files.mjs';
import { SPEC_NO_REQUIREMENTS } from './constants.mjs';
import { MarkdownParser } from './markdown-parser.mjs';
import { extractRequirementsSection, foldRequirementName, isUnrecognizedDeltaSection, normalizeRequirementName, parseDeltaSpec } from './requirement-blocks.mjs';
import { countScenarios, extractRequirementBody } from './requirement-text.mjs';
import { discoverSpecFiles, findUnreadDeltaFiles, hasAnyFileUnder } from './spec-files.mjs';
import { findMainSpecStructureIssues } from './spec-structure.mjs';

/** Whether OpenSpec validates the deltas of this change at all before it archives it. */
export function validatesDeltas(folder, changeDir, skipSpecs) {
  const specsDir = join(changeDir, 'specs');
  folder.real(specsDir);
  if (fileAt(join(specsDir, 'spec.md')) || findUnreadDeltaFiles(folder, specsDir).length > 0) return true;
  if (skipSpecs.unhonorable || (skipSpecs.declared && hasAnyFileUnder(folder, specsDir))) return true;
  return discoverSpecFiles(folder, specsDir).some(({ path }) => /^##\s+(ADDED|MODIFIED|REMOVED|RENAMED)\s+Requirements/im.test(folder.read(path)));
}

function repeated(names, label) {
  const seen = new Set();
  const errors = [];
  for (const name of names) {
    const key = normalizeRequirementName(name);
    if (seen.has(key)) errors.push(`duplicate ${label}: "${name}"`);
    seen.add(key);
  }
  return { seen, errors };
}

function planErrors(plan) {
  const errors = plan.unpairedRenames.map((u) => `line ${u.line}: RENAMED ${u.side} "${u.name}" has no matching line`);
  for (const orphan of plan.orphanedRequirements) {
    if (isUnrecognizedDeltaSection(orphan.section)) errors.push(`line ${orphan.line}: requirement "${orphan.name}" is under "## ${orphan.section}", which is not a delta section`);
  }
  if (plan.added.length + plan.modified.length + plan.removed.length + plan.renamed.length === 0) errors.push('no requirement entries in a delta section');
  for (const [section, blocks] of [['ADDED', plan.added], ['MODIFIED', plan.modified]]) {
    for (const block of blocks) {
      const body = block.raw.split('\n').slice(1);
      if (!extractRequirementBody(body)) errors.push(`${section} "${block.name}" is missing requirement text`);
      if (countScenarios(body) < 1) errors.push(`${section} "${block.name}" must include at least one scenario`);
    }
  }
  const added = repeated(plan.added.map((b) => b.name), 'requirement in ADDED');
  const modified = repeated(plan.modified.map((b) => b.name), 'requirement in MODIFIED');
  const removed = repeated(plan.removed, 'requirement in REMOVED');
  const from = repeated(plan.renamed.map((r) => r.from), 'FROM in RENAMED');
  const to = repeated(plan.renamed.map((r) => r.to), 'TO in RENAMED');
  errors.push(...added.errors, ...modified.errors, ...removed.errors, ...from.errors, ...to.errors);
  for (const name of modified.seen) {
    if (removed.seen.has(name)) errors.push(`requirement in both MODIFIED and REMOVED: "${name}"`);
    if (added.seen.has(name)) errors.push(`requirement in both MODIFIED and ADDED: "${name}"`);
  }
  for (const name of added.seen) if (removed.seen.has(name)) errors.push(`requirement in both ADDED and REMOVED: "${name}"`);
  for (const rename of plan.renamed) {
    const oldName = normalizeRequirementName(rename.from);
    if (modified.seen.has(oldName)) errors.push(`MODIFIED names the old header of a rename; use "${rename.to}"`);
    if (added.seen.has(normalizeRequirementName(rename.to))) errors.push(`RENAMED TO collides with ADDED: "${rename.to}"`);
    if ([...removed.seen].some((r) => foldRequirementName(r) === foldRequirementName(oldName))) errors.push(`requirement in both RENAMED and REMOVED: "${rename.from}"`);
  }
  return { errors, total: plan.added.length + plan.modified.length + plan.removed.length + plan.renamed.length };
}

/** The errors in the deltas of a change. */
export function deltaErrors(folder, changeDir, skipSpecs, unreadable) {
  const specsDir = join(changeDir, 'specs');
  const rootSpec = fileAt(join(specsDir, 'spec.md'));
  const errors = rootSpec ? ['specs/spec.md: a delta specification must be inside a capability folder'] : [];
  let total = 0;
  for (const { id, path } of discoverSpecFiles(folder, specsDir)) {
    const found = planErrors(parseDeltaSpec(folder.read(path)));
    total += found.total;
    errors.push(...found.errors.map((message) => `specs/${id}/spec.md: ${message}`));
  }
  const unread = findUnreadDeltaFiles(folder, specsDir);
  errors.push(...unread.map((path) => `specs/${path}: delta sections outside a capability's spec.md are never archived`));
  if (skipSpecs.unhonorable) errors.push(`.openspec.yaml sets skip_specs but it cannot be honored: ${skipSpecs.reason}`);
  if (skipSpecs.declared && hasAnyFileUnder(folder, specsDir)) errors.push('skip_specs is set but there are files under specs/');
  if (total === 0 && !rootSpec && unread.length === 0 && !skipSpecs.declared) {
    errors.push(unreadable && !skipSpecs.unhonorable ? `the change has no deltas, and ${unreadable}` : 'the change has no deltas');
  }
  return errors;
}

/** The errors of a main specification, as it would be written. */
export function specErrors(name, content) {
  let spec;
  try {
    spec = new MarkdownParser(content).parseSpec(name);
  } catch (err) {
    return [err.message];
  }
  const errors = spec.requirements.length === 0 ? [SPEC_NO_REQUIREMENTS] : [];
  for (const requirement of spec.requirements) {
    if (!requirement.text) errors.push('Requirement text cannot be empty');
    if (requirement.scenarios.length === 0) errors.push(`Requirement "${requirement.name}" must have at least one scenario`);
  }
  errors.push(...findMainSpecStructureIssues(content).map((issue) => `line ${issue.line}: ${issue.message}`));
  for (const block of extractRequirementsSection(content).bodyBlocks) {
    if (!extractRequirementBody(block.raw.split('\n').slice(1))) errors.push(`Requirement "${block.name}" is missing requirement text`);
  }
  return errors;
}
