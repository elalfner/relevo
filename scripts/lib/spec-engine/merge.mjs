// Ported from OpenSpec 2.4.1, (c) 2025 Fission AI Inc, MIT License
// The merge of the deltas of one capability into its main specification: text in, text out.
// Differs from the source: it takes the text of both files, and it collects every clash of a capability before refusing.

import { extractRequirementsSection, diffScenarioNames, describeScenarioBalance, describeUnappliedContent, foldRequirementName, isUnrecognizedDeltaSection, parseDeltaSpec, findFrontmatterEnd, normalizeRequirementName } from './requirement-blocks.mjs';
import { findMainSpecStructureIssues } from './spec-structure.mjs';
import { buildCodeFenceMask } from './code-fence.mjs';
import { MarkdownParser } from './markdown-parser.mjs';
import { MIN_PURPOSE_LENGTH, PURPOSE_PLACEHOLDER_PREFIX, PURPOSE_PLACEHOLDER_SUFFIX } from './constants.mjs';

export function buildUpdatedSpec(update, changeName) {
    const warnings = [];
    const warn = (message) => warnings.push(message);
    const changeContent = update.source;
    const plan = parseDeltaSpec(changeContent);
    const specName = update.id;
    if (plan.unpairedRenames.length > 0) {
        const first = plan.unpairedRenames[0];
        const missing = first.side === 'FROM' ? 'TO' : 'FROM';
        throw new Error(`${specName} validation failed - RENAMED entry on line ${first.line} has no matching ${missing}: ` +
            `for header "### Requirement: ${first.name}". ` +
            `Write each rename as a FROM: line followed immediately by its TO: line.`);
    }
    const misplaced = plan.orphanedRequirements.find((o) => isUnrecognizedDeltaSection(o.section));
    if (misplaced) {
        throw new Error(`${specName} validation failed - requirement "${misplaced.name}" (line ${misplaced.line}) is under ` +
            `"## ${misplaced.section}", which is not a delta section, so it would not be applied. ` +
            `Move it under ADDED/MODIFIED/REMOVED/RENAMED Requirements.`);
    }
    for (const orphan of plan.orphanedRequirements) {
        const where = orphan.section
            ? `under "## ${orphan.section}"`
            : 'above the first "## " section';
        warn(`${specName} - requirement "${orphan.name}" (line ${orphan.line}) is ${where}, ` +
            `which is not a delta section, so it was not applied. ` +
            `Move it under ADDED/MODIFIED/REMOVED/RENAMED Requirements.`);
    }
    if (plan.hasFrontmatter) {
        warn(`${specName} - frontmatter (line 1) is not carried into the main spec. It stays with the change.`);
    }
    for (const lost of plan.unappliedContent) {
        warn(`${specName} - ${describeUnappliedContent(lost)} (line ${lost.line}) is not carried into the main spec.`);
    }
    const addedNames = new Set();
    for (const add of plan.added) {
        const name = normalizeRequirementName(add.name);
        if (addedNames.has(name)) {
            throw new Error(`${specName} validation failed - duplicate requirement in ADDED for header "### Requirement: ${add.name}"`);
        }
        addedNames.add(name);
    }
    const modifiedNames = new Set();
    for (const mod of plan.modified) {
        const name = normalizeRequirementName(mod.name);
        if (modifiedNames.has(name)) {
            throw new Error(`${specName} validation failed - duplicate requirement in MODIFIED for header "### Requirement: ${mod.name}"`);
        }
        modifiedNames.add(name);
    }
    const removedNamesSet = new Set();
    for (const rem of plan.removed) {
        const name = normalizeRequirementName(rem);
        if (removedNamesSet.has(name)) {
            throw new Error(`${specName} validation failed - duplicate requirement in REMOVED for header "### Requirement: ${rem}"`);
        }
        removedNamesSet.add(name);
    }
    const renamedFromSet = new Set();
    const renamedToSet = new Set();
    for (const { from, to } of plan.renamed) {
        const fromNorm = normalizeRequirementName(from);
        const toNorm = normalizeRequirementName(to);
        if (renamedFromSet.has(fromNorm)) {
            throw new Error(`${specName} validation failed - duplicate FROM in RENAMED for header "### Requirement: ${from}"`);
        }
        if (renamedToSet.has(toNorm)) {
            throw new Error(`${specName} validation failed - duplicate TO in RENAMED for header "### Requirement: ${to}"`);
        }
        renamedFromSet.add(fromNorm);
        renamedToSet.add(toNorm);
    }
    const conflicts = [];
    for (const n of modifiedNames) {
        if (removedNamesSet.has(n))
            conflicts.push({ name: n, a: 'MODIFIED', b: 'REMOVED' });
        if (addedNames.has(n))
            conflicts.push({ name: n, a: 'MODIFIED', b: 'ADDED' });
    }
    for (const n of addedNames) {
        if (removedNamesSet.has(n))
            conflicts.push({ name: n, a: 'ADDED', b: 'REMOVED' });
    }
    for (const { from, to } of plan.renamed) {
        const fromNorm = normalizeRequirementName(from);
        const toNorm = normalizeRequirementName(to);
        const removedFoldMatch = [...removedNamesSet].find((r) => foldRequirementName(r) === foldRequirementName(fromNorm));
        if (removedFoldMatch !== undefined) {
            throw new Error(`${specName} validation failed - requirement present in multiple sections (RENAMED and REMOVED) for header "### Requirement: ${from}"` +
                (removedFoldMatch === fromNorm ? '' : ` (REMOVED spells it "${removedFoldMatch}")`));
        }
        if (modifiedNames.has(fromNorm)) {
            throw new Error(`${specName} validation failed - when a rename exists, MODIFIED must reference the NEW header "### Requirement: ${to}"`);
        }
        if (addedNames.has(toNorm)) {
            throw new Error(`${specName} validation failed - RENAMED TO header collides with ADDED for "### Requirement: ${to}"`);
        }
    }
    if (conflicts.length > 0) {
        const c = conflicts[0];
        throw new Error(`${specName} validation failed - requirement present in multiple sections (${c.a} and ${c.b}) for header "### Requirement: ${c.name}"`);
    }
    const hasAnyDelta = plan.added.length + plan.modified.length + plan.removed.length + plan.renamed.length > 0;
    if (!hasAnyDelta) {
        throw new Error(`Delta parsing found no operations for ${update.id}. ` +
            `Provide ADDED/MODIFIED/REMOVED/RENAMED sections in change spec.`);
    }
    const deltaPurpose = extractPurposeSection(changeContent);
    let targetContent;
    let isNewSpec = false;
    if (update.target !== undefined) {
        targetContent = update.target;
        if (deltaPurpose) {
            const existingPurpose = extractPurposeSection(targetContent);
            if (existingPurpose && existingPurpose !== deltaPurpose) {
                warn(`${specName} - delta Purpose ignored; ${specName} already has one. ` +
                    `Edit openspec/specs/${specName}/spec.md directly to change it.`);
            }
        }
    }
    else {
        if (plan.modified.length > 0 || plan.renamed.length > 0) {
            throw new Error(`${specName}: target spec does not exist; only ADDED requirements are allowed for new specs. MODIFIED and RENAMED operations require an existing spec.`);
        }
        if (plan.removed.length > 0) {
            warn(`${specName} - ${plan.removed.length} REMOVED requirement(s) ignored for new spec (nothing to remove).`);
        }
        isNewSpec = true;
        targetContent = buildSpecSkeleton(specName, changeName, deltaPurpose);
        const overview = deltaPurpose ? readableOverview(targetContent, specName) : null;
        if (deltaPurpose && !overview) {
            targetContent = buildSpecSkeleton(specName, changeName);
            warn(`${specName} - delta Purpose ignored (it would leave the new spec unreadable); wrote the placeholder Purpose instead.`);
        }
        else if (overview && overview.length < MIN_PURPOSE_LENGTH) {
            warn(`${specName} - carried Purpose is under ${MIN_PURPOSE_LENGTH} characters; ` +
                `openspec validate --strict reports it as too brief.`);
        }
    }
    const structureIssues = findMainSpecStructureIssues(targetContent);
    if (structureIssues.length > 0) {
        const details = structureIssues
            .map(issue => `line ${issue.line}: ${issue.message}`)
            .join('\n');
        throw new Error(`${specName}: target spec is structurally invalid and cannot be updated until fixed:\n${details}`);
    }
    const parts = extractRequirementsSection(targetContent);
    const nameToBlock = new Map();
    for (const block of parts.bodyBlocks) {
        nameToBlock.set(normalizeRequirementName(block.name), block);
    }
    const orderedKeys = parts.bodyBlocks.map((block) => normalizeRequirementName(block.name));
    const clashes = [];
    let renamedApplied = 0;
    for (const r of plan.renamed) {
        const from = normalizeRequirementName(r.from);
        const to = normalizeRequirementName(r.to);
        if (!nameToBlock.has(from)) {
            if (nameToBlock.has(to)) {
                const nearMiss = [...nameToBlock.keys()].find((k) => k !== to && foldRequirementName(k) === foldRequirementName(from));
                if (nearMiss !== undefined) {
                    clashes.push(`${specName} RENAMED failed for header "### Requirement: ${r.from}" - source not found, but "### Requirement: ${nameToBlock.get(nearMiss).name}" exists; fix the header to match it exactly`);
                    continue;
                }
                continue;
            }
            clashes.push(`${specName} RENAMED failed for header "### Requirement: ${r.from}" - source not found`);
            continue;
        }
        if (nameToBlock.has(to)) {
            clashes.push(`${specName} RENAMED failed for header "### Requirement: ${r.to}" - target already exists`);
            continue;
        }
        const targetNearMiss = [...nameToBlock.keys()].find((k) => k !== from && foldRequirementName(k) === foldRequirementName(to));
        if (targetNearMiss !== undefined) {
            clashes.push(`${specName} RENAMED failed for header "### Requirement: ${r.to}" - "### Requirement: ${nameToBlock.get(targetNearMiss).name}" already exists and differs only in case or spacing; choose a distinct name`);
            continue;
        }
        const block = nameToBlock.get(from);
        const newHeader = `### Requirement: ${to}`;
        const rawLines = block.raw.split('\n');
        rawLines[0] = newHeader;
        const renamedBlock = {
            headerLine: newHeader,
            name: to,
            raw: rawLines.join('\n'),
        };
        nameToBlock.delete(from);
        nameToBlock.set(to, renamedBlock);
        const orderIndex = orderedKeys.indexOf(from);
        if (orderIndex >= 0) {
            orderedKeys[orderIndex] = to;
        }
        renamedApplied++;
    }
    let removedApplied = 0;
    for (const name of plan.removed) {
        const key = normalizeRequirementName(name);
        if (!nameToBlock.has(key)) {
            if (!isNewSpec) {
                const nearMiss = [...nameToBlock.keys()].find((k) => foldRequirementName(k) === foldRequirementName(key));
                if (nearMiss !== undefined) {
                    clashes.push(`${specName} REMOVED failed for header "### Requirement: ${name}" - not found, but "### Requirement: ${nameToBlock.get(nearMiss).name}" exists; fix the header to match it exactly`);
                    continue;
                }
                warn(`${specName} - REMOVED requirement "${name}" is not in the current spec; treating it as already removed.`);
            }
            continue;
        }
        nameToBlock.delete(key);
        removedApplied++;
    }
    let modifiedApplied = 0;
    for (const mod of plan.modified) {
        const key = normalizeRequirementName(mod.name);
        const currentBlock = nameToBlock.get(key);
        if (!currentBlock) {
            clashes.push(`${specName} MODIFIED failed for header "### Requirement: ${mod.name}" - not found`);
            continue;
        }
        const modHeaderMatch = mod.raw.split('\n')[0].match(/^###\s*Requirement:\s*(.+)\s*$/i);
        if (!modHeaderMatch || normalizeRequirementName(modHeaderMatch[1]) !== key) {
            clashes.push(`${specName} MODIFIED failed for header "### Requirement: ${mod.name}" - header mismatch in content`);
            continue;
        }
        const scenarioDiff = diffScenarioNames(currentBlock, mod);
        if (scenarioDiff.missing.length > 0) {
            clashes.push(`${specName} MODIFIED failed for header "### Requirement: ${mod.name}" - current spec contains scenario(s) not present in the modified block: ${scenarioDiff.missing.map(name => `"${name}"`).join(', ')}. ${describeScenarioBalance(scenarioDiff)} Refresh the change spec before archiving to avoid dropping scenarios.`);
            continue;
        }
        if (normalizeBlockRaw(currentBlock.raw) !== normalizeBlockRaw(mod.raw)) {
            modifiedApplied++;
        }
        nameToBlock.set(key, mod);
    }
    let addedApplied = 0;
    for (const add of plan.added) {
        const key = normalizeRequirementName(add.name);
        const existing = nameToBlock.get(key);
        if (existing) {
            if (normalizeBlockRaw(existing.raw) === normalizeBlockRaw(add.raw)) {
                continue;
            }
            clashes.push(`${specName} ADDED failed for header "### Requirement: ${add.name}" - already exists`);
            continue;
        }
        const nearMiss = [...nameToBlock.keys()].find((k) => foldRequirementName(k) === foldRequirementName(key));
        if (nearMiss !== undefined) {
            clashes.push(`${specName} ADDED failed for header "### Requirement: ${add.name}" - "### Requirement: ${nameToBlock.get(nearMiss).name}" already exists and differs only in case or spacing; use MODIFIED with that exact header to change it, or choose a distinct name`);
            continue;
        }
        nameToBlock.set(key, add);
        addedApplied++;
    }
    if (clashes.length > 0) throw new Error(clashes.join('\n'));
    const keptOrder = [];
    const seen = new Set();
    for (let index = 0; index < parts.bodyBlocks.length; index++) {
        const block = parts.bodyBlocks[index];
        const key = orderedKeys[index];
        const replacement = nameToBlock.get(key);
        if (replacement) {
            keptOrder.push(replacement);
            seen.add(key);
        }
        const replacementFromOriginal = replacement;
        if (replacementFromOriginal !== block) {
            const foreign = firstForeignTail(block.raw);
            const replacementRaw = replacementFromOriginal?.raw;
            const normalizedForeign = foreign ? normalizeBlockRaw(foreign.raw) : '';
            const keepsForeignTail = foreign !== undefined &&
                replacementRaw !== undefined &&
                countOccurrences(normalizeBlockRaw(replacementRaw), normalizedForeign) >=
                    countOccurrences(normalizeBlockRaw(block.raw), normalizedForeign);
            if (foreign && !keepsForeignTail) {
                warn(`${specName} - "${foreign.heading}" sits inside requirement "${block.name}" and goes with it. ` +
                    'Move it under its own requirement, or above `## Requirements`, to keep it.');
            }
        }
    }
    for (const [key, block] of nameToBlock.entries()) {
        if (!seen.has(key)) {
            keptOrder.push(block);
        }
    }
    const reqBody = [parts.preamble && parts.preamble.trim() ? parts.preamble.trimEnd() : '']
        .filter(Boolean)
        .concat(keptOrder.map((b) => b.raw))
        .join('\n\n')
        .trimEnd();
    const rebuilt = collapseBlankRunsOutsideFences([parts.before.trimEnd(), parts.headerLine, reqBody, parts.after.trim()]
        .filter((s) => s !== '')
        .join('\n\n')).trimEnd() + '\n';
    return {
        rebuilt,
        counts: {
            added: addedApplied,
            modified: modifiedApplied,
            removed: removedApplied,
            renamed: renamedApplied,
        },
        warnings,
        noRequirementBlocks: keptOrder.length === 0,
        unaccountedContent: contentTheMergeCannotName(parts),
    };
}
function firstForeignTail(raw) {
    const lines = raw.replace(/\r\n?/g, '\n').split('\n');
    const fenceMask = buildCodeFenceMask(lines);
    for (let index = 1; index < lines.length; index++) {
        if (fenceMask[index])
            continue;
        if (/^ {0,3}#{1,3}(?:[ \t]|$)/.test(lines[index])) {
            return {
                heading: lines[index].trim(),
                raw: lines.slice(index).join('\n').trimEnd(),
            };
        }
    }
    return undefined;
}
function contentColumn(prefix) {
    let column = 0;
    for (const char of prefix)
        column += char === '\t' ? 4 - (column % 4) : 1;
    return column;
}
const OPENS_HTML_BLOCK = /^<(?:(?:script|pre|style|textarea)(?:[ \t>]|$)|!--|\?|![a-z]|!\[CDATA\[|\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?:[ \t>]|\/>|$))/i;
const HTML_TAG_ALONE = /^(?:<[A-Za-z][A-Za-z0-9-]*(?:\s+[A-Za-z_:][\w.:-]*(?:\s*=\s*(?:[^\s"'=<>`]+|'[^']*'|"[^"]*"))?)*\s*\/?>|<\/[A-Za-z][A-Za-z0-9-]*\s*>)\s*$/;
function mayBeRawHtml(line) {
    const text = line.trim();
    return OPENS_HTML_BLOCK.test(text) || HTML_TAG_ALONE.test(text);
}
function interruptsParagraph(line) {
    return (/^ {0,3}(?:>|(?:[-*_][ \t]*){3,}$|(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)|\|)/.test(line) ||
        (/^ {0,3}</.test(line) && mayBeRawHtml(line)));
}
const LIST_ITEM = /^(\s*(?:[-*+]|\d{1,9}[.)])\s+)/;
function dropIndent(line, columns) {
    let column = 0;
    let index = 0;
    while (index < line.length && column < columns) {
        const char = line[index];
        if (char === ' ')
            column += 1;
        else if (char === '\t')
            column += 4 - (column % 4);
        else
            break;
        index++;
    }
    return line.slice(index);
}
function isHeadingLine(line) {
    return /^ {0,3}#{1,6}(?:[ \t]|$)/.test(line) || /^\s*<h[1-6]\b/i.test(line);
}
function contentTheMergeCannotName(parts) {
    const leftovers = [];
    const beforeLines = parts.before.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    const beforeMask = buildCodeFenceMask(beforeLines);
    let inPurpose = false;
    let titleSeen = false;
    let previousLine = '';
    for (let index = 0; index < beforeLines.length; index++) {
        const line = beforeLines[index];
        if (!line.trim()) {
            previousLine = '';
            continue;
        }
        if (!beforeMask[index]) {
            const section = line.match(/^ {0,3}##\s+(.+?)\s*$/);
            if (section) {
                inPurpose = /^purpose$/i.test(section[1].trim());
                if (!inPurpose)
                    leftovers.push(line.trim());
                previousLine = line;
                continue;
            }
            const setext = inPurpose && previousLine.trim() && /^ {0,3}(=+|-+)\s*$/.test(line);
            const htmlHeading = /^ {0,3}<h[1-6]\b/i.test(line);
            if (setext || htmlHeading) {
                leftovers.push((setext ? previousLine : line).trim());
                inPurpose = false;
                previousLine = line;
                continue;
            }
            if (/^ {0,3}#\s+.+$/.test(line)) {
                if (!titleSeen && !inPurpose) {
                    titleSeen = true;
                }
                else {
                    leftovers.push(line.trim());
                    inPurpose = false;
                }
                previousLine = line;
                continue;
            }
        }
        previousLine = line;
        if (inPurpose)
            continue;
        leftovers.push(line.trim());
    }
    for (const slice of [parts.preamble, parts.after]) {
        for (const line of slice.split('\n')) {
            if (line.trim())
                leftovers.push(line.trim());
        }
    }
    for (const block of parts.bodyBlocks) {
        const foreignTail = firstForeignTail(block.raw);
        if (foreignTail)
            leftovers.push(foreignTail.heading);
        const lines = block.raw.replace(/\r\n?/g, '\n').split('\n');
        const mask = buildCodeFenceMask(lines);
        let seenScenario = false;
        let inScenarioBullets = false;
        let bulletsSeen = false;
        let listContentIndent = null;
        let paragraphOpen = false;
        for (let index = 0; index < lines.length; index++) {
            const line = lines[index];
            if (!line.trim()) {
                if (bulletsSeen)
                    inScenarioBullets = false;
                listContentIndent = null;
                paragraphOpen = false;
                continue;
            }
            if (index === 0)
                continue; // the `### Requirement:` header itself
            const indent = contentColumn(/^[ \t]*/.exec(line)[0]);
            const insideItem = listContentIndent !== null && indent >= listContentIndent;
            const withinItem = insideItem ? dropIndent(line, listContentIndent) : line;
            const lazilyContinuesBullet = paragraphOpen && inScenarioBullets && !interruptsParagraph(withinItem);
            const continuesListItem = (insideItem || lazilyContinuesBullet) && !isHeadingLine(withinItem);
            if (mask[index]) {
                if (!insideItem)
                    listContentIndent = null;
                paragraphOpen = false;
                continue;
            }
            if (index > 1 &&
                /^ {0,3}(?:=+|-+)\s*$/.test(withinItem) &&
                lines[index - 1].trim()) {
                leftovers.push(lines[index - 1].trim());
                listContentIndent = null;
                paragraphOpen = false;
                continue;
            }
            if (continuesListItem) {
                paragraphOpen = !interruptsParagraph(withinItem);
                continue;
            }
            const bullet = line.match(LIST_ITEM);
            listContentIndent = bullet ? contentColumn(bullet[1]) : null;
            paragraphOpen = bullet !== null;
            if (/^ {0,3}####\s+Scenario:/i.test(line)) {
                seenScenario = true;
                inScenarioBullets = true;
                bulletsSeen = false;
                continue;
            }
            if (bullet) {
                if (inScenarioBullets) {
                    bulletsSeen = true;
                    continue;
                }
                if (!seenScenario)
                    continue;
                leftovers.push(line.trim());
                continue;
            }
            if (!seenScenario && !/^\s*\|/.test(line) && !mayBeRawHtml(line))
                continue;
            leftovers.push(line.trim());
        }
    }
    return [...new Set(leftovers)];
}
function collapseBlankRunsOutsideFences(content) {
    const lines = content.split('\n');
    const mask = buildCodeFenceMask(lines);
    const kept = [];
    let blankRun = 0;
    for (let index = 0; index < lines.length; index++) {
        const line = lines[index];
        if (mask[index]) {
            blankRun = 0;
            kept.push(line);
            continue;
        }
        if (line === '') {
            blankRun++;
            if (blankRun > 1)
                continue;
            kept.push(line);
            continue;
        }
        blankRun = 0;
        kept.push(line);
    }
    return kept.join('\n');
}
function normalizeBlockRaw(raw) {
    return raw.replace(/\r\n?/g, '\n').trim();
}
function countOccurrences(haystack, needle) {
    if (!needle)
        return 0;
    let count = 0;
    let start = 0;
    while ((start = haystack.indexOf(needle, start)) !== -1) {
        count++;
        start += needle.length;
    }
    return count;
}
function maskHtmlComments(content) {
    const blank = (text) => text.replace(/[^\n]/g, ' ');
    let out = '';
    let index = 0;
    for (;;) {
        const open = content.indexOf('<!--', index);
        if (open === -1)
            return out + content.slice(index);
        out += content.slice(index, open);
        let close = -1;
        for (let i = open + 4; i < content.length; i++) {
            if (content.startsWith('-->', i)) {
                close = i + 3;
                break;
            }
            if (content.startsWith('--!>', i)) {
                close = i + 4;
                break;
            }
        }
        if (close === -1)
            return out + blank(content.slice(open));
        out += blank(content.slice(open, close));
        index = close;
    }
}
function extractPurposeSection(content) {
    const lines = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    lines.fill('', 0, findFrontmatterEnd(lines));
    const normalized = lines.join('\n');
    const masked = maskHtmlComments(normalized).split('\n');
    const fenceMask = buildCodeFenceMask(masked);
    const isStructural = (i) => !fenceMask[i];
    const start = masked.findIndex((line, i) => isStructural(i) && /^##\s+Purpose(?:[ \t]+#+)?\s*$/i.test(line));
    if (start === -1)
        return undefined;
    let end = masked.length;
    for (let i = start + 1; i < masked.length; i++) {
        if (isStructural(i) && /^##\s+/.test(masked[i])) {
            end = i;
            break;
        }
    }
    const hasProse = masked
        .slice(start + 1, end)
        .filter((_, offset) => isStructural(start + 1 + offset))
        .join('\n')
        .trim();
    if (!hasProse)
        return undefined;
    const body = lines.slice(start + 1, end).join('\n').trim();
    return body || undefined;
}
function readableOverview(skeleton, specName) {
    if (skeleton.includes('<!--'))
        return null;
    if (findMainSpecStructureIssues(skeleton).length > 0)
        return null;
    try {
        return new MarkdownParser(skeleton).parseSpec(specName).overview.trim() || null;
    }
    catch {
        return null;
    }
}
function buildSpecSkeleton(specFolderName, changeName, purpose) {
    const titleBase = specFolderName;
    const purposeBody = purpose?.trim() ||
        `${PURPOSE_PLACEHOLDER_PREFIX}${changeName}${PURPOSE_PLACEHOLDER_SUFFIX}`;
    return `# ${titleBase} Specification\n\n## Purpose\n\n${purposeBody}\n\n## Requirements\n`;
}
