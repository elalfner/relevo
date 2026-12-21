// What is waiting on whom. Implements openspec/specs/status/spec.md. Pure: data in, report out.
//
// issues  [{ number, title, labels: [names], assignees: [logins], milestone: number | null }]   open Relevo issues
// prs     [{ number, issue, url, author, reviewer, requested_at, approved, behind_by }]          open feature pull requests
// milestones [{ number, title, due_on, closed_issues }]
// me      login of the person asking (null for the team-level view)
// localBuilds [{ issue, phase, group, tasks, minutes, lastChangeMinutes }]   builds running on this machine (see status-local.mjs); undefined when not read

import { resolveLabelNames } from './labels.mjs';
import { renderMessage } from './messages.mjs';
import { mainAgentShare, sumUsage, summarizeOutcomes, USAGE_DAYS } from './run-usage.mjs';
import { summarizeRecords } from './qa-record.mjs';
import { STAGE_DAYS, formatDuration, summarizeStages } from './stages.mjs';

/** A local build whose Build report was last edited more than this many minutes ago, and has not ended, "may have stopped". Fixed. */
export const QUIET_MINUTES = 15;

// What status shows of the Build report of a build on another machine: { by, progress, minutesAgo, quiet } or null when there is none
// (or it cannot be read). A build has ended when its last attempt is not `running`; it is never quiet then. Strictly more than the
// threshold is quiet. `minutesAgo` is whole minutes since the last edit.
function elsewhereReport(report, now) {
  if (!report) return null;
  const edited = Date.parse(report.updatedAt);
  if (!Number.isFinite(edited)) return { by: report.by ?? null, progress: report.progress ?? null, minutesAgo: null, quiet: false };
  const ms = Math.max(0, new Date(now).getTime() - edited);
  const ended = report.attempts.length > 0 && report.attempts[report.attempts.length - 1].result !== 'running';
  return { by: report.by ?? null, progress: report.progress ?? null, minutesAgo: Math.floor(ms / 60000), quiet: !ended && ms > QUIET_MINUTES * 60000 };
}

/** Reviews one person can complete per working day; used only for the capacity warning. */
export const REVIEWS_PER_PERSON_PER_DAY = 1;
/** A feature branch this many commits behind the base branch is reported. */
export const BEHIND_ALERT = 10;

/** What the merge probe found, in words: whether merging the base branch would conflict, and in which files. */
export function mergeText(alert, language) {
  const es = String(language).startsWith('es');
  if (alert.merge === 'conflict') {
    const files = (alert.conflicts ?? []).join(', ');
    return es ? `el merge tendría conflictos${files ? ` en ${files}` : ''}` : `merging the base would conflict${files ? ` in ${files}` : ''}`;
  }
  if (alert.merge === 'clean') return es ? 'el merge no tendría conflictos' : 'merging the base would be clean';
  return es ? 'no se sabe si el merge tendría conflictos' : 'not known whether merging the base would conflict';
}

const HOUR = 3600 * 1000;

function workingDays(from, to) {
  let days = 0;
  for (let t = new Date(from); t < to; t = new Date(t.getTime() + 24 * HOUR)) {
    const d = t.getUTCDay();
    if (d !== 0 && d !== 6) days += 1;
  }
  return days;
}

function stateOf(issue, names) {
  const order = ['needs-spec', 'build-failed', 'changes-requested', 'blocked', 'in-review', 'pr-open', 'built', 'building', 'queued', 'ready'];
  return order.find((k) => issue.labels.includes(names[k])) ?? null;
}

