// What a cloud run used, read from the execution log of the agent runner. Implements "The consumption of a run is
// visible" of the execution-modes specification.
//
// The format of that log is not documented (only its path is an output of the action), so everything here is
// tolerant: a JSON array, JSON lines or a single object are accepted, the last entry that looks like a result is
// used, and anything missing is simply left out. Nothing found means nothing is said, never an error.

import { OUTCOME_CLASSES } from './phase-log.mjs';
import { formatUtc, pickLanguage, usagePhrase } from './messages.mjs';

function entries(text) {
  const t = String(text ?? '').trim();
  if (!t) return [];
  try {
    const whole = JSON.parse(t);
    return Array.isArray(whole) ? whole : [whole];
  } catch {
    return t.split('\n').map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    }).filter(Boolean);
  }
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * The turns that subagents took, which the runner leaves out of `num_turns` (spike S3 of specialist-review-lenses: a
 * subagent that made three tool calls ran inside a run limited to two turns). A finished subagent reports its tool
 * calls in its `task_notification`; each call is followed by one more turn of the model, and the last turn gives the
 * answer, so its turns are `tool_uses + 1`. This is an estimate that is exact when the model makes one call per turn.
 */
function subagentTurnsOf(all) {
  let total = 0;
  all.forEach((e) => {
    if (e.type !== 'system' || e.subtype !== 'task_notification') return;
    const calls = num(e.usage?.tool_uses);
    if (calls !== null) total += calls + 1;
  });
  return total;
}

// The cost of an agent is a share of the real cost of its model, by the weighted input side of its messages. The output
// tokens are not used: the `usage` of a streamed message is a snapshot taken before the answer is complete (a real log
// had 2,466 output tokens in its messages and 66,240 in `modelUsage`), while the input side agrees with `modelUsage`.
// The weights follow the structure of the published prices: a cache read costs a tenth of an input token and a cache
// write a quarter more (twice for the one-hour cache).
function inputSideWeight(u) {
  const input = num(u.input_tokens) ?? 0;
  const read = num(u.cache_read_input_tokens) ?? 0;
  const five = num(u.cache_creation?.ephemeral_5m_input_tokens);
  const hour = num(u.cache_creation?.ephemeral_1h_input_tokens);
  const created = num(u.cache_creation_input_tokens) ?? 0;
  const write = five !== null || hour !== null ? (five ?? 0) * 1.25 + (hour ?? 0) * 2 : created * 1.25;
  return input + read * 0.1 + write;
}

/**
 * The real cost of each model and an estimate of what each agent cost, from what the log has: `modelUsage` of the
 * result, the `Agent` calls, `task_started` and `task_notification` of each subagent, and the model and usage of every
 * message with the `parent_tool_use_id` of its agent. Messages repeat once per content block, so each id counts once.
 * Returns { models, agents }, each null when the log does not have what it needs. The estimated costs of the agents of
 * a model add up to its real cost.
 */
// The Agent `description` that `go` gives the launch of a replica (and of its fix): `replica 2.1`.
const REPLICA_LAUNCH = /^replica (\d{1,3}\.\d{1,3})$/i;
// The Agent `description` that `go` and `fix` give the other launches of the developer: `build 2/3: 2.1, 2.2`, `fix 2`, `fix iteration 3`.
// Only these are shown beside the entry of the agent: a description is text of the model and nothing else of it reaches a comment.
const NAMED_LAUNCH = /^(?:build \d{1,3}\/\d{1,3}: \d{1,3}\.\d{1,3}(?:, \d{1,3}\.\d{1,3})*|fix \d{1,3}|fix iteration \d{1,3})$/;

