// Decides what `go` does with every candidate issue. Pure function: data in, decisions out.
// Implements openspec/specs/go/spec.md (trigger, gates, queue, limits).
//
// Input:
//   config     effective configuration (see config.mjs)
//   issues     [{ number, title, body, state, labels: [names], assignees: [logins],
//                 milestone: { number, due_on } | null,
//                 ready_at: ISO | null,   // when the ready label was last applied
//                 ready_by: login | null, // who applied it
//                 urgent_by: login | null // who applied the urgent label, when the issue carries it
//                 go_at, go_by           // when and by whom the go label was last applied, when the issue carries it
//                 has_branch: bool|null  // a `build-failed` issue with `go`: whether its branch exists (null: it could not be looked for)
//               }]
//   place      'cloud' (the default) or 'local': where the build would run. In the cloud a `ready` issue is a candidate only with
//              the `go` label, and the build needs both `ready_by` and `go_by` to have the permission of `ready`; every decision
//              about an issue that carries `go` removes it. On a machine (`local`) see "A local build" below.
//   person     place `local`: the login of the person who runs the build
//   assignable { login: bool } whether GitHub lets the login be assigned (see gather). An approved issue with no assignee is assigned to whoever
//              asks for the build (`person`, or in the cloud who applied `go`): its decision carries `assign` and `assigned` (the login), and in the
//              cloud `assigned_notice`, a short comment. When that login cannot be assigned it is `no-assignee` and only `go` leaves. A `queued` or
//              `blocked` issue is taken the same way; the queue of the cloud has no asker, so it builds nothing and posts no comment.
//   only       place `local`: the issue to build. Only it is planned, whatever its state, so that a draft is told it needs `ready`.
//   route      place `local`: the value of `--route` for this run, over the line `Route:` of the issue (issue-route.mjs).
//
// A local build (place `local`) needs no `go` label: a `ready` or `queued` issue starts when the person and the approver have the
// permission of `ready` and the gates that protect the build pass (approval, assignee, text, dependencies; a milestone is optional). The gates that
// ration the cloud (capacity of the assignee, limit of agents, the wait for a shared file, the hold of a usage limit) do not apply,
// and `urgent` changes nothing. A decision to wait becomes a `report`: no label, no comment. The claim adds `building` and `local`.
//   edits      { [issue]: { ok: true, at: ISO | null } | { ok: false, reason } }: the last edit of the body of the issues about to be
//              claimed (see readLastEdited in github.mjs). For an issue with an entry the approval is checked before any other gate:
//              a body or a title (`title_edited_at`) edited after `ready_at` withdraws it, and an entry that failed, or a `ready_at`
//              that is unknown, builds nothing and changes nothing. An issue with no entry is planned as before.
//              A session on the web gives { ok, at, any_change: true, record: 'match' | 'mismatch' | 'none' }: `at` is the last change of
//              the whole issue, `record` compares the text with the record of the approved one. `match` holds the approval whatever
//              else changed, `mismatch` is a known edit, and with `none` a later `at` does not say that the text was edited.
//   cloudCanBuild  whether the cloud can build (see go-where.mjs): the message about a text that cannot be checked names `go` only then
//   completed  issue numbers closed as completed (their pull request merged)
//   running    issue numbers with an agent run in progress
//   permissions  { login: 'admin' | 'maintain' | 'write' | 'triage' | 'read' | 'none' }
//   now        ms since the epoch (the clock of the plan; the tests give it)
//   (an issue may carry `limit_retry: { at, attempt, reason }`: the retry time that the comment of a usage limit gave, `at` in ms; see limit-retry.mjs)
//   retry      { issue, by } | null  the person `by` retries the `build-failed` issue `issue`: it is planned as if `by` had made it `ready`
//   resume     { issue, by } | null  the person `by` resumes the `build-failed` issue `issue`, which has a branch: the same stand-in for `ready`. An issue
//              carries `resume_check: { state, reason } | null` (the answer of resume-check.mjs for its branch) and `stalled: { turns, minutes, cost } | null`
//              (the limits that a resume that finished no task recorded). Only a branch the check accepts, with a limit raised since a stall, is built.
//   recovery   { issue, kind, command, line } | null  the answer of recovery.mjs for that issue. With no retry and no resume it chooses:
//              `resume` and `rebuild` are planned; any other kind builds nothing and says `line`.
//
// Output: { decisions: [...], summary }, in the order the issues were processed.

import { namedFiles, parseIssueBody, sharedFiles } from './issue-parse.mjs';
import { resolveLabelNames, transition } from './labels.mjs';
import { branchName, changeId } from './branch.mjs';
import { issueHash } from './issue-hash.mjs';
import { resolvePlatform } from './platform-of.mjs';
import { applyRoute, parseIssueRoute } from './issue-route.mjs';
import { EPISODE_MS } from './limit-retry.mjs';
import { stallBlock } from './resume-gate.mjs';
import { contradiction } from './retry-branch.mjs';
import { labelsToWithdraw } from './edit-withdrawal.mjs';
import { unreadableDependency } from './messages.mjs';

