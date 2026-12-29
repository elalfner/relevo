// The time a run works, apart from the hand-off time: from a hand-off to the action of the person it names. Implements
// "Hand-off time is recorded apart from work time" of the go specification.
//
// Both are read from the dates of the state labels of the issue. A run of work goes from `building` to the next `built`,
// `build-failed` or `needs-spec`. A fix applies no `building`: the comment that ends it carries
// `<!-- relevo:fix-run {"started_at":<epoch ms>} -->`, and its end is the date of that comment. A time that cannot be
// read is null, never zero.
//
// A build nobody saw end (a machine that died) is moved to `build-failed` only by the next command, so that date is not
// its end: the comment that command posts carries `<!-- relevo:run-abandoned -->`, and neither the run nor the hand-off
// after it is recorded.

import { apiJson } from './github.mjs';
import { LABELS, resolveLabelNames } from './labels.mjs';
import { pickLanguage } from './language.mjs';
import { formatDuration } from './stages.mjs';

const STATE_KEYS = LABELS.filter((l) => l.kind !== 'overlay').map((l) => l.key);
const HANDED_OFF = ['built', 'build-failed', 'needs-spec', 'changes-requested'];
const RUN_ENDS = ['built', 'build-failed', 'needs-spec'];
// Only on a line of its own, as Relevo writes it.
const MARKER_RE = /^<!-- relevo:fix-run (\{[^\n]*?\}) -->[ \t\r]*$/gm;

const ABANDONED_RE = /^<!-- relevo:run-abandoned -->[ \t\r]*$/m;

// Only a comment of a bot or of the login `gh` posts as is read: a stranger cannot write figures.
const trusted = (comment, viewer) => comment?.user?.type === 'Bot' || Boolean(viewer && comment?.user?.login === viewer);

// The fix a comment ends, or null.
function fixRunOf(comment, viewer) {
  if (!trusted(comment, viewer)) return null;
  const found = [...String(comment.body ?? '').matchAll(MARKER_RE)];
  if (found.length !== 1) return null;
  let start;
  try {
    start = JSON.parse(found[0][1])?.started_at;
  } catch {
    return null;
  }
  const end = Date.parse(comment.created_at ?? '');
  return Number.isInteger(start) && start > 0 && start < end ? { start, end } : null;
}

// Labels and the two ends of each fix, in time order. At one same moment a label falls inside the fix.
function moments(events, comments, labels, viewer) {
  const keyByName = new Map(Object.entries(resolveLabelNames(labels)).map(([key, name]) => [name, key]));
  const list = events
    .filter((e) => e?.event === 'labeled' && STATE_KEYS.includes(keyByName.get(e.label?.name)))
    .map((e) => ({ at: Date.parse(e.created_at ?? ''), rank: 1, key: keyByName.get(e.label.name) }))
    .filter((e) => Number.isFinite(e.at));
  // A fix that stopped and then went on posts two comments with one start: it is one run, ended by the last of them.
  const ends = new Map();
  comments.map((c) => fixRunOf(c, viewer)).filter(Boolean).forEach(({ start, end }) => ends.set(start, Math.max(end, ends.get(start) ?? 0)));
  let until = 0;
  [...ends].sort((a, b) => a[0] - b[0]).forEach(([start, end]) => {
    if (start < until) return;
    until = end;
    list.push({ at: start, rank: 0 }, { at: end, rank: 2 });
  });
  // After a label of the same second: the comment follows the label it corrects.
  comments.filter((c) => trusted(c, viewer) && ABANDONED_RE.test(String(c.body ?? ''))).forEach((c) => {
    const at = Date.parse(c.created_at ?? '');
    if (Number.isFinite(at)) list.push({ at, rank: 1.5 });
  });
  return list.sort((a, b) => a.at - b.at || a.rank - b.rank);
}

/**
 * The runs of work of an issue and the hand-offs between them, in order. Pure.
 *   events    the timeline of the issue (REST)
 *   comments  its comments (REST)
 *   labels    the `labels` overrides of relevo.yml
 *   viewer    the login `gh` posts as, or null
 * Returns a list of
 *   { type: 'run', kind: 'build'|'fix', start, end, ms, outcome?, open? }
 *   { type: 'wait', from: <state key>, to: 'build'|'review'|'fix'|null, at, ms }
 * Times are epoch ms; one that is not recorded is null. A hand-off nobody has acted on yet is not listed.
 */