function breakdown(all, result) {
  const models = Object.entries(result.modelUsage && typeof result.modelUsage === 'object' ? result.modelUsage : {})
    .filter(([, m]) => m && num(m.costUSD) !== null)
    .map(([model, m]) => ({ model, cost: m.costUSD }));

  const done = new Map();
  const started = new Map();
  const calls = new Map();
  all.forEach((e) => {
    if (e.type === 'system' && e.subtype === 'task_started' && typeof e.tool_use_id === 'string') started.set(e.tool_use_id, e);
    if (e.type === 'system' && e.subtype === 'task_notification' && typeof e.tool_use_id === 'string' && num(e.usage?.tool_uses) !== null) done.set(e.tool_use_id, e.usage);
    if (e.type === 'assistant' && Array.isArray(e.message?.content)) {
      e.message.content.forEach((c) => {
        if (c?.type === 'tool_use' && (c.name === 'Agent' || c.name === 'Task') && typeof c.id === 'string') calls.set(c.id, c.input ?? {});
      });
    }
  });
  const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));
  if (done.size === 0) {
    // Antigravity agent-guard summaries record per-agent turns and tokens directly in `result.agents`.
    const guardAgents = Array.isArray(result.agents)
      ? result.agents
        .filter((a) => a && typeof a.name === 'string' && a.name && num(a.turns) !== null)
        .map((a) => clean({
          name: a.name,
          launch: typeof a.launch === 'string' && a.launch ? a.launch : null,
          model: typeof a.model === 'string' && a.model ? a.model : null,
          effort: typeof a.effort === 'string' && a.effort ? a.effort : null,
          turns: a.turns,
          tokens: num(a.tokens),
          seconds: num(a.seconds),
          cost: num(a.cost),
        }))
      : [];
    return { models: models.length ? models : null, agents: guardAgents.length ? guardAgents : null };
  }

  // One entry per message id and agent; the main agent is the key ''.
  const seen = new Map();
  all.forEach((e) => {
    if (e.type !== 'assistant' || !e.message?.id || !e.message.usage) return;
    seen.set(`${e.parent_tool_use_id ?? ''}|${e.message.id}`, { agent: e.parent_tool_use_id ?? '', model: e.message.model ?? null, weight: inputSideWeight(e.message.usage) });
  });
  const weights = new Map(); // agent, then model -> weight
  const modelTotals = new Map();
  const modelOfAgent = new Map(); // the model with the most weight, per agent
  seen.forEach(({ agent, model, weight }) => {
    if (!model) return;
    if (!weights.has(agent)) weights.set(agent, new Map());
    weights.get(agent).set(model, (weights.get(agent).get(model) ?? 0) + weight);
    modelTotals.set(model, (modelTotals.get(model) ?? 0) + weight);
  });
  weights.forEach((byModel, agent) => {
    byModel.forEach((w, model) => {
      const best = modelOfAgent.get(agent);
      if (!best || w > best.weight) modelOfAgent.set(agent, { model, weight: w });
    });
  });
  const costOf = (agent) => {
    if (models.length === 0) return null;
    let total = 0;
    let any = false;
    models.forEach(({ model, cost }) => {
      const w = weights.get(agent)?.get(model);
      const sum = modelTotals.get(model);
      if (w && sum > 0) {
        total += cost * (w / sum);
        any = true;
      }
    });
    return any ? total : null;
  };
  const agents = [clean({ name: 'main', model: modelOfAgent.get('')?.model ?? null, turns: num(result.num_turns), cost: costOf('') })];
  // A launch that `go` named `replica <task id>` is shown apart: one entry per target, whatever the number of launches (attempts).
  const byTarget = new Map();
  done.forEach((usage, id) => {
    const call = calls.get(id) ?? {};
    const target = typeof call.description === 'string' ? REPLICA_LAUNCH.exec(call.description.trim()) : null;
    if (target) {
      const t = byTarget.get(target[1]) ?? { id: target[1], attempts: 0, turns: 0, seconds: 0, cost: 0, costKnown: true };
      t.attempts += 1;
      t.turns += usage.tool_uses + 1;
      if (num(usage.duration_ms) !== null) t.seconds += Math.round(usage.duration_ms / 1000);
      const cost = costOf(id);
      if (cost === null) t.costKnown = false;
      else t.cost += cost;
      t.model = modelOfAgent.get(id)?.model ?? (typeof call.model === 'string' ? call.model : t.model);
      byTarget.set(target[1], t);
      return;
    }
    const name = started.get(id)?.subagent_type ?? call.subagent_type;
    const launch = typeof call.description === 'string' && NAMED_LAUNCH.test(call.description.trim()) ? call.description.trim() : null;
    agents.push(clean({
      name: typeof name === 'string' && name ? name : 'subagent',
      launch,
      model: modelOfAgent.get(id)?.model ?? (typeof call.model === 'string' ? call.model : null),
      effort: typeof call.effort === 'string' ? call.effort : null,
      turns: usage.tool_uses + 1,
      seconds: num(usage.duration_ms) !== null ? Math.round(usage.duration_ms / 1000) : null,
      cost: costOf(id),
    }));
  });
  const replicas = [...byTarget.values()].map(({ costKnown, cost, seconds, ...t }) => clean({ ...t, seconds: seconds || null, cost: costKnown ? cost : null }));
  return { models: models.length ? models : null, agents, replicas: replicas.length ? replicas : null };
}

/**
 * { turns, cost, tokens, cached } with null for what the log does not say, or null when it says none of them.
 * `turns` counts the main agent and its subagents; `subagentTurns` is the part of them that the runner does not count,
 * and is present only when there is one. The cost already includes the subagents (the runner counts it).
 */
