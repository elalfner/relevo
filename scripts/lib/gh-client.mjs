// A `gh` client for the scripts of Relevo that need one of the subcommands the web session blocks (GraphQL): in a
// remote session it is answered by the REST version in gh-web.mjs, anywhere else it is the real `gh`. Like the other
// clients it is `(args, input?) -> stdout` and throws when the call fails. The command-line entry is scripts/gh-web.mjs.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isRemote, main } from './gh-web.mjs';

const realGh = (args, input, run) => run('gh', args, { encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });

/**
 * `run`, `env` and `warn` are injectable for the tests. `warn` gets what a command that succeeded had to tell the person
 * (an issue created without its milestone), which the returned output does not carry.
 */
export function ghClient({ env = process.env, run = execFileSync, warn = (text) => process.stderr.write(text) } = {}) {
  if (!isRemote(env)) return (args, input) => realGh(args, input, run);
  return (args, input) => {
    // The REST API is what a web session allows: `gh api` runs as it is, the way gh-web.mjs hands it on.
    if (args[0] === 'api') return realGh(args, input, run);
    const out = [];
    const err = [];
    const code = main(args, {
      env,
      api: (a, i) => realGh(a, i, run),
      git: (a) => run('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
      passthrough: () => { throw new Error('unreachable in a remote session'); },
      // `--body-file -` is the body on stdin, as `gh` reads it: the tracker sends every body that way.
      readFile: (p) => (p === '-' ? String(input ?? '') : readFileSync(p, 'utf8')),
      out: (t) => out.push(t),
      err: (t) => err.push(t),
    });
    if (code !== 0) throw Object.assign(new Error(err.join('').trim() || 'the request failed'), { stderr: err.join(''), status: code });
    if (err.length) warn(err.join(''));
    return out.join('');
  };
}
