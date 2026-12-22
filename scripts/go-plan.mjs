#!/usr/bin/env node
// Plans what `go` should do. Reads GitHub (or a JSON file), prints the decisions as JSON.
//
//   node scripts/go-plan.mjs --repo owner/name [--config relevo.yml] [--place cloud|local] [--credential false] [--running 12,13] [--only 31] [--retry|--resume] [--can-ask] [--apply] [--claim] [--github-output file]
//   node scripts/go-plan.mjs --input state.json  [--config relevo.yml] [--place cloud|local]
//
// --place   where the build would run: `cloud` (the default; the workflow) plans the issues that carry the `go` label, or
//           `local` (the skill, with no decision of the workflow) plans a `ready` issue for the person who runs it, with no label.
//           In the cloud, `go` on a `build-failed` issue with --only N is a rebuild when the issue has no branch on the remote.
//           With --input the person of `local` is `person` of the file, and `has_branch` of the issue says whether it has a branch.
// --only N  also reads when the body of issue N was last edited, so that the planner checks the approval before any gate: a text
//           edited after `ready` is not built. Only that issue is read (one GraphQL query). With --input it is `last_edited` of the
//           file, keyed by issue number (`{ "7": { "ok": true, "at": null } }`); without it the body is not checked there.
// --only N  keeps only the decision for issue N (the whole queue is still planned, so limits stay correct).
// With --only N on a `build-failed` issue the recovery (recovery.mjs) is read: with no flag it chooses between resuming and building from the
//           beginning, and in any other case nothing changes and its sentence is said (in the cloud, in the comment of the `go` label).
//           With --input the file may give it as `recovery: { issue, kind, command, line }`.
// --retry   with --only N: plans the issue N, which must be `build-failed`, as if the person who runs this (the user of `gh`) had made it
//           `ready`; the claim moves it from `build-failed` to `building`. It never adds `ready`, so the cloud does not start. When the issue
//           has a branch (on the remote or on this machine; local only in a files project) and the gates pass, the decision is a `report`
//           `confirm_delete` with `branch` and nothing changes. A branch that a worktree holds stops the retry with its folder. A branch needs
//           `--place local --can-ask`: in a run nobody watches, or on the web, none is deleted and the message says so.
//           With --input the person is `retry_by` of the file and the branch is not looked for.
// --confirm-delete <branch>  with --retry, after the person said yes: deletes that branch of that issue (remote and local), and no other,
//           once the gates pass, and plans the retry (claiming it with --claim).
// --resume  with --only N: continues the `build-failed` issue N from its branch (a build that stopped at a limit or was cut), as if the person
//           who runs this had made it `ready`; the claim moves it from `build-failed` to `building`. The branch must be one that the resume
//           check accepts, and a resume that finished no task needs a higher limit in relevo.yml first. Otherwise nothing changes and the
//           message is the sentence of the recovery. With --input the issue carries `resume_check` and `stalled`.
//           In the cloud, `go` on a `build-failed` issue whose branch the check accepts is the same resume.
// --can-ask with --place local, for an interactive session where the person can answer: a `ready`, `queued` or `blocked` issue whose title or
//           body was edited after `ready`, and a person who may approve issues, is reported as `approve_edited` (with `approval`: who approved
//           and when, what was edited and when) and nothing changes, so the skill asks. Without the flag the approval is withdrawn as before.
//           The same question is asked about a `build-failed` issue that is recovered (a retry, a rebuild or a resume), before any branch is
//           deleted; when nobody can be asked it is reported as `retry_edited` and nothing changes.
//           It is ignored in the cloud and where only the last change of the whole issue is known (a session on the web).
// --apply   carries out every decision except `start` (labels, assignees, comments).
// --claim   also carries out the `start` decision of the issue given by --only (marks it as building).
// --github-output FILE  appends `action=<decision action, or none>`, `decision_b64=<the decision as base64 JSON>` and, for a start,
//                       `platform=`, `stack=`, `path=`, `max_turns=` and `max_cost=` (empty otherwise, and empty when the limit is `none`)
//           to FILE (the GITHUB_OUTPUT file of a workflow step), so a later job can build without planning again.
//           Needs --only: it describes the decision of one issue.
// The `start` decisions are returned for the skill to build.
//   exit 0: planned   exit 2: invalid or missing configuration, or bad arguments

