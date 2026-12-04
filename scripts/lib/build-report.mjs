// The Build report: the one comment on the issue that says how a local build is going and, when it ends, what it consumed.
// Implements "A local build publishes a Build report on the issue", "The Build report ends holding the consumption of the run",
// "Resume and retry reuse the Build report" and "A failure to publish never stops the build" of the execution-modes specification.
//
// The tracker, the clock and the printing are injected, so the logic is tested without `gh` or a network:
//   tracker.commentCreate(issue, body) -> { id, url }     tracker.commentEdit(issue, id, body)     tracker.commentsList(issue)

import { formatUtc, usagePhrase } from './messages.mjs';
import { usageLine, usageMarker } from './run-usage.mjs';

/** At least this long between two edits while the build runs; the closing edit never waits. */
export const EDIT_INTERVAL_MS = 60 * 1000;
const MARKER_RE = /<!-- relevo:build-report (\{[^\n]*?\}) -->/;
const COMMENT_ID_RE = /#issuecomment-(\d+)/;

const finite = (n) => (typeof n === 'number' && Number.isFinite(n) ? n : null);
const total = (attempts, key) => {
  const have = attempts.map((a) => finite(a[key])).filter((v) => v !== null);
  return have.length ? have.reduce((sum, v) => sum + v, 0) : null;
};

// The progress a running build writes in the marker: { phase, group, tasks, minutes }, each part optional. Dropped when it is not well formed.
function readProgress(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const phase = p.phase && typeof p.phase === 'object' && typeof p.phase.phase === 'string' ? { phase: p.phase.phase, attempt: finite(p.phase.attempt), of: finite(p.phase.of) } : null;
  const pair = (v, a, b) => (v && finite(v[a]) !== null && finite(v[b]) !== null ? { [a]: v[a], [b]: v[b] } : null);
  const minutes = finite(p.minutes);
  if (!phase || minutes === null) return null;
  return { phase, group: pair(p.group, 'group', 'of'), tasks: pair(p.tasks, 'done', 'total'), minutes };
}

/** The attempts a Build report body carries in its hidden marker, or null when it carries none. Read as data: what is not well formed is dropped. */
export function parseReport(body) {
  const found = MARKER_RE.exec(String(body ?? ''));
  if (!found) return null;
  try {
    const data = JSON.parse(found[1]);
    if (!data || typeof data !== 'object' || !Array.isArray(data.attempts)) return null;
    const attempts = data.attempts
      .filter((a) => a && typeof a === 'object' && ['running', 'ok', 'failed', 'interrupted'].includes(a.result))
      .map((a) => ({ result: a.result, status: finite(a.status), turns: finite(a.turns), cost: finite(a.cost), tokens: finite(a.tokens) }));
    return { attempts, progress: readProgress(data.progress) };
  } catch {
    return null;
  }
}

/**
 * The text of the comment. `attempts` lists every attempt (the last one is this build); `line` is the progress line of the
 * build; `now` is the time of the edit; `final` is true for the closing edit, which holds `usage` (null when the runner
 * reported none). While the build runs `live` ({ turns, tokens }) shows what is known so far and never the cost.
 */
export function renderReport({ attempts, progress = null, line = '', login = null, language = 'en', now, final = false, usage = null, live = null }) {
  const t = (key, vars) => usagePhrase(language, key, vars);
  const lines = [`**${t('report_title')}**`];
  if (login) lines.push(t('run_by', { login: `@${login}` }));
  if (!final && line) lines.push(line);
  if (!final && live) {
    const parts = [];
    if (live.turns !== null && live.turns !== undefined) parts.push(usagePhrase(language, live.turns === 1 ? 'turn_one' : 'turn_many', { n: live.turns }));
    if (live.tokens !== null && live.tokens !== undefined) parts.push(usagePhrase(language, 'tokens', { n: live.tokens.toLocaleString(language === 'es' ? 'es-ES' : 'en-US') }));
    if (parts.length) lines.push(t('report_so_far', { parts: parts.join(', ') }));
  }
  if (attempts.length > 1) {
    const result = (a) => (a.result === 'failed' ? t('report_result_failed', { status: a.status ?? '?' }) : t(`report_result_${a.result}`));
    lines.push(t('report_attempts', { list: attempts.map((a, i) => t('report_attempt_item', { n: i + 1, result: result(a) })).join('; ') }));
  }
  let marker = '';
  if (final) {
    // The totals of every attempt; the breakdown and the quota are those of the run that just ended.
    const sum = { turns: total(attempts, 'turns'), cost: total(attempts, 'cost'), tokens: total(attempts, 'tokens') };
    const whole = usage ? { ...usage, ...sum } : null;
    const sentence = whole ? usageLine(whole, { language }) : '';
    if (sentence) {
      lines.push(attempts.length > 1 ? `${t('report_all_attempts', { n: attempts.length })} ${sentence}` : sentence);
      marker = usageMarker(whole, { local: { by: login } });
    } else {
      lines.push(t('report_usage_unknown'));
    }
    lines.push(login ? t('report_local_note', { login: `@${login}` }) : t('report_local_note_anonymous'));
  }
  lines.push(t('report_edited', { at: formatUtc(now) }));
  const hidden = `<!-- relevo:build-report ${JSON.stringify(!final && progress ? { attempts, progress } : { attempts })} -->`;
  return [lines.join('\n\n'), marker, hidden].filter(Boolean).join('\n');
}

