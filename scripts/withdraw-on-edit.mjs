#!/usr/bin/env node
// Withdraws the approval of an issue that was just edited. Run by the `withdraw` job of relevo-queue.yml.
//   node scripts/withdraw-on-edit.mjs --repo owner/name --event "$GITHUB_EVENT_PATH" [--config relevo.yml]
//   prints one JSON line with what it did.   exit 0: done or nothing to do   exit 1: a label or the comment could not be written   exit 2: bad arguments

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { realGh } from './lib/github.mjs';
import { withdrawOnEdit } from './lib/withdraw-on-edit.mjs';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const fail = (m, code) => {
  console.error(m);
  process.exit(code);
};

const repo = arg('repo') ?? process.env.GITHUB_REPOSITORY;
const eventPath = arg('event') ?? process.env.GITHUB_EVENT_PATH;
if (!repo || !eventPath) fail('give --repo owner/name and --event <path of the event file>', 2);

// A repository without relevo.yml still gets the withdrawal, with the default label names and English.
let config = {};
const configPath = resolve(arg('config') ?? 'relevo.yml');
if (existsSync(configPath)) {
  const loaded = loadConfig(readFileSync(configPath, 'utf8'));
  if (!loaded.ok) fail(loaded.errors.map((e) => `error: ${e.message}`).join('\n'), 2);
  config = loaded.config;
}

try {
  const payload = JSON.parse(readFileSync(eventPath, 'utf8'));
  console.error('DEBUG changes', JSON.stringify({ keys: Object.keys(payload.changes ?? {}), titleFrom: payload.changes?.title?.from, bodyFrom: payload.changes?.body?.from, body: payload.issue?.body }));
  console.log(JSON.stringify(withdrawOnEdit({ gh: realGh, repo, payload, config })));
} catch (error) {
  fail(`could not withdraw the approval: ${String(error.stderr ?? error.message).trim()}`, 1);
}