const MAY_TRIGGER = new Set(['admin', 'maintain', 'write']);
// In a public repository only maintainers may start work: anyone with write access could otherwise start a
// run from an issue written by a stranger.
const MAY_TRIGGER_PUBLIC = new Set(['admin', 'maintain']);

function byReadyAt(a, b) {
  const ta = a.ready_at ? Date.parse(a.ready_at) : Number.POSITIVE_INFINITY;
  const tb = b.ready_at ? Date.parse(b.ready_at) : Number.POSITIVE_INFINITY;
  if (ta !== tb) return ta - tb;
  return a.number - b.number;
}

/**
 * Without a model credential in the repository the cloud cannot build: a `start` decision becomes `local`, which
 * claims nothing and keeps the issue `ready`, removes the build request (`go`, consumed like by any decision of the
 * cloud), and says to run `go` on a machine or to add the secret. Every other decision is returned as it is.
 */
export function withoutCredential(decisions, issues = [], labelOverrides = {}) {
  const goName = resolveLabelNames(labelOverrides).go;
  return decisions.map((d) => {
    if (d.action !== 'start') return d;
    const issue = issues.find((i) => i.number === d.issue);
    return {
      issue: d.issue,
      action: 'local',
      reason: 'the repository has no model credential, so the cloud cannot build it',
      labels: { add: [], remove: issue?.labels?.includes(goName) ? [goName] : [] },
      comment: { kind: 'cloud_not_configured', data: { issue: d.issue, actor: issue?.go_by ?? issue?.ready_by ?? d.assignee } },
      assign: d.assign,
      ...(d.assigned ? { assigned: d.assigned, assigned_notice: d.assigned_notice } : {}),
    };
  });
}