export function readUsage(text) {
  const all = entries(text).filter((e) => e && typeof e === 'object');
  const result = [...all].reverse().find((e) => e.type === 'result') ?? [...all].reverse().find((e) => num(e.num_turns) !== null);
  if (!result) return null;
  const input = num(result.usage?.input_tokens);
  const output = num(result.usage?.output_tokens);
  const usage = {
    turns: num(result.num_turns),
    cost: num(result.total_cost_usd),
    tokens: input !== null || output !== null ? (input ?? 0) + (output ?? 0) : null,
    // Tokens read from or written to the prompt cache are reported apart: they are most of a long run and the
    // plain input/output figure alone looks far smaller than what the run really processed.
    cached: num(result.usage?.cache_read_input_tokens) !== null || num(result.usage?.cache_creation_input_tokens) !== null
      ? (num(result.usage?.cache_read_input_tokens) ?? 0) + (num(result.usage?.cache_creation_input_tokens) ?? 0)
      : null,
  };
  if (usage.turns === null && usage.cost === null && usage.tokens === null) return null;
  const sub = subagentTurnsOf(all);
  const detail = breakdown(all, result);
  if (sub > 0 && usage.turns !== null) {
    usage.turns += sub;
    usage.subagentTurns = sub;
  }
  const quota = quotaOf(all);
  if (quota.length) usage.quota = quota;
  if (detail.models) usage.models = detail.models;
  if (detail.agents) usage.agents = detail.agents;
  if (detail.replicas) usage.replicas = detail.replicas;
  return usage;
}

/**
 * The reason that the model of each replica was chosen with, from `replica-models.json` of the progress folder (`replica-plan.mjs
 * model --task <id>` appends one record per launch): { <task id>: <reason> }, the last record of each task. It is read as data: a
 * record that is not well formed is skipped, line breaks and comment marks are taken out (the reason goes inside the hidden marker
 * of a comment) and a long one is cut. Text that is not JSON gives nothing.
 */
export function replicaReasonsFromJson(text) {
  let records;
  try {
    records = JSON.parse(text);
  } catch {
    return {};
  }
  if (!Array.isArray(records)) return {};
  const reasons = {};
  records.forEach((r) => {
    if (!r || typeof r.task !== 'string' || typeof r.why !== 'string') return;
    const why = r.why.replace(/<!--|-->/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240).trim();
    if (why) reasons[r.task] = why;
  });
  return reasons;
}

/** The figures with `why` on each replica that has a reason (the targets without one stay as they were). */
export function withReplicaReasons(usage, reasons) {
  if (!usage?.replicas?.length || !reasons) return usage;
  usage.replicas = usage.replicas.map((r) => (typeof reasons[r.id] === 'string' ? { ...r, why: reasons[r.id] } : r));
  return usage;
}

const DAY_MS = 86400000;

/**
 * A time that a rate-limit event gives, in milliseconds since the epoch, or null. Accepted: seconds or milliseconds since the
 * epoch (a number below 1e12 is seconds) and an ISO string. The unit is not documented, so anything else is null.
 */
function timeOf(v) {
  let ms = null;
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) ms = v < 1e12 ? v * 1000 : v;
  else if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) ms = Date.parse(v);
  return Number.isFinite(ms) && ms !== null ? ms : null;
}

const infoOf = (e) => (e && e.type === 'rate_limit_event' && e.rate_limit_info && typeof e.rate_limit_info === 'object' ? e.rate_limit_info : null);
const WINDOW_NAME = /^[a-z0-9_]{1,30}$/;

/**
 * The windows that one rate-limit event reports: [{ window, utilization, resetsAt, status }]. A real log (a subscription run seen in
 * the sandbox) has `unifiedWindows` with every window the account has (`five_hour`, `seven_day`), each with its own utilisation,
 * reset time and status, and the top-level fields of the window that is the closest to its limit (`rateLimitType`). The windows
 * come first and the top level fills the one that `unifiedWindows` lacks. A window whose name is not a plain word is left out.
 */
function windowsOf(info) {
  const out = new Map();
  const add = (name, w) => {
    if (typeof name !== 'string' || !WINDOW_NAME.test(name) || !w || typeof w !== 'object' || out.has(name)) return;
    out.set(name, { window: name, utilization: num(w.utilization), resetsAt: timeOf(w.resetsAt), status: typeof w.status === 'string' ? w.status : null });
  };
  if (info.unifiedWindows && typeof info.unifiedWindows === 'object' && !Array.isArray(info.unifiedWindows)) {
    Object.entries(info.unifiedWindows).forEach(([name, w]) => add(name, w));
  }
  add(info.rateLimitType, info);
  return [...out.values()];
}

/**
 * The quota windows that the log of the run reports: [{ window, before, after, resets? }], where `window` is the name of the window
 * (`five_hour`, `seven_day`...), `before` and `after` are the utilisation (a percent) in the first and in the last rate-limit event
 * that reports it, and `resets` is the last reset time the log gives for it (milliseconds since the epoch). A figure that is not a
 * number from 0 to 1 is left out, and a window with no figure is not listed. Nothing is estimated: a log without these events
 * (an API-key repository has no weekly window) gives an empty list. `entriesOrText` is the text of the log or its parsed entries.
 */
