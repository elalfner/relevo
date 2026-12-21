// Ported from OpenSpec 2.4.1, (c) 2025 Fission AI Inc, MIT License
// The body and the scenarios of one requirement block.

import { buildCodeFenceMask } from './code-fence.mjs';
const METADATA_LINE = /^\*\*[^*]+\*\*:/;
const HEADER_LINE = /^#{1,6}\s/;
export const SCENARIO_HEADER = /^####\s+/;
const SCENARIO_BODY_END = /^#{1,4}\s/;
export function hasScenarioBody(body) {
    return body.trim().length > 0;
}
export function containsShallOrMust(text) {
    return /\b(SHALL|MUST)\b/.test(text);
}
export function extractRequirementBody(bodyLines) {
    const mask = buildCodeFenceMask(bodyLines);
    const captured = [];
    const metadata = [];
    for (let i = 0; i < bodyLines.length; i++) {
        if (mask[i])
            continue; // inside a fenced code block
        const line = bodyLines[i];
        if (HEADER_LINE.test(line))
            break; // first scenario or stray divider
        const trimmed = line.trim();
        if (trimmed.length === 0)
            continue; // blank
        if (METADATA_LINE.test(trimmed)) {
            metadata.push(trimmed); // **ID**: / **Priority**: ...
            continue;
        }
        captured.push(trimmed);
    }
    if (captured.length > 0)
        return captured.join('\n');
    return metadata.join('\n'); // metadata-only body: the metadata IS the body
}
export function extractRequirementText(headerTitle, bodyLines) {
    return extractRequirementBody(bodyLines) || headerTitle.trim();
}
export function countScenarios(bodyLines) {
    return readScenarioBodies(bodyLines).filter(hasScenarioBody).length;
}
function readScenarioBodies(bodyLines) {
    const mask = buildCodeFenceMask(bodyLines);
    const bodies = [];
    for (let i = 0; i < bodyLines.length; i++) {
        if (mask[i] || !SCENARIO_HEADER.test(bodyLines[i]))
            continue;
        let end = i + 1;
        while (end < bodyLines.length && (mask[end] || !SCENARIO_BODY_END.test(bodyLines[end])))
            end++;
        bodies.push(bodyLines.slice(i + 1, end).join('\n'));
    }
    return bodies;
}
