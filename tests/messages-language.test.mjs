// Implements "A missing language key fails the build of Relevo" of the configuration specification: every supported language
// has the same message kinds, the same usage phrases and the same placeholders as English, and a missing one renders in English.

import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, MESSAGE_KINDS, USAGE_TEXT, renderMessage, usagePhrase } from '../scripts/lib/messages.mjs';
import { SUPPORTED_LANGUAGES } from '../scripts/lib/language.mjs';

const placeholders = (lines) => [...new Set([].concat(lines).join('\n').match(/\{\{\w+\}\}/g) ?? [])].sort();

test('every supported language has every message kind of English and no other', () => {
  const english = Object.keys(CATALOG.en).sort();
  assert.deepEqual([...MESSAGE_KINDS].sort(), english, 'REQUIRED and the English catalog list the same kinds');
  SUPPORTED_LANGUAGES.forEach((language) => {
    const kinds = Object.keys(CATALOG[language] ?? {}).sort();
    assert.deepEqual(english.filter((k) => !kinds.includes(k)), [], `${language} lacks kinds of English`);
    assert.deepEqual(kinds.filter((k) => !english.includes(k)), [], `${language} has kinds that English does not`);
  });
});

test('every line of every language has the placeholders of the English line', () => {
  SUPPORTED_LANGUAGES.forEach((language) => {
    Object.keys(CATALOG.en).forEach((kind) => {
      assert.equal(CATALOG[language][kind].length, CATALOG.en[kind].length, `${language}/${kind} has another number of lines`);
      CATALOG.en[kind].forEach((line, i) => {
        assert.deepEqual(placeholders(CATALOG[language][kind][i]), placeholders(line), `${language}/${kind} line ${i + 1} uses other placeholders than English`);
      });
    });
  });
});

test('every language has every phrase of the usage comment with the placeholders of English', () => {
  const english = Object.keys(USAGE_TEXT.en).sort();
  SUPPORTED_LANGUAGES.forEach((language) => {
    assert.deepEqual(Object.keys(USAGE_TEXT[language] ?? {}).sort(), english, `${language} usage phrases differ from English`);
    english.forEach((key) => assert.deepEqual(placeholders(USAGE_TEXT[language][key]), placeholders(USAGE_TEXT.en[key]), `${language}/${key}`));
  });
});