export function quotaOf(entriesOrText) {
  const all = Array.isArray(entriesOrText) ? entriesOrText : entries(entriesOrText);
  const windows = new Map();
  all.forEach((e) => {
    const info = infoOf(e);
    if (!info) return;
    windowsOf(info).forEach(({ window, utilization, resetsAt }) => {
      const w = windows.get(window) ?? { window };
      if (utilization !== null && utilization >= 0 && utilization <= 1) {
        const pct = Math.round(utilization * 100);
        if (w.before === undefined) w.before = pct;
        w.after = pct;
      }
      if (resetsAt !== null) w.resets = resetsAt;
      windows.set(window, w);
    });
  });
  return [...windows.values()].filter((w) => w.before !== undefined);
}

/**
 * When the usage limit that stopped the run resets, in milliseconds since the epoch, or null. It comes from the last rate-limit event
 * that is not `allowed*`: the reset time of every window of it that is not allowed (the top-level window and each of `unifiedWindows`),
 * the latest of them, because the account can run again only when all of them have reset. A time that is not later than `now` or is more
 * than 8 days away is not credible and is left out; when none is credible the caller backs off and says so instead of using one.
 */
export function limitReset(text, now = Date.now()) {
  const all = entries(text).filter((e) => e && typeof e === 'object');
  const hit = [...all].reverse().find((e) => {
    const info = infoOf(e);
    return info && typeof info.status === 'string' && !info.status.startsWith('allowed');
  });
  if (!hit) return null;
  const info = infoOf(hit);
  const blocked = windowsOf(info).filter((w) => w.window === info.rateLimitType || (w.status !== null && !w.status.startsWith('allowed')));
  const times = blocked.map((w) => w.resetsAt).filter((at) => at !== null && at > now && at - now <= 8 * DAY_MS);
  return times.length ? Math.max(...times) : null;
}

/** The limits of relevo.yml that a run went past: [{ limit, used, max }], empty when it kept within them or the figure is unknown. */
export function limitsExceeded(usage, limits = {}) {
  const out = [];
  if (!usage) return out;
  if (usage.turns !== null && Number.isFinite(limits.run_max_turns) && usage.turns > limits.run_max_turns) out.push({ limit: 'limits.run_max_turns', used: usage.turns, max: limits.run_max_turns });
  if (usage.cost !== null && Number.isFinite(limits.run_max_cost) && usage.cost > limits.run_max_cost) out.push({ limit: 'limits.run_max_cost', used: usage.cost, max: limits.run_max_cost });
  if (usage.cost === null && usage.tokens !== null && Number.isFinite(limits.run_max_tokens) && usage.tokens > limits.run_max_tokens) out.push({ limit: 'limits.run_max_tokens', used: usage.tokens, max: limits.run_max_tokens });
  return out;
}

// The model plan of the run (scripts/model-plan.mjs), as `go` saved it. Only fixed words and short strings are kept: the plan
// is read from a file and goes into a comment.
const PLAN_SOURCES = ['config', 'auto', 'issue'];
const ESCALATION_REASONS = ['qa-rejected', 'gate-red'];
const PLAN_ROLES = ['dev', 'spec', 'security', 'code', 'interface', 'bugs'];
const text200 = (v) => String(v ?? '').replace(/[^\x20-\x7e]/g, ' ').trim().slice(0, 200);

/** The roles of a saved plan as [{ role, model, effort, source, why }], and its notes; null when there is no usable plan. */
export function planFromJson(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw); } catch { return null; }
  }
  if (!data || typeof data !== 'object' || data.failed) return null;
  const entry = (role, r) => (r && typeof r.model === 'string' && r.model && PLAN_SOURCES.includes(r.source)
    ? { role, model: text200(r.model), ...(typeof r.effort === 'string' ? { effort: text200(r.effort) } : {}), source: r.source, ...(typeof r.why === 'string' ? { why: text200(r.why) } : {}) }
    : null);
  const roles = [entry('dev', data.dev), ...PLAN_ROLES.slice(1).map((lens) => entry(lens, data.qa?.[lens]))].filter(Boolean);
  if (roles.length === 0) return null;
  const notes = Array.isArray(data.notes) ? data.notes.map(text200).filter(Boolean).slice(0, 5) : [];
  // The retries that ran the developer one name up the ladder (`model-plan.mjs escalate`); a malformed entry is left out.
  const escalations = (Array.isArray(data.escalations) ? data.escalations : [])
    .filter((e) => e && typeof e.from === 'string' && typeof e.to === 'string' && Number.isInteger(e.attempt) && ESCALATION_REASONS.includes(e.reason))
    .map((e) => ({ attempt: e.attempt, from: text200(e.from), to: text200(e.to), reason: e.reason })).slice(0, 5);
  return { roles, notes, escalations };
}

/**
 * The checks of the validation gate with their seconds, from the text of its receipt: [{ name, seconds, reused?, original? }].
 * A reused check ran in no time in this gate, so it says how long it took when it ran. Null when the receipt is missing,
 * is not JSON or has no usable command.
 */