export function buildStatus({ config, issues, prs = [], milestones = [], externalBlocks = {}, cloudBuilds = true, cloudReason = null, unread = [], usage = [], localUsage = [], qaRecords = [], stages = [], localBuilds, recoveries = {}, me = null, now = new Date() }) {
  const names = resolveLabelNames(config.labels);
  const entries = issues.map((i) => ({
    number: i.number, title: i.title, state: stateOf(i, names), assignee: i.assignees[0] ?? null, milestone: i.milestone ?? null,
    needsReviewer: i.labels.includes(names['needs-reviewer']),
    // An approval whose text changed after `ready` was applied is not an approval to build: the person approves it again.
    editedAfterReady: [i.body_edited_at, i.title_edited_at].some((at) => Boolean(at) && Boolean(i.ready_at) && Date.parse(at) > Date.parse(i.ready_at)),
    editUnread: unread.some((u) => u.what === 'edit' && u.issue === i.number),
    go: i.labels.includes(names.go),
    local: i.labels.includes(names.local),
    localBy: i.local_by ?? null,
    buildReport: i.build_report ?? null,
    updatedAt: i.updated_at ?? null,
    waitingForRunner: i.waiting_for_runner === true,
    ...(externalBlocks[i.number] ? { blockedBy: externalBlocks[i.number] } : {}),
  })).filter((e) => e.state);

  const mine = me ? entries.filter((e) => e.assignee === me) : [];
  const nextCommand = { built: 'review', 'in-review': 'review', 'changes-requested': 'fix' };
  // A failed build continues as the recovery says (lib/recovery.mjs): its command, or its line when there is none to run. With no
  // recovery read, `go` with no flag, which chooses by itself.
  const commandOf = (state, number) => {
    if (state !== 'build-failed') return { command: `/relevo:${nextCommand[state]} ${number}` };
    const found = recoveries[number];
    if (!found?.line) return { command: `/relevo:go ${number}` };
    return found.command ? { command: found.command } : { command: null, line: found.line };
  };
  const onMe = [];
  const approvedStates = ['ready', 'queued', 'blocked'];
  const approveAgain = mine.filter((e) => approvedStates.includes(e.state) && e.editedAfterReady);
  ['built', 'in-review', 'build-failed', 'changes-requested'].forEach((state) => {
    mine.filter((e) => e.state === state).forEach((e) => onMe.push({ ...e, ...commandOf(state, e.number) }));
  });
  const toReview = me
    ? prs.filter((p) => p.reviewer === me && !p.approved).map((p) => ({ number: p.issue, pr: p.url, since: p.requested_at }))
    : [];
  const toShip = me
    ? prs.filter((p) => p.approved && (config.review.merger === 'author' ? p.author === me : p.reviewer === me))
      .map((p) => ({ number: p.issue, pr: p.url, command: `/relevo:ship ${p.issue}` }))
    : [];
  approveAgain.forEach((e) => onMe.push({ ...e, command: `/relevo:issue ${e.number}`, approveAgain: true }));
  const waitingOnOthers = mine.filter((e) => !['built', 'in-review', 'build-failed', 'changes-requested'].includes(e.state) && !e.editedAfterReady);

  const specWriter = config.team.spec_writer;
  const isSpecWriter = Boolean(me) && me === specWriter;
  const specWriterView = isSpecWriter
    ? {
        needsSpec: entries.filter((e) => e.state === 'needs-spec'),
        blocked: entries.filter((e) => e.state === 'blocked'),
        needsReviewer: entries.filter((e) => e.needsReviewer),
      }
    : null;

  // Milestones: merged, in review, queued, and a capacity warning against the due date.
  const flight = new Set(['building', 'built', 'in-review', 'pr-open', 'changes-requested', 'build-failed']);
  const summaries = milestones.map((m) => {
    const inMs = entries.filter((e) => e.milestone === m.number);
    const queued = inMs.filter((e) => ['ready', 'queued', 'blocked', 'needs-spec'].includes(e.state)).length;
    const inFlight = inMs.filter((e) => flight.has(e.state)).length;
    const out = { number: m.number, title: m.title, merged: m.closed_issues ?? 0, inReview: inMs.filter((e) => ['in-review', 'pr-open', 'changes-requested'].includes(e.state)).length, queued, inFlight, dueOn: m.due_on ?? null, capacity: null, warning: false };
    if (m.due_on) {
      const people = config.team.members.filter((x) => x !== specWriter).length;
      const days = workingDays(now, new Date(m.due_on));
      out.capacity = { people, workingDays: days, reviews: people * days * REVIEWS_PER_PERSON_PER_DAY };
      // A project with no reviewers (review.mode none, nobody listed) has no review capacity to run out of.
      const noReview = config.review?.mode === 'none' && config.team.members.length === 0;
      out.warning = !noReview && queued + inFlight > out.capacity.reviews;
    }
    return out;
  });

  // The approved issues assigned to the person that nobody asked to build yet: a decision waits for them. They are built with the command
  // on a machine, or with the `go` label where the cloud builds.
  const readyForMe = me
    ? mine.filter((e) => e.state === 'ready' && !e.go && !e.editedAfterReady && !e.editUnread).map((e) => ({ number: e.number, title: e.title, command: `/relevo:go ${e.number}`, ...(cloudBuilds ? { label: names.go } : {}) }))
    : [];
  // Where the cloud does not build, a `go` label is a request that nothing answers (or that waits for the cloud to resume).
  const unanswered = cloudBuilds ? [] : entries.filter((e) => e.state === 'ready' && e.go).map((e) => ({ number: e.number, title: e.title, command: `/relevo:go ${e.number}` }));

  const alerts = [];
  // A build that stopped reporting: nothing happened on the issue for longer than limits.building_alert_hours.
  entries.filter((e) => e.state === 'building' && e.updatedAt).forEach((e) => {
    const hours = Math.floor((new Date(now).getTime() - Date.parse(e.updatedAt)) / HOUR);
    if (hours < config.limits.building_alert_hours) return;
    // A claimed build whose job has not started waits for a runner: there is nothing to restart, only a runner to look at.
    // A local build never waits for a runner; the alert says it is local and who started it.
    alerts.push({ type: e.waitingForRunner && !e.local ? 'waiting-runner' : 'stuck-build', issue: e.number, hours, command: `/relevo:go ${e.number}`, ...(e.local ? { local: true, by: e.localBy } : {}) });
  });
  prs.forEach((p) => {
    if (!p.approved && p.reviewer && p.requested_at) {
      const hours = Math.floor((new Date(now).getTime() - Date.parse(p.requested_at)) / HOUR);
      if (hours >= config.limits.review_sla_hours) alerts.push({ type: 'stale-review', issue: p.issue, pr: p.url, reviewer: p.reviewer, hours });
    }
    if ((p.behind_by ?? 0) >= BEHIND_ALERT) alerts.push({ type: 'stale-branch', issue: p.issue, pr: p.url, behind: p.behind_by, merge: p.merge?.result ?? 'unknown', conflicts: p.merge?.files ?? [] });
  });

  // Who is waiting on what, for the whole team (used by the digest).
  const waiting = {};
  const add = (login, line) => {
    if (!login) return;
    (waiting[login] ??= []).push(line);
  };
  entries.forEach((e) => {
    if (['built', 'in-review', 'build-failed', 'changes-requested'].includes(e.state)) add(e.assignee, { number: e.number, state: e.state, ...commandOf(e.state, e.number) });
    if (e.state === 'needs-spec') add(specWriter, { number: e.number, state: e.state });
    if (e.needsReviewer) add(specWriter, { number: e.number, state: 'needs-reviewer' });
  });
  prs.forEach((p) => {
    if (!p.approved && p.reviewer) add(p.reviewer, { number: p.issue, state: 'review-requested', pr: p.url });
    if (p.approved) add(config.review.merger === 'author' ? p.author : p.reviewer, { number: p.issue, state: 'approved', command: `/relevo:ship ${p.issue}` });
  });

  return {
    me, view: isSpecWriter ? 'spec-writer' : 'person',
    onMe, toReview, toShip, readyForMe, unanswered, waitingOnOthers, specWriter: specWriterView,
    cloud: { builds: cloudBuilds, reason: cloudBuilds ? null : cloudReason },
    milestones: summaries, alerts, waiting, unread,
    // The builds running on this machine, and the local builds (`building` with `local`) that have no state here: another machine's, listed without progress.
    // A cloud build has no state on any machine and is not listed.
    ...(Array.isArray(localBuilds) ? { localBuilds, buildingElsewhere: entries.filter((e) => e.state === 'building' && e.local && !localBuilds.some((b) => b.issue === e.number)).map((e) => ({ number: e.number, title: e.title, report: elsewhereReport(e.buildReport, now) })) } : {}),
    // The runs of the last seven days added up, or null when none left a usage marker. Only the digest shows it.
    usage: usage.length ? sumUsage(usage) : null,
    // The same for the local builds (their Build report), apart from the cloud runs: never added to them.
    localUsage: localUsage.length ? sumUsage(localUsage) : null,
    // The share of the cost and of the turns that the main agent used, over the runs of those that have the detail of their agents.
    mainAgent: usage.length ? mainAgentShare(usage) : null,
    // How those runs ended and where their time went; nothing is stored, it is read from the markers each time.
    outcomes: usage.length ? summarizeOutcomes(usage) : null,
    // What QA stopped in the runs of the last seven days, or null when none left a record. Only the digest shows it.
    qa: qaRecords.length ? summarizeRecords(qaRecords) : null,
    // The median time of each stage that finished in the last seven days, or null when none did. Only the digest shows it.
    stages: stages.length ? summarizeStages(stages) : null,
    readOnly: true,
  };
}

