// Which QA lenses run for a change. Implements "The `interface` lens is active only when the change has an interface".
// `spec`, `security` and `code` always run. `interface` runs only when the platform's stack has an interface and the
// selection of interface rules for the change returns at least one rule beyond the always-on ones. `bugs` runs unless the
// mode of the repository (`qa.bugs`) is `off`, and its entry carries that mode for the script that decides the result.

export const LENSES = ['spec', 'security', 'code', 'interface', 'bugs'];
export const BUGS_MODES = ['advisory', 'blocking', 'off'];
export const ALWAYS = ['spec', 'security', 'code'];

/**
 * interfaceKind   'web' | 'mobile' | 'none' | null  (null when the interface knowledge is not installed)
 * extraRules      how many rules the selection returns beyond the always-on ones (core), or null when it could not be asked
 * bugsMode         the value of `qa.bugs`: 'advisory' (the default), 'blocking' or 'off'
 * touched          whether the diff touches interface code (`check`, which has no issue text): when it is a boolean it decides the
 *                  `interface` lens by itself and extraRules is not asked; null keeps the rule that depends on the text of the issue
 * specification    false when there is no specification to compare with (`check`): the `spec` lens is then skipped
 * Returns [{ lens, active, reason?, mode? }] in the order of LENSES. A skipped lens carries the reason, written by this script.
 */
export function planLenses({ interfaceKind = null, extraRules = null, bugsMode = 'advisory', specification = true, touched = null } = {}) {
  const plan = ALWAYS.map((lens) => (lens === 'spec' && !specification ? { lens, active: false, reason: 'there is no specification to compare the change with' } : { lens, active: true }));
  let reason = null;
  if (interfaceKind === null) reason = 'the interface knowledge is not installed';
  else if (interfaceKind === 'none') reason = 'the stack has no interface';
  else if (touched === false) reason = 'the diff adds no interface code outside the tests';
  else if (touched !== true && !(Number.isInteger(extraRules) && extraRules > 0)) reason = 'the change touches nothing the interface rules cover beyond the always-on ones';
  plan.push(reason ? { lens: 'interface', active: false, reason } : { lens: 'interface', active: true });
  const mode = BUGS_MODES.includes(bugsMode) ? bugsMode : 'advisory';
  plan.push(mode === 'off' ? { lens: 'bugs', active: false, reason: 'qa.bugs is off', mode } : { lens: 'bugs', active: true, mode });
  return plan;
}

/**
 * The plan of a retry: the `spec` lens and the lenses of `rerun` (those that blocked) stay as they are, and every other active
 * lens is held for the final pass, inactive and marked `held`. A skipped lens stays skipped.
 */
export const rerunPlan = (plan, rerun) => plan.map((p) => (!p.active || p.lens === 'spec' || rerun.includes(p.lens)
  ? p
  : { ...p, active: false, held: true, reason: 'it did not block the last round, so it waits for the final pass' }));

/** The lines `SKIPPED <lens>: <reason>` for the report. A held lens is not skipped: it runs in the final pass. */
export const skippedLines = (plan) => plan.filter((p) => !p.active && !p.held).map((p) => `SKIPPED ${p.lens}: ${p.reason}`);

/**
 * The batches in which the active lenses are launched: all of them together, or batches of at most `max` when the runtime
 * limits the subagents that run at once. A skipped or held lens is in no batch. Returns [[lens, ...], ...].
 */
export function batchLenses(plan, max = Infinity) {
  const size = Number.isInteger(max) && max > 0 ? max : Infinity;
  const active = plan.filter((p) => p.active).map((p) => p.lens);
  const batches = [];
  for (let i = 0; i < active.length; i += size) batches.push(active.slice(i, i + size));
  return batches;
}
