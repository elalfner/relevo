#!/usr/bin/env node
// Checks a drafted issue. Usage:
//   (--repo-root <folder>, default the current folder, is where the files of a Design reference must exist)
//   node scripts/check-issue.mjs --title "Short plain title" --body-file issue.md [--rules-file CLAUDE.md] [--platforms web,api] [--links acme/api,acme/design]
// --language is the language of relevo.yml (en, es): it picks the list of vague appearance words to warn about; English is the fallback.
// --platforms lists the names of the platforms of relevo.yml: with more than one the draft needs a `Platform:` line.
// --platform-paths is name=folder pairs of those platforms, comma separated: a file outside the folder of the platform of the draft is warned about.
// --rules-file is the project rules file or files, comma separated (`qa.rules_from`), which an `Allow-paths:` line can never list; it is read from --repo-root too, to find an issue that contradicts a rule.
// A warning (never a problem) names a protected path that the text asks to change, and an assumption about a name outside the repository that no file of --repo-root holds.
// Prints the counts and every problem. exit 0: ready to create   exit 1: problems   exit 2: bad arguments

import { checkIssueDraft } from './lib/issue-check.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { join } from 'node:path';
import { parseRules } from './lib/rules-file.mjs';
import { repoSearch } from './lib/assumptions.mjs';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const title = arg('title');
const file = arg('body-file');
if (title === undefined || !file) {
  console.error('usage: check-issue.mjs --title "<title>" --body-file <file>');
  process.exit(2);
}
let body;
try {
  body = readFileSync(file, 'utf8');
} catch (err) {
  console.error(`cannot read ${file}: ${err.message}`);
  process.exit(2);
}
const platformNames = (arg('platforms') ?? '').split(',').map((f) => f.trim()).filter(Boolean);
// --platform-paths web=apps/web,api=api gives the folder of each platform (default: the root).
const folders = Object.fromEntries((arg('platform-paths') ?? '').split(',').map((f) => f.trim().split('=')).filter(([n, p]) => n && p));
const platforms = platformNames.length ? Object.fromEntries(platformNames.map((n) => [n, folders[n] ? { path: folders[n] } : {}])) : null;
const links = (arg('links') ?? '').split(',').map((f) => f.trim()).filter(Boolean);
const repoRoot = arg('repo-root') ?? process.cwd();
const rulesFiles = (arg('rules-file') ?? '').split(',').map((f) => f.trim()).filter(Boolean);
const unread = [];
const rules = rulesFiles.flatMap((f) => {
  try {
    return parseRules(f, readFileSync(join(repoRoot, f), 'utf8'));
  } catch {
    unread.push(f);
    return [];
  }
});
const r = checkIssueDraft({ search: repoSearch(repoRoot), rules, title, body, platforms, links, language: arg('language') ?? 'en', repoRoot: arg('repo-root') ?? process.cwd(), rulesFile: (arg('rules-file') ?? '').split(',').map((f) => f.trim()).filter(Boolean) });
const allows = r.allowPaths.length ? `, allows changes to ${r.allowPaths.join(', ')}` : '';
console.log(`${r.scenarios} scenario(s), ${r.edgeCases} edge case(s), depends on ${[...r.dependsOn.map((n) => `#${n}`), ...r.dependsOnExternal.map((d) => `${d.repo}#${d.number}`)].join(', ') || 'nothing'}${allows}`);
unread.forEach((f) => console.error(`warning: the rules file ${f} could not be read, so the draft was not compared with it`));
r.warnings.forEach((w) => console.error(`warning: ${w}`));
if (r.ok) {
  console.log('ready to create');
  process.exit(0);
}
r.problems.forEach((p) => console.error(`problem: ${p}`));
process.exit(1);