import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { applyDecisions, gather, readLastEdited, realGh, realGhLinks } from './lib/github.mjs';
import { planGo, withoutCredential } from './lib/plan.mjs';
import { resolveLabelNames } from './lib/labels.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { askToDelete, contradiction, deleteBranch, heldBranch, issueBranches, retryableBranches, unwatchedRetry, webRetry, worktreeHolding } from './lib/retry-branch.mjs';
import { isUnattended } from './lib/next-step.mjs';
import { recoveryOf } from './lib/recovery-facts.mjs';
import { branchOf as remoteBranchOf, resumeCheckFor } from './lib/resume-lookup.mjs';
import { latestStalled } from './lib/stalled-marker.mjs';
import { resumeState } from './lib/resume-check.mjs';
import { issueHash } from './lib/issue-hash.mjs';
import { applyFiles, planFiles } from './lib/plan-files.mjs';
import { loadTracker } from './lib/tracker/load.mjs';
import { assessKept, findStranded } from './lib/stranded-run.mjs';
import { isRemote } from './lib/gh-web.mjs';
import { ghClient } from './lib/gh-client.mjs';

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}
const flag = (name) => process.argv.includes(`--${name}`);
const fail = (message) => {
  console.error(message);
  process.exit(2);
};

const configPath = resolve(arg('config') ?? 'relevo.yml');
if (!existsSync(configPath)) fail(`relevo.yml not found at ${configPath}. Run /relevo:init to create it.`);
const loaded = loadConfig(readFileSync(configPath, 'utf8'));
if (!loaded.ok) fail(loaded.errors.map((e) => `error: ${e.message}`).join('\n'));
const { config } = loaded;

const place = arg('place') ?? 'cloud';
if (!['cloud', 'local'].includes(place)) fail('--place must be cloud or local');

// Stranded work: the kept worktree of the issue holds work that the commit guard refused (see lib/stranded-work.mjs). Only a local `--resume`
// looks for it; the cloud keeps nothing. `strandedOf(n)` is the worktree, or null.
const strandedOf = (n, resuming = flag('resume')) => (place === 'local' && resuming && Number.isInteger(n) ? findStranded({ issue: n, configPath }) : null);
// Before anything is claimed: assess the work with the decision of the planner. A refusal ends here and changes nothing; an acceptable
// one marks the decision, so the run adopts it right after the claim (adopt-stranded.mjs).
const assessStrandedDecision = (decision, found) => {
  if (!found || !decision || decision.action !== 'start') return;
  const assessed = assessKept({ issue: decision.issue, config, found, decision, configPath });
  if (assessed.state === 'refuse') fail(assessed.message);
  if (assessed.state === 'adopt') decision.stranded = { worktree: found.worktree, files: assessed.paths.length };
};

