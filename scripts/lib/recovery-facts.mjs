// Reads the facts that the recovery of a failed build is decided from (lib/recovery.mjs): the labels, the branch of the issue (the
// local one in a files project, the one of the remote through the REST API otherwise, as resume-lookup.mjs does), the limits a
// stalled resume recorded and the work kept in the worktree. Read-only. A fact that cannot be read is named, never guessed.
//
// `git(args) -> stdout` and `gh(args) -> stdout` are injected; they throw when they fail.

import { execFileSync } from 'node:child_process';
import { localRefs } from './base-ref.mjs';
import { ghClient } from './gh-client.mjs';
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

// The same question is asked once: the commits are read both to list them and to check whether a run may continue.
const once = (git) => {
  const seen = new Map();
  return (args) => {
    const key = args.join('\0');
    if (!seen.has(key)) seen.set(key, git(args));
    return seen.get(key);
  };
};

/**
 * The facts of `decideRecovery` for one issue.
 *   config     the validated relevo.yml
 *   git        runs git in the project (only a files project reads its branch with it)
 *   gh, repo   the client and `owner/name` of a github project
 *   cwd        the root of the project
 *   stranded   (issue) -> whether the kept worktree of the issue holds uncommitted work
 *   state      the state the caller knows the issue is in (the comment of a failed build), instead of the one of the labels
 */
export function gatherFacts({ issue, config, git, gh = null, repo = null, cwd = process.cwd(), configPath = 'relevo.yml', state = null, stranded = (n) => findStranded({ issue: n, cwd, configPath }) !== null }) {
  if (!Number.isInteger(issue) || issue <= 0) throw new Error('the recovery needs the number of an issue');
  const local = localRefs(config);
  const base = config.branches.base;
  const facts = { issue, state, base, branch: null, commits: null, resume: null, stalled: null, stranded: false, unreadable: [] };
  const tracker = createTracker(config, { gh, repo, files: (cfg) => filesBackend({ repoRoot: cwd, labels: cfg.labels }) });

  let text = null;
  try {
    const found = tracker.issueGet(issue, 'number,title,body,labels,state');
    const labels = found.labels.map((l) => l.name ?? l);
    facts.state = state ?? (String(found.state).toUpperCase() === 'CLOSED' ? 'closed' : stateOfLabels(labels, config.labels).state);
    text = { title: found.title ?? '', body: found.body ?? '' };
  } catch {
    facts.unreadable.push('labels');
  }
  // Only a failed build has a branch and a worktree to look at.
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
    // The failure comment may be missing or unreadable: the labels and the branch decide without it.
    try {
      const comments = local
        ? tracker.commentsList(issue).map((c) => ({ user: { type: 'Bot' }, body: c.body }))
        : JSON.parse(gh(['api', `repos/${repo}/issues/${issue}/comments?per_page=100`, '--paginate', '--slurp'])).flat();
      facts.stalled = stallBlock(latestStalled(comments), config.limits);
    } catch {
      facts.stalled = null;
    }
  }
  facts.stranded = stranded(issue);
  return facts;
}

/**
 * The clients `gatherFacts` reads with: `git` in `cwd` and, for a github project, `gh` and `repo` (`owner/name`: the one given,
 * else the one of the workflow, else the one `gh` says). Throws when the repository cannot be told.
 */
export function recoveryClients({ config, cwd, repo = null, env = process.env, client = ghClient }) {
  const git = (args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  if (config.tracker === 'files') return { git, gh: null, repo: null };
  const gh = client();
  return { git, gh, repo: repo ?? env.GITHUB_REPOSITORY ?? JSON.parse(gh(['repo', 'view', '--json', 'nameWithOwner'])).nameWithOwner };
}

/** The recovery of one issue, read and decided: { kind, command, line, facts, branch }. */
export function recoveryOf(options) {
  return decideRecovery(gatherFacts(options), { language: options.language ?? options.config.language });
}

/** The recovery of each of `numbers`, by number. One that cannot be read is left out: the caller then shows `go`, which chooses. */
export function recoveriesOf({ numbers, ...options }) {
  const found = {};
  for (const issue of numbers) {
    try {
      found[issue] = recoveryOf({ ...options, issue });
    } catch {
      // the report is read-only and goes on without it
    }
  }
  return found;
}