/** The Build report that an earlier attempt of this issue left, written by `login`: { id, attempts } or null. The newest wins. */
export function findReport(comments, login) {
  const mine = (comments ?? []).filter((c) => {
    if (!parseReport(c?.body)) return false;
    const author = c?.author?.login ?? c?.user?.login ?? null;
    return !login || !author || author === login;
  });
  for (let i = mine.length - 1; i >= 0; i -= 1) {
    const id = COMMENT_ID_RE.exec(String(mine[i].url ?? mine[i].html_url ?? ''))?.[1] ?? null;
    if (id) return { id, attempts: parseReport(mine[i].body).attempts };
  }
  return null;
}

/**
 * The reporter of one local build. `publish` is called on every tick of the progress and edits at most once every
 * EDIT_INTERVAL_MS; `close` edits at once. Nothing here throws: the first failure is said once through `say`, and the next
 * call tries again. `resumed` (a `--resume` or `--retry`) looks for the Build report of the earlier attempts and continues it.
 */
export function createReporter({ tracker, issue, login = null, language = 'en', now = Date.now, say = () => {}, resumed = false, intervalMs = EDIT_INTERVAL_MS }) {
  let id = null;
  let attempts = [];
  let lastKey = null;
  let lastEditAt = null;
  let started = false;
  let failed = false;

  const fail = (error) => {
    if (failed) return;
    failed = true;
    const why = String(error?.stderr ?? error?.message ?? 'unknown').trim().split('\n')[0].slice(0, 200);
    try { say(usagePhrase(language, 'report_off', { why })); } catch { /* printing never stops the build */ }
  };

  // The first call: continue the report of the earlier attempts, whose last attempt did not record its end, and add this one.
  const begin = () => {
    if (started) return;
    started = true;
    if (resumed) {
      try {
        const earlier = findReport(tracker.commentsList(issue), login);
        if (earlier) {
          id = earlier.id;
          attempts = earlier.attempts.map((a) => (a.result === 'running' ? { ...a, result: 'interrupted' } : a));
        }
      } catch (error) {
        fail(error);
      }
    }
    attempts.push({ result: 'running' });
  };

  const write = (body) => {
    if (id !== null) {
      try {
        tracker.commentEdit(issue, id, body);
        return true;
      } catch (error) {
        // A comment that was deleted is made again; any other refusal waits for the next change.
        if (!/\b404\b|not found/i.test(String(error?.stderr ?? error?.message ?? ''))) throw error;
        id = null;
      }
    }
    id = String(tracker.commentCreate(issue, body).id);
    return true;
  };

  const attempt = (patch) => {
    attempts = attempts.map((a, i) => (i === attempts.length - 1 ? { ...a, ...patch } : a));
  };

  return {
    /** `key` tells whether something changed, `line` is the progress line, `live` the turns and tokens known so far. Returns true when it wrote. */
    publish({ key, line, live = null, progress = null }) {
      begin();
      const at = now();
      if (id !== null && key === lastKey) return false;
      if (id !== null && lastEditAt !== null && at - lastEditAt < intervalMs) return false;
      try {
        write(renderReport({ attempts, progress, line, login, language, now: at, live }));
        lastKey = key;
        lastEditAt = at;
        return true;
      } catch (error) {
        fail(error);
        return false;
      }
    },
    /** The closing edit: never delayed. `usage` is what the runner reported, or null. Returns true when it wrote. */
    close({ status, usage = null, line = '' }) {
      begin();
      const at = now();
      attempt({
        result: status === 0 ? 'ok' : 'failed', status,
        turns: finite(usage?.turns), cost: finite(usage?.cost), tokens: finite(usage?.tokens),
      });
      try {
        write(renderReport({ attempts, line, login, language, now: at, final: true, usage }));
        lastEditAt = at;
        return true;
      } catch (error) {
        fail(error);
        return false;
      }
    },
    /** The id of the comment and the attempts so far, for the tests. */
    state: () => ({ id, attempts: attempts.map((a) => ({ ...a })), failed }),
  };
}
