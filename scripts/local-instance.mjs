#!/usr/bin/env node
// Prepares the local instance of a platform with the project's `review.prepare`, only after the person said yes. Usage:
//   node scripts/local-instance.mjs new-run --dir <folder>
//     makes the file that holds the answers of one run and prints its path
//   node scripts/local-instance.mjs status  --platform <p> --base <ref> --run <file> [--config relevo.yml]
//     prints { local_instance, prepare, id, path, action }; action is none, ask, declined, current or run
//   node scripts/local-instance.mjs approve --run <file> --id <id>   the person said yes to the command with that id
//   node scripts/local-instance.mjs decline --run <file> --id <id>   the person said no
//   node scripts/local-instance.mjs run     --platform <p> --base <ref> --run <file> [--config relevo.yml]
//     runs the command from the folder of the platform, only when the yes is for its text as it is now and the diff changed
//     since the last preparation that passed; prints `prepared`, `current`, `failed` (with the end of the output) or `refused`
//   node scripts/local-instance.mjs notice  --platform <p> [--config relevo.yml]
//     prints the line that goes with a red `test` of the last gate, or nothing
// --run is the file new-run made for this run, so a yes lasts that run and no other run can pick up its name by chance.
//   exit 0: done   exit 1: the command failed   exit 3: bad usage   exit 4: refused, there is no yes for this command

import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { actionFor, approve, commandId, decline, hasLocalInstance, noticeFor, prepared } from './lib/local-instance.mjs';
import { resolveContext, treeHash } from './lib/check-store.mjs';
import { loadConfig } from './lib/config.mjs';
import { isRestricted } from './lib/restricted-paths.mjs';
import { RECEIPT_DIR, RECEIPT_FILE, tailOf } from './lib/validation-gate.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';

const argv = process.argv.slice(2);
const [action] = argv;
const opt = (n) => { const i = argv.indexOf(`--${n}`); return i === -1 ? undefined : argv[i + 1]; };
const bad = (message) => { console.error(message); process.exit(3); };
const need = (n) => opt(n) ?? bad(`${action} needs --${n}`);

if (!['new-run', 'status', 'approve', 'decline', 'run', 'notice'].includes(action)) bad('usage: local-instance.mjs new-run|status|approve|decline|run|notice ... (see the header of the script)');

const runFile = () => {
  const file = need('run');
  if (isRestricted(file)) bad(`--run names a restricted file: ${file}`);
  return resolve(file);
};
const load = (file) => {
  const state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  if (!state.run) bad(`--run is not a file of new-run: ${file}. Make one for this run with local-instance.mjs new-run --dir <folder>`);
  return state;
};
const save = (file, state) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
};
const context = () => {
  const ctx = resolveContext({ configPath: opt('config'), platformName: opt('platform') });
  if (!ctx.ok) bad(ctx.error);
  return ctx;
};

try {
  if (action === 'new-run') {
    const run = randomUUID();
    const file = resolve(need('dir'), `prepare-${run}.json`);
    save(file, { run });
    console.log(file);
  } else if (action === 'approve' || action === 'decline') {
    const file = runFile();
    save(file, (action === 'approve' ? approve : decline)(load(file), need('id')));
    console.log(action === 'approve' ? 'approved' : 'declined');
  } else if (action === 'notice') {
    const { root, profile, configText } = context();
    const receiptFile = join(root, RECEIPT_DIR, RECEIPT_FILE);
    const receipt = existsSync(receiptFile) ? JSON.parse(readFileSync(receiptFile, 'utf8')) : null;
    const line = noticeFor({ stack: profile.stack, review: profile.review, receipt, language: loadConfig(configText).config.language });
    if (line) console.log(line);
  } else {
    const base = need('base');
    const file = runFile();
    const { root, platform, profile } = context();
    const command = profile.review.prepare;
    const state = load(file);
    const hash = () => treeHash({ root, base, profile });
    const next = actionFor({ command, state, hash: command ? hash() : null });
    if (action === 'status') {
      console.log(JSON.stringify({ local_instance: hasLocalInstance(profile), prepare: command ?? null, id: command ? commandId(command) : null, path: platform.path, action: next }));
    } else if (next === 'current') {
      console.log('current');
    } else if (next !== 'run') {
      console.log(`refused: ${next === 'none' ? 'the profile declares no review.prepare' : 'the person has not said yes to the command as it is now'}`);
      process.exit(4);
    } else {
      const r = spawnSync('sh', ['-c', command], { cwd: resolve(root, platform.path), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
      const output = `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}`;
      if (r.status !== 0) {
        console.log(`failed: ${command} exited ${r.status ?? 'without a status'}`);
        console.log(tailOf(output));
        process.exit(1);
      }
      // The diff is read after the command, so that a command that rewrites a file of the project does not ask to run again.
      save(file, prepared(state, commandId(command), hash()));
      console.log('prepared');
      console.log(tailOf(output));
    }
  }
} catch (error) {
  bad(`local-instance could not run: ${String(error.stderr || error.message).trim()}`);
}
