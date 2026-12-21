#!/usr/bin/env node
// How an issue continues after a failed build. `go`, `fix`, `review` and `status` show what this says. Usage:
//   node scripts/recovery.mjs --issue 42 [--repo owner/name] [--config relevo.yml] [--language es]
// Prints JSON { kind, command, line, facts, branch } (see lib/recovery.mjs): the kind is resume, rebuild, fix, retry, raise-limit,
// undecided or none (no failed build). `command` is null when there is none to run, and `line` is the sentence to show.
// Read-only: it changes nothing.
//   exit 0: printed   exit 2: bad arguments, no valid relevo.yml or no repository

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { ghClient } from './lib/gh-client.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { recoveryOf } from './lib/recovery-facts.mjs';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const fail = (message) => {
  console.error(message);
  process.exit(2);
};

const issue = /^\d{1,9}$/.test(arg('issue') ?? '') ? Number(arg('issue')) : null;
if (!issue) fail('usage: recovery.mjs --issue <number> [--repo owner/name] [--config relevo.yml] [--language xx]');
const configPath = resolve(arg('config') ?? 'relevo.yml');
if (!existsSync(configPath)) fail(`relevo.yml not found at ${configPath}. Run /relevo:init to create it.`);
const loaded = loadConfig(readFileSync(configPath, 'utf8'));
if (!loaded.ok) fail(loaded.errors.map((e) => `error: ${e.message}`).join('\n'));
const { config } = loaded;

const cwd = dirname(configPath);
const git = (args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
let gh = null;
let repo = arg('repo') ?? process.env.GITHUB_REPOSITORY ?? null;
if (config.tracker !== 'files') {
  gh = ghClient();
  try {
    repo ??= JSON.parse(gh(['repo', 'view', '--json', 'nameWithOwner'])).nameWithOwner;
  } catch (error) {
    fail(`the repository could not be read: ${String(error?.stderr ?? error?.message ?? error).trim().split('\n')[0]}. Pass --repo owner/name.`);
  }
}
console.log(JSON.stringify(recoveryOf({ issue, config, git, gh, repo, cwd, configPath, language: arg('language') }), null, 2));