const T = {
  en: {
    nothing: 'Nothing is waiting on you.', fromRead: '(from what could be read)', unreadTitle: 'Could not read, so this report may be incomplete',
    unread: {
      variable: (u) => `the variable RELEVO_CLOUD_GO (${u.reason}): the issues you could build by hand may be missing`,
      workflow: (u) => `the workflow relevo-go.yml (${u.reason}): the cloud is assumed to build, so the issues you could build by hand may be missing`,
      progress: (u) => `the progress comment of #${u.issue} (${u.reason}): a build that waits for a runner may be reported as one that stopped reporting`,
      compare: (u) => `the comparison of the branch of pull request #${u.pr} with the base (${u.reason}): a branch that is behind may not be reported`,
      edit: (u) => `the last edit of #${u.issue} (${u.reason}): it is not listed as approved, because its text may have changed after it was approved`,
    }, onMe: 'Waiting on you', review: 'Pull requests to review', ship: 'Approved, ready to ship',
    others: 'Waiting on others', spec: 'Back with the spec writer', blocked: 'Blocked', needsReviewer: 'Need a reviewer', milestone: 'Milestone',
    noDue: 'has no due date, so no capacity warning is computed', merged: 'merged', inReview: 'in review', queued: 'queued', warn: 'capacity warning: more work than the team can review before the due date',
    alerts: 'Alerts', staleReview: 'review waiting', staleBranch: 'branch behind the base by',
    waitingFor: 'waiting for', open: 'open', closed: 'closed, not completed', unreadable: 'could not be read',
    localBuilds: 'Building on this machine', lastChange: (n) => `last change ${n} min ago`, lastEdit: (n) => `last edit ${n} min ago`, noNews: (n) => `no news for ${n} min, may have stopped`, elsewhere: 'Building on another machine, no progress here', elsewhereReported: 'Building on another machine',
    readyForMe: 'Approved, waiting for you to build them', orLabel: (l) => `, or apply ${l}`, approveAgain: 'approve it again with ready (its text changed after it was approved)',
    stuck: 'build with no activity for', localStuck: (by) => `local build started by ${by ? `@${by}` : 'someone'} with no activity for`,
    restart: 'remove relevo:building and apply relevo:ready again (it starts nothing), then apply relevo:go or run',
    restartLocal: 'remove relevo:building and relevo:local and apply relevo:ready again (it starts nothing), then apply relevo:go or run',
    cloud: {
      no_workflow: 'The go label has no effect in this repository: the go workflow is not installed. Approved issues are built with /relevo:go <n>.',
      no_credential: 'The cloud has no model credential: a go label only gets the comment of a local run. Approved issues are built with /relevo:go <n>.',
      paused: 'The cloud is paused (RELEVO_CLOUD_GO is off): a go label waits on the issue and is served when the cloud resumes.',
      other: 'The cloud is not building: approved issues are built with /relevo:go <n>.',
    },
    unanswered: 'Build requests that nothing answers', waitingResume: 'Build requests waiting for the cloud', served: 'served when the cloud resumes',
    waitingRunner: ['has waited', 'for a runner: look at the runners that take the build job (runner.build_labels), or build it on a machine with'],
  },
  es: {
    nothing: 'Nada espera por ti.', fromRead: '(con lo que se pudo leer)', unreadTitle: 'No se pudo leer, así que este informe puede estar incompleto',
    unread: {
      variable: (u) => `la variable RELEVO_CLOUD_GO (${u.reason}): pueden faltar los issues que podrías construir a mano`,
      workflow: (u) => `el workflow relevo-go.yml (${u.reason}): se supone que la nube construye, así que pueden faltar los issues que podrías construir a mano`,
      progress: (u) => `el comentario de progreso de #${u.issue} (${u.reason}): puede que una construcción que espera un runner se avise como una que dejó de informar`,
      compare: (u) => `la comparación de la rama del pull request #${u.pr} con la base (${u.reason}): puede que no se avise de una rama atrasada`,
      edit: (u) => `la última edición de #${u.issue} (${u.reason}): no se lista como aprobado, porque su texto pudo cambiar después de aprobarse`,
    }, onMe: 'Esperando por ti', review: 'Pull requests por revisar', ship: 'Aprobadas, listas para entregar',
    others: 'Esperando a otros', spec: 'De vuelta con quien escribe las specs', blocked: 'Bloqueadas', needsReviewer: 'Sin revisor', milestone: 'Milestone',
    noDue: 'no tiene fecha límite, así que no se calcula la advertencia de capacidad', merged: 'fusionadas', inReview: 'en revisión', queued: 'en cola', warn: 'advertencia de capacidad: hay más trabajo del que el equipo puede revisar antes de la fecha límite',
    alerts: 'Alertas', staleReview: 'revisión esperando', staleBranch: 'rama atrasada respecto a la base por',
    waitingFor: 'esperando', open: 'abierto', closed: 'cerrado, sin completar', unreadable: 'no se pudo leer',
    localBuilds: 'En construcción en esta máquina', lastChange: (n) => `último cambio hace ${n} min`, lastEdit: (n) => `última edición hace ${n} min`, noNews: (n) => `sin noticias hace ${n} min, puede haberse detenido`, elsewhere: 'En construcción en otra máquina, sin progreso aquí', elsewhereReported: 'En construcción en otra máquina',
    readyForMe: 'Aprobadas, esperando a que las construyas', orLabel: (l) => `, o pon ${l}`, approveAgain: 'apruébalo de nuevo con ready (su texto cambió después de aprobarse)',
    stuck: 'construcción sin actividad desde hace', localStuck: (by) => `build local iniciado por ${by ? `@${by}` : 'alguien'} sin actividad desde hace`,
    restart: 'quita relevo:building y vuelve a poner relevo:ready (no inicia nada), luego pon relevo:go o ejecuta',
    restartLocal: 'quita relevo:building y relevo:local y vuelve a poner relevo:ready (no inicia nada), luego pon relevo:go o ejecuta',
    cloud: {
      no_workflow: 'La etiqueta go no tiene efecto en este repositorio: el workflow de go no está instalado. Los issues aprobados se construyen con /relevo:go <n>.',
      no_credential: 'La nube no tiene credencial del modelo: una etiqueta go solo recibe el comentario de una ejecución local. Los issues aprobados se construyen con /relevo:go <n>.',
      paused: 'La nube está en pausa (RELEVO_CLOUD_GO está en off): una etiqueta go espera en el issue y se atiende cuando la nube se reanude.',
      other: 'La nube no está construyendo: los issues aprobados se construyen con /relevo:go <n>.',
    },
    unanswered: 'Peticiones de build que nada atiende', waitingResume: 'Peticiones de build esperando a la nube', served: 'se atiende cuando la nube se reanude',
    waitingRunner: ['espera un runner desde hace', ': mira los runners que toman el job de build (runner.build_labels), o constrúyelo en una máquina con'],
  },
};

