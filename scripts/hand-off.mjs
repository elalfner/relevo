#!/usr/bin/env node
// Prints the work time of each run of an issue apart from the hand-off time between runs. Usage:
//   node scripts/hand-off.mjs --issue <n> [--repo owner/name] [--config relevo.yml]
// The repository comes from --repo, else from GITHUB_REPOSITORY. A time that was never recorded says so. It fails open:
// when the times cannot be read it says that in one line and exits 0.   exit 2: bad arguments

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { realGh } from './lib/github.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { formatHandOff, handOffTimes, readHandOffData } from './lib/hand-off.mjs';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const issue = arg('issue');
const repo = arg('repo') ?? process.env.GITHUB_REPOSITORY;

let config = null;
try {
  const path = resolve(arg('config') ?? 'relevo.yml');
  if (existsSync(path)) {
    const loaded = loadConfig(readFileSync(path, 'utf8'));
    if (loaded.ok) config = loaded.config;
  }
} catch {
  config = null;
}

// A files project has no timeline, so it needs no repository either.
const files = config?.tracker === 'files';
if (!/^[1-9]\d*$/.test(issue ?? '') || (!files && !/^[\w.-]+\/[\w.-]+$/.test(repo ?? ''))) {
  console.error('usage: hand-off.mjs --issue <n> --repo owner/name [--config relevo.yml]');
  process.exit(2);
}

const labels = config?.labels ?? {};
let entries = null;
try {
  if (!files) entries = handOffTimes({ ...readHandOffData({ gh: realGh, repo, issue }), labels });
} catch {
  entries = null;
}
console.log(formatHandOff(entries, { issue, language: config?.language, labels }));
