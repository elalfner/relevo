// The local instance of a project: whether it has one, whether `review.prepare` has to be asked for or run again, and the notice
// that a failing test comes with. Implements the local-instance specification. Nothing here reads a disk or runs a command:
// scripts/local-instance.mjs does.

import { createHash } from 'node:crypto';
import { isGenericApi } from './review-adapters.mjs';
import { pickLanguage } from './language.mjs';

/** A compose: log, a declared adapter or the supabase stack. Relevo knows nothing else about a backend. */
export function hasLocalInstance({ stack, review = {} }) {
  return String(review.log ?? '').startsWith('compose:') || review.adapter === 'api' || isGenericApi(stack) || stack === 'supabase';
}

/** What a yes is given to: the text of the command. Another text is another command. */
export const commandId = (command) => createHash('sha256').update(String(command), 'utf8').digest('hex').slice(0, 16);

export const approve = (state, id) => ({ ...state, approved: id, declined: undefined });
export const decline = (state, id) => ({ ...state, declined: id, approved: undefined });
export const prepared = (state, id, hash) => ({ ...state, prepared: { id, hash } });

/**
 * What to do with `review.prepare` before a gate: `none` (not declared), `ask` (no answer for this text), `declined`,
 * `current` (prepared on this very diff) or `run`. `state` holds the answers of one run.
 */
export function actionFor({ command, state = {}, hash }) {
  if (!command) return 'none';
  const id = commandId(command);
  if (state.declined === id) return 'declined';
  if (state.approved !== id) return 'ask';
  return state.prepared?.id === id && state.prepared.hash === hash ? 'current' : 'run';
}

/** Did the `test` check of a gate run and fail? A check that could not start says nothing about the code or the instance. */
export function testFailed(receipt) {
  return (receipt?.commands ?? []).some((c) => c.name === 'test' && c.exit_code !== 0 && c.exit_code !== null && !c.could_not_start);
}

const NOTICE = {
  en: {
    declared: 'The local instance may be outdated: `review.prepare` of the stack profile brings it up to date.',
    manual: 'The local instance may be outdated: update it by hand before you repeat the tests.',
  },
  es: {
    declared: 'La instancia local puede estar desactualizada: `review.prepare` del perfil del stack la pone al día.',
    manual: 'La instancia local puede estar desactualizada: actualízala a mano antes de repetir los tests.',
  },
};

/** The line for a red test, or '' when there is none. It names the key and never claims a cause. */
export function noticeFor({ stack, review = {}, receipt, language = 'en' }) {
  if (!hasLocalInstance({ stack, review }) || !testFailed(receipt)) return '';
  return NOTICE[pickLanguage(language)][review.prepare ? 'declared' : 'manual'];
}