/** The report as text, in the language of relevo.yml. */
export function renderStatus(report, language = 'en') {
  const t = T[String(language).startsWith('es') ? 'es' : 'en'];
  const out = [];
  const section = (title, lines) => {
    if (lines.length) out.push(`${title}:`, ...lines.map((l) => `  ${l}`), '');
  };
  const waits = (e) => (e.blockedBy ?? []).map((b) => `${t.waitingFor} ${b.ref} (${b.state === 'unreadable' ? t.unreadable : b.lifecycle ?? t[b.state]})`).join(', ');
  const withWaits = (e, base) => (e.blockedBy ? `${base} — ${waits(e)}` : base);
  const sw = report.specWriter;
  if (sw) {
    section(t.spec, sw.needsSpec.map((e) => `#${e.number} ${e.title}`));
    section(t.blocked, sw.blocked.map((e) => withWaits(e, `#${e.number} ${e.title}`)));
    section(t.needsReviewer, sw.needsReviewer.map((e) => `#${e.number} ${e.title}`));
  }
  section(t.onMe, report.onMe.map((e) => `#${e.number} ${e.title} → ${e.approveAgain ? t.approveAgain : e.command ?? e.line}`));
  section(t.localBuilds, (report.localBuilds ?? []).map((b) => {
    const line = renderMessage('local_progress', {
      phase: b.phase.phase, attempt: b.phase.attempt, of: b.phase.of, minutes: b.minutes,
      group: b.group?.group, groups: b.group?.of, tasks_done: b.tasks?.done, tasks_total: b.tasks?.total,
    }, language);
    return `#${b.issue} ${line}${b.lastChangeMinutes === null || b.lastChangeMinutes === undefined ? '' : ` (${t.lastChange(b.lastChangeMinutes)})`}`;
  }));
  const elsewhere = report.buildingElsewhere ?? [];
  const reported = (e) => e.report && (e.report.progress || e.report.minutesAgo !== null);
  section(t.elsewhereReported, elsewhere.filter(reported).map((e) => {
    const r = e.report;
    const p = r.progress;
    const line = p ? renderMessage('local_progress', {
      phase: p.phase.phase, attempt: p.phase.attempt, of: p.phase.of, minutes: p.minutes,
      group: p.group?.group, groups: p.group?.of, tasks_done: p.tasks?.done, tasks_total: p.tasks?.total,
    }, language) : e.title;
    const notes = [r.by ? `@${r.by}` : null, r.quiet ? t.noNews(r.minutesAgo) : r.minutesAgo === null ? null : t.lastEdit(r.minutesAgo)].filter(Boolean);
    return `#${e.number} ${line} (${notes.join(', ')})`;
  }));
  section(t.elsewhere, elsewhere.filter((e) => !reported(e)).map((e) => `#${e.number} ${e.title}`));
  section(t.readyForMe, report.readyForMe.map((e) => `#${e.number} ${e.title} → ${e.command}${e.label ? t.orLabel(e.label) : ''}`));
  const cloud = report.cloud ?? { builds: true, reason: null };
  if (!cloud.builds) {
    out.push(t.cloud[cloud.reason] ?? t.cloud.other, '');
    const paused = cloud.reason === 'paused';
    section(paused ? t.waitingResume : t.unanswered, (report.unanswered ?? []).map((e) => (paused ? `#${e.number} ${e.title}: ${t.served}` : `#${e.number} ${e.title} → ${e.command}`)));
  }
  section(t.review, report.toReview.map((r) => `#${r.number} ${r.pr}`));
  section(t.ship, report.toShip.map((r) => `#${r.number} → ${r.command}`));
  section(t.others, report.waitingOnOthers.map((e) => withWaits(e, `#${e.number} ${e.title} (${e.state})`)));
  const unread = report.unread ?? [];
  if (!sw && !report.onMe.length && !report.toReview.length && !report.toShip.length) out.unshift(unread.length ? `${t.nothing} ${t.fromRead}` : t.nothing, '');
  report.milestones.forEach((m) => {
    out.push(`${t.milestone} "${m.title}": ${m.merged} ${t.merged}, ${m.inReview} ${t.inReview}, ${m.queued} ${t.queued}`);
    if (!m.dueOn) out.push(`  ${t.milestone} ${t.noDue}`);
    else if (m.warning) out.push(`  ⚠ ${t.warn} (${m.queued + m.inFlight} > ${m.capacity.reviews})`);
  });
  if (report.milestones.length) out.push('');
  section(t.alerts, report.alerts.map((a) => {
    if (a.type === 'waiting-runner') return language === 'es' ? `#${a.issue} ${t.waitingRunner[0]} ${a.hours}h${t.waitingRunner[1]} ${a.command}` : `#${a.issue} ${t.waitingRunner[0]} ${a.hours}h ${t.waitingRunner[1]} ${a.command}`;
    if (a.type === 'stuck-build') return `#${a.issue} ${a.local ? t.localStuck(a.by) : t.stuck} ${a.hours}h: ${a.local ? t.restartLocal : t.restart} ${a.command}`;
    return a.type === 'stale-review'
      ? `#${a.issue} ${t.staleReview} ${a.hours}h (@${a.reviewer}) ${a.pr}`
      : `#${a.issue} ${t.staleBranch} ${a.behind} ${a.pr} (${mergeText(a, language)})`;
  }));
  if (unread.length) {
    if (out.length && out[out.length - 1] !== '') out.push('');
    section(t.unreadTitle, unread.map((u) => t.unread[u.what](u)));
  }
  const outcomes = outcomesLine(report.outcomes, language);
  if (outcomes) out.push('', outcomes);
  while (out.length && out[out.length - 1] === '') out.pop();
  return out.join('\n');
}

