#!/usr/bin/env node
// Says whether the current branch holds implementation beyond the change's specification. Usage:
//   node scripts/branch-work.mjs --base dev --change 31-summary   (or --change openspec/changes/31-summary)
// Prints {"implementation":true|false,"files":[...]}.   exit 0: there is code to correct   exit 1: only the specification   exit 2: bad arguments

import { execFileSync } from 'node:child_process';
import { hasImplementation } from './lib/branch-work.mjs';
import { readLocal } from './lib/base-ref.mjs';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const base = arg('base');
// The change is its folder name (31-summary) or its path (openspec/changes/31-summary/): both name the same folder.
const change = (arg('change') ?? '').trim().replace(/^openspec\/changes\//, '').replace(/\/+$/, '');
if (!base || !change || change.includes('/')) {
  console.error('usage: branch-work.mjs --base <branch> --change <change folder name>');
  process.exit(2);
}
const paths = execFileSync('git', ['diff', '--name-only', `${readLocal() ? '' : 'origin/'}${base}...HEAD`], { encoding: 'utf8' }).split('\n').filter(Boolean);
const result = hasImplementation(paths, `openspec/changes/${change}`);
console.log(JSON.stringify(result));
if (!result.implementation) {
  const issue = /^\d+/.exec(change)?.[0] ?? '<issue>';
  console.error(`the branch holds only the specification: there is nothing to correct. /relevo:go ${issue} --retry starts over: it asks once, deletes the branch and builds from the beginning`);
  process.exit(1);
}
