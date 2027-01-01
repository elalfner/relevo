#!/usr/bin/env node
// Saves the work of the developer while it builds (lib/mid-checkpoint.mjs). Usage:
//   node scripts/mid-checkpoint.mjs begin --decision <base64>   right before a launch of the developer in build or fix mode
//   node scripts/mid-checkpoint.mjs end                         right after it
//   node scripts/mid-checkpoint.mjs hook                        the PostToolUse hook of the plugin (hooks/hooks.json), call on stdin
// `begin` and `end` print one line of JSON and exit 0: a build never stops because nothing can be saved in the middle of it
// (exit 2: bad arguments). `hook` exits 0 always, never decides about a call, and prints only the context that tells the
// developer of a refused path. It is silent outside a launch and for every caller but the developer.
//
// The work of the hook runs in a child process (`run`): it has a time limit of its own, under the one of the hook, and a
// guard of restricted files that ends it ends only the child.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { begin, checkpointIfDue, claim, end } from './lib/mid-checkpoint.mjs';
import { progressDir } from './lib/worktree-path.mjs';

const RUN_TIMEOUT_MS = 75 * 1000;
const [command] = process.argv.slice(2);
const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};

function hook() {
  try {
    const call = JSON.parse(readFileSync(0, 'utf8'));
    const developer = Boolean(call?.agent_id) && call.agent_type === 'relevo:dev';
    // The call that begins a launch binds it to its session, before the developer makes any.
    const begins = /mid-checkpoint\.mjs"? begin\b/.test(String(call?.tool_input?.command ?? ''));
    if (!developer && !begins) return;
    const dir = progressDir({ cwd: typeof call.cwd === 'string' ? call.cwd : process.cwd() });
    const state = claim({ dir, session: call.session_id });
    if (!state || !developer) return;
    const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'run', '--dir', dir], {
      cwd: state.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: RUN_TIMEOUT_MS, killSignal: 'SIGKILL',
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
    const context = run.status === 0 ? run.stdout.trim() : '';
    const hookEventName = call.hook_event_name === 'PostToolUseFailure' ? 'PostToolUseFailure' : 'PostToolUse';
    if (context) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext: context } }));
  } catch {
    // The hook never fails a tool call: what was not saved now is tried again later.
  }
}

if (command === 'hook') hook();
else if (command === 'run') {
  const message = checkpointIfDue({ dir: arg('dir') });
  if (message) console.log(message);
} else if (command === 'begin' && arg('decision')) console.log(JSON.stringify(begin({ dir: progressDir(), decision: arg('decision') })));
else if (command === 'end') {
  try {
    end({ dir: progressDir() });
    console.log(JSON.stringify({ armed: false }));
  } catch (error) {
    console.log(JSON.stringify({ armed: true, reason: String(error.message).slice(0, 200) }));
  }
} else {
  console.error('usage: mid-checkpoint.mjs begin --decision <base64> | end | hook');
  process.exit(2);
}