/** The daily digest: only who is waiting on what, and the alerts. Null when there is nothing to say. */
// One line for the digest: the runs of the last seven days and what they used. A notional cost (a subscription is not
// billed per run) is said to be notional, for all the runs that report a cost or for some of them.
function digestUsageLine(usage, es, local = false) {
  const n = (v) => v.toLocaleString(es ? 'es' : 'en-US');
  const parts = [`${usage.runs} ${es ? (usage.runs === 1 ? 'ejecución' : 'ejecuciones') : (usage.runs === 1 ? 'run' : 'runs')}`];
  if (usage.turns !== null) parts.push(`${n(usage.turns)} ${es ? 'turnos' : 'turns'}`);
  if (usage.cost !== null) {
    const notional = usage.notionalRuns === 0 ? ''
      : usage.notionalRuns === usage.costRuns ? (es ? ' (nocional)' : ' (notional)')
        : (es ? ` (nocional en ${usage.notionalRuns} de ${usage.costRuns} ejecuciones)` : ` (notional for ${usage.notionalRuns} of ${usage.costRuns} runs)`);
    parts.push(`${es ? 'unos' : 'about'} $${usage.cost.toFixed(2)}${notional}`);
  }
  if (usage.tokens !== null) parts.push(`${n(usage.tokens)} tokens`);
  const head = local ? (es ? 'Builds locales' : 'Local builds') : (es ? 'Uso' : 'Usage');
  return `${head}, ${es ? `últimos ${USAGE_DAYS} días` : `last ${USAGE_DAYS} days`}: ${parts.join(', ')}.`;
}

