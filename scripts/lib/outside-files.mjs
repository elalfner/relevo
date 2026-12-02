// Finds the files outside the platform that a draft asks to change, while the issue is written. Implements "The check warns
// about files outside the platform" of the issue specification.
//
// It reads the lines like protected-mentions.mjs (a verb that changes something, then a path) and decides what is outside with
// the same code that refuses the path at commit time (checkScope), so no model is involved. It only warns.

import { changedPaths } from './build-preflight.mjs';
import { sections } from './issue-sections.mjs';
import { checkProtected } from './protected-paths.mjs';
import { checkScope } from './platform-scope.mjs';

const SKIPPED = new Set(['out of scope', 'code pointers', 'design reference', 'external inputs']);
const NEGATION = /\b(?:not|never|don't|dont|without|nunca|jam[aá]s|no)\b/i;
const ALLOW_LINE = /^\s*(?:[-*+]\s+)?Allow-paths:/i;
const FENCE = /^\s*(```|~~~)/;
const clean = (path) => String(path ?? '').trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');

/**
 * body, within (the folder of the platform of the draft; `.`, empty or null: nothing is outside), allow (`Allow-paths:`),
 * rulesFile and platformPaths as in protectedMentions: a path that is protected has its own warning and is not reported here.
 * Returns [{ path, folder, line, section }], each path once.
 */
export function outsideFiles({ body, within = null, allow = [], rulesFile = null, platformPaths = [] }) {
  const out = [];
  const seen = new Set();
  sections(body).forEach((s) => {
    if (SKIPPED.has(s.name.toLowerCase())) return;
    let inFence = false;
    s.text.split('\n').forEach((raw) => {
      if (FENCE.test(raw)) { inFence = !inFence; return; }
      const line = raw.trim();
      if (inFence || line === '' || ALLOW_LINE.test(line) || NEGATION.test(line)) return;
      changedPaths(line).map(clean).filter(Boolean).forEach((path) => {
        if (seen.has(path) || path.startsWith('openspec/')) return;
        if (!checkProtected([path], { allow, rulesFile, platformPaths }).ok) return;
        const [violation] = checkScope([path], { within, allow }).violations;
        if (!violation) return;
        seen.add(path);
        out.push({ path: violation.path, folder: violation.rule, line, section: s.name });
      });
    });
  });
  return out;
}

/** One warning for a person: the file, the line, the platform folder and the `Allow-paths:` line that would cover it. */
export function outsideText(o) {
  return `${o.section}: "${o.line.replace(/\s+/g, ' ').slice(0, 120)}" asks to change ${o.path}, outside the folder of the platform (${o.folder}) and no Allow-paths: line covers it, so the build stops at commit time; propose adding "Allow-paths: ${o.path}" (written only if the person accepts), or leave the file out`;
}
