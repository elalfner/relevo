#!/usr/bin/env node
// Do the gate and the lenses have to run on this branch before the person tests? Usage:
//   node scripts/unreviewed-commits.mjs --base <base> (--commit <sha> | --issue <n> | --comments <file.json>) [--config relevo.yml]
// The recorded commit comes from --commit, from the local data of the issue (--issue, a files project) or from the comments of the
// issue as the REST API gives them (--comments: the last valid marker of a trusted author counts).
//   prints {"run":true|false,"reason":"no-record|unreviewed|none","commits":[...]}   exit 0 always, unless the usage is wrong (exit 2)

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { neverFails, readFileSync } from './lib/guarded-fs.mjs';
import { baseRef } from './lib/base-ref.mjs';
import { lastApprovedCommit } from './lib/qa-commit.mjs';
import { loadTracker } from './lib/tracker/load.mjs';
import { unreviewedCommits } from './lib/unreviewed-commits.mjs';

neverFails(() => console.log(JSON.stringify({ run: true, reason: 'no-record', commits: [] })));

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i === -1 ? undefined : process.argv[i + 1]; };
const fail = (message) => { console.error(message); process.exit(2); };

const base = arg('base');
if (!base || !['commit', 'issue', 'comments'].some((n) => arg(n) !== undefined)) fail('usage: unreviewed-commits.mjs --base <base> (--commit <sha> | --issue <n> | --comments <file.json>) [--config relevo.yml]');
const configPath = resolve(arg('config') ?? 'relevo.yml');
if (!existsSync(configPath)) fail(`relevo.yml not found at ${configPath}. Run /relevo:init to create it.`);
const loaded = loadConfig(readFileSync(configPath, 'utf8'));
if (!loaded.ok) fail(loaded.errors.map((e) => `error: ${e.message}`).join('\n'));
const { config } = loaded;

// A record that cannot be read is no record: the gate and the lenses run once.
let approved = null;
try {
  if (arg('commit') !== undefined) approved = arg('commit');
  else if (arg('issue') !== undefined) approved = loadTracker({ configPath }).tracker.deliveryRead(arg('issue'))?.qa?.commit ?? null;
  else approved = lastApprovedCommit(JSON.parse(readFileSync(resolve(arg('comments')), 'utf8')));
} catch {
  approved = null;
}

const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });
console.log(JSON.stringify(unreviewedCommits({ run: git, base: baseRef(config, base), approved, generated: config.integration.generated })));