export function handOffTimes({ events = [], comments = [], labels = {}, viewer = null }) {
  const entries = [];
  let run = null;
  let wait = null;
  let fix = null;
  let state = null;
  const dropRun = (open = false) => {
    if (run === null) return;
    entries.push({ type: 'run', kind: 'build', start: run, end: null, ms: null, ...(open ? { open } : {}) });
    run = null;
  };
  const closeWait = (to, at) => {
    if (!wait) return;
    entries.push({ type: 'wait', from: wait.from, to, at: wait.at, ms: at === null || wait.unknown ? null : Math.max(0, at - wait.at) });
    wait = null;
  };
  const openWait = (from, at) => {
    if (!wait && HANDED_OFF.includes(from)) wait = { from, at };
  };

  // The last build that ended in `build-failed` was abandoned: its end and the hand-off that follows are unknown.
  const abandon = () => {
    const i = entries.findLastIndex((e) => e.type === 'run' && e.outcome === 'build-failed');
    if (i === -1) return;
    entries[i].ms = null;
    const next = entries.slice(i + 1).find((e) => e.type === 'wait');
    if (next) next.ms = null;
    else if (wait) wait.unknown = true;
  };

  moments(events, comments, labels, viewer).forEach(({ at, rank, key }) => {
    if (rank === 1.5) {
      abandon();
    } else if (rank === 0) {
      dropRun();
      closeWait('fix', at);
      fix = at;
    } else if (rank === 2) {
      entries.push({ type: 'run', kind: 'fix', start: fix, end: at, ms: at - fix });
      fix = null;
      openWait(state, at);
    } else {
      state = key;
      // A label a fix applies is part of that fix.
      if (fix !== null) return;
      if (key === 'building') {
        dropRun();
        closeWait('build', at);
        run = at;
      } else if (run !== null && RUN_ENDS.includes(key)) {
        entries.push({ type: 'run', kind: 'build', start: run, end: at, ms: at - run, outcome: key });
        run = null;
        openWait(key, at);
      } else if (key === 'in-review') {
        closeWait('review', at);
      } else if (wait && (key === 'pr-open' || (key === 'built' && wait.from !== 'built'))) {
        // The hand-off ended and nothing says when. Only a fix takes it to `built`; an approval also gives `pr-open`.
        const fixed = key === 'built';
        closeWait(fixed ? 'fix' : null, null);
        if (fixed) entries.push({ type: 'run', kind: 'fix', start: null, end: at, ms: null });
        openWait(key, at);
      } else {
        openWait(key, at);
      }
    }
  });
  dropRun(true);
  return entries;
}

/**
 * The hand-off time before the build that is running or has just passed to `built` (the `built` comment is written after
 * the label), in ms. Null when there was none, when one of its waits is not recorded or when the last run is no such build.
 */
export function waitBeforeCurrentRun(data) {
  const entries = handOffTimes(data);
  const last = entries.findLastIndex((e) => e.type === 'run');
  const run = entries[last];
  if (run?.kind !== 'build' || !(run.open || run.outcome === 'built')) return null;
  const waits = entries.slice(0, last).filter((e) => e.type === 'wait');
  if (!waits.length || waits.some((w) => w.ms === null)) return null;
  return waits.reduce((total, w) => total + w.ms, 0);
}

/**
 * What `handOffTimes` reads of one issue through `gh(args) -> stdout`: { events, comments, viewer }. Throws when the
 * timeline or the comments cannot be read; a login that cannot be read leaves only the comments of bots trusted.
 */
export function readHandOffData({ gh, repo, issue }) {
  const events = apiJson(gh, `repos/${repo}/issues/${issue}/timeline?per_page=100`, { paginate: true });
  const comments = apiJson(gh, `repos/${repo}/issues/${issue}/comments?per_page=100`, { paginate: true });
  let viewer = null;
  try {
    viewer = String(gh(['api', 'user', '--jq', '.login'])).trim() || null;
  } catch {
    viewer = null;
  }
  return { events, comments, viewer };
}

const TEXTS = {
  en: {
    title: 'Issue #{issue}: work time and hand-off time',
    build: 'Work (build), from {at}: {time}',
    ended: ', ended in {state}',
    fix: 'Work (fix), from {at}: {time}',
    fix_no_start: 'Work (fix), ended {at}: {time}',
    wait: 'Hand-off time after {state}{until}: {time}',
    until: { build: ', until the next build', review: ', until the review', fix: ', until the fix' },
    unrecorded: 'not recorded',
    none: 'Issue #{issue} has no run of work yet.',
    unreadable: 'The times of issue #{issue} cannot be read.',
  },
  es: {
    title: 'Issue #{issue}: tiempo de trabajo y tiempo de relevo',
    build: 'Trabajo (build), desde {at}: {time}',
    ended: ', terminó en {state}',
    fix: 'Trabajo (fix), desde {at}: {time}',
    fix_no_start: 'Trabajo (fix), terminó {at}: {time}',
    wait: 'Tiempo de relevo tras {state}{until}: {time}',
    until: { build: ', hasta el siguiente build', review: ', hasta la revisión', fix: ', hasta el fix' },
    unrecorded: 'no registrado',
    none: 'El issue #{issue} todavía no tiene ningún trabajo.',
    unreadable: 'No se pueden leer los tiempos del issue #{issue}.',
  },
};

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]);
const utc = (ms) => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

/** The report of the entries of `handOffTimes` in the configured language; `entries` null says it cannot be read. */
export function formatHandOff(entries, { issue, language, labels = {} }) {
  const text = TEXTS[pickLanguage(language)];
  if (entries === null) return fill(text.unreadable, { issue });
  if (!entries.length) return fill(text.none, { issue });
  const names = resolveLabelNames(labels);
  const lines = entries.map((e) => {
    const time = e.ms === null ? text.unrecorded : formatDuration(e.ms);
    if (e.type === 'wait') return fill(text.wait, { state: names[e.from], until: text.until[e.to] ?? '', time });
    if (e.start === null) return fill(text.fix_no_start, { at: utc(e.end), time });
    return `${fill(text[e.kind], { at: utc(e.start), time })}${e.outcome ? fill(text.ended, { state: names[e.outcome] }) : ''}`;
  });
  return [fill(text.title, { issue }), ...lines].join('\n');
}
