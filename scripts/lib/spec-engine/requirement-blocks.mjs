// Ported from OpenSpec 2.4.1, (c) 2025 Fission AI Inc, MIT License
// Requirement blocks of a main specification and the delta sections of a change.
// Left out of the source: what only its validator reports without stopping an archive.

import { buildCodeFenceMask } from './code-fence.mjs';
import { SCENARIO_HEADER } from './requirement-text.mjs';
export function stripClosingSequence(title) {
    return title.replace(/[ \t]+#+[ \t]*$/, '').trim();
}
export const REQUIREMENTS_SECTION_HEADER_REGEX = /^##\s+Requirements(?:[ \t]+#+)?\s*$/i;
export function normalizeRequirementName(name) {
    return stripClosingSequence(name);
}
export function foldRequirementName(name) {
    return normalizeRequirementName(name).toLowerCase().replace(/\s+/g, ' ');
}
const REQUIREMENT_HEADER_REGEX = /^###\s*Requirement:\s*(.+)\s*$/i;
export function extractRequirementsSection(content) {
    const normalized = normalizeLineEndings(content);
    const lines = normalized.split('\n');
    const fenceMask = buildCodeFenceMask(lines);
    const reqHeaderIndex = lines.findIndex((l, i) => !fenceMask[i] && REQUIREMENTS_SECTION_HEADER_REGEX.test(l));
    if (reqHeaderIndex === -1) {
        const before = content.trimEnd();
        const headerLine = '## Requirements';
        return {
            before: before ? before + '\n\n' : '',
            headerLine,
            preamble: '',
            bodyBlocks: [],
            after: '\n',
        };
    }
    let endIndex = lines.length;
    for (let i = reqHeaderIndex + 1; i < lines.length; i++) {
        if (!fenceMask[i] && /^##\s+/.test(lines[i])) {
            endIndex = i;
            break;
        }
    }
    const before = lines.slice(0, reqHeaderIndex).join('\n');
    const headerLine = lines[reqHeaderIndex];
    const sectionBodyLines = lines.slice(reqHeaderIndex + 1, endIndex);
    const sectionBodyMask = fenceMask.slice(reqHeaderIndex + 1, endIndex);
    const isRequirementHeader = (cursor) => !sectionBodyMask[cursor] && REQUIREMENT_HEADER_REGEX.test(sectionBodyLines[cursor]);
    const isTopLevelHeader = (cursor) => !sectionBodyMask[cursor] && /^##\s+/.test(sectionBodyLines[cursor]);
    const blocks = [];
    let cursor = 0;
    let preambleLines = [];
    while (cursor < sectionBodyLines.length && !isRequirementHeader(cursor)) {
        preambleLines.push(sectionBodyLines[cursor]);
        cursor++;
    }
    while (cursor < sectionBodyLines.length) {
        const headerLineCandidate = sectionBodyLines[cursor];
        if (!isRequirementHeader(cursor)) {
            cursor++;
            continue;
        }
        const headerMatch = headerLineCandidate.match(REQUIREMENT_HEADER_REGEX);
        const name = normalizeRequirementName(headerMatch[1]);
        cursor++;
        const bodyLines = [headerLineCandidate];
        while (cursor < sectionBodyLines.length && !isRequirementHeader(cursor) && !isTopLevelHeader(cursor)) {
            bodyLines.push(sectionBodyLines[cursor]);
            cursor++;
        }
        const raw = bodyLines.join('\n').trimEnd();
        blocks.push({ headerLine: headerLineCandidate, name, raw });
    }
    const after = lines.slice(endIndex).join('\n');
    const preamble = preambleLines.join('\n').trimEnd();
    return {
        before: before.trimEnd() ? before + '\n' : before,
        headerLine,
        preamble,
        bodyBlocks: blocks,
        after: after.startsWith('\n') ? after : '\n' + after,
    };
}
function normalizeLineEndings(content) {
    return content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}
export function parseDeltaSpec(content) {
    const normalized = normalizeLineEndings(content);
    const lines = normalized.split('\n');
    const frontmatterEnd = findFrontmatterEnd(lines);
    lines.fill('', 0, frontmatterEnd);
    const fenceMask = buildCodeFenceMask(lines);
    const sections = splitTopLevelSections(lines, fenceMask);
    const addedLookup = getSectionsCaseInsensitive(sections, 'ADDED Requirements');
    const modifiedLookup = getSectionsCaseInsensitive(sections, 'MODIFIED Requirements');
    const removedLookup = getSectionsCaseInsensitive(sections, 'REMOVED Requirements');
    const renamedLookup = getSectionsCaseInsensitive(sections, 'RENAMED Requirements');
    const added = addedLookup.bodies.flatMap((body) => parseRequirementBlocksFromSection(body));
    const modified = modifiedLookup.bodies.flatMap((body) => parseRequirementBlocksFromSection(body));
    const removedNames = removedLookup.bodies.flatMap((body) => parseRemovedNames(body));
    const unpairedRenames = [];
    const renamedPairs = renamedLookup.bodies.flatMap((body) => parseRenamedPairs(body, unpairedRenames));
    unpairedRenames.sort((a, b) => a.line - b.line);
    return {
        added,
        modified,
        removed: removedNames,
        renamed: renamedPairs,
        unpairedRenames,
        orphanedRequirements: findOrphanedRequirements(lines, fenceMask),
        unappliedContent: findUnappliedContent(lines, fenceMask),
        hasFrontmatter: frontmatterEnd > 0,
        sectionPresence: {
            added: addedLookup.found,
            modified: modifiedLookup.found,
            removed: removedLookup.found,
            renamed: renamedLookup.found,
        },
    };
}
const DELTA_SECTION_TITLES = new Set(['ADDED Requirements', 'MODIFIED Requirements', 'REMOVED Requirements', 'RENAMED Requirements'].map((title) => title.toLowerCase()));
export function isUnrecognizedDeltaSection(section) {
    return (section !== null &&
        /\brequirements?$/i.test(section) &&
        !DELTA_SECTION_TITLES.has(section.toLowerCase()));
}
function findOrphanedRequirements(lines, fenceMask) {
    const orphans = [];
    const masked = maskHtmlComments(lines, fenceMask);
    let section = null;
    for (let i = 0; i < lines.length; i++) {
        if (fenceMask[i])
            continue;
        const sectionMatch = lines[i].match(/^(##)\s+(.+)$/);
        if (sectionMatch) {
            section = stripClosingSequence(sectionMatch[2]);
            continue;
        }
        if (section !== null && DELTA_SECTION_TITLES.has(section.toLowerCase()))
            continue;
        const header = masked[i].match(REQUIREMENT_HEADER_REGEX);
        if (header) {
            orphans.push({
                name: normalizeRequirementName(header[1]),
                section,
                line: i + 1,
            });
        }
    }
    return orphans;
}
export function describeUnappliedContent(content, sentenceStart = false) {
    const text = content.section === null
        ? 'text above the first "## " section'
        : DELTA_SECTION_TITLES.has(content.section.toLowerCase())
            ? `text before the first requirement in "## ${content.section}"`
            : `section "## ${content.section}"`;
    return sentenceStart ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}
function maskHtmlComments(lines, fenceMask) {
    const comments = lines
        .map((line, i) => (fenceMask[i] ? '' : line))
        .join('\n')
        .replace(/<!--[\s\S]*?(?:--!?>|$)/g, (m) => m.replace(/[^\n]/g, ' '))
        .split('\n');
    return lines.map((line, i) => (fenceMask[i] ? line : comments[i]));
}
const FRONTMATTER_KEY_REGEX = /^(?:"[^"]+"|'[^']+'|[\p{L}\p{N}_.-]+)\s*:(?:\s|$)/u;
export function findFrontmatterEnd(lines) {
    if (lines[0].trimEnd() !== '---')
        return 0;
    let sawKey = false;
    let sawComment = false;
    for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        if (/^#{2,6}(?:\s|$)/.test(line) || REQUIREMENT_HEADER_REGEX.test(line))
            return 0;
        if (line.trimEnd() === '---')
            return sawKey || !sawComment ? i + 1 : 0;
        if (sawKey || !line.trim())
            continue;
        if (line.trimStart().startsWith('#')) {
            sawComment = true;
            continue;
        }
        if (!FRONTMATTER_KEY_REGEX.test(line))
            return 0;
        sawKey = true;
    }
    return 0;
}
function findUnappliedContent(lines, fenceMask) {
    const masked = maskHtmlComments(lines, fenceMask);
    const sections = splitTopLevelSections(lines, fenceMask);
    const firstText = (from, to, skip) => {
        for (let i = from; i < to; i++)
            if (masked[i].trim() && !skip?.test(masked[i]))
                return i;
        return -1;
    };
    const found = [];
    const preamble = firstText(0, sections.length ? sections[0].body.bodyStartLine - 2 : lines.length, /^#\s/);
    if (preamble !== -1)
        found.push({ section: null, line: preamble + 1 });
    for (const { title, body } of sections) {
        const folded = title.toLowerCase();
        const start = body.bodyStartLine - 1;
        if (folded === 'added requirements' || folded === 'modified requirements') {
            const block = body.lines.findIndex((l, i) => !body.fenceMask[i] && REQUIREMENT_HEADER_REGEX.test(l));
            const first = firstText(start, start + (block === -1 ? body.lines.length : block), /^###\s/);
            if (first !== -1)
                found.push({ section: title, line: first + 1 });
        }
        else if (!DELTA_SECTION_TITLES.has(folded)) {
            if (folded === 'purpose' && masked[start - 1].trim())
                continue;
            if (firstText(start, start + body.lines.length) !== -1)
                found.push({ section: title, line: start });
        }
    }
    return found;
}
function splitTopLevelSections(lines, fenceMask) {
    const sections = [];
    const indices = [];
    for (let i = 0; i < lines.length; i++) {
        if (fenceMask[i])
            continue;
        const m = lines[i].match(/^(##)\s+(.+)$/);
        if (m) {
            indices.push({ title: stripClosingSequence(m[2]), index: i });
        }
    }
    for (let i = 0; i < indices.length; i++) {
        const current = indices[i];
        const next = indices[i + 1];
        const end = next ? next.index : lines.length;
        sections.push({
            title: current.title,
            body: {
                lines: lines.slice(current.index + 1, end),
                fenceMask: fenceMask.slice(current.index + 1, end),
                bodyStartLine: current.index + 2,
            },
        });
    }
    return sections;
}
function getSectionsCaseInsensitive(sections, desired) {
    const target = desired.toLowerCase();
    const matches = sections.filter((section) => section.title.toLowerCase() === target);
    if (matches.length === 0) {
        return { title: desired, bodies: [], found: false };
    }
    return {
        title: matches[0].title,
        bodies: matches.map((section) => section.body),
        found: true,
    };
}
function parseRequirementBlocksFromSection(sectionBody) {
    const { lines, fenceMask } = sectionBody;
    if (lines.length === 0)
        return [];
    const isRequirementHeader = (i) => !fenceMask[i] && REQUIREMENT_HEADER_REGEX.test(lines[i]);
    const isTopLevelHeader = (i) => !fenceMask[i] && /^##\s+/.test(lines[i]);
    const blocks = [];
    let i = 0;
    while (i < lines.length) {
        while (i < lines.length && !isRequirementHeader(i)) {
            i++;
        }
        if (i >= lines.length)
            break;
        const headerLine = lines[i];
        const m = headerLine.match(REQUIREMENT_HEADER_REGEX);
        if (!m) {
            i++;
            continue;
        }
        const name = normalizeRequirementName(m[1]);
        const buf = [headerLine];
        i++;
        while (i < lines.length && !isRequirementHeader(i) && !isTopLevelHeader(i)) {
            buf.push(lines[i]);
            i++;
        }
        blocks.push({ headerLine, name, raw: buf.join('\n').trimEnd() });
    }
    return blocks;
}
function parseRemovedNames(sectionBody) {
    const { lines, fenceMask } = sectionBody;
    if (lines.length === 0)
        return [];
    const names = [];
    for (let i = 0; i < lines.length; i++) {
        if (fenceMask[i])
            continue;
        const line = lines[i];
        const m = line.match(REQUIREMENT_HEADER_REGEX);
        if (m) {
            names.push(normalizeRequirementName(m[1]));
            continue;
        }
        const bullet = line.match(/^\s*[-*+]\s*`?###\s*Requirement:\s*(.+?)`?\s*$/);
        if (bullet) {
            names.push(normalizeRequirementName(bullet[1]));
        }
    }
    return names;
}
function parseRenamedPairs(sectionBody, unpaired) {
    const { lines, fenceMask, bodyStartLine } = sectionBody;
    if (lines.length === 0)
        return [];
    const pairs = [];
    let pending;
    const drop = (side, name, line) => {
        unpaired?.push({ side, name, line });
    };
    for (let i = 0; i < lines.length; i++) {
        if (fenceMask[i])
            continue;
        const line = lines[i];
        const fromMatch = line.match(/^\s*[-*+]?\s*FROM:\s*`?###\s*Requirement:\s*(.+?)`?\s*$/);
        const toMatch = line.match(/^\s*[-*+]?\s*TO:\s*`?###\s*Requirement:\s*(.+?)`?\s*$/);
        if (fromMatch) {
            if (pending)
                drop('FROM', pending.name, pending.line);
            pending = { name: normalizeRequirementName(fromMatch[1]), line: bodyStartLine + i };
        }
        else if (toMatch) {
            const to = normalizeRequirementName(toMatch[1]);
            if (!pending) {
                drop('TO', to, bodyStartLine + i);
                continue;
            }
            pairs.push({ from: pending.name, to });
            pending = undefined;
        }
    }
    if (pending)
        drop('FROM', pending.name, pending.line);
    return pairs;
}
export function diffScenarioNames(current, incoming) {
    const currentNames = parseScenarioBlocks(current.raw).map((scenario) => scenario.name);
    const incomingNames = parseScenarioBlocks(incoming.raw).map((scenario) => scenario.name);
    const unmatched = (names, against) => {
        const remaining = new Map();
        for (const name of against)
            remaining.set(name, (remaining.get(name) ?? 0) + 1);
        const out = [];
        for (const name of names) {
            const left = remaining.get(name) ?? 0;
            if (left > 0)
                remaining.set(name, left - 1);
            else
                out.push(name);
        }
        return out;
    };
    return {
        missing: unmatched(currentNames, incomingNames),
        added: unmatched(incomingNames, currentNames),
        currentCount: currentNames.length,
        incomingCount: incomingNames.length,
    };
}
const MAX_LISTED_ADDED_SCENARIOS = 3;
export function describeScenarioBalance(diff) {
    const count = (value) => `${value} ${value === 1 ? 'scenario' : 'scenarios'}`;
    const scale = `The modified block has ${count(diff.incomingCount)}; the current spec has ${count(diff.currentCount)}.`;
    if (diff.added.length === 0) {
        return `${scale} It adds none.`;
    }
    const listed = diff.added
        .slice(0, MAX_LISTED_ADDED_SCENARIOS)
        .map((name) => `"${name}"`)
        .join(', ');
    const rest = diff.added.length - MAX_LISTED_ADDED_SCENARIOS;
    const names = rest > 0 ? `${listed} and ${rest} more` : listed;
    return `${scale} It adds ${count(diff.added.length)} not in the current spec: ${names}.`;
}
function scenarioHeaderAt(lines, mask, index) {
    return !mask[index] && SCENARIO_HEADER.test(lines[index]);
}
function scenarioNameAt(line) {
    return scenarioNameFromHeaderText(line.replace(SCENARIO_HEADER, ''));
}
export function scenarioNameFromHeaderText(headerText) {
    return headerText
        .replace(/[ \t]+#+[ \t]*$/, '')
        .replace(/^Scenario:\s*/i, '')
        .trim();
}
export function parseScenarioBlocks(requirementRaw) {
    const lines = requirementRaw.replace(/\r\n?/g, '\n').split('\n');
    const mask = buildCodeFenceMask(lines);
    const scenarios = [];
    let index = 0;
    while (index < lines.length) {
        if (!scenarioHeaderAt(lines, mask, index)) {
            index++;
            continue;
        }
        const start = index;
        const name = scenarioNameAt(lines[index]);
        index++;
        while (index < lines.length && !scenarioHeaderAt(lines, mask, index)) {
            index++;
        }
        scenarios.push({
            name,
            raw: lines.slice(start, index).join('\n').trimEnd(),
        });
    }
    return scenarios;
}