// One line for the digest, after the usage: how much of the cost and of the turns the main agent (the orchestrator of `go`)
// used, over the runs whose marker has the detail of their agents. It says when the share is above half and decides nothing.
function digestMainAgentLine(share, es) {
  const n = (v) => v.toLocaleString(es ? 'es' : 'en-US');
  const percent = Math.round((share.cost / share.total) * 100);
  const turns = share.allTurns > 0 ? (es ? ` y ${n(share.turns)} de ${n(share.allTurns)} turnos` : ` and ${n(share.turns)} of ${n(share.allTurns)} turns`) : '';
  const covers = es ? `${share.runs} de ${share.of} ejecuciones` : `${share.runs} of ${share.of} runs`;
  const head = es ? `Agente principal: unos ${percent} % del costo${turns} (${covers}).` : `Main agent: about ${percent} % of the cost${turns} (${covers}).`;
  if (share.cost * 2 <= share.total) return head;
  return `${head} ${es ? 'Es más de la mitad del costo: ver "Qué reporta una ejecución en la nube" en docs/execution.es.md.' : 'That is more than half of the cost: see "What a cloud run reports" in docs/execution.md.'}`;
}

const CLASS_NAMES = {
  en: { built: 'built', inputs: 'stopped for missing inputs', policy: 'stopped by policy', 'qa-non-fixable': 'rejected by QA, nothing to fix', 'qa-fixable-after-retries': 'rejected by QA after the retries', conflict: 'conflict', limit: 'stopped at a limit', other: 'other' },
  es: { built: 'construidas', inputs: 'detenidas por entradas faltantes', policy: 'detenidas por política', 'qa-non-fixable': 'rechazadas por QA, nada que corregir', 'qa-fixable-after-retries': 'rechazadas por QA tras los reintentos', conflict: 'conflicto', limit: 'detenidas en un límite', other: 'otras' },
};
const PHASE_NAMES = {
  en: { planning: 'planning', specification: 'specification', development: 'development', qa: 'QA', delivery: 'delivery' },
  es: { planning: 'planificación', specification: 'especificación', development: 'desarrollo', qa: 'QA', delivery: 'entrega' },
};