// The recovery of one issue, as the planner takes it. The cloud keeps no worktree.
const root = dirname(configPath);
const recoveryFor = (issue, { gh = null, repo = null } = {}) => {
  const git = (a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  const { kind, command, line } = recoveryOf({ issue, config, git, gh, repo, cwd: root, configPath, ...(place === 'cloud' ? { stranded: () => false } : {}) });
  return { issue, kind, command, line };
};

// What `--retry` does with a branch: it is asked about first, and deleted only with the yes that names it. A run nobody watches
// has nobody to ask, whatever its flags say.
const canAskRetry = place === 'local' && flag('can-ask') && !isUnattended(process.env);
const confirmed = arg('confirm-delete');
if (flag('confirm-delete') && (!confirmed || !flag('retry'))) fail('--confirm-delete needs --retry and the name of the branch the person said yes to');
const retryBranches = (issue, local) => {
  let branches;
  try {
    branches = retryableBranches({ issue, local });
  } catch {
    return fail(`could not look for the branch of the issue${local ? '' : ' on the remote: check the connection and run it again'}`);
  }
  if (branches.length > 0 && !canAskRetry) fail(unwatchedRetry({ issue, branch: branches[0] }));
  if (confirmed !== undefined && branches.length > 0 && !branches.includes(confirmed)) fail(`the branch of #${issue} is ${branches.join(', ')}, not ${confirmed}: nothing was deleted`);
  for (const branch of branches) {
    const folder = worktreeHolding({ branch });
    if (folder) fail(heldBranch({ issue, branch, folder }));
  }
  return branches;
};
// The branch is deleted only when the gates let the retry start.
const settleBranch = (result, { issue, branches, local }) => {
  if (branches.length === 0 || !result.decisions.some((d) => d.issue === issue && d.action === 'start')) return result;
  if (confirmed === undefined) return askToDelete(result, { issue, branch: branches[0] });
  try {
    deleteBranch({ issue, branch: confirmed, local });
  } catch (error) {
    fail(`the branch ${confirmed} could not be deleted, and nothing was claimed: ${String(error?.stderr || error?.message || error).trim().split('\n')[0]}`);
  }
  const left = branches.filter((b) => b !== confirmed);
  return left.length > 0 ? askToDelete(result, { issue, branch: left[0] }) : result;
};

// A files project has one person and builds on this machine: no repository, no cloud, no team gates.
if (config.tracker === 'files') {
  if (place !== 'local') fail('a files project builds only on this machine: use --place local');
  const only = arg('only') ? Number(arg('only')) : null;
  if (flag('claim') && !Number.isInteger(only)) fail('--claim needs --only <issue>: it marks one issue as building');
  const { tracker } = loadTracker({ configPath });
  const branchOf = (n) => { try { return execFileSync('git', ['branch', '--list', `feature/${n}-*`], { encoding: 'utf8' }).trim() !== ''; } catch { return false; } };
  const resumeFiles = flag('resume');
  if (resumeFiles && flag('retry')) fail('--resume and --retry cannot be given together: --resume continues from the branch, --retry builds from the beginning');
  if (resumeFiles && !Number.isInteger(only)) fail('--resume needs --only <issue>: it resumes one issue');
  const recovery = Number.isInteger(only) && !flag('retry') && existsSync(resolve(root, '.relevo/issues', `${only}.md`)) ? recoveryFor(only) : null;
  const branches = flag('retry') && Number.isInteger(only) ? retryBranches(only, true) : [];
  const strandedFiles = strandedOf(Number.isInteger(only) ? only : null, resumeFiles || recovery?.kind === 'resume');
  const resumeCheck = (n) => {
    if (strandedFiles && n === only) return { state: 'resume', reason: null, stranded: true };
    try {
      const full = tracker.issueGet(n);
      const branch = execFileSync('git', ['branch', '--list', `feature/${n}-*`, '--format=%(refname:short)'], { encoding: 'utf8' }).trim().split('\n')[0];
      const git = (a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
      return resumeState({ git, base: config.branches.base, branch, issue: n, issueHash: issueHash({ title: full.title, body: full.body }), local: true });
    } catch (error) {
      return { state: 'existing', reason: `the branch could not be read: ${String(error?.message ?? error).split('\n')[0].slice(0, 160)}` };
    }
  };
  let result = planFiles({ config, tracker, recovery, only: Number.isInteger(only) ? only : null, retry: flag('retry'), resume: resumeFiles, hasBranch: (n) => (strandedFiles && n === only) || branchOf(n), canAsk: canAskRetry, resumeCheck, stalled: (n) => latestStalled(tracker.commentsList(n).map((c) => ({ user: { type: 'Bot' }, body: c.body }))) });
  if (strandedFiles) assessStrandedDecision(result.decisions.find((d) => d.issue === only), strandedFiles);
  if (flag('retry')) result = settleBranch(result, { issue: only, branches, local: true });
  if (flag('apply') || flag('claim')) result.applied = applyFiles(result.decisions, { tracker, includeStart: flag('claim') });
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

const retryIssue = flag('retry') ? Number(arg('only')) : null;
if (flag('retry') && !Number.isInteger(retryIssue)) fail('--retry needs --only <issue>: it retries one issue');
if (flag('resume') && flag('retry')) fail('--resume and --retry cannot be given together: --resume continues from the branch, --retry builds from the beginning');
const resumeIssue = flag('resume') ? Number(arg('only')) : null;
if (flag('resume') && !Number.isInteger(resumeIssue)) fail('--resume needs --only <issue>: it resumes one issue');

// In a session on the web a failed build always carries a comment of Relevo, so the rule of the approval (nothing changed after `ready`)
// would refuse every retry, and a retry has no branch to compare with: it needs a new `ready`. `--resume` compares the hash on the branch.
if (retryIssue !== null && isRemote(process.env)) {
  let branch = null;
  try {
    [branch = null] = issueBranches({ issue: retryIssue });
  } catch { /* without the branch the message is the one of a retry with none */ }
  fail(`--retry is not available in a session on the web. ${webRetry({ issue: retryIssue, branch, repo: arg('repo') ?? process.env.GITHUB_REPOSITORY })}`);
}

const running = (arg('running') ?? '').split(',').filter(Boolean).map(Number);
let state;
let repo = arg('repo') ?? process.env.GITHUB_REPOSITORY;

const onlyArg = arg('only') ? Number(arg('only')) : null;
const branchOrNull = (issue) => {
  try {
    return issueBranches({ issue })[0] ?? null;
  } catch {
    return null;
  }
};
let retry = null;
let resume = null;
let person = null;
let strandedGithub = null;
let branches = [];
let failedBuild = false;
if (arg('input')) {
  state = JSON.parse(readFileSync(arg('input') === '-' ? 0 : arg('input'), 'utf8'));
  state.running = [...(state.running ?? []), ...running];
  if (retryIssue !== null) retry = { issue: retryIssue, by: state.retry_by ?? null };
  if (resumeIssue !== null) resume = { issue: resumeIssue, by: state.retry_by ?? null };
  person = state.person ?? state.retry_by ?? null;
} else {
  if (!repo) fail('give --repo owner/name (or set GITHUB_REPOSITORY), or --input state.json');
  // The person is whoever the GitHub CLI is signed in as: it cannot be given as an argument.
  const whoAmI = () => {
    try {
      return JSON.parse(realGh(['api', 'user'])).login;
    } catch {
      return fail('could not tell who you are: sign in with `gh auth login`');
    }
  };
  if (place === 'local') person = whoAmI();
  if (retryIssue !== null) {
    const by = person ?? whoAmI();
    branches = retryBranches(retryIssue, false);
    retry = { issue: retryIssue, by };
  }
  if (resumeIssue !== null) resume = { issue: resumeIssue, by: person ?? whoAmI() };
  state = gather({ gh: realGh, ghLinks: realGhLinks(), repo, config, running, retry: retry ?? (resume ? { issue: resume.issue } : null), only: Number.isInteger(onlyArg) ? onlyArg : null, person });
  // A `go` label on a `build-failed` issue: a rebuild when nothing was pushed, `fix` when there is a branch. The API is asked, so the
  // `decide` job needs no checkout; a lookup that fails leaves it unknown and the planner builds nothing.
  const names = resolveLabelNames(config.labels);
  const target = state.issues.find((i) => i.number === onlyArg);
  const failed = Boolean(target?.labels.includes(names['build-failed']));
  failedBuild = failed;
  const asked = place === 'cloud' ? failed && target.labels.includes(names.go) : failed || Boolean(target?.labels.includes(names['changes-requested']));
  let recovery = null;
  if (retry === null && asked) {
    recovery = recoveryFor(onlyArg, { gh: realGh, repo });
    // A session on the web cannot delete a branch, and builds again only on a new `ready` (with one, it is the build of any ready issue).
    if (place === 'local' && isRemote(process.env)) {
      if (recovery.kind === 'retry') recovery.line = webRetry({ issue: onlyArg, repo, branch: branchOrNull(onlyArg) });
      if (recovery.kind === 'rebuild') recovery = target.labels.includes(names.ready) ? null : { ...recovery, kind: 'retry', command: null, line: webRetry({ issue: onlyArg, repo }) };
    }
    if (recovery) state.recovery = recovery;
    if (resume !== null && recovery && !['resume', 'none'].includes(recovery.kind)) fail(recovery.line);
  }
  const resuming = resume !== null || (place === 'local' && recovery?.kind === 'resume');
  const wantsBranch = failed && ((place === 'cloud' && target.labels.includes(names.go)) || resuming);
  // Stranded work comes before the branch on the remote: a refused first checkpoint pushed nothing, or only the specification, so the
  // resume check would say `absent` or `existing`. The work itself is assessed once the planner has the decision (below).
  if (wantsBranch && resuming) strandedGithub = strandedOf(onlyArg, true);
  // The issue about to be claimed: when its body was last edited. A failure is passed on as it is, so nothing is built.
  // On the web a resume from a branch is not held to it: the failed build left a comment, so "nothing changed" would always refuse; the hash
  // on the branch is compared instead. Stranded work has no such hash, and a `--resume` of an issue that did not fail has no branch check.
  const hashOnBranch = resuming && failed && !strandedGithub && isRemote(process.env);
  if (Number.isInteger(onlyArg) && !hashOnBranch) state.last_edited = { [onlyArg]: readLastEdited({ gh: realGh, repo, number: onlyArg }) };
  if (wantsBranch && strandedGithub) {
    target.has_branch = true;
    target.resume_check = { state: 'resume', reason: null, stranded: true };
    target.stalled = null;
  } else if (wantsBranch) {
    let branch = null;
    try {
      branch = remoteBranchOf({ gh: realGh, repo, number: onlyArg });
      target.has_branch = branch !== null;
    } catch {
      target.has_branch = null;
    }
    // A branch there is: ask the check whether a run may continue from it, and what the last stop recorded about its progress. The same
    // answer serves the label in the cloud and `--resume` on a machine. A comment list that cannot be read leaves the stall out, as it does elsewhere.
    if (branch !== null) {
      target.resume_check = resumeCheckFor({ gh: realGh, repo, number: onlyArg, base: config.branches.base, branch, title: target.title, body: target.body });
      try {
        target.stalled = latestStalled(JSON.parse(realGh(['api', `repos/${repo}/issues/${onlyArg}/comments?per_page=100`, '--paginate', '--slurp'])).flat());
      } catch {
        target.stalled = null;
      }
      // The recovery gave this resume, so a check that refuses it is a contradiction (see plan.mjs for a run with no flag).
      if (resume !== null && target.resume_check.state !== 'resume') fail(contradiction({ issue: onlyArg, reason: target.resume_check.reason }));
    } else if (resume !== null && target.has_branch === false) {
      fail(contradiction({ issue: onlyArg, reason: 'the issue has no branch on the remote' }));
    }
  }
}

// A state file may give the minutes of the recent builds as `recent_builds` (gather reads them itself from the workflow runs).
if (state.recent_builds !== undefined) state.recentBuilds = state.recent_builds;
const edits = state.last_edited ?? null;
let result = planGo({ config, repo, ...state, retry, resume, place, person, edits, only: place === 'local' && Number.isInteger(onlyArg) ? onlyArg : null, canAsk: retry === null && !failedBuild ? flag('can-ask') : canAskRetry });
// `--credential false`: the workflow found no model credential, so nothing may be claimed for a cloud build.
if (arg('credential') === 'false') {
  result.decisions = withoutCredential(result.decisions, state.issues, config.labels);
  result.summary = {};
  result.decisions.forEach((d) => { result.summary[d.action] = (result.summary[d.action] ?? 0) + 1; });
}

const only = onlyArg;
if (only !== null) {
  if (!Number.isInteger(only)) fail('--only needs an issue number');
  result.decisions = result.decisions.filter((d) => d.issue === only);
  result.summary = {};
  result.decisions.forEach((d) => {
    result.summary[d.action] = (result.summary[d.action] ?? 0) + 1;
  });
}
if (flag('claim') && only === null) fail('--claim needs --only <issue>: it marks one issue as building');
if (strandedGithub) assessStrandedDecision(result.decisions[0], strandedGithub);
if (retry !== null) result = settleBranch(result, { issue: retryIssue, branches, local: false });

if (flag('apply') || flag('claim')) {
  if (!repo) fail('--apply and --claim need --repo owner/name');
  result.applied = applyDecisions(result.decisions, { gh: ghClient(), repo, config, includeStart: flag('claim') }).length;
}
if (arg('github-output')) {
  if (only === null) fail('--github-output needs --only <issue>: it describes the decision of one issue');
  const decision = result.decisions[0] ?? null;
  const encoded = decision ? Buffer.from(JSON.stringify(decision), 'utf8').toString('base64') : '';
  // The build job installs the toolchain of the stack of the platform; the values are empty unless the decision is `start`.
  const start = decision?.action === 'start' ? decision : {};
  appendFileSync(arg('github-output'), `action=${decision ? decision.action : 'none'}\ndecision_b64=${encoded}\nplatform=${start.platform ?? ''}\nstack=${start.stack ?? ''}\npath=${start.path ?? ''}\nmax_turns=${start.run_max_turns ?? ''}\nmax_cost=${start.run_max_cost ?? ''}\n`);
}
console.log(JSON.stringify(result, null, 2));