export function checksFromReceipt(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw); } catch { return null; }
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.commands)) return null;
  const checks = data.commands
    .filter((c) => c && typeof c.name === 'string' && /^[a-z][a-z-]{0,29}$/.test(c.name) && num(c.duration_ms) !== null && c.duration_ms >= 0)
    .map((c) => ({ name: c.name, seconds: Math.round(c.duration_ms / 1000), ...(c.reused === true ? { reused: true, original: num(c.original_duration_ms) !== null ? Math.round(c.original_duration_ms / 1000) : 0 } : {}) }));
  return checks.length ? checks : null;
}

/** One line for a comment, or an empty string when there is nothing to say. The words come from the catalog of messages.mjs in `language`. */
export function usageLine(usage, { subscription = false, limits = null, plan = null, checks = null, language = 'en' } = {}) {
  if (!usage) return '';
  const t = (key, vars) => usagePhrase(language, key, vars);
  const number = (n) => n.toLocaleString(pickLanguage(language) === 'es' ? 'es-ES' : 'en-US');
  const turns = (n) => t(n === 1 ? 'turn_one' : 'turn_many', { n });
  const parts = [];
  if (usage.turns !== null) parts.push(`${turns(usage.turns)}${usage.subagentTurns ? t('by_subagents', { n: usage.subagentTurns }) : ''}`);
  if (usage.cost !== null) parts.push(`${t('cost', { cost: usage.cost.toFixed(2) })}${subscription ? t('notional') : ''}`);
  if (usage.tokens !== null) parts.push(`${t('tokens', { n: number(usage.tokens) })}${usage.cached ? t('cached', { n: number(usage.cached) }) : ''}`);
  if (!parts.length) return '';
  const over = limitsExceeded(usage, limits ?? {});
  const warn = over.map((o) => t('went_past', { limit: o.limit, max: o.limit.endsWith('tokens') ? number(o.max) : o.max, used: o.limit.endsWith('turns') ? o.used : o.limit.endsWith('tokens') ? number(o.used) : `$${o.used.toFixed(2)}`, why: o.limit.endsWith('turns') && usage.subagentTurns ? t('subagents_not_stopped') : '' })).join('');
  const agent = (a) => `${a.name}${a.launch ? ` [${a.launch}]` : ''}${a.model ? ` (${a.model}${a.effort ? `, ${a.effort}` : ''})` : ''} ${turns(a.turns)}${a.seconds ? t('minutes', { n: (a.seconds / 60).toFixed(1) }) : ''}${a.tokens !== undefined ? t('agent_tokens', { n: number(a.tokens) }) : ''}${a.cost !== undefined ? t('agent_cost', { cost: a.cost.toFixed(2) }) : ''}`;
  const byAgent = usage.agents?.length ? t('by_agent', { list: usage.agents.map(agent).join('; ') }) : '';
  const attempts = (n) => t(n === 1 ? 'attempt_one' : 'attempt_many', { n });
  const replica = (r) => t('replica_item', { id: r.id, model: r.model ? ` (${r.model})` : '', attempts: attempts(r.attempts), turns: turns(r.turns), cost: r.cost !== undefined ? t('agent_cost', { cost: r.cost.toFixed(2) }) : '', why: r.why ? t('replica_why', { why: r.why }) : '' });
  // The total of the replicas and the rest of the run are said only when every figure is there; nothing is estimated.
  const replicaCost = usage.replicas?.length && usage.replicas.every((r) => r.cost !== undefined) ? usage.replicas.reduce((total, r) => total + r.cost, 0) : null;
  const byReplicas = usage.replicas?.length
    ? `${t('by_replicas', { list: usage.replicas.map(replica).join('; ') })}${replicaCost !== null && usage.cost !== null ? t('replicas_total', { replicas: replicaCost.toFixed(2), rest: Math.max(usage.cost - replicaCost, 0).toFixed(2) }) : ''}`
    : '';
  const byModel = usage.models?.length ? t('by_model', { list: usage.models.map((m) => `${m.model} $${m.cost.toFixed(2)}`).join(', ') }) : '';
  const role = (r) => `${r.role === 'dev' ? t('developer') : t('lens', { role: r.role })} ${r.model}${r.effort ? `, ${r.effort}` : ''} (${r.source}${r.why ? `: ${r.why}` : ''})`;
  // The notes of the plan come from model-plan.mjs, which writes them in English: they are quoted as they are, like a finding.
  const byPlan = plan?.roles?.length ? `${t('models_chosen', { list: plan.roles.map(role).join('; ') })}${plan.notes?.length ? t('plan_notes', { list: plan.notes.join('; ') }) : ''}` : '';
  const raised = plan?.escalations?.length ? t('raised', { list: plan.escalations.map((e) => t('raised_item', { from: e.from, to: e.to, attempt: e.attempt, reason: t(e.reason === 'gate-red' ? 'gate_red' : 'qa_rejected') })).join('; ') }) : '';
  const byCheck = checks?.length ? t('by_check', { list: checks.map((c) => (c.reused ? t('check_reused', { name: c.name, original: c.original }) : t('check_seconds', { name: c.name, seconds: c.seconds }))).join(', ') }) : '';
  const windowName = (w) => (w === 'five_hour' ? t('window_five_hour') : w === 'seven_day' ? t('window_seven_day') : t('window_other', { type: w.replace(/_/g, ' ') }));
  const quota = (q) => `${windowName(q.window)} ${q.before === q.after ? t('quota_at', { pct: q.before }) : t('quota_moved', { before: q.before, after: q.after })}${q.resets ? t('quota_resets', { at: formatUtc(q.resets) }) : ''}`;
  const byQuota = usage.quota?.length ? t('by_quota', { list: usage.quota.map(quota).join('; ') }) : '';
  return `${t('used', { parts: parts.join(', ') })}${warn}${byAgent}${byReplicas}${byModel}${byCheck}${byQuota}${byPlan}${raised}`;
}