test('a kind that a language lacks renders in English instead of failing', () => {
  const saved = CATALOG.es.ship_done;
  delete CATALOG.es.ship_done;
  try {
    const text = renderMessage('ship_done', { issue: 4, pr: '#9', base: 'dev', commit: 'abc', actor: 'ana' }, 'es');
    assert.match(text, /#4 shipped/);
  } finally {
    CATALOG.es.ship_done = saved;
  }
});

test('a usage phrase that a language lacks is English; an unknown phrase is an error', () => {
  const saved = USAGE_TEXT.es.by_agent;
  delete USAGE_TEXT.es.by_agent;
  try {
    assert.match(usagePhrase('es', 'by_agent', { list: 'x' }), /^ By agent: x\.$/);
  } finally {
    USAGE_TEXT.es.by_agent = saved;
  }
  assert.throws(() => usagePhrase('en', 'nonsense'), /unknown usage phrase/);
});

// Sample data for each kind, so that a kind added later without a sample fails here and is not left untested.
const SAMPLE = {
  built: { assignee: 'a', issue: 1, title: 't', tasks_done: 1, tasks_total: 1, branch: 'b', scenarios: 1, checklist: '- [ ] x' },
  build_failed: { assignee: 'a', issue: 1, title: 't', finding: 'f', branch: 'b' },
  toolchain_missing: { assignee: 'a', issue: 1, title: 't', tools: 'php', platform: 'back' },
  installed_missing: { assignee: 'a', issue: 1, title: 't', paths: 'vendor', platform: 'back' },
  needs_spec: { spec_writer: 'a', issue: 1, title: 't', missing: 'm' },
  changes_requested: { author: 'a', issue: 1, reviewer: 'r', summary: 's' },
  needs_reviewer: { spec_writer: 'a', issue: 1, title: 't', pr: '#2' },
  approved: { recipient: 'a', issue: 1, reviewer: 'r', ship_label: 'relevo:ship' },
  review_reminder: { reviewer: 'r', issue: 1, pr: '#2', hours: 8 },
  review_escalation: { spec_writer: 'a', issue: 1, pr: '#2', reviewer: 'r', hours: 8 },
  cloud_not_configured: { actor: 'a', issue: 1 },
  no_assignee: { actor: 'a', issue: 1 },
  assigned_for_build: { actor: 'a', issue: 1 },
  ready_denied: { issue: 1, actor: 'a' },
  ready_denied_maintainer: { issue: 1, actor: 'a' },
  go_denied: { issue: 1, actor: 'a' },
  go_denied_maintainer: { issue: 1, actor: 'a' },
  go_needs_ready: { issue: 1, actor: 'a' },
  go_building: { issue: 1, actor: 'a' },
  go_already_built: { issue: 1, actor: 'a', state: 'built' },
  go_use_fix: { issue: 1, actor: 'a' },
  go_resume_stalled: { issue: 1, actor: 'a' },
  approval_withdrawn: { issue: 1, edited: 'body', approver: 'a' },
  approval_withdrawn_on_edit: { issue: 1, edited: 'body', editor: 'e', approver: 'a' },
  urgent_denied: { issue: 1, actor: 'a' },
  urgent_denied_maintainer: { issue: 1, actor: 'a' },
  blocked_notice: { issue: 1, title: 't', blockers: '#2' },
  queued_capacity: { issue: 1, title: 't', assignee: 'a', built: 2, limit: 2, built_issues: '#3, #4' },
  queued_agents: { issue: 1, title: 't', active: 2, active_issues: '#3, #4', ahead: 1, typical_minutes: 30, typical_samples: 5 },
  fix_stopped: { issue: 1, iteration: 2, run_started_at: 1000 },
  build_abandoned: { issue: 1 },
  fix_done: { issue: 1, title: 't', summary: 's', qa: 'ok', commit: 'c', iteration: 1, state: 'built', recipient: 'a', ask: 'check' },
  ship_stopped: { actor: 'a', issue: 1, reasons: 'r' },
  ship_retry: { actor: 'a', issue: 1, reasons: 'r' },
  ship_not_approver: { actor: 'a', issue: 1, approvers: 'b' },
  ship_no_ci: { actor: 'a', issue: 1 },
  ship_needs_app: { actor: 'a', issue: 1, base: 'dev' },
  ship_held: { actor: 'a', issue: 1, pr: '#2', reasons: 'r' },
  ship_no_head_ci: { actor: 'a', issue: 1, pr: '#2' },
  ship_done: { issue: 1, pr: '#2', base: 'dev', commit: 'c', actor: 'a' },
  ship_failed: { issue: 1, run: 'http://r', actor: 'a' },
  run_progress: { phase: 'qa', minutes: 3, tasks_done: 1, tasks_total: 2 },
  local_progress: { phase: 'development', minutes: 3, group: 2, groups: 3, tasks_done: 1, tasks_total: 2 },
  local_status: { phase: 'qa', minutes: 3, last_change_minutes: 1, ended: 'yes', status: 0, usage_line: 'u' },
  local_no_build: { issue: 1 },
  local_rescued: { issue: 1, detail: 'committed 2 file(s)' },
  local_rescue_failed: { issue: 1, detail: 'the push failed' },
  local_worktree_has_work: { worktree: '/w/shop-1', issue: 1 },
  local_worktree_has_other_work: { worktree: '/w/shop-1' },
  local_resume_running: { issue: 1, minutes: 3 },
  local_resume_no_state: { issue: 1 },
  local_resume_unknown: { issue: 1 },
  local_building: { issue: 1, minutes: 2 },
  local_progress_off: {},
  approval_record: { fingerprint: 'abcd1234' },
  run_progress_closed: { run_url: 'http://r', summary_line: 's' },
  run_waiting: {},
  run_failed_early: { issue: 1, job_status: 'failure', run: 'http://r', assignee: 'a' },
  run_no_outcome: { situation: 'no_result', issue: 1, job_status: 'cancelled', run: 'http://r', assignee: 'a' },
  queued_shared_files: { issue: 1, title: 'T', file: 'src/router.ts', other: 2, hours: 24 },
  qa_passed: { issue: 1, commit: 'a'.repeat(40) },
  usage_limit_retry: { issue: 1, assignee: 'a', run: 'http://r', attempt: 1, max: 3, at: '2026-11-12T13:01:00.000Z', reason: 'reset' },
};

test('every kind renders in every language with no placeholder left over', () => {
  MESSAGE_KINDS.forEach((kind) => {
    assert.ok(SAMPLE[kind], `no sample data for the kind "${kind}": add it to this test`);
    SUPPORTED_LANGUAGES.forEach((language) => {
      const text = renderMessage(kind, SAMPLE[kind], language);
      assert.ok(text.length > 0, `${kind}/${language} is empty`);
      assert.doesNotMatch(text, /\{\{/, `${kind}/${language} left a placeholder`);
    });
  });
});

test('the kept rescue comment renders in every language with no placeholder left, with and without the number of checkpoints', () => {
  const kept = { situation: 'kept', issue: 1, run: 'http://r', assignee: 'a', rescue_branch: 'feature/1-x' };
  [{}, { checkpoints: 0 }, { checkpoints: 1 }, { checkpoints: 3 }, { rescue_branch: 'rescue/feature/1-x' }].forEach((extra) => {
    SUPPORTED_LANGUAGES.forEach((language) => {
      const text = renderMessage('run_no_outcome', { ...kept, ...extra }, language);
      assert.doesNotMatch(text, /\{\{|undefined|NaN/, `kept/${language}/${JSON.stringify(extra)} left a placeholder`);
      if (!extra.rescue_branch) assert.doesNotMatch(text, /from the start|desde el principio/);
    });
  });
});

test('the phrase that gives the reason of a replica is in English and Spanish, and the reason is quoted as written', () => {
  assert.equal(usagePhrase('en', 'replica_why', { why: 'one name below sonnet' }), ', because one name below sonnet');
  assert.equal(usagePhrase('es', 'replica_why', { why: 'one name below sonnet' }), ', porque one name below sonnet');
  assert.ok(USAGE_TEXT.en.replica_why && USAGE_TEXT.es.replica_why);
});

test('the build_failed comment renders in every language with no placeholder left, for a QA rejection and for each kind of stop', () => {
  const base = { assignee: 'a', issue: 1, title: 't', finding: 'f', branch: 'b' };
  [
    {},
    { reason: 'QA rejected after the retries' },
    { reason: 'branch already exists', branch_state: 'existing', recovery: 'fix' },
    { reason: 'run limit reached', branch_state: 'kept' },
    { reason: 'protected path in the diff', branch_state: 'unsafe' },
    { reason: 'a reason added to the skill later' },
  ].forEach((extra) => SUPPORTED_LANGUAGES.forEach((language) => {
    const text = renderMessage('build_failed', { ...base, ...extra }, language);
    assert.doesNotMatch(text, /\{\{|undefined/, `${language} ${JSON.stringify(extra)} left a placeholder`);
    const stop = extra.reason && extra.reason !== 'QA rejected after the retries';
    assert.equal(/QA still rejected|QA la rechazó/.test(text), !stop, `${language} ${JSON.stringify(extra)}`);
  }));
});
