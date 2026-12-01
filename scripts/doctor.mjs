#!/usr/bin/env node
// Checks that the machine, the repository and GitHub are ready for Relevo. Read-only: it changes nothing.
//   node scripts/doctor.mjs [--repo owner/name] [--all] [--json]
//   --all lists the checks that passed too; --json always lists every check
// exit 0: no check failed (warnings allowed)   exit 1: at least one check failed

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { adapterFacts, rawInstallFacts } from './lib/adapters/install.mjs';
import { defaultSkillDirs, exitCode, gatherFacts, readOnlyGh, renderReport, reportHeader, runChecks } from './lib/doctor.mjs';
import { findRepo, isRemote } from './lib/gh-web.mjs';
import { findRestrictedFiles } from './lib/restricted-paths.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { onPath } from './lib/on-path.mjs';
import { localChecks, localHeader } from './lib/doctor-local.mjs';
import { loadConfig } from './lib/config.mjs';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};

// A files project has no GitHub: it is judged by what one person on this machine needs, and `gh` is never asked.
const localConfig = (() => {
  try {
    const loaded = existsSync('relevo.yml') ? loadConfig(readFileSync('relevo.yml', 'utf8')) : null;
    return loaded?.ok && loaded.config.tracker === 'files' ? loaded.config : null;
  } catch {
    return null;
  }
})();
let repo = localConfig ? null : (arg('repo') ?? process.env.GITHUB_REPOSITORY ?? null);
const tool = (name, args) => execFileSync(name, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
const gh = localConfig ? () => { throw new Error('a files project has no GitHub'); } : (args) => tool('gh', args);
if (!localConfig && !repo && isRemote(process.env)) repo = findRepo({ env: process.env, git: (args) => tool('git', args) }); // no GraphQL in a web session
if (!localConfig && !repo) {
  try {
    repo = tool('gh', ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']).trim() || null;
  } catch {
    repo = null;
  }
}

// Files of a skill folder, for the comparison with skills-lock.json.
const readFolder = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const path = `${dir}/${e.name}`;
  if (e.isDirectory()) return readFolder(path).map((f) => ({ ...f, path: `${e.name}/${f.path}` }));
  return e.isFile() ? [{ path: e.name, content: readFileSync(path) }] : [];
});

const repoTop = (() => {
  try {
    return tool('git', ['rev-parse', '--show-toplevel']).trim() || null;
  } catch {
    return null;
  }
})();

const facts = gatherFacts({
  adapters: () => adapterFacts({ root: repoTop, home: homedir() }),
  rawAdapters: () => rawInstallFacts({ root: repoTop, home: homedir() }),
  tool,
  onPath: (name) => onPath(name), // the tools of review.needs are looked for on the PATH and never run
  gh: readOnlyGh(gh),
  exists: existsSync,
  read: (p) => readFileSync(p, 'utf8'),
  listDir: (p) => readdirSync(p),
  skillDirs: defaultSkillDirs(homedir()),
  git: (args) => tool('git', args),
  // The restricted files that exist here, found by listing folders: no file is opened. The settings of the person are
  // read from the home folder, by name.
  root: process.cwd(),
  restrictedFiles: (list) => findRestrictedFiles(process.cwd(), list),
  readUser: (path) => (existsSync(`${homedir()}/${path}`) ? readFileSync(`${homedir()}/${path}`, 'utf8') : null),
  readFolder,
  repo,
});
const base = localConfig?.branches.base ?? null;
const isRepo = (() => { try { tool('git', ['rev-parse', '--git-dir']); return true; } catch { return false; } })();
const baseHasCommit = isRepo && base !== null && (() => { try { tool('git', ['rev-parse', '--verify', '-q', `refs/heads/${base}`]); return true; } catch { return false; } })();
const configCommitted = baseHasCommit && (() => { try { tool('git', ['cat-file', '-e', `${base}:relevo.yml`]); return true; } catch { return false; } })();
const results = localConfig ? localChecks(runChecks(facts), { isRepo, base, baseHasCommit, issuesDir: existsSync('.relevo/issues'), configCommitted }) : runChecks(facts);
console.log(process.argv.includes('--json') ? JSON.stringify(results, null, 2) : renderReport(results, { header: localConfig ? localHeader : reportHeader(facts), all: process.argv.includes('--all') }));
process.exit(exitCode(results));
