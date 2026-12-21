// Ported from OpenSpec 2.4.1, (c) 2025 Fission AI Inc, MIT License
// A main specification as the validator of OpenSpec reads it.

import { buildCodeFenceMask } from './code-fence.mjs';
import { extractRequirementText, hasScenarioBody } from './requirement-text.mjs';
import { normalizeRequirementName, scenarioNameFromHeaderText, stripClosingSequence } from './requirement-blocks.mjs';
export class MarkdownParser {
    lines;
    codeFenceLineMask;
    currentLine;
    constructor(content) {
        const normalized = MarkdownParser.normalizeContent(content);
        this.lines = normalized.split('\n');
        this.codeFenceLineMask = buildCodeFenceMask(this.lines);
        this.currentLine = 0;
    }
    static normalizeContent(content) {
        return content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    }
    parseSpec(name) {
        const sections = this.parseSections();
        const purpose = this.findSection(sections, 'Purpose')?.content || '';
        const requirementsSection = this.findSection(sections, 'Requirements');
        if (!purpose) {
            throw new Error('Spec must have a Purpose section');
        }
        if (!requirementsSection) {
            throw new Error('Spec must have a Requirements section');
        }
        const requirements = this.parseRequirements(requirementsSection);
        return {
            name,
            overview: purpose.trim(),
            requirements,
            metadata: {
                version: '1.0.0',
                format: 'openspec',
            },
        };
    }
    parseSections() {
        const sections = [];
        const stack = [];
        for (let i = 0; i < this.lines.length; i++) {
            const line = this.lines[i];
            if (this.codeFenceLineMask[i]) {
                continue;
            }
            const headerMatch = line.match(/^(#{1,6})\s+(.+)$/);
            if (headerMatch) {
                const level = headerMatch[1].length;
                const title = stripClosingSequence(headerMatch[2]);
                const content = this.getContentUntilNextHeader(i + 1, level);
                const section = {
                    level,
                    title,
                    content,
                    children: [],
                };
                while (stack.length > 0 && stack[stack.length - 1].level >= level) {
                    stack.pop();
                }
                if (stack.length === 0) {
                    sections.push(section);
                }
                else {
                    stack[stack.length - 1].children.push(section);
                }
                stack.push(section);
            }
        }
        return sections;
    }
    getContentUntilNextHeader(startLine, currentLevel) {
        const contentLines = [];
        for (let i = startLine; i < this.lines.length; i++) {
            const line = this.lines[i];
            const headerMatch = this.codeFenceLineMask[i] ? null : line.match(/^(#{1,6})\s+/);
            if (headerMatch && headerMatch[1].length <= currentLevel) {
                break;
            }
            contentLines.push(line);
        }
        return contentLines.join('\n').trim();
    }
    findSection(sections, title) {
        for (const section of sections) {
            if (section.title.toLowerCase() === title.toLowerCase()) {
                return section;
            }
            const child = this.findSection(section.children, title);
            if (child) {
                return child;
            }
        }
        return undefined;
    }
    parseRequirements(section) {
        const requirements = [];
        for (const child of section.children) {
            const text = extractRequirementText(child.title, child.content.split('\n'));
            const scenarios = this.parseScenarios(child);
            requirements.push({
                name: normalizeRequirementName(child.title.replace(/^Requirement:\s*/i, '')),
                text,
                scenarios,
            });
        }
        return requirements;
    }
    parseScenarios(requirementSection) {
        const scenarios = [];
        for (const scenarioSection of requirementSection.children) {
            if (hasScenarioBody(scenarioSection.content)) {
                scenarios.push({
                    name: scenarioNameFromHeaderText(scenarioSection.title),
                    rawText: scenarioSection.content
                });
            }
        }
        return scenarios;
    }
}