export function planGo({ config, issues, completed = [], completedExternal = [], unreadable = [], unreadableAnswers = {}, repo = null, running = [], permissions = {}, retry = null, resume = null, recentBuilds = null, now = Date.now(), place = 'cloud', person = null, edits = null, only = null, canAsk = false, recovery = null, cloudCanBuild = false, assignable = {}, route = null }) {
  if (place !== 'cloud' && place !== 'local') throw new Error(`unknown place "${place}": expected cloud or local`);
  const cloud = place === 'cloud';
  const names = resolveLabelNames(config.labels);
  const has = (issue, key) => issue.labels.includes(names[key]);
  const open = issues.filter((i) => i.state === 'open');
  const completedSet = new Set(completed);
  const completedExternalSet = new Set(completedExternal.map((r) => r.toLowerCase()));
  const unreadableSet = new Set(unreadable.map((r) => r.toLowerCase()));
  const answers = new Map(Object.entries(unreadableAnswers).map(([ref, answer]) => [ref.toLowerCase(), answer]));
  const linked = (config.links ?? []);
  const own = repo ? repo.toLowerCase() : null;

  // The urgent label is a request that only the people who may start work can make. A label from anyone else is not
  // valid: it is removed (with a notice) and the issue is evaluated as a normal one.
  const mayTrigger = config.trust === 'public' ? MAY_TRIGGER_PUBLIC : MAY_TRIGGER;
  const hasUrgentLabel = (issue) => has(issue, 'urgent');
  const isUrgent = (issue) => hasUrgentLabel(issue) && Boolean(issue.urgent_by) && mayTrigger.has(permissions[issue.urgent_by]);

  const runningSet = new Set(running);
  open.filter((i) => has(i, 'building')).forEach((i) => runningSet.add(i.number));
  // The limit of agents is for the cloud: a `building` issue with the `local` mark runs on a machine and takes no slot.
  const cloudRunning = new Set([...runningSet].filter((n) => !open.some((i) => i.number === n && has(i, 'local'))));
  let freeSlots = Math.max(0, config.limits.concurrent_agents - cloudRunning.size);

  const builtBy = new Map();
  const builtIssues = new Map();
  open.filter((i) => has(i, 'built')).forEach((i) => {
    const owner = i.assignees[0];
    if (owner) {
      builtBy.set(owner, (builtBy.get(owner) ?? 0) + 1);
      builtIssues.set(owner, [...(builtIssues.get(owner) ?? []), i.number]);
    }
  });

  // What a person who waits for a free agent is told: how many runs are active and which, how many issues wait before this one,
  // and how long the recent builds took. Only what was read: the durations come from the caller (null when they could not be read;
  // fewer than three are too few to call typical) and nothing is estimated.
  const MIN_BUILDS = 3;
  // `recentBuilds` is a list of minutes or a function that reads it (called at most once, and only when an issue is queued for an agent).
  let typicalOnce;
  const typicalBuild = () => {
    if (typicalOnce !== undefined) return typicalOnce;
    let list = null;
    try {
      list = typeof recentBuilds === 'function' ? recentBuilds() : recentBuilds;
    } catch {
      list = null;
    }
    const sorted = Array.isArray(list) ? list.filter((m) => Number.isFinite(m) && m >= 0).sort((a, b) => a - b) : [];
    const mid = sorted.length / 2;
    typicalOnce = sorted.length >= MIN_BUILDS
      ? { minutes: Math.round(sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2), samples: sorted.length }
      : null;
    return typicalOnce;
  };
  let waitingForAgent = 0;

  // Valid urgent issues are considered first, so they take the free agent slots before the others; inside each group
  // the order is the time `ready` was applied.
  // A retry stands in for `ready`: the issue is `build-failed`, the person who runs it takes the place of who applied the label.
  // In the cloud the `go` label on a `build-failed` issue that left no branch is that retry, with `go_by` in place of the person.
  // The recovery, when the caller read one, replaces what the planner would derive.
  const recovered = (issue) => (recovery && recovery.issue === issue.number && recovery.kind !== 'none' ? recovery : null);
  const chosen = (issue) => (retry || resume ? null : recovered(issue)?.kind ?? null);
  const isGoRetry = (issue) => cloud && has(issue, 'go') && has(issue, 'build-failed') && (recovered(issue) ? recovered(issue).kind === 'rebuild' : issue.has_branch === false);
  // A resume continues a build that stopped: the issue is `build-failed` and its branch is one the check accepts. With the `go` label it is the
  // same request as a rebuild, and the label is refused when a resume that finished no task has not been given a higher limit since.
  const stallOf = (issue) => stallBlock(issue.stalled, config.limits);
  const isResumeMode = (issue) => has(issue, 'build-failed') && ((Boolean(resume) && resume.issue === issue.number) || (!cloud && chosen(issue) === 'resume'));
  const isGoResume = (issue) => cloud && has(issue, 'go') && has(issue, 'build-failed') && issue.has_branch === true && issue.resume_check?.state === 'resume' && stallOf(issue) === null && (!recovered(issue) || recovered(issue).kind === 'resume');
  const isLocalRebuild = (issue) => !cloud && has(issue, 'build-failed') && chosen(issue) === 'rebuild';
  const isRetry = (issue) => (Boolean(retry) && retry.issue === issue.number && has(issue, 'build-failed')) || isGoRetry(issue) || isLocalRebuild(issue) || isResumeMode(issue) || isGoResume(issue);
  const startedBy = (issue) => {
    if (isGoRetry(issue) || isGoResume(issue)) return issue.go_by;
    if (isResumeMode(issue)) return resume ? resume.by : person;
    if (isLocalRebuild(issue)) return person;
    return isRetry(issue) ? retry.by : issue.ready_by;
  };
  // A request of the cloud: an approved issue with the `go` label.
  const isRequest = (issue) => cloud && has(issue, 'ready') && has(issue, 'go');
  // A `go` label that the issue cannot take: it is refused by the state of the issue (see refusal() below).
  const isRefusal = (issue) => cloud && has(issue, 'go') && !has(issue, 'ready') && !has(issue, 'queued') && !has(issue, 'blocked') && !isRetry(issue);

  // An issue that waits for a usage limit to reset: `queued` with a retry time that has not come. It is held: it takes no slot and says nothing.
  const holdsForLimit = (issue) => has(issue, 'queued') && Boolean(issue.limit_retry) && issue.limit_retry.at > now;
  // An issue that is retrying after a usage limit and is due. Only one such issue runs at a time: the first shows whether the quota is back.
  const retrying = (issue) => has(issue, 'queued') && Boolean(issue.limit_retry);
  let probeBusy = open.some((i) => has(i, 'building') && i.limit_retry && now - i.limit_retry.at <= EPISODE_MS);

  const candidates = open
    .filter((i) => !(retry?.issue === i.number && !has(i, 'build-failed')))
    // `--resume` never builds an issue that is not `build-failed`: it gets the answer below. `changes-requested` keeps the line of its
    // recovery, and `building` what is said of a run in progress.
    .filter((i) => !(resume?.issue === i.number && !['build-failed', 'changes-requested', 'building'].some((k) => has(i, k))))
    .filter((i) => (!cloud && only !== null
      ? i.number === only
      : (cloud ? isRequest(i) : has(i, 'ready')) || has(i, 'queued') || has(i, 'blocked') || isRetry(i) || isRefusal(i)))
    .sort((a, b) => Number(isUrgent(b)) - Number(isUrgent(a)) || byReadyAt(a, b));

  const decisions = [];
  // The issues with no assignee that this plan gives to whoever asks for the build: issue number -> login.
  const taking = new Map();

  // Files that issues name (see "Gate 4, files shared with another issue"): an issue that is active holds them until it is
  // merged, and so does a candidate ahead of the issue that is waiting or about to start.
  const ACTIVE_KEYS = ['building', 'built', 'in-review', 'pr-open', 'changes-requested'];
  const activeIssues = open.filter((i) => ACTIVE_KEYS.some((k) => has(i, k))).sort((a, b) => a.number - b.number);
  const byNumber = new Map(open.map((i) => [i.number, i]));
  const named = new Map();
  const filesOf = (i) => {
    if (!named.has(i.number)) named.set(i.number, namedFiles(i.body));
    return named.get(i.number);
  };
  const exclude = [...(config.queue?.append_only ?? []), ...(config.integration?.generated ?? [])];
  const waitMs = (config.limits.shared_file_wait_hours ?? 24) * 3600 * 1000;
  const nowMs = new Date(now).getTime();

  function decision(issue, action, reason, extra = {}) {
    let labels = extra.labels ?? { add: [], remove: [] };
    const out = {
      issue: issue.number,
      action,
      reason,
      labels,
      comment: extra.comment ?? null,
      assign: extra.assign ?? null,
    };
    // Said only when the issue goes on: one that goes back to the spec writer is theirs.
    const taker = taking.get(issue.number);
    if (taker && ['start', 'queue', 'block'].includes(action)) {
      out.assign = [taker];
      out.assigned = taker;
      if (cloud) out.assigned_notice = { kind: 'assigned_for_build', data: { issue: issue.number, actor: taker } };
    }
    // An urgent label that is not valid is removed in the decision of the issue, with its own notice. An issue whose
    // run is in progress is left alone.
    if (cloud && action !== 'skip' && hasUrgentLabel(issue) && !isUrgent(issue)) {
      labels = { add: labels.add, remove: [...labels.remove, names.urgent] };
      out.labels = labels;
      out.notice = {
        kind: config.trust === 'public' ? 'urgent_denied_maintainer' : 'urgent_denied',
        data: { issue: issue.number, ...(issue.urgent_by ? { actor: issue.urgent_by } : {}) },
      };
    }
    // The build request is consumed by the first decision of the cloud, whatever it is. An issue whose run is in progress is left alone.
    // On a machine it leaves with any decision that changes the labels: the claim serves it, a return to the writer ends it.
    const changes = out.labels.add.length + out.labels.remove.length > 0;
    if ((cloud ? action !== 'skip' : changes) && has(issue, 'go') && !out.labels.remove.includes(names.go)) {
      out.labels = { add: out.labels.add, remove: [...out.labels.remove, names.go] };
    }
    if (action === 'start') Object.assign(out, extra.start);
    decisions.push(out);
  }

  // The state of an issue that is already built, which the refusal of `go` gives the next step of.
  const builtState = (issue) => ['built', 'in-review', 'pr-open', 'changes-requested'].find((k) => has(issue, k));
  // What a `go` label on an issue that cannot take it says, by the state of the issue. `go` never stands in for the approval.
  const refusal = (issue) => {
    if (has(issue, 'building')) return 'go_building';
    if (builtState(issue)) return 'go_already_built';
    if (has(issue, 'build-failed')) {
      if (issue.has_branch !== true) return null;
      return issue.resume_check?.state === 'resume' && stallOf(issue) !== null ? 'go_resume_stalled' : 'go_use_fix';
    }
    return 'go_needs_ready';
  };

  const moveTo = (issue, key) => transition(issue.labels, key, config.labels);
  // A decision that only informs: nothing is built, no label changes, nothing is posted. Not even a request is consumed.
  const report = (issue, reason, extra = {}) => {
    decisions.push({ issue: issue.number, action: 'report', reason, labels: { add: [], remove: [] }, comment: null, assign: null, ...extra });
  };
  const dropReady = (issue) => ({ add: [], remove: issue.labels.filter((l) => l === names.ready) });

  // What a local build reports about an issue it cannot take, by the state of the issue.
  const localState = (issue) => {
    if (has(issue, 'ready') || has(issue, 'queued') || has(issue, 'blocked') || isRetry(issue)) return null;
    if (has(issue, 'building')) return 'building';
    if (['built', 'in-review', 'pr-open', 'changes-requested'].some((k) => has(issue, k))) return 'already_built';
    if (has(issue, 'build-failed')) return 'build_failed';
    return 'needs_ready';
  };
  const LOCAL_REPORTS = {
    building: 'the issue is being built already',
    already_built: 'the issue is already built',
    build_failed: 'the issue is build-failed: /relevo:go on its number, with no flag, chooses what follows',
    needs_ready: 'the issue is not approved: it needs the ready label first',
  };

  // On the web with no record only the last change of the whole issue is known: when it is later than `ready` and no rename says
  // that the text was edited, it cannot be told whether it was.
  const textUnknown = (issue, edit) => {
    const readyAt = Date.parse(issue.ready_at ?? '');
    return edit?.ok === true && edit.any_change === true && edit.record === 'none'
      && Date.parse(edit.at ?? '') > readyAt && !(Date.parse(issue.title_edited_at ?? '') > readyAt);
  };
  const waysOut = (issue) => `apply ready again on #${issue.number} (remove it first if it is there) and run /relevo:go ${issue.number} --here${cloudCanBuild ? ', or apply only go so that the cloud builds it: the cloud reads when the text was last edited' : ''}`;

  candidates.forEach((issue) => {
    if (!cloud) {
      // The person who runs a local build needs the permission of `ready`; without it nothing is built and nothing changes.
      if (!person || !mayTrigger.has(permissions[person])) {
        const why = config.trust === 'public' ? 'building needs maintain access in a public repository' : 'building needs write access to the repository';
        // An approved issue whose text cannot be checked also needs a way out, which somebody with that access takes.
        const unchecked = localState(issue) === null && textUnknown(issue, edits?.[issue.number]);
        report(issue, unchecked ? `${why}. It cannot be told whether the text changed after ready was applied: someone with that access can ${waysOut(issue)}` : why, { report: 'no_permission' });
        return;
      }
    }

    // The wrong command changes nothing and says the recovery once.
    const found = recovered(issue);
    const wrongCase = found && !retry && (resume ? found.kind !== 'resume' : !['resume', 'rebuild'].includes(found.kind));
    if (wrongCase && (has(issue, 'build-failed') || has(issue, 'changes-requested'))) {
      if (!cloud) {
        report(issue, found.line, { report: 'recovery', recovery: found.kind, command: found.command });
        return;
      }
      // Cloud `go` says it in a comment. A branch not looked for changes nothing (below).
      if (has(issue, 'go') && has(issue, 'build-failed') && issue.has_branch !== null) {
        const kind = found.kind === 'raise-limit' ? 'go_resume_stalled' : 'go_use_fix';
        decision(issue, 'refuse', found.line, {
          comment: { kind, data: { issue: issue.number, ...(issue.go_by ? { actor: issue.go_by } : {}), recovery: found.kind, line: found.line, ...(kind === 'go_resume_stalled' ? { raise: (stallOf(issue)?.raise ?? []).join(',') } : {}) } },
        });
        return;
      }
    }

    if (!cloud) {
      const state = localState(issue);
      if (state) {
        report(issue, LOCAL_REPORTS[state], { report: state });
        return;
      }
    }

    if (isResumeMode(issue)) {
      // `--resume` builds only a branch the check accepts, and not again against the limits of a resume that finished no task.
      if (issue.resume_check?.state !== 'resume') {
        const why = issue.resume_check?.reason;
        report(issue, recovered(issue)?.kind === 'resume' ? contradiction({ issue: issue.number, reason: why }) : `the branch of the issue cannot be resumed${why ? `: ${why}` : ''}`, { report: 'resume_refused' });
        return;
      }
      const block = stallOf(issue);
      if (block) {
        report(issue, `the last resume finished no task: raise one of ${block.raise.map((k) => `limits.${k}`).join(', ')} in relevo.yml, or split the issue`, { report: 'resume_stalled' });
        return;
      }
    }

    if (isRefusal(issue)) {
      if (recovered(issue)?.kind === 'resume' && issue.has_branch === true) {
        report(issue, contradiction({ issue: issue.number, reason: issue.resume_check?.reason }), { report: 'resume_refused' });
        return;
      }
      const kind = refusal(issue);
      if (kind === null) {
        // A `build-failed` issue whose branch could not be looked for: nothing is built and nothing changes.
        report(issue, 'could not look for the branch of the issue on the remote, so it cannot tell a rebuild from a fix');
        return;
      }
      decision(issue, 'refuse', `the go label cannot be taken by this issue (${kind})`, {
        comment: { kind, data: { issue: issue.number, ...(issue.go_by ? { actor: issue.go_by } : {}), ...(kind === 'go_already_built' ? { state: builtState(issue) } : {}), ...(kind === 'go_resume_stalled' ? { raise: stallOf(issue).raise.join(',') } : {}) } },
      });
      return;
    }

    if (runningSet.has(issue.number)) {
      decision(issue, 'skip', 'an agent is already running for this issue');
      return;
    }

    if (cloud && holdsForLimit(issue)) {
      decision(issue, 'skip', `the usage limit of the model account has not reset: it retries after ${new Date(issue.limit_retry.at).toISOString()}`);
      return;
    }

    // The approval covers the text as it was approved: checked before any other gate, for the issue about to be claimed.
    const edit = edits ? edits[issue.number] : undefined;
    // A record that matches settles it. It is checked first: the record comment itself is a change after `ready`.
    if (edit !== undefined && edit?.record !== 'match') {
      const readyAt = issue.ready_at ? Date.parse(issue.ready_at) : Number.NaN;
      if (!edit || edit.ok !== true || Number.isNaN(readyAt)) {
        const why = !edit || edit.ok !== true ? edit?.reason ?? 'the last edit was not read' : 'the moment the ready label was applied is unknown';
        report(issue, `the approval could not be checked (${why}): nothing is built and the labels stay as they are`);
        return;
      }
      const later = (at) => Boolean(at) && Date.parse(at) > readyAt;
      // On the web only the last change of the whole issue is known (`any_change`): it says nothing about the body.
      const web = edit.any_change === true;
      const mismatch = edit.record === 'mismatch';
      const body = !web && later(edit.at);
      const title = later(issue.title_edited_at);
      // A local recovery never withdraws approval: approved, or unchanged.
      const recovering = has(issue, 'build-failed') && (cloud ? Boolean(retry) && retry.issue === issue.number : isRetry(issue));
      // An interactive local `go` lets the person who may approve issues approve the text as it is now: nothing is changed
      // and the skill asks. For an approved issue and for a failed build that is recovered.
      const askable = canAsk && !cloud && person && mayTrigger.has(permissions[person]) && (recovering || has(issue, 'ready') || has(issue, 'queued') || has(issue, 'blocked'));
      const approval = (edited, extra = {}) => ({ edited, approver: issue.ready_by ?? null, approved_at: issue.ready_at ?? null, ...extra });
      const again = `/relevo:go ${issue.number}${retry ? ' --retry' : ''}`;
      // No record and only a later change: the text may or may not have been edited, so nothing is withdrawn.
      if (textUnknown(issue, edit)) {
        if (askable) {
          report(issue, 'the issue changed after ready was applied and it cannot be told whether its text did: the person may approve the text as it is now', { report: 'approve_edited', approval: approval('unknown') });
          return;
        }
        const ways = waysOut(issue);
        report(issue, `it cannot be told whether the text changed after ready was applied (a session on the web sees only that something changed): nothing was deleted or built and the labels stay. ${ways[0].toUpperCase()}${ways.slice(1)}`, { report: recovering ? 'retry_edited' : 'unverified_text' });
        return;
      }
      if (body || title || mismatch) {
        const edited = mismatch ? 'title or body' : body && title ? 'title and body' : body ? 'body' : 'title';
        const was = `the ${edited} ${edited === 'title and body' ? 'were' : 'was'} edited after ready was applied`;
        if (askable) {
          report(issue, `${was}: the person may approve the text as it is now`, {
            report: 'approve_edited',
            approval: approval(edited, { ...(body ? { body_edited_at: edit.at } : {}), ...(title ? { title_edited_at: issue.title_edited_at } : {}) }),
          });
          return;
        }
        // A recovery nobody can be asked about removes no label or branch.
        if (recovering) {
          report(issue, `${was}: nothing was deleted or built. A person who may approve issues runs ${again} where they can answer`, { report: 'retry_edited' });
          return;
        }
        // Back to a draft: every lifecycle label and the request leave; overlays such as `urgent` stay with the issue.
        const remove = labelsToWithdraw(issue.labels, config.labels);
        decision(issue, 'unapproved', was, {
          labels: { add: [], remove },
          comment: {
            kind: 'approval_withdrawn',
            data: { issue: issue.number, edited, ...(issue.ready_by ? { approver: issue.ready_by } : {}) },
          },
        });
        return;
      }
    }

    const parsed = parseIssueBody(issue.body);
    let assignee = issue.assignees[0] ?? null;
    // The platform the issue is for. When it cannot be resolved that is a missing part of the specification.
    const platform = resolvePlatform({ platforms: config.platforms, body: issue.body });
    // Dependencies: the own repository in full is a local reference; a repository outside `links` is a missing part
    // of the specification (nothing is read from it); a token that is not a reference is too.
    const localDeps = [...parsed.dependsOn];
    const externalDeps = [];
    parsed.dependsOnExternal.forEach((d) => {
      if (own && d.repo.toLowerCase() === own) {
        if (!localDeps.includes(d.number)) localDeps.push(d.number);
      } else externalDeps.push(d);
    });
    const linkProblems = [
      ...parsed.dependsOnInvalid.map((t) => `a valid Depends-on reference instead of "${t}" (write #12, or owner/repo#12 for a linked repository)`),
      ...[...new Set(externalDeps.map((d) => d.repo))].filter((r) => !linked.some((l) => l.toLowerCase() === r.toLowerCase()))
        .map((r) => `a Depends-on that names ${r}, which is not in links of relevo.yml (${linked.length ? linked.join(', ') : 'no repository is linked'})`),
    ];
    // A question left open in the issue is an ambiguity, not a missing part: the writer has to decide, not just add text.
    const openQuestions = parsed.openQuestions.map((q) => q.replace(/^[-*+]\s+/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
    const ambiguity = [
      ...openQuestions.map((q) => `an answer to the open question "${q}"`),
      ...(parsed.needsClarification ? ['the text NEEDS CLARIFICATION resolved'] : []),
    ];
    const routeProblems = parseIssueRoute(issue.body).problems;
    const missing = [...parsed.missing, ...(platform.ok ? [] : [platform.message]), ...linkProblems, ...routeProblems, ...ambiguity];
    const needsSpec = () => {
      const specWriter = config.team.spec_writer ?? startedBy(issue);
      decision(issue, 'needs-spec', `the spec is incomplete: ${missing.join('; ')}`, {
        labels: moveTo(issue, 'needs-spec'),
        assign: [specWriter],
        comment: {
          kind: 'needs_spec',
          data: { spec_writer: specWriter, issue: issue.number, title: issue.title, missing: missing.join('\n'), reason: ambiguity.length > 0 ? 'ambiguous' : 'missing' },
        },
      });
    };

    const approved = has(issue, 'ready') || isRetry(issue);
    if (approved) {
      // Trigger: only people with write access may start work. In the cloud the build needs two of them: who approved (`ready_by`)
      // and who requested it (`go_by`); a rebuild of a `build-failed` issue asked with `go` needs only the request, `go_by`.
      const by = startedBy(issue);
      const isPublic = config.trust === 'public';
      const allowed = (login) => Boolean(login) && (isPublic ? MAY_TRIGGER_PUBLIC : MAY_TRIGGER).has(permissions[login]);
      const goDenied = () => decision(issue, 'denied', isPublic ? 'the go label was not applied by a maintainer (trust is public)' : 'the go label was not applied by someone with write access', {
        comment: { kind: isPublic ? 'go_denied_maintainer' : 'go_denied', data: { issue: issue.number, actor: issue.go_by ?? undefined } },
      });
      if (isGoRetry(issue) || isGoResume(issue)) {
        if (!allowed(issue.go_by)) {
          goDenied();
          return;
        }
      } else if (!allowed(by)) {
        decision(issue, 'denied', isPublic ? 'the ready label was not applied by a maintainer (trust is public)' : 'the ready label was not applied by someone with write access', {
          labels: dropReady(issue),
          comment: { kind: isPublic ? 'ready_denied_maintainer' : 'ready_denied', data: { issue: issue.number, actor: by ?? undefined } },
        });
        return;
      } else if (isRequest(issue) && !allowed(issue.go_by)) {
        // An invalid request is removed and the issue stays `ready`.
        goDenied();
        return;
      }
    }

    // Assigning does not change the approved text, so whoever asks for the build takes the issue and its labels stay, also when
    // the issue waits (`queued`, `blocked`). In the cloud that is who applied `go`. With nobody to give it to, nothing is built and
    // only `go` leaves: the queue that evaluates the issue again has no asker, so it keeps its labels and posts no comment.
    if (!assignee && (approved || has(issue, 'queued') || has(issue, 'blocked'))) {
      const applied = has(issue, 'go') && mayTrigger.has(permissions[issue.go_by]) ? issue.go_by : null;
      const asker = !cloud ? person : isRetry(issue) ? startedBy(issue) : applied;
      if (assignable[asker] === true) {
        assignee = asker;
        taking.set(issue.number, asker);
      } else {
        decision(issue, 'no-assignee', 'the issue has no assignee and whoever asks for the build cannot be assigned', {
          labels: { add: [], remove: has(issue, 'go') ? [names.go] : [] },
          comment: asker ? { kind: 'no_assignee', data: { issue: issue.number, actor: asker } } : null,
        });
        return;
      }
    }

    // Gate 1: the spec of an approved issue. The agent never invents scenarios.
    if (approved && missing.length > 0) {
      needsSpec();
      return;
    }

    // An issue that was edited after it passed the gate can still name a repository that is not linked, or an invalid route.
    if (linkProblems.length > 0 || routeProblems.length > 0) {
      needsSpec();
      return;
    }

    // Gate 2: dependencies must be merged, in this repository or in a linked one.
    const waitsFor = (language) => [
      ...localDeps.filter((n) => !completedSet.has(n)).map((n) => `#${n}`),
      ...externalDeps.filter((d) => !completedExternalSet.has(`${d.repo}#${d.number}`.toLowerCase()))
        .map((d) => {
          const ref = `${d.repo}#${d.number}`;
          if (!unreadableSet.has(ref.toLowerCase())) return ref;
          return unreadableDependency({ ref, repo: d.repo, answer: answers.get(ref.toLowerCase()) }, language);
        }),
    ];
    // The reason of a decision is in English like every other one; the comment is in the language of the project.
    const blockers = waitsFor('en');
    if (blockers.length > 0 && !cloud) {
      // A local build never joins the cloud queue: it says what it waits for and leaves the labels alone.
      report(issue, `waiting for ${blockers.join(', ')}, which is not merged`, { report: 'blocked' });
      return;
    }
    if (blockers.length > 0) {
      const entering = !has(issue, 'blocked');
      decision(issue, 'block', `waiting for ${blockers.join(', ')}`, {
        labels: moveTo(issue, 'blocked'),
        comment: entering
          ? { kind: 'blocked_notice', data: { issue: issue.number, title: issue.title, blockers: waitsFor(config.language).join(', '), ...(isUrgent(issue) ? { urgent: true } : {}) } }
          : null,
      });
      return;
    }

    // Gate 4: a file that another issue names. The issues that hold files are the active ones and the candidates ahead
    // of this one that are waiting or about to start; an issue that names no file is never held. The wait is bounded.
    let sharedPassed = [];
    const mine = filesOf(issue);
    if (mine.length > 0) {
      const holders = [...activeIssues, ...decisions.filter((d) => d.action === 'start' || d.action === 'queue').map((d) => byNumber.get(d.issue)).filter(Boolean)]
        .filter((h, i, all) => h.number !== issue.number && all.findIndex((x) => x.number === h.number) === i);
      const collisions = holders.map((h) => ({ other: h.number, files: sharedFiles(mine, filesOf(h), { exclude }) })).filter((c) => c.files.length > 0);
      // A local build does not wait for a shared file: it starts, and the hand-off lists the files as when the wait of the cloud ends.
      if (collisions.length > 0 && !cloud) sharedPassed = collisions.flatMap((c) => c.files.map((file) => ({ file, issue: c.other })));
      else if (collisions.length > 0) {
        const first = { file: collisions[0].files[0], other: collisions[0].other };
        const prior = issue.shared_wait;
        const same = Boolean(prior) && prior.file === first.file && prior.other === first.other;
        const expired = same && Boolean(prior.at) && nowMs - new Date(prior.at).getTime() >= waitMs;
        if (!expired) {
          decision(issue, 'queue', `#${first.other} names ${first.file} too and is not merged`, {
            labels: moveTo(issue, 'queued'),
            comment: same
              ? null
              : { kind: 'queued_shared_files', data: { issue: issue.number, title: issue.title, file: first.file, other: first.other, hours: config.limits.shared_file_wait_hours ?? 24 } },
          });
          return;
        }
        sharedPassed = collisions.flatMap((c) => c.files.map((file) => ({ file, issue: c.other })));
      }
    }

    // Gate 3: capacity of the assignee. A valid urgent label skips this gate and no other.
    const built = assignee ? builtBy.get(assignee) ?? 0 : 0;
    const overCapacity = Boolean(assignee) && built >= config.limits.built_unreviewed_per_person;
    const urgent = isUrgent(issue);
    if (cloud && overCapacity && !urgent) {
      decision(issue, 'queue', `${assignee} already has ${built} built issues waiting for review`, {
        labels: moveTo(issue, 'queued'),
        comment: has(issue, 'queued')
          ? null
          : { kind: 'queued_capacity', data: { issue: issue.number, title: issue.title, assignee, built, limit: config.limits.built_unreviewed_per_person, built_issues: builtIssues.get(assignee).map((n) => `#${n}`).join(', ') } },
      });
      return;
    }

    // A retry after a usage limit starts alone: the others wait until it ends (the queue is evaluated when it does).
    if (cloud && retrying(issue) && probeBusy) {
      decision(issue, 'skip', 'another issue that retries after a usage limit is running or starting');
      return;
    }

    // Global limit on concurrent agents.
    if (cloud && freeSlots <= 0) {
      const active = [...cloudRunning].sort((a, b) => a - b);
      const typical = has(issue, 'queued') ? null : typicalBuild();
      decision(issue, 'queue', 'the limit of concurrent agents is reached', {
        labels: moveTo(issue, 'queued'),
        comment: has(issue, 'queued')
          ? null
          : {
              kind: 'queued_agents',
              data: {
                issue: issue.number,
                title: issue.title,
                active: active.length,
                ...(active.length > 0 ? { active_issues: active.map((n) => `#${n}`).join(', ') } : {}),
                ahead: waitingForAgent,
                ...(typical ? { typical_minutes: typical.minutes, typical_samples: typical.samples } : {}),
              },
            },
      });
      waitingForAgent += 1;
      return;
    }

    // A queued or blocked issue was edited after it passed the gate: it goes back for the platform, not to a build.
    if (!platform.ok) {
      needsSpec();
      return;
    }

    freeSlots -= 1;
    runningSet.add(issue.number);
    cloudRunning.add(issue.number);
    if (retrying(issue)) probeBusy = true;
    const claim = moveTo(issue, 'building');
    decision(issue, 'start', 'all gates passed', {
      // A local build carries the `local` mark next to `building`, so the cloud does not count it.
      labels: cloud ? claim : { add: [...claim.add, names.local], remove: claim.remove },
      start: {
        branch: branchName(issue.number, issue.title),
        change_id: changeId(issue.number, issue.title),
        base: config.branches.base,
        assignee,
        // Who the issue goes back to when a check before the build finds that it cannot succeed.
        spec_writer: config.team.spec_writer ?? issue.ready_by ?? null,
        title: issue.title,
        // How it is built: the route, where it comes from and the retries it takes.
        ...applyRoute(issue.body, route, config.qa.retries),
        run_max_turns: config.limits.run_max_turns,
        run_max_minutes: config.limits.run_max_minutes,
        run_max_cost: config.limits.run_max_cost,
        // The text the issue had when it was claimed: `go` checks it before it writes the specification.
        issue_hash: issueHash({ title: issue.title, body: issue.body }),
        // Dependency files the issue lets the change touch (see "Protected paths").
        allow_paths: parsed.allowPaths,
        // Which platform the build is for: the agents use its profile, its folder and its targets.
        platform: platform.name,
        stack: platform.entry.stack,
        path: platform.entry.path,
        targets: platform.entry.targets,
        // Only when the urgent label let the issue start over the assignee's capacity: the hand-off message says so.
        ...(cloud && overCapacity && urgent ? { urgent: true, built_waiting: built + 1 } : {}),
        // A resume that the recovery chose, with no `--resume`.
        ...(chosen(issue) === 'resume' && has(issue, 'build-failed') ? { resume: true } : {}),
        // Only when the wait for a shared file ended by its bound: the hand-off message lists the files.
        ...(sharedPassed.length > 0 ? { shared_files: sharedPassed } : {}),
      },
    });
  });

  // An issue that does not exist is skipped with the line of its recovery, whatever was asked.
  if (recovery?.kind === 'none' && recovery.line) {
    decisions.push({ issue: recovery.issue, action: 'skip', reason: recovery.line, labels: { add: [], remove: [] }, comment: null, assign: null });
  }

  // A resume of an issue that is not `build-failed` (or is not open) changes nothing.
  if (resume && !decisions.some((d) => d.issue === resume.issue)) {
    decisions.push({ issue: resume.issue, action: 'skip', reason: 'only an open issue labelled build-failed can be resumed', labels: { add: [], remove: [] }, comment: null, assign: null });
  }

  // A retry of an issue that is not `build-failed` (or is not open) changes nothing.
  if (retry && !decisions.some((d) => d.issue === retry.issue)) {
    decisions.push({
      issue: retry.issue,
      action: 'skip',
      reason: 'only an open issue labelled build-failed can be retried',
      labels: { add: [], remove: [] },
      comment: null,
      assign: null,
    });
  }

  const summary = {};
  decisions.forEach((d) => {
    summary[d.action] = (summary[d.action] ?? 0) + 1;
  });
  return { decisions, summary };
}
