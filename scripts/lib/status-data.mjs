// Reads what `status` and the digest need from GitHub. Read-only: every call is a GET.
// The client is injected (`gh(args) -> stdout`).

import { issueFromBranch } from './branch.mjs';
import { LABELS, resolveLabelNames } from './labels.mjs';
import { parseIssueBody } from './issue-parse.mjs';
import { cloudBuilds, CLOUD_VARIABLE, credentialMode } from './execution-mode.mjs';
import { labelEvent, readLastEdited, titleEditedAt } from './github.mjs';
import { isRemote } from './gh-web.mjs';
import { parseLocalUsage, parseUsageMarker, USAGE_DAYS } from './run-usage.mjs';
import { parseReport } from './build-report.mjs';
import { parseRecord } from './qa-record.mjs';
import { STAGE_DAYS, stagesOfIssue } from './stages.mjs';
import { BEHIND_ALERT } from './status.mjs';
import { CLOSED_MARKER, WAITING_MARKER } from './progress.mjs';

const paged = (gh, path) => JSON.parse(gh(['api', '--paginate', '--slurp', path])).flat();

// The first line of an error, which is the reason a read failed.
const reasonOf = (err) => String(err?.stderr ?? err?.message ?? err).trim().split('\n')[0];
const notFound = (err) => /404|Not Found/i.test(String(err?.stderr ?? err?.message ?? err));

/**
 * What the comments of the last seven days say about the runs: { usage, qaRecords }, the markers of what the cloud runs used
 * (see parseUsageMarker) and of what QA stopped (see parseRecord). One paged read of the comments of the whole repository,
 * closed issues included, however many issues there are. `since` filters by the time a comment was updated, so the date it
 * was created is checked against the window too. A read that fails gives nothing: the digest is then posted without the lines.
 */
export function gatherRuns({ gh, repo, now = new Date() }) {
  const from = new Date(now).getTime() - USAGE_DAYS * 24 * 3600 * 1000;
  try {
    const comments = paged(gh, `repos/${repo}/issues/comments?since=${encodeURIComponent(new Date(from).toISOString())}&per_page=100`)
      .filter((c) => Date.parse(c.created_at) >= from);
    return { usage: comments.map(parseUsageMarker).filter(Boolean), qaRecords: comments.map(parseRecord).filter(Boolean), localUsage: comments.map(parseLocalUsage).filter(Boolean) };
  } catch (err) {
    process.stderr.write(`could not read the usage of the runs: ${reasonOf(err)}\n`);
    return { usage: [], qaRecords: [], localUsage: [] };
  }
}

/** The usage of the cloud runs of the last seven days (see gatherRuns). */
export const gatherUsage = (options) => gatherRuns(options).usage;

/** The most pages of the stream of events that one digest reads, and the most issues whose events it then reads. */
export const STREAM_PAGE_CAP = 30;
export const STAGE_ISSUE_CAP = 100;

/**
 * The stages that finished in the last seven days, as [{ stage, ms }] (see stagesOfIssue). Two reads. First the events
 * of the whole repository, newest first, until a page reaches back before the window: they say which issues can have
 * ended a stage (a state label other than the first, or a close; pull requests are left out). Then the events of each of
 * those issues, whole, because a stage that ended this week may have begun before it. A read that fails gives no
 * samples, so the digest is posted without its line of stage times. Nothing is written.
 */
