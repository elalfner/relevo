#!/usr/bin/env node
// What an open review reserves: a device, a port or a local instance. Usage:
//   node scripts/reservations.mjs check   --kind device|port|instance --key <k> --issue <n> [--json]
//   node scripts/reservations.mjs reserve --kind <kind> --key <k> --issue <n>   check, then record it in this review
//   node scripts/reservations.mjs release --kind <kind> --key <k>               free it in this review
//   node scripts/reservations.mjs take    --kind <kind> --key <k> --from <folder> --by <issue> --yes
//                                         after the person said yes: the review in <folder> must be tested again
//   exit 0: free / done   1: held by an open review   2: bad usage   3: the reservations cannot be read
// The reservations are in evidence/review-state.json of each worktree of the clone (--state overrides this review's file).
// Only this review's own state is written, except by take, which refuses to run without --yes. A server is never stopped here.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { check, holdersOf, KINDS, release, reserve, takeFrom } from './lib/reservations.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';

const args = process.argv.slice(2);
const [action] = args;
const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const fail = (message, code = 2) => {
  console.error(message);
  process.exit(code);
};

const kind = value('--kind');
const key = value('--key');
if (!['check', 'reserve', 'release', 'take'].includes(action)) fail('usage: reservations.mjs check|reserve|release|take --kind <device|port|instance> --key <k> ...');
if (!KINDS.includes(kind) || !key) fail(`--kind must be one of ${KINDS.join(', ')} and --key is needed`);

const own = value('--state') ?? join('evidence', 'review-state.json');
const stateFile = (folder) => join(folder, 'evidence', 'review-state.json');
const stateAt = (folder) => {
  const file = stateFile(folder);
  if (!existsSync(file)) return null;
  return { state: JSON.parse(readFileSync(file, 'utf8')), mtime: statSync(file).mtime.toISOString() };
};
const save = (file, state) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
};
const loadOwn = () => {
  if (!existsSync(own)) fail(`no review in progress (${own} not found): run "review-state.mjs init" first`);
  return JSON.parse(readFileSync(own, 'utf8'));
};

try {
  if (action === 'check' || action === 'reserve') {
    const issue = value('--issue');
    if (!issue) fail('--issue is needed');
    const found = holdersOf({
      worktrees: () => execFileSync('git', ['worktree', 'list', '--porcelain'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
      stateAt,
      exists: existsSync,
    });
    const result = check(found, { kind, key, issue });
    if (!result.free) {
      if (args.includes('--json')) console.log(JSON.stringify(result));
      else console.error(result.message);
      process.exit(result.unreadable === undefined ? 1 : 3);
    }
    if (action === 'reserve') save(own, reserve(loadOwn(), kind, key));
    console.log(args.includes('--json') ? JSON.stringify(result) : `${kind} ${key} is ${action === 'reserve' ? 'reserved for this review' : 'free'}`);
  } else if (action === 'release') {
    save(own, release(loadOwn(), kind, key));
    console.log(`${kind} ${key} is free`);
  } else {
    if (!args.includes('--yes')) fail('take needs --yes: only after the person said yes to taking it', 2);
    const from = value('--from');
    const by = value('--by');
    if (!from || !by) fail('take needs --from <folder> and --by <issue>');
    const file = stateFile(from);
    if (!existsSync(file)) fail(`${file} not found`);
    save(file, takeFrom(JSON.parse(readFileSync(file, 'utf8')), { kind, key, by }));
    console.log(`the review in ${from} is marked to be tested again`);
  }
} catch (error) {
  fail(`the reservations cannot be read: ${error.message}`, 3);
}