/** One line: the runs of the window per outcome class, the seconds of each phase, and how many runs have no record. */
export function outcomesLine(outcomes, language) {
  if (!outcomes || outcomes.withRecord === 0) return '';
  const es = String(language).startsWith('es');
  const names = CLASS_NAMES[es ? 'es' : 'en'];
  const phases = PHASE_NAMES[es ? 'es' : 'en'];
  const classes = Object.keys(names).filter((c) => outcomes.byClass[c]).map((c) => `${outcomes.byClass[c]} ${names[c]}`);
  const seconds = Object.keys(phases).filter((p) => outcomes.phaseSeconds[p] !== undefined).map((p) => `${phases[p]} ${outcomes.phaseSeconds[p]}s`);
  const parts = [];
  if (classes.length) parts.push(classes.join(', '));
  if (seconds.length) parts.push(`${es ? 'segundos por fase' : 'seconds per phase'}: ${seconds.join(', ')}`);
  if (outcomes.withoutRecord) parts.push(es ? `${outcomes.withoutRecord} sin registro de fases` : `${outcomes.withoutRecord} without a phase record`);
  return parts.length ? `${es ? `Resultados, últimos ${USAGE_DAYS} días` : `Outcomes, last ${USAGE_DAYS} days`}: ${parts.join('; ')}.` : '';
}