// The hidden marker that goes with the sentence: the same figures, in a form the daily digest can add up without
// reading the wording. Implements "The consumption of a run is visible" of the execution-modes specification.
// The runs whose usage the digest adds up: those of the last seven days. Fixed, not a setting of relevo.yml.
export const USAGE_DAYS = 7;
const MARKER_RE = /<!-- relevo:usage (\{[^\n]*?\}) -->/g;
const FIGURES = ['turns', 'cost', 'tokens'];

/** The marker for a comment, from the same result as the sentence, or an empty string when there is nothing to say. */
export function usageMarker(usage, { subscription = false, phases = null, lenses = null, outcomeClass = null, plan = null, checks = null, local = null } = {}) {
  if (!usage) return '';
  const figures = {};
  FIGURES.forEach((k) => {
    if (usage[k] !== null && usage[k] !== undefined) figures[k] = usage[k];
  });
  if (usage.cached) figures.cached = usage.cached;
  if (Object.keys(figures).length === 0) return '';
  // Which agent used what, and the real cost of each model; the digest adds up only the totals and ignores these keys.
  if (Array.isArray(usage.agents) && usage.agents.length) figures.agents = usage.agents.map((a) => ({ ...a, ...(a.cost !== undefined ? { cost: Math.round(a.cost * 10000) / 10000 } : {}) }));
  if (Array.isArray(usage.models) && usage.models.length) figures.models = usage.models;
  // The replicas apart from the other agents (one entry per target); the digest ignores this key.
  if (Array.isArray(usage.replicas) && usage.replicas.length) figures.replicas = usage.replicas.map((r) => ({ ...r, ...(r.cost !== undefined ? { cost: Math.round(r.cost * 10000) / 10000 } : {}) }));
  figures.notional = Boolean(subscription);
  // A run on a person's machine says so and by whom, so the digest can tell it from a cloud run; readers that do not know these keys ignore them.
  if (local) {
    figures.local = true;
    if (typeof local.by === 'string' && local.by) figures.by = local.by;
  }
  // Where the time went and how the run ended. Readers that do not know these keys ignore them.
  if (Array.isArray(phases) && phases.length) figures.phases = phases;
  // The seconds of each QA lens, apart from the phases: the digest knows only the five phases.
  if (Array.isArray(lenses) && lenses.length) figures.lenses = lenses;
  // The model and the effort each role was launched with, and where the choice came from; the digest ignores this key.
  // The seconds of each check of the gate, and whether it was reused; the digest ignores this key.
  if (Array.isArray(checks) && checks.length) figures.checks = checks;
  // The quota windows the log reported, with the utilisation at the start and at the end; the digest ignores this key.
  if (Array.isArray(usage.quota) && usage.quota.length) figures.quota = usage.quota;
  if (plan?.roles?.length) figures.plan = plan.roles;
  if (plan?.escalations?.length) figures.escalated = plan.escalations;
  if (OUTCOME_CLASSES.includes(outcomeClass)) figures.class = outcomeClass;
  return `<!-- relevo:usage ${JSON.stringify(figures)} -->`;
}

/**
 * The figures of one comment of the repository, or null. Only a comment of a bot counts, with exactly one marker whose
 * JSON is an object with finite numbers: a person who types a marker does not change the totals, and the figures are
 * never inferred from the sentence. `created_at` travels with the figures so that the caller can keep a window.
 */
