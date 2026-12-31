#!/usr/bin/env node
// The budget of a run between its agents. Usage:
//   node scripts/run-budget.mjs record --agent <name> --tool-uses <n> [--duration-ms <n>] [--tokens <n>] [--label <text>]
//       records what an agent used when it finished; `go` copies the numbers from the usage block that ends its report,
//       and names the tasks of a developer launch in the label (`tasks 1.1-2.4`; `group 2` is still read)
//   node scripts/run-budget.mjs record --phase <preflight|gate|ci> --duration-ms <n>
//       records how long a phase that is not an agent took; it counts no turns
//   node scripts/run-budget.mjs check [--config relevo.yml] [--max-turns <n>|none] [--max-minutes <n>]
//       prints one line of JSON (`notes` lists what it could not use: an option that is not a whole number, a relevo.yml
//       that does not validate) and exits 1 only when a limit it can read was reached: the turns of the subagents
//       together (limits.run_max_turns, unless it is `none`) or the minutes since the run began (limits.run_max_minutes). It also prints
//       `soft_limit_at` and `hard_stop_at`, the UTC times the time guard enforces (null when it cannot read them)
// Everything is kept under $RELEVO_PROGRESS_DIR, outside the working tree. Without that variable (a local run) `record`
// does nothing and `check` says it does not know and exits 0.
// The guard never stops a run on a figure it cannot read, and an error of its own exits 0: it must not fail a build.

import { progressDir } from './lib/worktree-path.mjs';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { budgetStatus, recordAgent, recordPhaseDuration, wholeNumber } from './lib/run-budget.mjs';
import { neverFails, readFileSync } from './lib/guarded-fs.mjs';
import { writeRunLimits } from './lib/time-limit.mjs';

const [command, ...args] = process.argv.slice(2);
const unknown = (notes) => console.log(JSON.stringify({ known: false, stop: false, reason: null, notes }));
neverFails((why) => {
  if (command === 'check') unknown([why]);
});
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const dir = progressDir();

// The limits, and notes about anything the guard could not use. The guard still fails open (a limit it cannot read
// stops nothing), but it says why, so a relevo.yml that does not validate does not switch the limits off in silence.
const NONE_FLAG = Symbol('none');
function limitsOf() {
  const notes = [];
  const flag = (name) => {
    const raw = arg(name);
    // `none` is the word of relevo.yml for no limit: it is passed on as it is and wins over the file, which the go skill read already.
    if (raw === 'none' && name === 'max-turns') return NONE_FLAG;
    const value = wholeNumber(raw);
    if (raw !== undefined && value === null) notes.push(`ignored --${name} ${JSON.stringify(String(raw ?? '').slice(0, 20))}: it is not a whole number`);
    return value;
  };
  const fromFlags = { run_max_turns: flag('max-turns'), run_max_minutes: flag('max-minutes') };
  const path = resolve(arg('config') ?? 'relevo.yml');
  let fromConfig = {};
  try {
    if (existsSync(path)) {
      const loaded = loadConfig(readFileSync(path, 'utf8'));
      if (loaded.ok) fromConfig = loaded.config.limits ?? {};
      else notes.push(`config_invalid: ${path} does not validate, so its limits were not read (${loaded.errors?.[0]?.path ?? 'see doctor'})`);
    }
  } catch {
    fromConfig = {};
    notes.push(`config_invalid: ${path} could not be read, so its limits were not read`);
  }
  return {
    limits: {
      run_max_turns: fromFlags.run_max_turns === NONE_FLAG ? null : fromFlags.run_max_turns ?? fromConfig.run_max_turns,
      run_max_minutes: fromFlags.run_max_minutes ?? fromConfig.run_max_minutes,
    },
    notes,
  };
}

try {
  if (command === 'record') {
    if (dir) {
      mkdirSync(dir, { recursive: true });
      if (arg('phase') !== undefined) recordPhaseDuration(dir, { phase: arg('phase'), durationMs: arg('duration-ms') });
      else recordAgent(dir, { agent: arg('agent'), toolUses: arg('tool-uses'), durationMs: arg('duration-ms'), tokens: arg('tokens'), label: arg('label') });
    }
  } else if (command === 'check') {
    const { limits, notes } = limitsOf();
    // Kept for what has no arguments of its own: the time guard and the long commands.
    if (dir) writeRunLimits(dir, limits);
    const status = { ...budgetStatus({ dir, limits }), notes };
    console.log(JSON.stringify(status));
    process.exit(status.stop ? 1 : 0);
  } else {
    process.stderr.write('run-budget: use `record` or `check`\n');
    process.exit(2);
  }
} catch (error) {
  process.stderr.write(`run-budget: ${error.message}\n`);
  if (command === 'check') unknown([]);
}
