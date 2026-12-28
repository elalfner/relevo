// The facts of lib/recovery.mjs, read-only: an unreadable one is named. `git` and `gh` throw.

import { execFileSync } from 'node:child_process';
import { dirname } from 'node:path';
import { localRefs } from './base-ref.mjs';
import { ghClient } from './gh-client.mjs';
import { isRemote } from './gh-web.mjs';
import { stateOfLabels } from './next-step.mjs';
import { decideRecovery } from './recovery.mjs';
import { branchCommits, resumeState } from './resume-check.mjs';
import { stallBlock } from './resume-gate.mjs';
import { branchOf } from './resume-lookup.mjs';
import { restGit } from './resume-rest.mjs';
import { issueHash } from './issue-hash.mjs';
import { latestStalled } from './stalled-marker.mjs';
import { findStranded } from './stranded-run.mjs';
import { filesBackend } from './tracker/files.mjs';
import { createTracker } from './tracker/index.mjs';

// What each tracker answers for a number it has no issue for. A 404 of GitHub is also what a token that cannot see the repository gets,
// and REST answers 410 for a deleted issue (and for a repository with issues disabled, which is not this).
const isAbsent = (error, issue, tracker) => {
  const said = String(error?.stderr ?? '').trim();
  return tracker === 'files' ? said === `issue ${issue} not found` : /^HTTP 404: Not Found$|^HTTP 410: This issue was deleted$|Could not resolve to an (?:issue or pull request|Issue) with the number of/.test(said);
};

const once = (git) => {
  const seen = new Map();
  return (args) => {
    const key = args.join('\0');
    if (!seen.has(key)) seen.set(key, git(args));
    return seen.get(key);
  };
};

/**
 * The facts of `decideRecovery` for one issue. A `state` the caller knows replaces that of the labels; `posting` (the stall of the
 * comment about to be posted, or null) replaces older stalls.
 */
export function gatherFacts({ issue, config, git, gh = null, repo = null, cwd = process.cwd(), configPath = 'relevo.yml', state = null, abandoned = false, stranded = (n) => findStranded({ issue: n, cwd, configPath }), env = process.env, posting }) {
  if (!Number.isInteger(issue) || issue <= 0) throw new Error('the recovery needs the number of an issue');
  const local = localRefs(config);
  const base = config.branches.base;
  const facts = { issue, state, abandoned, base, branch: null, commits: null, resume: null, stalled: null, stranded: false, unreadable: [], web: !local && isRemote(env), repo };
  const tracker = createTracker(config, { gh, repo, files: (cfg) => filesBackend({ repoRoot: cwd, labels: cfg.labels }) });

  let text = null;
  try {
    const found = tracker.issueGet(issue, 'number,title,body,labels,state');
    const labels = found.labels.map((l) => l.name ?? l);
    facts.state = state ?? (String(found.state).toUpperCase() === 'CLOSED' ? 'closed' : stateOfLabels(labels, config.labels).state);
    text = { title: found.title ?? '', body: found.body ?? '' };
  } catch (error) {
    if (isAbsent(error, issue, config.tracker)) return { ...facts, absent: config.tracker === 'files' ? 'files' : 'github' };
    facts.unreadable.push('labels');
  }
  if (facts.state !== null && facts.state !== 'build-failed') return facts;

  try {
    facts.branch = local
      ? git(['branch', '--list', `feature/${issue}-*`, '--format=%(refname:short)']).split('\n').map((b) => b.trim()).find(Boolean) ?? null
      : branchOf({ gh, repo, number: issue });
  } catch {
    facts.unreadable.push('branch');
  }
  if (facts.branch !== null) {
    try {
      const read = once(local ? git : restGit({ gh, repo }));
      facts.commits = branchCommits({ git: read, base, branch: facts.branch, local });
      facts.resume = resumeState({ git: read, base, branch: facts.branch, issue, issueHash: text ? issueHash(text) : null, local });
    } catch {
      facts.unreadable.push('commits');
    }
  }
  // With no readable failure comment, labels and branch decide.
  try {
    if (posting !== undefined) facts.stalled = stallBlock(posting, config.limits);
    else {
      const comments = local
        ? tracker.commentsList(issue).map((c) => ({ user: { type: 'Bot' }, body: c.body }))
        : JSON.parse(gh(['api', `repos/${repo}/issues/${issue}/comments?per_page=100`, '--paginate', '--slurp'])).flat();
      facts.stalled = stallBlock(latestStalled(comments), config.limits);
    }
  } catch {
    facts.stalled = null;
  }
  facts.stranded = stranded(issue) || false;
  return facts;
}

/** The `git`, `gh` and `repo` of `gatherFacts`. Throws when the repository cannot be told. */
export function recoveryClients({ config, cwd, repo = null, env = process.env, client = ghClient }) {
  const git = (args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  if (config.tracker === 'files') return { git, gh: null, repo: null };
  const gh = client();
  return { git, gh, repo: repo || env.GITHUB_REPOSITORY || JSON.parse(gh(['repo', 'view', '--json', 'nameWithOwner'])).nameWithOwner };
}

/** One issue read and decided: { kind, command, line, facts, branch }. */
export function recoveryOf(options) {
  return decideRecovery(gatherFacts(options), { language: options.language ?? options.config.language });
}

/**
 * For a kept worktree: a recovery that cannot be read is undecided. With `posting` the line is for a comment, with no raw error.
 * `worktree` is the folder the caller uses, where stranded work is looked for. `stalled` is the stall on record that is still in
 * force, or null.
 */
export function keptRecovery({ issue, config, configPath, abandoned, posting, worktree = null }) {
  const cwd = dirname(configPath);
  try {
    const facts = gatherFacts({ issue: Number(issue), config, abandoned, posting, state: abandoned ? 'build-failed' : null, ...recoveryClients({ config, cwd }), cwd, configPath, ...(worktree ? { stranded: (n) => findStranded({ issue: n, cwd, configPath, worktree }) } : {}) });
    return { ...decideRecovery(facts, { language: config.language }), stalled: facts.stalled };
  } catch (error) {
    const fixed = config.language === 'es' ? `No se pudo leer la recuperación de #${issue}.` : `The recovery of #${issue} could not be read.`;
    return { kind: 'undecided', line: posting === undefined ? `the recovery of #${issue} could not be read: ${String(error.message).split('\n')[0]}` : fixed };
  }
}

/** The recovery of each of `numbers`; an unreadable one is left out, and the caller shows `go`. */
export function recoveriesOf({ numbers, ...options }) {
  const found = {};
  for (const issue of numbers) {
    try {
      found[issue] = recoveryOf({ ...options, issue });
    } catch {
      // the report goes on without it
    }
  }
  return found;
}