export function gatherStages({ gh, repo, config, now = new Date(), log = (m) => process.stderr.write(`${m}\n`) }) {
  const from = new Date(now).getTime() - STAGE_DAYS * 24 * 3600 * 1000;
  try {
    const labels = resolveLabelNames(config.labels);
    const ends = new Set(['building', 'built', 'in-review', 'pr-open'].map((k) => labels[k]));
    const candidates = new Map(); // issue number -> the time of its latest event in the window
    let reachedBack = false;
    for (let page = 1; page <= STREAM_PAGE_CAP && !reachedBack; page += 1) {
      const events = JSON.parse(gh(['api', `repos/${repo}/issues/events?per_page=100&page=${page}`]));
      let oldest = Infinity;
      events.forEach((e) => {
        const at = Date.parse(e.created_at);
        oldest = Math.min(oldest, at);
        if (at < from || !e.issue || e.issue.pull_request) return;
        if ((e.event === 'labeled' && ends.has(e.label?.name)) || e.event === 'closed') {
          candidates.set(e.issue.number, Math.max(candidates.get(e.issue.number) ?? 0, at));
        }
      });
      reachedBack = events.length < 100 || oldest < from;
      if (!reachedBack && page === STREAM_PAGE_CAP) log(`stage times: the cap of ${STREAM_PAGE_CAP} pages of events was reached, so what was read is used`);
    }
    const numbers = [...candidates.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
    if (numbers.length > STAGE_ISSUE_CAP) log(`stage times: ${numbers.length} issues ended a stage, the ${STAGE_ISSUE_CAP} most recent are read`);
    return numbers.slice(0, STAGE_ISSUE_CAP).flatMap((n) => stagesOfIssue(paged(gh, `repos/${repo}/issues/${n}/events?per_page=100`), labels)
      .filter((st) => st.endedAt >= from)
      .map(({ stage, ms }) => ({ stage, ms })));
  } catch (err) {
    log(`could not read the stage times: ${reasonOf(err)}`);
    return [];
  }
}

export function gatherStatus({ gh, ghLinks = gh, repo, config, me = null, withUsage = false, withStages = false, now = new Date(), mergeProbe = null, env = process.env }) {
  // The reads that fail and are not an answer; the report lists them so that a partial report is not taken for a complete one.
  const unread = [];
  const names = resolveLabelNames(config.labels);
  const byNumber = new Map();
  LABELS.forEach((l) => {
    paged(gh, `repos/${repo}/issues?state=open&per_page=100&labels=${encodeURIComponent(names[l.key])}`)
      .filter((i) => !i.pull_request)
      .forEach((i) => byNumber.set(i.number, {
        number: i.number, title: i.title, updated_at: i.updated_at ?? null, labels: i.labels.map((x) => (typeof x === 'string' ? x : x.name)),
        assignees: (i.assignees ?? []).map((a) => a.login), milestone: i.milestone?.number ?? null,
        // Only blocked issues need their text: it names what they wait for in other repositories.
        ...(i.labels.some((x) => (typeof x === 'string' ? x : x.name) === names.blocked) ? { body: i.body ?? '' } : {}),
      }));
  });
  const issues = [...byNumber.values()];
  // Whether the text of an approved issue of the person changed after `ready` was applied (see "Status lists approved issues whose text
  // changed as waiting on the person"): the moment `ready` was applied and the last edit of the title and of the body. In a session on the
  // web the last edit of the body cannot be read (GraphQL is blocked), so the issue is reported as not read and never as approved.
  const approved = [names.ready, names.queued, names.blocked];
  issues.filter((i) => me && i.assignees.includes(me) && i.labels.some((l) => approved.includes(l))).forEach((i) => {
    try {
      const timeline = paged(gh, `repos/${repo}/issues/${i.number}/timeline?per_page=100`);
      i.ready_at = labelEvent(timeline, names.ready).at;
      i.title_edited_at = titleEditedAt(timeline);
      if (!i.ready_at) throw new Error('the moment ready was applied is unknown');
      const edited = isRemote(env) ? { ok: false, reason: 'GraphQL is blocked in a session on the web' } : readLastEdited({ gh, repo, number: i.number, env });
      if (edited.ok) i.body_edited_at = edited.at;
      else unread.push({ what: 'edit', issue: i.number, reason: edited.reason });
    } catch (err) {
      unread.push({ what: 'edit', issue: i.number, reason: reasonOf(err) });
    }
  });
  // Who started a local build: the person who applied the `local` mark, read only for the `building` issues that carry it.
  issues.filter((i) => i.labels.includes(names.building) && i.labels.includes(names.local)).forEach((i) => {
    try {
      i.local_by = labelEvent(paged(gh, `repos/${repo}/issues/${i.number}/timeline?per_page=100`), names.local).by;
    } catch {
      i.local_by = null;
    }
  });
  // The Build report of a local build: the newest comment with its marker, by whoever runs the build. Not being able to read it leaves
  // the issue as a build on another machine without progress; it is not a read that fails (the report may not exist yet).
  issues.filter((i) => i.labels.includes(names.building) && i.labels.includes(names.local)).forEach((i) => {
    try {
      const found = paged(gh, `repos/${repo}/issues/${i.number}/comments?per_page=100`)
        .filter((c) => parseReport(c.body)).sort((a, b) => Date.parse(a.created_at ?? 0) - Date.parse(b.created_at ?? 0)).pop();
      if (found) {
        const parsed = parseReport(found.body);
        i.build_report = { by: found.user?.login ?? null, updatedAt: found.updated_at ?? found.created_at ?? null, attempts: parsed.attempts, progress: parsed.progress };
      }
    } catch {
      i.build_report = null;
    }
  });
  // A claimed build past the alert time either waits for a runner or stopped reporting: only then is its progress comment read.
  const alertMs = config.limits.building_alert_hours * 3600 * 1000;
  issues.filter((i) => i.labels.includes(names.building) && !i.labels.includes(names.local) && i.updated_at && new Date(now).getTime() - Date.parse(i.updated_at) >= alertMs).forEach((i) => {
    try {
      i.waiting_for_runner = paged(gh, `repos/${repo}/issues/${i.number}/comments?per_page=100`)
        .some((c) => c.user?.type === 'Bot' && String(c.body ?? '').includes('<!-- relevo:progress -->') && String(c.body).includes(WAITING_MARKER) && !String(c.body).includes(CLOSED_MARKER));
    } catch (err) {
      unread.push({ what: 'progress', issue: i.number, reason: reasonOf(err) });
    }
  });

  const wanted = new Set(issues.map((i) => i.milestone).filter(Boolean));
  const milestones = [...wanted].map((n) => {
    const m = JSON.parse(gh(['api', `repos/${repo}/milestones/${n}`]));
    return { number: m.number, title: m.title, due_on: m.due_on ?? null, closed_issues: m.closed_issues ?? 0 };
  });

  const prs = [];
  paged(gh, `repos/${repo}/pulls?state=open&per_page=100`).forEach((pr) => {
    const issue = issueFromBranch(pr.head.ref);
    if (!issue) return;
    const reviewer = (pr.requested_reviewers ?? [])[0]?.login ?? null;
    const reviews = paged(gh, `repos/${repo}/pulls/${pr.number}/reviews?per_page=100`);
    const latest = new Map();
    reviews.filter((r) => r.user && r.user.login !== pr.user.login && ['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state))
      .forEach((r) => latest.set(r.user.login, r));
    const approvedBy = [...latest.values()].filter((r) => r.state === 'APPROVED').map((r) => r.user.login);
    const timeline = paged(gh, `repos/${repo}/issues/${pr.number}/timeline?per_page=100`)
      .filter((e) => e.event === 'review_requested');
    let behind = 0;
    try {
      behind = JSON.parse(gh(['api', `repos/${repo}/compare/${pr.head.sha}...${pr.base.ref}`])).ahead_by ?? 0;
    } catch (err) {
      behind = 0;
      unread.push({ what: 'compare', pr: pr.number, reason: reasonOf(err) });
    }
    // Only a branch that is far enough behind to be reported is probed; without a probe the answer is "unknown".
    let merge = { result: 'unknown', files: [] };
    if (behind >= BEHIND_ALERT && mergeProbe) {
      try {
        merge = mergeProbe(pr.base.ref, pr.head.ref);
      } catch {
        merge = { result: 'unknown', files: [] };
      }
    }
    prs.push({
      number: pr.number, issue, url: pr.html_url, author: pr.user.login, merge,
      reviewer: reviewer ?? approvedBy[0] ?? null,
      requested_at: timeline.length ? timeline[timeline.length - 1].created_at : null,
      approved: approvedBy.length > 0, behind_by: behind,
    });
  });
  return { issues: issues.map(({ body, ...rest }) => rest), prs, milestones, externalBlocks: readExternalBlocks({ ghLinks, issues, repo, config, names }), ...readCloud({ gh, repo, unread, config }), unread, ...(withUsage ? gatherRuns({ gh, repo, now }) : {}), ...(withStages ? { stages: gatherStages({ gh, repo, config, now }) } : {}) };
}

/**
 * What each blocked issue waits for in other (linked) repositories: { [issue number]: [{ ref, state, lifecycle }] }.
 * `state` is `open`, `closed` (not completed) or `unreadable`; a dependency that is completed is not listed. The
 * lifecycle is the Relevo label of the other issue, without its prefix, as that repository names it.
 */
function readExternalBlocks({ ghLinks, issues, repo, config, names }) {
  const linked = new Set((config.links ?? []).map((l) => l.toLowerCase()));
  const out = {};
  issues.filter((i) => i.labels.includes(names.blocked)).forEach((i) => {
    const waits = [];
    parseIssueBody(i.body ?? '').dependsOnExternal
      .filter((d) => d.repo.toLowerCase() !== String(repo).toLowerCase() && linked.has(d.repo.toLowerCase()))
      .forEach((d) => {
        const ref = `${d.repo}#${d.number}`;
        try {
          const dep = JSON.parse(ghLinks(['api', `repos/${d.repo}/issues/${d.number}`]));
          if (dep.state === 'closed' && dep.state_reason === 'completed') return;
          const label = (dep.labels ?? []).map((x) => (typeof x === 'string' ? x : x.name)).find((n) => String(n).startsWith('relevo:'));
          waits.push({ ref, state: dep.state === 'closed' ? 'closed' : 'open', lifecycle: label ? label.slice('relevo:'.length) : null });
        } catch {
          waits.push({ ref, state: 'unreadable', lifecycle: null });
        }
      });
    if (waits.length) out[i.number] = waits;
  });
  return out;
}

/**
 * Does the cloud build? The go workflow is on the default branch and the repository variable that pauses the cloud
 * is not `off`. When the workflow cannot be read the answer is `true` (the cautious one: no extra rows, no claim
 * that a person must build by hand).
 */
function readCloud({ gh, repo, unread = [], config = {} }) {
  let workflowPresent;
  try {
    gh(['api', `repos/${repo}/contents/.github/workflows/relevo-go.yml`]);
    workflowPresent = true;
  } catch (err) {
    if (!notFound(err)) {
      unread.push({ what: 'workflow', reason: reasonOf(err) });
      return { cloudBuilds: true, cloudReason: null };
    }
    workflowPresent = false;
  }
  if (!workflowPresent) return { cloudBuilds: false, cloudReason: 'no_workflow' };
  let variable = null;
  try {
    variable = JSON.parse(gh(['api', `repos/${repo}/actions/variables/${CLOUD_VARIABLE}`])).value ?? null;
  } catch (err) {
    variable = null;
    if (!notFound(err)) unread.push({ what: 'variable', reason: reasonOf(err) });
  }
  if (!cloudBuilds({ workflowPresent, variable })) return { cloudBuilds: false, cloudReason: 'paused' };
  // The names of the secrets need admin access: when they cannot be read the credential is unknown, and the cloud is taken to build
  // (the go workflow says on the issue when it has no credential). A list that has none is the answer.
  try {
    const names = (JSON.parse(gh(['api', `repos/${repo}/actions/secrets`])).secrets ?? []).map((x) => x.name);
    const usable = config.agent?.build === 'antigravity' ? names.includes('GEMINI_API_KEY') : credentialMode(names).usable;
    if (!usable) return { cloudBuilds: false, cloudReason: 'no_credential' };
  } catch {
    // unknown, not missing
  }
  return { cloudBuilds: true, cloudReason: null };
}