export function parseUsageMarker(comment) {
  if (comment?.user?.type !== 'Bot') return null;
  const found = [...String(comment.body ?? '').matchAll(MARKER_RE)];
  if (found.length !== 1) return null;
  let data;
  try {
    data = JSON.parse(found[0][1]);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const run = { created_at: comment.created_at ?? null, notional: data.notional === true };
  for (const k of [...FIGURES, 'cached']) {
    if (data[k] === undefined) continue;
    if (num(data[k]) === null) return null;
    run[k] = data[k];
  }
  // The phases and the class are read only when they are well formed; a malformed one is left out, not an error.
  if (Array.isArray(data.phases)) {
    const phases = data.phases.filter((p) => p && typeof p.name === 'string' && num(p.seconds) !== null && p.seconds >= 0);
    if (phases.length === data.phases.length && phases.length) run.phases = phases.map((p) => ({ name: p.name, attempt: Number.isInteger(p.attempt) ? p.attempt : null, seconds: p.seconds }));
  }
  if (Array.isArray(data.lenses)) {
    const lenses = data.lenses.filter((l) => l && typeof l.name === 'string' && num(l.seconds) !== null && l.seconds >= 0);
    if (lenses.length === data.lenses.length && lenses.length) run.lenses = lenses.map((l) => ({ name: l.name, attempt: Number.isInteger(l.attempt) ? l.attempt : null, seconds: l.seconds }));
  }
  // Which agent used what: read only when every entry is well formed; a malformed one leaves the key out, not an error.
  if (Array.isArray(data.agents) && data.agents.length) {
    const good = data.agents.every((a) => a && typeof a.name === 'string' && num(a.turns) !== null && (a.launch === undefined || typeof a.launch === 'string') && (a.model === undefined || typeof a.model === 'string')
      && (a.effort === undefined || typeof a.effort === 'string') && (a.tokens === undefined || num(a.tokens) !== null) && (a.seconds === undefined || num(a.seconds) !== null) && (a.cost === undefined || num(a.cost) !== null));
    if (good) run.agents = data.agents.map(({ name, launch, model, effort, turns, tokens, seconds, cost }) => ({ name, turns, ...(launch !== undefined ? { launch } : {}), ...(model !== undefined ? { model } : {}), ...(effort !== undefined ? { effort } : {}), ...(tokens !== undefined ? { tokens } : {}), ...(seconds !== undefined ? { seconds } : {}), ...(cost !== undefined ? { cost } : {}) }));
  }
  if (Array.isArray(data.replicas) && data.replicas.length && data.replicas.every((r) => r && typeof r.id === 'string' && Number.isInteger(r.attempts) && num(r.turns) !== null
    && (r.model === undefined || typeof r.model === 'string') && (r.seconds === undefined || num(r.seconds) !== null) && (r.cost === undefined || num(r.cost) !== null) && (r.why === undefined || typeof r.why === 'string'))) {
    run.replicas = data.replicas.map(({ id, model, attempts, turns, seconds, cost, why }) => ({ id, attempts, turns, ...(model !== undefined ? { model } : {}), ...(seconds !== undefined ? { seconds } : {}), ...(cost !== undefined ? { cost } : {}), ...(why !== undefined ? { why } : {}) }));
  }
  if (Array.isArray(data.models) && data.models.length && data.models.every((m) => m && typeof m.model === 'string' && num(m.cost) !== null)) {
    run.models = data.models.map((m) => ({ model: m.model, cost: m.cost }));
  }
  // The model plan: read only when every entry is well formed; a malformed one leaves the key out, not an error.
  if (Array.isArray(data.plan) && data.plan.length && data.plan.every((r) => r && PLAN_ROLES.includes(r.role) && typeof r.model === 'string' && PLAN_SOURCES.includes(r.source))) {
    run.plan = data.plan.map((r) => ({ role: r.role, model: r.model, source: r.source, ...(typeof r.effort === 'string' ? { effort: r.effort } : {}), ...(typeof r.why === 'string' ? { why: r.why } : {}) }));
  }
  if (Array.isArray(data.escalated) && data.escalated.length && data.escalated.every((e) => e && typeof e.from === 'string' && typeof e.to === 'string' && Number.isInteger(e.attempt) && ESCALATION_REASONS.includes(e.reason))) {
    run.escalated = data.escalated.map((e) => ({ attempt: e.attempt, from: e.from, to: e.to, reason: e.reason }));
  }
  if (OUTCOME_CLASSES.includes(data.class)) run.class = data.class;
  return FIGURES.some((k) => run[k] !== undefined) ? run : null;
}

/**
 * The figures of one Build report of a local build (#260), or null. The comment is by a person, so the check of the bot is
 * replaced by two others: it carries the `relevo:build-report` marker and its one usage marker says `local: true`. A report
 * that is still running or ended with unknown usage has no usage marker and gives null.
 */
export function parseLocalUsage(comment) {
  if (!/<!-- relevo:build-report \{/.test(String(comment?.body ?? ''))) return null;
  const found = [...String(comment.body).matchAll(MARKER_RE)];
  if (found.length !== 1) return null;
  try {
    if (JSON.parse(found[0][1])?.local !== true) return null;
  } catch {
    return null;
  }
  return parseUsageMarker({ ...comment, user: { ...comment.user, type: 'Bot' } });
}

/**
 * How the runs of a window ended and where their time went: { byClass, phaseSeconds, withRecord, withoutRecord }.
 * A run without a class and without phases (a comment from before they existed) counts under `withoutRecord`.
 */
export function summarizeOutcomes(runs) {
  const byClass = {};
  const phaseSeconds = {};
  let withRecord = 0;
  runs.forEach((r) => {
    if (!r.class && !r.phases) return;
    withRecord += 1;
    if (r.class) byClass[r.class] = (byClass[r.class] ?? 0) + 1;
    (r.phases ?? []).forEach((p) => {
      phaseSeconds[p.name] = (phaseSeconds[p.name] ?? 0) + p.seconds;
    });
  });
  return { byClass, phaseSeconds, withRecord, withoutRecord: runs.length - withRecord };
}

/**
 * { runs, turns, cost, tokens, costRuns, notionalRuns } over parsed runs. A figure is the sum over the runs that
 * report it, and null when none does; `costRuns` of the runs report a cost and `notionalRuns` of those are notional.
 */
export function sumUsage(runs) {
  const sum = (k) => {
    const have = runs.filter((r) => num(r[k]) !== null);
    return have.length ? have.reduce((t, r) => t + r[k], 0) : null;
  };
  const costed = runs.filter((r) => num(r.cost) !== null);
  return {
    runs: runs.length, turns: sum('turns'), cost: sum('cost'), tokens: sum('tokens'),
    costRuns: costed.length, notionalRuns: costed.filter((r) => r.notional).length,
  };
}

/**
 * What share of the cost and of the turns the main agent (the orchestrator of `go`) used, over parsed runs: { runs, of,
 * cost, total, turns, allTurns } or null. Only a run counts whose marker has the agents with a cost for `main` and that has a
 * cost of its own greater than 0 (a run without the detail is left out, never guessed); `runs` of the `of` runs given are counted,
 * `cost` of the main agent out of `total` is the share, and `turns` out of `allTurns` is the same for the turns, added over the
 * counted runs that report theirs. `sumUsage` is not changed: this is a separate figure.
 */
export function mainAgentShare(runs) {
  const mainOf = (r) => (Array.isArray(r?.agents) ? r.agents.find((a) => a?.name === 'main') : undefined);
  const counted = (runs ?? []).filter((r) => {
    const m = mainOf(r);
    return m && num(m.cost) !== null && num(r.cost) !== null && r.cost > 0;
  });
  if (counted.length === 0) return null;
  const withTurns = counted.filter((r) => num(r.turns) !== null && num(mainOf(r).turns) !== null);
  return {
    runs: counted.length,
    of: runs.length,
    cost: counted.reduce((t, r) => t + mainOf(r).cost, 0),
    total: counted.reduce((t, r) => t + r.cost, 0),
    turns: withTurns.reduce((t, r) => t + mainOf(r).turns, 0),
    allTurns: withTurns.reduce((t, r) => t + r.turns, 0),
  };
}

/**
 * Which limit of the runner cut the run, from the result of its log: `turns` (`error_max_turns`), `cost`
 * (`error_max_budget_usd`), or null when the log says neither. The subtypes are the ones the Claude Code SDK documents
 * for a result; a log without them gives null and the comment keeps its general wording.
 */
export function runnerCut(text) {
  const result = [...entries(text).filter((e) => e && typeof e === 'object')].reverse().find((e) => e.type === 'result');
  if (result?.subtype === 'error_max_turns') return 'turns';
  if (result?.subtype === 'error_max_budget_usd') return 'cost';
  return null;
}

// Messages the Claude CLI, Antigravity/Gemini and the API document for a usage limit, a quota, capacity or an empty credit balance.
const LIMIT_RE = /usage limit|limit reached|rate[ _-]?limit|credit balance is too low|exceeded your (current )?quota|exhausted your quota|model_capacity_exhausted|prepaid balance is insufficient|quota exceeded|resource[ _]exhausted|insufficient[ _]quota/i;

/**
 * Does the log show that a usage limit, a quota or the credit was reached? In a structured log only what a real limit
 * looks like counts: the text of a final result that is an error, or a rate-limit event whose status is not
 * "allowed" (the runner writes those events all through a healthy run, with status "allowed" and a tiny utilization,
 * so their mere name says nothing). A log that is not structured is plain text and is read as a whole.
 */
export function reachedUsageLimit(text) {
  const all = entries(text).filter((e) => e && typeof e === 'object');
  if (all.length === 0) return LIMIT_RE.test(String(text ?? ''));
  return all.some((e) => {
    if (e.type === 'rate_limit_event') {
      const status = e.rate_limit_info?.status;
      return typeof status === 'string' && !status.startsWith('allowed');
    }
    // The summary of the guard for the other agent runner is a result too: it has no is_error, but a failed exit code
    // and the tail of the standard error (or response/error) where the provider's message lands.
    if (e.type === 'result' && (e.is_error === true || (typeof e.exit_code === 'number' && e.exit_code !== 0))) {
      return LIMIT_RE.test([e.result, e.error, e.stderr_tail, e.response].map((v) => (typeof v === 'string' ? v : JSON.stringify(v ?? ''))).join('\n'));
    }
    return false;
  });
}
