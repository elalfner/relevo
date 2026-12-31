#!/usr/bin/env node
// Says where `/relevo:go` runs and whether the cloud can build, so that a session on the web offers the build request instead
// of building, or builds in the session when the person typed --here. Read-only.
//   node scripts/go-where.mjs [--repo owner/name] [--config relevo.yml] [--here] [--local] [--issue n] [--language xx] [--route pipeline|direct]
//   prints {"remote":true,"cloud":{"builds":true,"reason":null,"credential":"present"},"recovery":null,"mode":"offer","note":null,"message":"..."}
//   recovery: {kind, command, line} of a `build-failed`, `changes-requested` or nonexistent (`none`) --issue on the web (lib/recovery.mjs), else null
//   mode: build_here (web and --here), offer (web), refuse_local (web and --local, with or without --here), machine (not web; note here_not_needed with --here)
//   --route is only checked here, the first script of a run: a value that is not a route is refused before anything is read
//   reason: no_workflow (the go workflow is not on the default branch), no_credential, paused (RELEVO_CLOUD_GO is off)
//   exit 0: answered   exit 2: no repository, or a bad --route

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { ghClient } from './lib/gh-client.mjs';
import { findRepo, isRemote } from './lib/gh-web.mjs';
import { readCloudFacts, whereGoRuns } from './lib/go-where.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { routeFlagProblem } from './lib/issue-route.mjs';
import { gatherFacts, recoveryClients } from './lib/recovery-facts.mjs';
import { decideRecovery } from './lib/recovery.mjs';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};

if (process.argv.includes('--route')) {
  const problem = routeFlagProblem(arg('route'));
  if (problem) {
    console.error(problem);
    process.exit(2);
  }
}

const git = (args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
let repo = arg('repo') ?? process.env.GITHUB_REPOSITORY ?? null;
if (!repo && isRemote(process.env)) repo = findRepo({ env: process.env, git });
if (!repo) {
  try {
    repo = execFileSync('gh', ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    repo = null;
  }
}
if (!repo) {
  console.error('could not tell the repository: give --repo owner/name');
  process.exit(2);
}

const has = (name) => process.argv.includes(`--${name}`);
let config = null;
const configPath = resolve(arg('config') ?? 'relevo.yml');
if (existsSync(configPath)) {
  const loaded = loadConfig(readFileSync(configPath, 'utf8'));
  if (loaded.ok) config = loaded.config;
}
const language = arg('language') ?? config?.language ?? 'en';
const issue = /^\d+$/.test(arg('issue') ?? '') ? arg('issue') : null;

// For a failed build, or an issue that does not exist, the recovery decides what a session on the web says, as everywhere else.
let recovery = null;
if (config && Number(issue) > 0 && isRemote(process.env)) {
  const cwd = dirname(configPath);
  const known = gatherFacts({ issue: Number(issue), config, ...recoveryClients({ config, cwd, repo }), cwd, configPath });
  if (known.absent || ['build-failed', 'changes-requested'].includes(known.state)) {
    const { kind, command, line } = decideRecovery(known, { language });
    recovery = { kind, command, line };
  }
}

const facts = readCloudFacts({ gh: ghClient(), repo });
console.log(JSON.stringify(whereGoRuns({ env: process.env, ...facts, agentBuild: config?.agent?.build ?? 'claude', here: has('here'), issue, local: has('local'), language, recovery })));
