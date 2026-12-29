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

const firstLine = (text) => String(text).split('\n')[0];
let config = null;
let configError = null;
try {
  const path = resolve(arg('config') ?? 'relevo.yml');
  // No relevo.yml is a project with the defaults; one that is there, or was named, has to be read.
  if (arg('config') !== undefined || existsSync(path)) {
    const loaded = loadConfig(readFileSync(path, 'utf8'));
    if (loaded.ok) config = loaded.config;
    else configError = [loaded.errors[0]?.path, loaded.errors[0]?.message].filter(Boolean).join(': ');
  }
} catch (err) {
  configError = err.message;
}

// A files project has no timeline, so it needs no repository either.
const files = config?.tracker === 'files';
if (!/^[1-9]\d*$/.test(issue ?? '') || (!files && !configError && !/^[\w.-]+\/[\w.-]+$/.test(repo ?? ''))) {
  console.error('usage: hand-off.mjs --issue <n> --repo owner/name [--config relevo.yml]');
  process.exit(2);
}

const labels = config?.labels ?? {};
let entries = null;
// With a configuration that cannot be used the label names are not known, so no answer read with the default ones is given.
if (configError) {
  console.error(`hand-off: relevo.yml cannot be used: ${firstLine(configError)}`);
} else if (!files) {
  try {
    entries = handOffTimes({ ...readHandOffData({ gh: realGh, repo, issue }), labels });
  } catch (err) {
    console.error(`hand-off: ${firstLine(err.message)}`);
  }
}
console.log(formatHandOff(entries, { issue, language: config?.language, labels }));