const STAGE_NAMES = {
  en: { gate: 'gate', build: 'build', wait: 'waiting for you', device: 'device review', peer: 'peer review' },
  es: { gate: 'puerta', build: 'construcción', wait: 'esperando por ti', device: 'revisión en dispositivo', peer: 'revisión del compañero' },
};

// One line for the digest: the median of each stage that finished in the last seven days and how many were, in the order of
// the lifecycle. A stage without a sample is not in it.
function digestStagesLine(stages, es) {
  const names = STAGE_NAMES[es ? 'es' : 'en'];
  const parts = stages.map((s) => `${names[s.stage]} ${formatDuration(s.median)} (${s.count})`);
  return `${es ? `Etapas, últimos ${STAGE_DAYS} días (mediana)` : `Stages, last ${STAGE_DAYS} days (median)`}: ${parts.join(', ')}.`;
}

// One line for the digest: what QA stopped before a person saw it, and the defects a person then had corrected.
function digestQaLine({ runs, stopped, defects }, es) {
  if (es) return `QA, últimos ${USAGE_DAYS} días: ${runs} ${runs === 1 ? 'ejecución' : 'ejecuciones'} con registro, ${stopped} ${stopped === 1 ? 'detenida' : 'detenidas'} por QA, ${defects} ${defects === 1 ? 'defecto corregido' : 'defectos corregidos'} por una persona.`;
  return `QA, last ${USAGE_DAYS} days: ${runs} ${runs === 1 ? 'run' : 'runs'} recorded, ${stopped} stopped by QA, ${defects} ${defects === 1 ? 'defect' : 'defects'} corrected by a person.`;
}

export function renderDigest(report, language = 'en') {
  const es = String(language).startsWith('es');
  const people = Object.keys(report.waiting).sort();
  if (!people.length && !report.alerts.length) return null;
  const lines = [es ? 'Resumen diario de Relevo' : 'Relevo daily digest', ''];
  people.forEach((login) => {
    lines.push(`@${login}: ${report.waiting[login].map((w) => `#${w.number} (${w.state})`).join(', ')}`);
  });
  if (report.alerts.length) {
    lines.push('', `${es ? 'Alertas' : 'Alerts'}:`);
    report.alerts.forEach((a) => {
      if (a.type === 'waiting-runner') lines.push(`- #${a.issue} ${es ? 'esperando un runner desde hace' : 'waiting for a runner for'} ${a.hours}h`);
      else if (a.type === 'stuck-build') {
        const local = a.local ? (es ? ` (build local${a.by ? `, @${a.by}` : ''})` : '') : '';
        const localEn = a.local ? `local build${a.by ? ` (@${a.by})` : ''} ` : '';
        lines.push(es ? `- #${a.issue} construcción sin actividad desde hace ${a.hours}h${local}` : `- #${a.issue} ${localEn}${a.local ? 'with no activity for' : 'build with no activity for'} ${a.hours}h`);
      }
      else lines.push(a.type === 'stale-review'
        ? `- #${a.issue} ${es ? 'revisión esperando' : 'review waiting'} ${a.hours}h (@${a.reviewer})`
        : `- #${a.issue} ${es ? 'rama atrasada por' : 'branch behind the base by'} ${a.behind} (${mergeText(a, es ? 'es' : 'en')})`);
    });
  }
  if (report.usage) lines.push('', digestUsageLine(report.usage, es));
  if (report.usage && report.mainAgent) lines.push(digestMainAgentLine(report.mainAgent, es));
  if (report.localUsage) lines.push(...(report.usage ? [] : ['']), digestUsageLine(report.localUsage, es, true));
  const hasUsage = report.usage || report.localUsage;
  if (report.outcomes && outcomesLine(report.outcomes, es ? 'es' : 'en')) lines.push(...(hasUsage ? [] : ['']), outcomesLine(report.outcomes, es ? 'es' : 'en'));
  // After the usage when there is one, so that the two lines read as one block.
  if (report.stages?.length) lines.push(...(hasUsage ? [] : ['']), digestStagesLine(report.stages, es));
  if (report.qa) lines.push(...(hasUsage || report.stages?.length ? [] : ['']), digestQaLine(report.qa, es));
  return lines.join('\n');
}
