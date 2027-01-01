// Hand-off messages. Implements the hand-off requirements of
// openspec/specs/issue-lifecycle/spec.md.
//
// A line is dropped when any of its {{placeholders}} has no value, so optional
// parts (riskiest area, due time, log link) simply disappear when unknown.
// Long values are shortened: long logs are linked, never embedded. What is missing and the next step line are never cut.

import { shortHash } from './issue-hash.mjs';
import { stalledMarker } from './stalled-marker.mjs';
import { commitMarker } from './qa-commit.mjs';
import { pickLanguage, SUPPORTED_LANGUAGES } from './language.mjs';
import { formatDuration } from './stages.mjs';
import { joinLimits, nextStep, nextStepPrefix, recoveryStep } from './next-step.mjs';
import { sharedWaitMarker } from './shared-wait.mjs';
import { FIX_KINDS, recordMarker } from './qa-record.mjs';
import { LENSES } from './phase-log.mjs';
import { quote } from './resume-check.mjs';

// Kept here as well so that existing imports keep working.
export { pickLanguage, SUPPORTED_LANGUAGES };

const MAX_VALUE_LENGTH = 400;
const MENTIONS = ['assignee', 'spec_writer', 'author', 'recipient', 'actor'];
const NOBODY = 'relevolocalnobody';

const REQUIRED = {
  built: ['assignee', 'issue', 'title', 'tasks_done', 'tasks_total', 'branch', 'scenarios'],
  build_failed: ['assignee', 'issue', 'title', 'finding', 'branch'],
  toolchain_missing: ['assignee', 'issue', 'title', 'tools', 'platform'],
  installed_missing: ['assignee', 'issue', 'title', 'paths', 'platform'],
  needs_spec: ['spec_writer', 'issue', 'title', 'missing'],
  changes_requested: ['author', 'issue', 'reviewer', 'summary'],
  needs_reviewer: ['spec_writer', 'issue', 'title', 'pr'],
  approved: ['recipient', 'issue', 'reviewer'],
  review_reminder: ['reviewer', 'issue', 'pr', 'hours'],
  review_escalation: ['spec_writer', 'issue', 'pr', 'reviewer', 'hours'],
  cloud_not_configured: ['actor', 'issue'],
  no_assignee: ['actor', 'issue'],
  assigned_for_build: ['actor', 'issue'],
  approval_record: ['fingerprint'],
  ready_denied: ['issue'],
  ready_denied_maintainer: ['issue'],
  urgent_denied: ['issue'],
  urgent_denied_maintainer: ['issue'],
  go_denied: ['issue'],
  go_denied_maintainer: ['issue'],
  go_needs_ready: ['issue'],
  go_building: ['issue'],
  go_already_built: ['issue', 'state'],
  go_use_fix: ['issue'],
  go_resume_stalled: ['issue'],
  approval_withdrawn: ['issue', 'edited'],
  approval_withdrawn_on_edit: ['issue', 'edited', 'editor'],
  blocked_notice: ['issue', 'title', 'blockers'],
  queued_capacity: ['issue', 'title', 'assignee', 'built', 'limit'],
  queued_agents: ['issue', 'title'],
  queued_shared_files: ['issue', 'title', 'file', 'other', 'hours'],
  fix_done: ['issue', 'title', 'summary', 'qa', 'commit', 'iteration', 'state'],
  fix_stopped: ['issue', 'iteration', 'run_started_at'],
  build_abandoned: ['issue'],
  ship_stopped: ['actor', 'issue', 'reasons'],
  ship_retry: ['actor', 'issue', 'reasons'],
  ship_not_approver: ['actor', 'issue'],
  ship_no_ci: ['actor', 'issue'],
  ship_needs_app: ['actor', 'issue', 'base'],
  ship_held: ['actor', 'issue', 'pr'],
  ship_no_head_ci: ['actor', 'issue', 'pr'],
  ship_done: ['issue', 'pr', 'base'],
  ship_failed: ['issue', 'run'],
  run_progress: ['phase', 'minutes'],
  run_progress_closed: [],
  local_progress: ['phase'],
  local_status: ['phase'],
  local_no_build: ['issue'],
  local_progress_off: [],
  local_rescued: ['issue', 'detail'],
  local_rescue_failed: ['issue', 'detail'],
  local_worktree_has_work: ['worktree', 'issue'],
  local_worktree_has_other_work: ['worktree'],
  local_resume_running: ['issue', 'minutes'],
  local_resume_no_state: ['issue'],
  local_resume_unknown: ['issue'],
  local_building: ['issue'],
  run_waiting: [],
  run_failed_early: ['issue', 'job_status', 'run'],
  run_no_outcome: ['situation', 'issue', 'run'],
  usage_limit_retry: ['issue', 'at', 'attempt', 'max', 'reason', 'run'],
  qa_passed: ['issue', 'commit'],
};

// The lifecycle state whose next step each message shows (see next-step.mjs, the only place that knows the commands).
const STATE_OF = {
  built: 'built',
  build_failed: 'build-failed',
  toolchain_missing: 'build-failed',
  installed_missing: 'build-failed',
  needs_spec: 'needs-spec',
  changes_requested: 'changes-requested',
  approved: 'pr-open',
};

export const CATALOG = {
  en: {
    built: [
      '@{{assignee}} #{{issue}} "{{title}}" is built ✅',
      '',
      'What happened: {{tasks_done}} of {{tasks_total}} tasks done, QA passed.',
      'Assumed, not confirmed: {{assumed}}',
      'Branch: {{branch}}',
      'Started ahead of the queue (urgent): you now have {{built_waiting}} built issues waiting for your review.',
      '{{shared_files_line}}',
      'Built from the issue text: {{issue_hash_short}}',
      'What to test: {{scenarios}} scenarios (checklist below)',
      'Riskiest area, check it first: {{risk}}',
      'Shared code touched: {{shared_code}}',
      'Inputs to confirm before you test: {{inputs_to_confirm}}',
      'Your next step: {{command}}',
      'Expected by: {{due}}',
      '{{qa_notes_line}}',
      '',
      '{{phase_lines}}',
      '{{wait_line}}',
      '',
      '{{checklist}}',
      '{{qa_notes_marker}}',
      '{{qa_record_marker}}',
      '{{qa_commit_marker}}',
    ],
    build_failed: [
      '@{{assignee}} #{{issue}} "{{title}}" {{headline}}',
      '',
      'What happened: {{happened}}',
      'Finding: {{finding}}{{location_suffix}}',
      '{{instance_note}}',
      '{{class_line}}',
      '{{contradiction_line}}',
      '{{stall_line}}',
      '{{branch_line}}',
      'Full QA report: {{log_url}}',
      '{{next_line}}',
      '{{stalled_marker}}',
      '{{fix_run_marker}}',
      '{{qa_record_marker}}',
    ],
    toolchain_missing: [
      '@{{assignee}} #{{issue}} "{{title}}" was not built: the runner has no {{tools}} ❌',
      '',
      'What happened: the build job checked the toolchain of platform {{platform}} before the agent started, and {{tools}} is not on the path of the runner. Nothing was built and no model turns were spent.',
      '{{next_line}}',
    ],
    installed_missing: [
      '@{{assignee}} #{{issue}} "{{title}}" was not built: the dependencies of platform {{platform}} are not installed ❌',
      '',
      'What happened: the build job checked platform {{platform}} before the agent started, and {{paths}} does not exist after the install step. Nothing was built and no model turns were spent.',
      '{{next_line}}',
    ],
    needs_spec: [
      '@{{spec_writer}} #{{issue}} "{{title}}" is back with you: the spec needs work',
      '',
      'What is missing:',
      '{{missing}}',
      '',
      '{{next_line}}',
    ],
    changes_requested: [
      '@{{author}} #{{issue}}: {{reviewer}} requested changes',
      '',
      'Summary: {{summary}}',
      'Full review: {{pr}}',
      'Your next step: {{command}}',
    ],
    approved: [
      '@{{recipient}} #{{issue}} was approved by {{reviewer}} ✅',
      '',
      'Pull request: {{pr}}',
      'Your next step: {{command}}',
      'Or apply the label {{ship_label}} to this issue: it ships on GitHub, with no local copy.',
    ],
    needs_reviewer: [
      '@{{spec_writer}} #{{issue}} "{{title}}" has no available reviewer',
      '',
      'Pull request: {{pr}}',
      'Your next step: assign a reviewer or ask someone to take it.',
    ],
    review_reminder: [
      '@{{reviewer}} reminder: #{{issue}} has been waiting for your review for {{hours}} hours',
      '',
      'Pull request: {{pr}}',
      'Your next step: review the pull request on GitHub: approve it or request changes.',
    ],
    review_escalation: [
      '@{{spec_writer}} #{{issue}} has waited {{hours}} hours without a review from @{{reviewer}}',
      '',
      'Pull request: {{pr}}',
      'Your next step: decide who reviews it.',
    ],
    cloud_not_configured: [
      '#{{issue}} is ready, but the cloud cannot build it: this repository has no model credential',
      '',
      '@{{actor}} your next step: run `/relevo:go {{issue}}` on your machine, or add the secret ANTHROPIC_API_KEY or CLAUDE_CODE_OAUTH_TOKEN so that the cloud can build it. The issue stays ready.',
    ],
    no_assignee: [
      '#{{issue}} was not started: it has no assignee and the person who asked for the build cannot be assigned',
      '',
      '@{{actor}} your next step: assign the issue to the person who will review it, then apply go or run `/relevo:go {{issue}}` on your machine. The approval stays.',
    ],
    assigned_for_build: [
      '#{{issue}} had no assignee, so it was assigned to @{{actor}}, who asked for the build. The approval stays.',
      '',
      'Nothing to do now: if another person should review it, change the assignee.',
    ],
    ready_denied: [
      '#{{issue}} was not built: only people with write access can approve an issue with ready, so the ready and go labels were removed',
      'Your next step: if it should be built, someone with write access approves it with the ready label.',
      'Applied by: @{{actor}}',
    ],
    ready_denied_maintainer: [
      '#{{issue}} was not built: this repository is public, so only maintainers can approve an issue with ready, and the ready and go labels were removed',
      'Your next step: if it should be built, a maintainer approves it with the ready label.',
      'Applied by: @{{actor}}',
    ],
    urgent_denied: [
      '#{{issue}}: the urgent label was removed because only people with write access can ask for an early start. The issue keeps its place in the queue.',
      'Nothing to do now: only the early start was refused, and the issue goes on as before.',
      'Applied by: @{{actor}}',
    ],
    urgent_denied_maintainer: [
      '#{{issue}}: the urgent label was removed because this repository is public, so only maintainers can ask for an early start. The issue keeps its place in the queue.',
      'Nothing to do now: only the early start was refused, and the issue goes on as before.',
      'Applied by: @{{actor}}',
    ],
    go_denied: [
      '#{{issue}} was not built: only people with write access can request a build, so the go label was removed. The issue stays ready.',
      'Your next step: someone with write access applies the go label, or runs `/relevo:go {{issue}}` on their machine.',
      'Applied by: @{{actor}}',
    ],
    go_denied_maintainer: [
      '#{{issue}} was not built: this repository is public, so only maintainers can request a build, and the go label was removed. The issue stays ready.',
      'Your next step: a maintainer applies the go label, or runs `/relevo:go {{issue}}` on their machine.',
      'Applied by: @{{actor}}',
    ],
    go_needs_ready: [
      '#{{issue}} was not built: the go label requests the build of an approved issue, and this one is not ready, so the label was removed.',
      'Your next step: when the text is complete, approve it with the ready label, then apply go again or run `/relevo:go {{issue}}` on your machine.',
      'Applied by: @{{actor}}',
    ],
    go_building: [
      '#{{issue}} is being built already, so the go label was removed. The build in progress was not touched.',
      '{{next_line}}',
      'Applied by: @{{actor}}',
    ],
    go_already_built: [
      '#{{issue}} is already built, so the go label was removed.',
      '{{next_line}}',
      'Applied by: @{{actor}}',
    ],
    go_use_fix: [
      '#{{issue}} failed and has a branch, so the go label was removed and nothing was built.',
      '{{next_line}}',
      'Applied by: @{{actor}}',
    ],
    go_resume_stalled: [
      '#{{issue}} was not resumed, so the go label was removed: the last resume stopped at a limit without finishing a task, and no limit is higher than it was.',
      '{{next_line}}',
      'Applied by: @{{actor}}',
    ],
    approval_record: [
      'Nothing to do now: Relevo recorded the title and body approved with ready (fingerprint {{fingerprint}}), so that go can tell whether they changed.',
    ],
    approval_withdrawn: [
      '#{{issue}} was not built: {{edited_phrase}} after it was approved, so the approval was withdrawn and the issue is a draft again',
      'Approved by: @{{approver}}',
      '',
      'Your next step: read the text again; when it is what should be built, approve it with ready, then apply go or run `/relevo:go {{issue}}` on your machine.',
    ],
    approval_withdrawn_on_edit: [
      '{{edit_line}}',
      '',
      'Your next step: read the text again; when it is what should be built, approve it with ready, then apply go or run `/relevo:go {{issue}}` on your machine.',
    ],
    blocked_notice: [
      '#{{issue}} "{{title}}" is blocked',
      '',
      'Waiting for {{blockers}} to be merged. It starts automatically when they are.',
      '{{urgent_note}}',
    ],
    queued_capacity: [
      '#{{issue}} "{{title}}" is queued',
      '',
      '{{assignee}} already has {{built}} built issues waiting for review (the limit is {{limit}}). It starts automatically when one of them is reviewed.',
      'Built issues waiting for review: {{built_issues}}',
    ],
    queued_agents: [
      '#{{issue}} "{{title}}" is queued',
      '',
      'The limit of concurrent agents is reached. It starts automatically when a run finishes.',
      'Running or starting now: {{active_text}}',
      'Ahead of it in the queue: {{ahead_text}}',
      'Recent builds: {{typical_text}}',
      'These figures are read when the issue is queued; they are not updated while it waits.',
    ],
    queued_shared_files: [
      '#{{issue}} "{{title}}" is queued',
      '',
      'It names `{{file}}`, which #{{other}} also names and has not been merged yet, so building both at once would conflict. It starts automatically when #{{other}} is merged, or after {{hours}} hours at the latest.',
      '{{wait_marker}}',
    ],
    build_abandoned: [
      '#{{issue}}: the last local build ended without saying so. Its work time and the hand-off time after it are not recorded.',
      'Your next step: if the command that found it stopped, run what it printed in its terminal.',
      '{{abandoned_marker}}',
    ],
    fix_stopped: [
      '#{{issue}}: fix iteration {{iteration}} ended with no commit and no push.',
      'Your next step: run `/relevo:fix {{issue}}` again. If its changes are still uncommitted in the folder, put them aside with `git stash -u` first, and never commit by hand what was refused.',
      '{{fix_run_marker}}',
    ],
    fix_done: [
      '#{{issue}} "{{title}}" fixed (iteration {{iteration}})',
      '',
      'What changed: {{summary}}',
      '{{kind_line}}',
      'QA: {{qa}}',
      'Commit: {{commit}}',
      '@{{recipient}} {{ask}}',
      '{{next_line}}',
      '{{fix_run_marker}}',
      '{{qa_record_marker}}',
      '{{qa_commit_marker}}',
    ],
    ship_stopped: [
      '@{{actor}} #{{issue}} was not shipped',
      '',
      'Why: {{reasons}}',
      'Nothing was merged and the issue keeps its state; the relevo:ship label was removed. Apply it again once this is solved, or run `/relevo:ship {{issue}}`.',
    ],
    ship_retry: [
      '@{{actor}} #{{issue}} was not shipped',
      '',
      'Why: {{reasons}}',
      'Nothing was merged and the issue keeps its state; the relevo:ship label was removed. Nothing has to change first: apply the label again to retry.',
    ],
    ship_not_approver: [
      '@{{actor}} #{{issue}} was not shipped: you did not approve this pull request',
      '',
      'An eligible person who did not approve has to say so in writing, and a label cannot. Run `/relevo:ship {{issue}}`, which asks you to confirm it, or ask {{approvers}} to apply the label. The label was removed.',
    ],
    ship_no_ci: [
      '@{{actor}} #{{issue}} was not shipped: no check ran on this pull request',
      '',
      'Nothing but the review vouches for this code, and the label cannot confirm that. Run `/relevo:ship {{issue}}`, which asks you, or set `review.ship_without_ci: true` in relevo.yml to let the label merge without checks. The label was removed.',
    ],
    ship_needs_app: [
      '@{{actor}} #{{issue}} was not shipped: {{base}} requires status checks',
      '',
      'The archive commit needs its own checks, and the workflow runs of a push made with the workflow token are held until a person approves them. Create a GitHub App for this repository and store its id and private key as the secrets RELEVO_SHIP_APP_ID and RELEVO_SHIP_APP_KEY (see docs/execution.md), or run `/relevo:ship {{issue}}`. Nothing was archived; the label was removed.',
    ],
    ship_held: [
      '@{{actor}} #{{issue}} was not shipped: workflow runs of this pull request are waiting for approval',
      '',
      'Your next step: have them approved by someone with write access.',
      '1. Open pull request {{pr}}.',
      '2. Select **Approve workflows to run**.',
      '3. Apply the relevo:ship label again when the checks pass.',
      'Before applying the label again, this also has to be solved: {{reasons}}',
      'Nothing was merged and the issue keeps its state; the relevo:ship label was removed.',
    ],
    ship_no_head_ci: [
      '@{{actor}} #{{issue}} was not shipped: no check ran on the commit that would be merged',
      '',
      'Your next step: close and reopen pull request {{pr}}, and apply the relevo:ship label again when the checks pass.',
      'The other way is `/relevo:ship {{issue}}`, which merges without checks only if you confirm it.',
      'Before applying the label again, this also has to be solved: {{reasons}}',
      'Nothing was merged and the issue keeps its state; the relevo:ship label was removed.',
    ],
    ship_done: [
      '#{{issue}} shipped ✅',
      '',
      'Pull request {{pr}} was squash-merged into {{base}} as {{commit}}.',
      'Applied by: @{{actor}}',
      '{{checks_note}}',
      'Nothing to do now: the issue is closed and its labels removed, so nothing is left to do for it. Promoting {{base}} to the release branch is a separate pull request.',
    ],
    run_progress: [
      'Relevo build in progress: {{phase_label}}{{attempt_suffix}}',
      'Tasks: {{tasks_done}} of {{tasks_total}}',
      'Group {{group}} of {{groups}}',
      'Running for {{minutes}} min',
      '{{next_line}}',
      '',
      'This comment is updated while the run lasts and is closed when it ends.',
    ],
    run_progress_closed: [
      '{{summary_line}}',
      'Run: {{run_url}}',
    ],
    local_progress: ['{{line}}'],
    local_status: ['{{line}}', '{{change_line}}', '{{end_line}}', '{{usage_line}}'],
    local_no_build: ['There is no local build of #{{issue}} on this machine.'],
    local_progress_off: ['The progress of this build is not available (its folder could not be made or read); the build runs as usual.'],
    local_rescued: ['The run of #{{issue}} was cut: {{detail}}. The issue is build-failed.', '{{next_line}}'],
    local_rescue_failed: ['The run of #{{issue}} was cut and its work was NOT saved: {{detail}}. Nothing was deleted: the worktree is kept as it is.'],
    local_worktree_has_work: ['{{worktree}} already exists and holds changes that are not committed: run go-local.mjs {{issue}} --resume, which saves that work before it continues.'],
    local_worktree_has_other_work: ['{{worktree}} already exists and holds changes that are not committed: commit or move that work and run it again.'],
    local_resume_running: ['#{{issue}} cannot be resumed: a build seems to be running (its last change was {{minutes}} min ago). Nothing was changed; try again when it has been quiet for more than 15 minutes or has ended.'],
    local_resume_no_state: ['#{{issue}} is a local build that has no state on this machine: it runs on another machine, or its folder is gone. Nothing was changed.'],
    local_resume_unknown: ['#{{issue}} cannot be resumed: its labels could not be read, or it is neither build-failed nor a local build. Nothing was changed, and no worktree was touched.'],
    local_building: ['#{{issue}} is already being built, so no agent was started and nothing was changed.', 'Its last change on this machine was {{minutes}} min ago: a build that was cut can be taken once it has been quiet for more than 15 minutes or has ended.'],
    run_waiting: [
      'Relevo build claimed: it waits for a runner',
      'The build starts as soon as a runner that can take it is free; nothing is lost while it waits, and the time it waits does not count against the limits of the run.',
      '',
      'This comment is updated when the build starts and is closed when it ends.',
    ],
    ship_failed: [
      '#{{issue}} was not shipped: the run ended without an outcome',
      '',
      '{{log_line}}',
      'When the cause is fixed, apply relevo:ship again: a specification already archived is not archived twice.',
    ],
    run_failed_early: ['{{body}}'],
    run_no_outcome: ['{{body}}'],
    usage_limit_retry: ['{{body}}', '', '{{marker}}'],
    qa_passed: ['#{{issue}} passed QA on commit {{commit_short}}', '{{qa_commit_marker}}'],
  },
  es: {
    built: [
      '@{{assignee}} #{{issue}} "{{title}}" está construida ✅',
      '',
      'Qué pasó: {{tasks_done}} de {{tasks_total}} tareas hechas, QA aprobado.',
      'Supuesto, sin confirmar: {{assumed}}',
      'Rama: {{branch}}',
      'Empezó antes que la cola (urgente): ahora tienes {{built_waiting}} issues construidos esperando tu revisión.',
      '{{shared_files_line}}',
      'Construida con el texto del issue: {{issue_hash_short}}',
      'Qué probar: {{scenarios}} escenarios (checklist abajo)',
      'Zona más riesgosa, revísala primero: {{risk}}',
      'Código compartido tocado: {{shared_code}}',
      'Insumos que debes confirmar antes de probar: {{inputs_to_confirm}}',
      'Tu siguiente paso: {{command}}',
      'Esperada para: {{due}}',
      '{{qa_notes_line}}',
      '',
      '{{phase_lines}}',
      '{{wait_line}}',
      '',
      '{{checklist}}',
      '{{qa_notes_marker}}',
      '{{qa_record_marker}}',
      '{{qa_commit_marker}}',
    ],
    build_failed: [
      '@{{assignee}} #{{issue}} "{{title}}" {{headline}}',
      '',
      'Qué pasó: {{happened}}',
      'Hallazgo: {{finding}}{{location_suffix}}',
      '{{instance_note}}',
      '{{class_line}}',
      '{{contradiction_line}}',
      '{{stall_line}}',
      '{{branch_line}}',
      'Reporte completo de QA: {{log_url}}',
      '{{next_line}}',
      '{{stalled_marker}}',
      '{{fix_run_marker}}',
      '{{qa_record_marker}}',
    ],
    toolchain_missing: [
      '@{{assignee}} #{{issue}} "{{title}}" no se construyó: el runner no tiene {{tools}} ❌',
      '',
      'Qué pasó: el job de build comprobó el toolchain de la plataforma {{platform}} antes de que empezara el agente, y {{tools}} no está en el path del runner. No se construyó nada y no se gastó ningún turno del modelo.',
      '{{next_line}}',
    ],
    installed_missing: [
      '@{{assignee}} #{{issue}} "{{title}}" no se construyó: las dependencias de la plataforma {{platform}} no están instaladas ❌',
      '',
      'Qué pasó: el job de build revisó la plataforma {{platform}} antes de que empezara el agente, y {{paths}} no existe después del paso de instalación. No se construyó nada y no se gastó ningún turno del modelo.',
      '{{next_line}}',
    ],
    needs_spec: [
      '@{{spec_writer}} #{{issue}} "{{title}}" regresa contigo: la spec necesita trabajo',
      '',
      'Qué falta:',
      '{{missing}}',
      '',
      '{{next_line}}',
    ],
    changes_requested: [
      '@{{author}} #{{issue}}: {{reviewer}} pidió cambios',
      '',
      'Resumen: {{summary}}',
      'Revisión completa: {{pr}}',
      'Tu siguiente paso: {{command}}',
    ],
    approved: [
      '@{{recipient}} #{{issue}} fue aprobada por {{reviewer}} ✅',
      '',
      'Pull request: {{pr}}',
      'Tu siguiente paso: {{command}}',
      'O pon la etiqueta {{ship_label}} a este issue: se fusiona en GitHub, sin copia local.',
    ],
    needs_reviewer: [
      '@{{spec_writer}} #{{issue}} "{{title}}" no tiene revisor disponible',
      '',
      'Pull request: {{pr}}',
      'Tu siguiente paso: asigna un revisor o pide que alguien lo tome.',
    ],
    review_reminder: [
      '@{{reviewer}} recordatorio: #{{issue}} lleva {{hours}} horas esperando tu revisión',
      '',
      'Pull request: {{pr}}',
      'Tu siguiente paso: revisa el pull request en GitHub: apruébalo o pide cambios.',
    ],
    review_escalation: [
      '@{{spec_writer}} #{{issue}} lleva {{hours}} horas sin revisión de @{{reviewer}}',
      '',
      'Pull request: {{pr}}',
      'Tu siguiente paso: decide quién lo revisa.',
    ],
    cloud_not_configured: [
      '#{{issue}} está listo, pero la nube no puede construirlo: este repositorio no tiene una credencial del modelo',
      '',
      '@{{actor}} tu siguiente paso: ejecuta `/relevo:go {{issue}}` en tu máquina, o agrega el secreto ANTHROPIC_API_KEY o CLAUDE_CODE_OAUTH_TOKEN para que la nube pueda construirlo. El issue sigue en ready.',
    ],
    no_assignee: [
      '#{{issue}} no se inició: no tiene responsable y no se puede asignar a quien pidió el build',
      '',
      '@{{actor}} tu siguiente paso: asigna el issue a quien lo va a revisar y luego pon go o ejecuta `/relevo:go {{issue}}` en tu máquina. La aprobación sigue.',
    ],
    assigned_for_build: [
      '#{{issue}} no tenía responsable, así que se asignó a @{{actor}}, que pidió el build. La aprobación sigue.',
      '',
      'Nada que hacer ahora: si lo va a revisar otra persona, cambia el responsable.',
    ],
    ready_denied: [
      '#{{issue}} no se construyó: solo quienes tienen acceso de escritura pueden aprobar un issue con ready, así que se quitaron las etiquetas ready y go',
      'Tu siguiente paso: si hay que construirlo, alguien con acceso de escritura lo aprueba con la etiqueta ready.',
      'Aplicada por: @{{actor}}',
    ],
    ready_denied_maintainer: [
      '#{{issue}} no se construyó: este repositorio es público, así que solo quienes mantienen el proyecto pueden aprobar un issue con ready, y se quitaron las etiquetas ready y go',
      'Tu siguiente paso: si hay que construirlo, quien mantiene el proyecto lo aprueba con la etiqueta ready.',
      'Aplicada por: @{{actor}}',
    ],
    urgent_denied: [
      '#{{issue}}: se quitó la etiqueta de urgente porque solo quienes tienen acceso de escritura pueden pedir un inicio anticipado. El issue conserva su lugar en la cola.',
      'Nada que hacer ahora: solo se rechazó el inicio anticipado, y el issue sigue como antes.',
      'Aplicada por: @{{actor}}',
    ],
    urgent_denied_maintainer: [
      '#{{issue}}: se quitó la etiqueta de urgente porque este repositorio es público, así que solo quienes mantienen el proyecto pueden pedir un inicio anticipado. El issue conserva su lugar en la cola.',
      'Nada que hacer ahora: solo se rechazó el inicio anticipado, y el issue sigue como antes.',
      'Aplicada por: @{{actor}}',
    ],
    go_denied: [
      '#{{issue}} no se construyó: solo quienes tienen acceso de escritura pueden pedir un build, así que se quitó la etiqueta go. El issue sigue en ready.',
      'Tu siguiente paso: alguien con acceso de escritura pone la etiqueta go, o ejecuta `/relevo:go {{issue}}` en su máquina.',
      'Aplicada por: @{{actor}}',
    ],
    go_denied_maintainer: [
      '#{{issue}} no se construyó: este repositorio es público, así que solo quienes mantienen el proyecto pueden pedir un build, y se quitó la etiqueta go. El issue sigue en ready.',
      'Tu siguiente paso: quien mantiene el proyecto pone la etiqueta go, o ejecuta `/relevo:go {{issue}}` en su máquina.',
      'Aplicada por: @{{actor}}',
    ],
    go_needs_ready: [
      '#{{issue}} no se construyó: la etiqueta go pide el build de un issue aprobado, y este no está en ready, así que se quitó la etiqueta.',
      'Tu siguiente paso: cuando el texto esté completo, apruébalo con la etiqueta ready y luego vuelve a poner go o ejecuta `/relevo:go {{issue}}` en tu máquina.',
      'Aplicada por: @{{actor}}',
    ],
    go_building: [
      '#{{issue}} ya se está construyendo, así que se quitó la etiqueta go. El build en curso no se tocó.',
      '{{next_line}}',
      'Aplicada por: @{{actor}}',
    ],
    go_already_built: [
      '#{{issue}} ya está construido, así que se quitó la etiqueta go.',
      '{{next_line}}',
      'Aplicada por: @{{actor}}',
    ],
    go_use_fix: [
      '#{{issue}} falló y tiene rama, así que se quitó la etiqueta go y no se construyó nada.',
      '{{next_line}}',
      'Aplicada por: @{{actor}}',
    ],
    go_resume_stalled: [
      '#{{issue}} no se reanudó, así que se quitó la etiqueta go: la última reanudación se detuvo en un límite sin terminar ninguna tarea, y ningún límite es mayor que antes.',
      '{{next_line}}',
      'Aplicada por: @{{actor}}',
    ],
    approval_record: [
      'Nada que hacer ahora: Relevo registró el título y la descripción aprobados con ready (huella {{fingerprint}}), para que go pueda saber si cambiaron.',
    ],
    approval_withdrawn: [
      '#{{issue}} no se construyó: {{edited_phrase}} después de que se aprobara, así que la aprobación se retiró y el issue vuelve a ser un borrador',
      'Aprobado por: @{{approver}}',
      '',
      'Tu siguiente paso: vuelve a leer el texto; cuando sea lo que hay que construir, apruébalo con ready y luego pon go o ejecuta `/relevo:go {{issue}}` en tu máquina.',
    ],
    approval_withdrawn_on_edit: [
      '{{edit_line}}',
      '',
      'Tu siguiente paso: vuelve a leer el texto; cuando sea lo que hay que construir, apruébalo con ready y luego pon go o ejecuta `/relevo:go {{issue}}` en tu máquina.',
    ],
    blocked_notice: [
      '#{{issue}} "{{title}}" está bloqueado',
      '',
      'Espera a que se fusionen {{blockers}}. Empieza solo cuando lo estén.',
      '{{urgent_note}}',
    ],
    queued_capacity: [
      '#{{issue}} "{{title}}" está en cola',
      '',
      '{{assignee}} ya tiene {{built}} issues construidos esperando revisión (el límite es {{limit}}). Empieza solo cuando se revise uno.',
      'Issues construidos esperando revisión: {{built_issues}}',
    ],
    queued_agents: [
      '#{{issue}} "{{title}}" está en cola',
      '',
      'Se alcanzó el límite de agentes simultáneos. Empieza solo cuando termine una ejecución.',
      'En ejecución o por arrancar ahora: {{active_text}}',
      'Delante en la cola: {{ahead_text}}',
      'Construcciones recientes: {{typical_text}}',
      'Estas cifras se leen cuando el issue entra en la cola; no se actualizan mientras espera.',
    ],
    queued_shared_files: [
      '#{{issue}} "{{title}}" está en cola',
      '',
      'Nombra `{{file}}`, que #{{other}} también nombra y aún no se fusionó, así que construir los dos a la vez generaría un conflicto. Empieza solo cuando se fusione #{{other}}, o como máximo pasadas {{hours}} horas.',
      '{{wait_marker}}',
    ],
    build_abandoned: [
      '#{{issue}}: el último build local terminó sin avisar. Su tiempo de trabajo y el de relevo posterior no quedan registrados.',
      'Tu siguiente paso: si el comando que lo detectó se detuvo, ejecuta lo que indicó en su terminal.',
      '{{abandoned_marker}}',
    ],
    fix_stopped: [
      '#{{issue}}: la iteración {{iteration}} del fix terminó sin commit y sin push.',
      'Tu siguiente paso: ejecuta `/relevo:fix {{issue}}` otra vez. Si sus cambios siguen sin commit en la carpeta, apártalos antes con `git stash -u`, y nunca hagas commit a mano de lo que se rechazó.',
      '{{fix_run_marker}}',
    ],
    fix_done: [
      '#{{issue}} "{{title}}" corregido (iteración {{iteration}})',
      '',
      'Qué cambió: {{summary}}',
      '{{kind_line}}',
      'QA: {{qa}}',
      'Commit: {{commit}}',
      '@{{recipient}} {{ask}}',
      '{{next_line}}',
      '{{fix_run_marker}}',
      '{{qa_record_marker}}',
      '{{qa_commit_marker}}',
    ],
    ship_stopped: [
      '@{{actor}} #{{issue}} no se fusionó',
      '',
      'Por qué: {{reasons}}',
      'No se fusionó nada y el issue conserva su estado; se quitó la etiqueta relevo:ship. Vuelve a ponerla cuando esté resuelto, o ejecuta `/relevo:ship {{issue}}`.',
    ],
    ship_retry: [
      '@{{actor}} #{{issue}} no se fusionó',
      '',
      'Por qué: {{reasons}}',
      'No se fusionó nada y el issue conserva su estado; se quitó la etiqueta relevo:ship. Nada tiene que cambiar antes: vuelve a poner la etiqueta para reintentar.',
    ],
    ship_not_approver: [
      '@{{actor}} #{{issue}} no se fusionó: tú no aprobaste este pull request',
      '',
      'Quien es elegible pero no aprobó tiene que decirlo por escrito, y una etiqueta no puede. Ejecuta `/relevo:ship {{issue}}`, que te pide confirmarlo, o pide a {{approvers}} que ponga la etiqueta. Se quitó la etiqueta.',
    ],
    ship_no_ci: [
      '@{{actor}} #{{issue}} no se fusionó: no corrió ningún check en este pull request',
      '',
      'Solo la revisión respalda este código, y la etiqueta no puede confirmarlo. Ejecuta `/relevo:ship {{issue}}`, que te lo pregunta, o pon `review.ship_without_ci: true` en relevo.yml para que la etiqueta fusione sin checks. Se quitó la etiqueta.',
    ],
    ship_needs_app: [
      '@{{actor}} #{{issue}} no se fusionó: {{base}} exige status checks',
      '',
      'El commit del archivo necesita sus propios checks, y las ejecuciones de workflows de un push hecho con el token del workflow quedan retenidas hasta que una persona las aprueba. Crea una GitHub App para este repositorio y guarda su id y su clave privada como los secrets RELEVO_SHIP_APP_ID y RELEVO_SHIP_APP_KEY (ver docs/execution.es.md), o ejecuta `/relevo:ship {{issue}}`. No se archivó nada; se quitó la etiqueta.',
    ],
    ship_held: [
      '@{{actor}} #{{issue}} no se fusionó: hay ejecuciones de workflows de este pull request esperando aprobación',
      '',
      'Tu siguiente paso: que las apruebe alguien con permiso de escritura.',
      '1. Abre el pull request {{pr}}.',
      '2. Selecciona **Approve workflows to run**.',
      '3. Vuelve a poner la etiqueta relevo:ship cuando los checks pasen.',
      'Antes de volver a poner la etiqueta, también hay que resolver esto: {{reasons}}',
      'No se fusionó nada y el issue conserva su estado; se quitó la etiqueta relevo:ship.',
    ],
    ship_no_head_ci: [
      '@{{actor}} #{{issue}} no se fusionó: no corrió ningún check en el commit que se fusionaría',
      '',
      'Tu siguiente paso: cierra y vuelve a abrir el pull request {{pr}}, y vuelve a poner la etiqueta relevo:ship cuando los checks pasen.',
      'La otra opción es `/relevo:ship {{issue}}`, que fusiona sin checks solo si lo confirmas.',
      'Antes de volver a poner la etiqueta, también hay que resolver esto: {{reasons}}',
      'No se fusionó nada y el issue conserva su estado; se quitó la etiqueta relevo:ship.',
    ],
    ship_done: [
      '#{{issue}} fusionada ✅',
      '',
      'El pull request {{pr}} se fusionó con squash en {{base}} como {{commit}}.',
      'La pidió: @{{actor}}',
      '{{checks_note}}',
      'Nada que hacer ahora: el issue está cerrado y sin etiquetas, así que no queda nada por hacer en él. Promover {{base}} a la rama de release es un pull request aparte.',
    ],
    run_progress: [
      'Construcción de Relevo en curso: {{phase_label}}{{attempt_suffix}}',
      'Tareas: {{tasks_done}} de {{tasks_total}}',
      'Grupo {{group}} de {{groups}}',
      'Lleva {{minutes}} min',
      '{{next_line}}',
      '',
      'Este comentario se actualiza mientras dura la ejecución y se cierra al terminar.',
    ],
    run_progress_closed: [
      '{{summary_line}}',
      'Ejecución: {{run_url}}',
    ],
    local_progress: ['{{line}}'],
    local_status: ['{{line}}', '{{change_line}}', '{{end_line}}', '{{usage_line}}'],
    local_no_build: ['No hay una construcción local de #{{issue}} en esta máquina.'],
    local_progress_off: ['El progreso de esta construcción no está disponible (no se pudo crear o leer su carpeta); la construcción sigue como siempre.'],
    local_rescued: ['La ejecución de #{{issue}} se cortó: {{detail}}. El issue queda en build-failed.', '{{next_line}}'],
    local_rescue_failed: ['La ejecución de #{{issue}} se cortó y su trabajo NO se guardó: {{detail}}. No se borró nada: el worktree queda como está.'],
    local_worktree_has_work: ['{{worktree}} ya existe y tiene cambios sin commitear: ejecuta go-local.mjs {{issue}} --resume, que guarda ese trabajo antes de continuar.'],
    local_worktree_has_other_work: ['{{worktree}} ya existe y tiene cambios sin commitear: commitea o mueve ese trabajo y ejecútalo de nuevo.'],
    local_resume_running: ['#{{issue}} no se puede reanudar: parece que una construcción está en marcha (su último cambio fue hace {{minutes}} min). No se cambió nada; vuelve a intentarlo cuando lleve más de 15 minutos quieta o haya terminado.'],
    local_resume_no_state: ['#{{issue}} es una construcción local sin estado en esta máquina: corre en otra máquina o su carpeta ya no existe. No se cambió nada.'],
    local_resume_unknown: ['#{{issue}} no se puede reanudar: no se pudieron leer sus etiquetas, o no está en build-failed ni es una construcción local. No se cambió nada y no se tocó ningún worktree.'],
    local_building: ['#{{issue}} ya se está construyendo, así que no se arrancó ningún agente y no se cambió nada.', 'Su último cambio en esta máquina fue hace {{minutes}} min: una construcción cortada se puede tomar cuando lleve más de 15 minutos quieta o haya terminado.'],
    run_waiting: [
      'Construcción de Relevo reclamada: espera un runner',
      'La construcción empieza en cuanto un runner que pueda tomarla esté libre; no se pierde nada mientras espera, y el tiempo de espera no cuenta contra los límites de la ejecución.',
      '',
      'Este comentario se actualiza cuando empieza la construcción y se cierra al terminar.',
    ],
    ship_failed: [
      '#{{issue}} no se fusionó: la ejecución terminó sin resultado',
      '',
      '{{log_line}}',
      'Cuando la causa esté resuelta, vuelve a poner relevo:ship: una especificación ya archivada no se archiva dos veces.',
    ],
    run_failed_early: ['{{body}}'],
    run_no_outcome: ['{{body}}'],
    usage_limit_retry: ['{{body}}', '', '{{marker}}'],
    qa_passed: ['#{{issue}} pasó QA en el commit {{commit_short}}', '{{qa_commit_marker}}'],
  },
};

// The phrases of the usage comment that `run-usage.mjs` composes (the sentence has many optional parts, so it is built there from
// these). The same rules as the catalog: both languages have the same keys and placeholders, a missing one falls back to English,
// and tests/messages-language.test.mjs fails the build of Relevo when they differ.
export const USAGE_TEXT = {
  en: {
    unknown_no_log: 'The usage of this run is unknown: the agent left no execution log. Run: {{run}}',
    unknown_no_result: 'The usage of this run is unknown: its execution log has no usage figures, which is what a run that was cut leaves. Run: {{run}}',
    used: 'This run used {{parts}}.',
    turn_one: '{{n}} turn',
    turn_many: '{{n}} turns',
    by_subagents: ' ({{n}} by subagents)',
    cost: 'about ${{cost}}',
    notional: ' (notional: a subscription is not billed per run)',
    tokens: '{{n}} tokens',
    cached: ' (plus {{n}} from the cache)',
    went_past: ' It went past {{limit}} ({{max}}) with {{used}}{{why}}.',
    subagents_not_stopped: ': the runner counts only the turns of the main agent, so the turns of the subagents were not stopped',
    by_agent: ' By agent: {{list}}.',
    minutes: ', {{n}} min',
    agent_cost: ', about ${{cost}}',
    agent_tokens: ', {{n}} tokens',
    by_replicas: ' Replicas: {{list}}.',
    replica_item: '{{id}}{{model}} {{attempts}}, {{turns}}{{cost}}{{why}}',
    replica_why: ', because {{why}}',
    attempt_one: '{{n}} attempt',
    attempt_many: '{{n}} attempts',
    replicas_total: ' Replicas together about ${{replicas}}, the rest of the run about ${{rest}}.',
    by_model: ' Cost by model: {{list}}.',
    developer: 'developer',
    lens: '{{role}} lens',
    models_chosen: ' Models chosen: {{list}}.',
    plan_notes: ' Notes on the plan: {{list}}.',
    raised: ' The developer went up on a retry: {{list}}.',
    raised_item: '{{from}} to {{to}} on attempt {{attempt}} ({{reason}})',
    gate_red: 'the gate was red',
    qa_rejected: 'QA rejected',
    by_check: ' Checks of the gate: {{list}}.',
    check_reused: '{{name}} reused ({{original}}s when it ran)',
    check_seconds: '{{name}} {{seconds}}s',
    by_quota: ' Quota: {{list}}.',
    run_by: 'Run by {{login}}.',
    report_title: 'Build report',
    report_so_far: 'So far: {{parts}}.',
    report_attempts: 'Attempts: {{list}}.',
    report_attempt_item: 'attempt {{n}}: {{result}}',
    report_result_running: 'in progress',
    report_result_ok: 'finished',
    report_result_failed: 'failed (status {{status}})',
    report_result_interrupted: 'interrupted, with no end recorded',
    report_all_attempts: 'All {{n}} attempts together:',
    report_local_note: 'This was a local build run by {{login}}, not a cloud run.',
    report_local_note_anonymous: 'This was a local build, not a cloud run.',
    report_usage_unknown: 'The usage of this run is unknown: the runner reported none.',
    report_edited: 'Last edit: {{at}}.',
    report_off: 'The Build report could not be published on the issue ({{why}}); the build goes on and the next change tries again.',
    window_five_hour: 'the 5-hour window',
    window_seven_day: 'the weekly window',
    window_other: 'the {{type}} window',
    quota_at: 'at {{pct}} %',
    quota_moved: 'went from {{before}} % to {{after}} %',
    quota_resets: ' (resets {{at}})',
  },
  es: {
    unknown_no_log: 'El uso de esta ejecución se desconoce: el agente no dejó registro de ejecución. Ejecución: {{run}}',
    unknown_no_result: 'El uso de esta ejecución se desconoce: su registro de ejecución no tiene cifras de uso, que es lo que deja una ejecución cortada. Ejecución: {{run}}',
    used: 'Esta ejecución usó {{parts}}.',
    turn_one: '{{n}} turno',
    turn_many: '{{n}} turnos',
    by_subagents: ' ({{n}} de subagentes)',
    cost: 'unos ${{cost}}',
    notional: ' (nocional: una suscripción no se factura por ejecución)',
    tokens: '{{n}} tokens',
    cached: ' (más {{n}} de la caché)',
    went_past: ' Superó {{limit}} ({{max}}) con {{used}}{{why}}.',
    subagents_not_stopped: ': el runner cuenta solo los turnos del agente principal, así que los turnos de los subagentes no se detuvieron',
    by_agent: ' Por agente: {{list}}.',
    minutes: ', {{n}} min',
    agent_cost: ', unos ${{cost}}',
    agent_tokens: ', {{n}} tokens',
    by_replicas: ' Réplicas: {{list}}.',
    replica_item: '{{id}}{{model}} {{attempts}}, {{turns}}{{cost}}{{why}}',
    replica_why: ', porque {{why}}',
    attempt_one: '{{n}} intento',
    attempt_many: '{{n}} intentos',
    replicas_total: ' Las réplicas juntas, unos ${{replicas}}; el resto de la ejecución, unos ${{rest}}.',
    by_model: ' Costo por modelo: {{list}}.',
    developer: 'desarrollador',
    lens: 'lente {{role}}',
    models_chosen: ' Modelos elegidos: {{list}}.',
    plan_notes: ' Notas sobre el plan: {{list}}.',
    raised: ' El desarrollador subió de modelo en un reintento: {{list}}.',
    raised_item: '{{from}} a {{to}} en el intento {{attempt}} ({{reason}})',
    gate_red: 'la puerta estaba en rojo',
    qa_rejected: 'QA la rechazó',
    by_check: ' Checks de la puerta: {{list}}.',
    check_reused: '{{name}} reutilizado ({{original}}s cuando corrió)',
    check_seconds: '{{name}} {{seconds}}s',
    by_quota: ' Cuota: {{list}}.',
    run_by: 'Ejecutado por {{login}}.',
    report_title: 'Informe de construcción',
    report_so_far: 'Hasta ahora: {{parts}}.',
    report_attempts: 'Intentos: {{list}}.',
    report_attempt_item: 'intento {{n}}: {{result}}',
    report_result_running: 'en curso',
    report_result_ok: 'terminó',
    report_result_failed: 'falló (estado {{status}})',
    report_result_interrupted: 'interrumpido, sin fin registrado',
    report_all_attempts: 'Los {{n}} intentos juntos:',
    report_local_note: 'Esta fue una construcción local de {{login}}, no una ejecución en la nube.',
    report_local_note_anonymous: 'Esta fue una construcción local, no una ejecución en la nube.',
    report_usage_unknown: 'El uso de esta ejecución se desconoce: el ejecutor no informó ninguno.',
    report_edited: 'Última edición: {{at}}.',
    report_off: 'No se pudo publicar el informe de construcción en el issue ({{why}}); la construcción sigue y el próximo cambio lo intenta de nuevo.',
    window_five_hour: 'la ventana de 5 horas',
    window_seven_day: 'la ventana semanal',
    window_other: 'la ventana {{type}}',
    quota_at: 'en {{pct}} %',
    quota_moved: 'pasó de {{before}} % a {{after}} %',
    quota_resets: ' (se restablece {{at}})',
  },
};

/** A time (milliseconds since the epoch) as `2026-11-12 18:30 UTC`: the same in every language. */
export function formatUtc(ms) {
  return `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** The phrase `key` of the usage comment in `language`, with its {{placeholders}} filled; English when the language lacks it. */
export function usagePhrase(language, key, vars = {}) {
  const text = USAGE_TEXT[pickLanguage(language)]?.[key] ?? USAGE_TEXT.en[key];
  if (text === undefined) throw new Error(`unknown usage phrase "${key}"`);
  return text.replace(/\{\{(\w+)\}\}/g, (_, n) => String(vars[n] ?? ''));
}

export const MESSAGE_KINDS = Object.keys(REQUIRED);

// ", N of M tasks are done" for the work that was kept, when the numbers are known.
function tasksInfo(values, es) {
  if (!present(values.tasks_done) || !present(values.tasks_total)) return '';
  return es ? ` (${values.tasks_done} de ${values.tasks_total} tareas hechas)` : ` (${values.tasks_done} of ${values.tasks_total} tasks done)`;
}

// The stops that keep work without a rejection by QA as their reason.
const UNJUDGED = new Set(['run limit reached', 'tasks left unfinished']);

// Whether a lens gave a verdict in the run. The QA record holds the rounds that were added up (a red gate never reached the lenses);
// `lens_verdict` says that a report arrived which no round holds, or that the run has no record to read.
const lensJudged = (values) => isTrue(values.lens_verdict) || Boolean(values.qa_record?.rounds?.some((r) => r.gate === 'green'));

// The next step of a build_failed message when no recovery is given: what the branch holds decides it. When nothing was pushed
// (`unsafe`, `not_pushed` or the older `pushed: false`) there is no branch to fix, so the issue is built again.
function buildFailedReason(values) {
  // A build that stopped at a limit with its work kept was not rejected by anyone: it is continued. A resume that finished no task is not.
  if (values.branch_state === 'kept' && UNJUDGED.has(values.reason)) return isTrue(values.stalled) ? 'stalled' : 'resume';
  if (values.branch_state === 'kept') return 'kept';
  // A branch that was there before this run is not this run's to judge: `go` with no flag chooses.
  if (values.branch_state === 'existing') return 'choose';
  const state = values.branch_state ?? (values.pushed === false ? 'unsafe' : 'pushed');
  return state === 'unsafe' || state === 'not_pushed' ? 'rebuild' : 'fix';
}

// Variants whose command is a recovery: another one replaces the line.
const OWN_COMMAND = new Set(['choose', 'fix', 'kept', 'resume', 'stalled', 'input', 'partial', 'delete-branch', 'stranded']);

// With `decided`, a variant keeps its explanation when it ends with that command.
function decidedLine({ decided, step, line, issue }) {
  if (!decided) return line;
  if (OWN_COMMAND.has(step.reason)) {
    // This comment's own stall is not on the issue yet: the recovery reads a resume.
    if (step.reason === 'stalled' && ['resume', 'raise-limit'].includes(decided.kind)) return line;
    return decided.command !== null && decided.command === step.command ? line : decided.line;
  }
  if (step.reason === 'rebuild' && decided.kind !== 'rebuild' && decided.kind !== 'resume') return decided.line;
  // The others explain what a person does first, and name the command inside the explanation.
  const go = new RegExp(`/relevo:go ${issue}(?!\\d| --)`, 'g');
  if (decided.command !== null && new RegExp(`${decided.command}(?!\\d| --)`).test(line)) return line;
  if (decided.command?.startsWith('/relevo:go ') && go.test(line)) return line.replace(go, decided.command);
  return decided.line;
}

// The failures that the commit guard ends, not QA: the comment must not say that QA rejected the work. Only the protected path
// is covered (issue #119); another refusal of the guard is one more entry here.
const POLICY_STOPS = {
  'protected path in the diff': {
    next: 'protected',
    en: 'an unattended run cannot edit a protected path, so the commit was refused and nothing was pushed; QA did not reject the work',
    es: 'una corrida sin supervisión no puede editar una ruta protegida, así que se rechazó el commit y no se subió nada; QA no rechazó el trabajo',
    // A files project has no remote to push to.
    files: {
      en: 'an unattended run cannot edit a protected path, so the commit was refused; QA did not reject the work',
      es: 'una corrida sin supervisión no puede editar una ruta protegida, así que se rechazó el commit; QA no rechazó el trabajo',
    },
  },
};
// A refused checkpoint after earlier checkpoints were pushed: the branch holds code, so "nothing was pushed" would be false.
const partialPush = (values) => (values.branch_state ?? (values.pushed === false ? 'unsafe' : 'pushed')) === 'unsafe' && present(values.pushed_groups);
// The same with checkpoints on the branch and no group complete in them: the skill says so with `partial_work: true`.
const partialWork = (values) => (values.branch_state ?? (values.pushed === false ? 'unsafe' : 'pushed')) === 'unsafe' && isTrue(values.partial_work) && !partialPush(values);
const policyStop = (values) => (partialPush(values) || partialWork(values) ? null : POLICY_STOPS[values.reason] ?? null);

// The first checkpoint of a local build was refused (nothing was pushed) and its work is kept, uncommitted, in the worktree of the run: the skill says
// so with `stranded: true`. `--resume` adopts that work, so the comment sends the person there instead of to a rebuild.
const strandedPush = (values) => isTrue(values.stranded) && (values.branch_state ?? (values.pushed === false ? 'unsafe' : 'pushed')) === 'unsafe' && !partialPush(values) && !partialWork(values);
// What the person does depends on what was refused: a path that `Allow-paths:` can allow, a protected path, or a file that is never adopted.
const strandedReason = (values) => (present(values.allow_line) ? 'stranded' : /protected path/.test(String(values.refused_reason ?? values.reason ?? '')) ? 'stranded-protected' : 'stranded-never');

// The branch line of a first refused checkpoint with the work kept: the branch was not pushed, the files stay in the worktree, and the path and its line.
function strandedLine(values, es, files) {
  const refusal = files
    ? (es ? `El primer checkpoint de la rama ${values.branch} fue rechazado` : `The first checkpoint of the branch ${values.branch} was refused`)
    : (es ? `La rama ${values.branch} NO se subió: el primer checkpoint fue rechazado` : `The branch ${values.branch} was NOT pushed: the first checkpoint was refused`);
  const head = es
    ? `${refusal} y su trabajo sigue sin commit en el worktree de la ejecución, donde se conserva. El estado no avanzó y no se abrió ningún pull request.`
    : `${refusal} and its work stays uncommitted in the worktree of the run, where it is kept. The state did not advance and no pull request was opened.`;
  const path = present(values.refused_path)
    ? (es ? `\nRuta rechazada: ${values.refused_path}${present(values.refused_reason) ? ` (${values.refused_reason})` : ''}.` : `\nRefused path: ${values.refused_path}${present(values.refused_reason) ? ` (${values.refused_reason})` : ''}.`)
    : '';
  const allow = present(values.allow_line)
    ? (es ? `\nPara permitirla, añade esta línea al issue: ${values.allow_line}` : `\nTo allow it, add this line to the issue: ${values.allow_line}`)
    : '';
  return `${head}${path}${allow}`;
}

// The branch line when checkpoints hold part of the work and no group is complete.
function partialWorkLine(values, es, files) {
  const head = es
    ? `La rama ${values.branch} tiene parte del trabajo ${files ? 'confirmado' : 'subido'} como checkpoints, sin ningún grupo completo; el último commit fue rechazado y sus archivos siguen sin commit en el worktree de la ejecución. El estado no avanzó y no se abrió ningún pull request.`
    : `The branch ${values.branch} has partial work ${files ? 'committed' : 'pushed'} as checkpoints, with no group complete; the last commit was refused and its files stay uncommitted in the worktree of the run. The state did not advance and no pull request was opened.`;
  const path = present(values.refused_path)
    ? (es ? `\nRuta rechazada: ${values.refused_path}${present(values.refused_reason) ? ` (${values.refused_reason})` : ''}.` : `\nRefused path: ${values.refused_path}${present(values.refused_reason) ? ` (${values.refused_reason})` : ''}.`)
    : '';
  const allow = present(values.allow_line)
    ? (es ? `\nPara permitirla, añade esta línea al issue: ${values.allow_line}` : `\nTo allow it, add this line to the issue: ${values.allow_line}`)
    : '';
  return `${head}${path}${allow}`;
}

// The branch line of a partial push: which groups are on the branch and which one was refused, with the path and the line that allows it.
function partialLine(values, es, files) {
  const of = present(values.of_groups) ? (es ? ` de ${values.of_groups}` : ` of ${values.of_groups}`) : '';
  const refused = present(values.refused_group) ? (es ? `el grupo ${values.refused_group}` : `group ${values.refused_group}`) : (es ? 'el grupo siguiente' : 'the next group');
  const [saved, notSaved] = es ? (files ? ['confirmados', 'confirmó'] : ['subidos', 'subió']) : (files ? ['committed', 'committed'] : ['pushed', 'pushed']);
  const head = es
    ? `La rama ${values.branch} tiene ${saved} como checkpoints los grupos ${values.pushed_groups}${of}; ${refused} NO se ${notSaved}, y sus archivos siguen sin commit en el worktree de la ejecución. El estado no avanzó y no se abrió ningún pull request.`
    : `The branch ${values.branch} has groups ${values.pushed_groups}${of} ${saved} as checkpoints; ${refused} was NOT ${notSaved}, and its files stay uncommitted in the worktree of the run. The state did not advance and no pull request was opened.`;
  const path = present(values.refused_path)
    ? (es ? `\nRuta rechazada: ${values.refused_path}${present(values.refused_reason) ? ` (${values.refused_reason})` : ''}.` : `\nRefused path: ${values.refused_path}${present(values.refused_reason) ? ` (${values.refused_reason})` : ''}.`)
    : '';
  const allow = present(values.allow_line)
    ? (es ? `\nPara permitirla, añade esta línea al issue: ${values.allow_line}` : `\nTo allow it, add this line to the issue: ${values.allow_line}`)
    : '';
  return `${head}${path}${allow}`;
}

// The reasons of the failure path that are a QA rejection. A comment with no reason is one too (the older callers never gave one).
// Any other reason is a stop for that reason, including one the catalog does not know: a reason added to the skill later is never
// described as a QA rejection. `fix` finds the comment by its title (scripts/lib/failure-comment.mjs), so a title changes there too.
const QA_REJECTIONS = new Set(['QA rejected after the retries', 'QA rejected: nothing the developer agent can fix', 'QA rejected: the lenses contradict each other']);
const stopsNotQa = (values) => present(values.reason) && !QA_REJECTIONS.has(values.reason);

function present(value) {
  return value !== undefined && value !== null && String(value).trim() !== '';
}

function shorten(value) {
  const text = String(value);
  return text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH)}… (truncated; see the full log)` : text;
}

const FINDING_CLASSES = ['fixable', 'input', 'spec', 'policy'];

// The finding classes that the developer agent cannot correct are also the reasons of the next step of `build-failed`.
// Only work that was kept on the branch has a next step of its own for them.
const isTrue = (v) => v === true || v === 'true';

// The limits of a stalled resume that can be raised: the ones that are not `none` (null when nothing is known, which names all three).
function stalledRaisable(values) {
  if (!isTrue(values.stalled)) return null;
  return [['run_max_turns', values.limit_turns], ['run_max_minutes', values.limit_minutes], ['run_max_cost', values.limit_cost]].filter(([, v]) => present(v) && String(v) !== 'none').map(([n]) => n);
}

// A resume that stopped at a limit with no task finished: what to say, and the hidden marker that the planner reads (stalled-marker.mjs).
/** The stall that a `build_failed` comment records ({ turns, minutes, cost }), or null when it records none. */
export function recordedStall(values) {
  if (!isTrue(values.stalled) || values.reason !== 'run limit reached') return null;
  const asLimit = (v) => (String(v) === 'none' ? 'none' : Number(v));
  return { turns: asLimit(values.limit_turns), minutes: Number(values.limit_minutes), cost: asLimit(values.limit_cost) };
}

function stallParts(values, es) {
  const stall = recordedStall(values);
  if (!stall) return { stall_line: '', stalled_marker: '' };
  for (const name of ['limit_turns', 'limit_minutes', 'limit_cost']) {
    if (!present(values[name])) throw new Error(`message "build_failed" needs "${name}" when the resume finished no task`);
  }
  const marker = stalledMarker(stall);
  // A limit that is `none` is not shown as a number and is not asked to be raised.
  const named = [['turns', values.limit_turns], ['minutes', values.limit_minutes], ['cost', values.limit_cost]]
    .filter(([, value]) => String(value) !== 'none')
    .map(([name, value]) => `limits.run_max_${name} (${value})`);
  const limits = named.length > 1 ? `${named.slice(0, -1).join(', ')} ${es ? 'o' : 'or'} ${named.at(-1)}` : named[0];
  return {
    stall_line: es
      ? `La ejecución reanudada no terminó ninguna tarea, así que reanudar de nuevo no ayudará: sube ${limits} en relevo.yml, o parte el issue.`
      : `The resumed run finished no task, so resuming again will not help: raise ${limits} in relevo.yml, or split the issue.`,
    stalled_marker: marker,
  };
}

function classReason(values) {
  return values.branch_state === 'kept' && ['input', 'spec', 'policy'].includes(values.finding_class) ? values.finding_class : null;
}

// One line that says what kind of finding stopped the run, when the developer agent could not correct it.
function classLine(values, es) {
  if (!present(values.finding_class)) return '';
  if (!FINDING_CLASSES.includes(values.finding_class)) throw new Error(`message "build_failed" has an unknown finding_class "${values.finding_class}"`);
  if (values.finding_class === 'fixable') return '';
  const skipped = values.retries_skipped === true;
  const what = {
    input: es ? 'algo que el agente de desarrollo no puede aportar: un insumo del que depende el issue' : 'something the developer agent cannot supply: an input that the issue depends on',
    spec: es ? 'una decisión que la especificación no toma' : 'a decision that the specification does not make',
    policy: es ? 'algo que una corrida sin supervisión no puede hacer, como una ruta protegida o una dependencia que el issue no permitió' : 'something an unattended run may not do, such as a protected path or a dependency the issue did not allow',
  }[values.finding_class];
  if (es) return `Qué tipo de hallazgo: necesita ${what}${skipped ? ', así que se omitieron los reintentos' : ''}.`;
  return `What kind of finding: it needs ${what}${skipped ? ', so the retries were skipped' : ''}.`;
}

// Two lenses asked for fixes that cannot both be met (see scripts/lib/qa-aggregate.mjs): both lenses and both findings, quoted.
// The four values come together or not at all.
const CONTRADICTION_KEYS = ['contradiction_first_lens', 'contradiction_first_finding', 'contradiction_then_lens', 'contradiction_then_finding'];
function contradicted(values) {
  const given = CONTRADICTION_KEYS.filter((k) => present(values[k]));
  if (given.length === 0) return false;
  if (given.length !== CONTRADICTION_KEYS.length) throw new Error(`message "build_failed" needs all of ${CONTRADICTION_KEYS.join(', ')} or none`);
  return true;
}
const quoteOf = (text) => `“${String(text).replace(/\s+/g, ' ').trim().slice(0, 300)}”`;
function contradictionLine(values, es) {
  if (!contradicted(values)) return '';
  const a = values.contradiction_first_lens;
  const b = values.contradiction_then_lens;
  return es
    ? `Los hallazgos se contradicen: el lente ${a} pidió ${quoteOf(values.contradiction_first_finding)} y, hecho eso, el lente ${b} lo rechazó con ${quoteOf(values.contradiction_then_finding)}. Un reintento no puede cumplir las dos cosas.`
    : `The findings contradict each other: the ${a} lens asked for ${quoteOf(values.contradiction_first_finding)} and, once that was done, the ${b} lens rejected it with ${quoteOf(values.contradiction_then_finding)}. A retry cannot meet both.`;
}

// The comments of a run that ended without telling anyone. They were written inline in the go workflow, which is why a repository
// with `language: es` got English: they now come from here. The labels and commands in the text are the same in both languages.
const RETRY = '`relevo:build-failed`';
// How a failed build that left nothing to correct is built again: the cloud rebuilds it with `go`, a machine with --retry.
const REBUILD = {
  en: (n) => `apply \`relevo:go\` so that the cloud builds it again, or run \`/relevo:go ${n}\` on your machine`,
  es: (n) => `pon \`relevo:go\` para que la nube lo construya de nuevo, o ejecuta \`/relevo:go ${n}\` en tu máquina`,
};
// How a build is started again from an approval: the approval first, then the request or a local build.
const READY_AGAIN = {
  en: (n) => `remove ${RETRY}, apply \`relevo:ready\` again and then \`relevo:go\` (or run \`/relevo:go ${n}\` on your machine)`,
  es: (n) => `quita ${RETRY}, pon \`relevo:ready\` otra vez y luego \`relevo:go\` (o ejecuta \`/relevo:go ${n}\` en tu máquina)`,
};
const mention = (values) => (present(values.assignee) ? `@${values.assignee} ` : '');

function runFailedEarly(values, es) {
  return es
    ? `${mention(values)}La ejecución falló antes de poder decidir qué hacer (estado del job: ${values.job_status}), así que no se construyó nada. Lee el log para ver por qué: ${values.run}. Cuando la causa esté resuelta, ${REBUILD.es(values.issue)}.`
    : `${mention(values)}The run failed before it could decide what to do (job status: ${values.job_status}), so nothing was built. Read the log to see why: ${values.run}. When the cause is fixed, ${REBUILD.en(values.issue)}.`;
}

// What the rescue step did with the work, for the situations where the work was not kept.
function keptNote(values, es) {
  const detail = present(values.rescue_detail) ? shorten(values.rescue_detail) : '';
  const branch = values.rescue_branch;
  if (values.rescue_state === 'unsafe') return es ? ` El trabajo hecho antes de detenerse no se guardó: ${detail}` : ` The work done before the stop was not kept: ${detail}`;
  if (values.rescue_state === 'not_pushed') return es ? ` El trabajo hecho antes de detenerse no se pudo subir: ${detail}` : ` The work done before the stop could not be pushed: ${detail}`;
  if (values.rescue_state === 'existing') return es ? ` La rama \`${branch}\` está en el remoto con commits que esta ejecución no tiene, así que no se tocó.` : ` The branch \`${branch}\` is on the remote with commits this run does not have, so it was not touched.`;
  return '';
}

const SITUATIONS = ['kept', 'usage_limit', 'usage_limit_stopped', 'no_result'];

function runNoOutcome(values, es) {
  if (!SITUATIONS.includes(values.situation)) throw new Error(`message "run_no_outcome" has an unknown situation "${values.situation}"`);
  const usageLimit = values.usage_limit === true || values.usage_limit === 'true';
  if (values.situation === 'kept') {
    if (!present(values.rescue_branch)) throw new Error('message "run_no_outcome" needs "rescue_branch" when the work was kept');
    let why = es ? 'el runner la cortó, o el job se canceló o agotó su tiempo' : 'the runner cut it, or the job was cancelled or timed out';
    if (values.cut === 'turns') why = es ? 'el runner la detuvo en su límite de turnos (--max-turns)' : 'the runner stopped it at its turn limit (--max-turns)';
    if (values.cut === 'cost') why = es ? 'el runner la detuvo en su límite de costo (--max-budget-usd)' : 'the runner stopped it at its cost limit (--max-budget-usd)';
    if (usageLimit) why = es ? 'se alcanzó el límite de uso (o el crédito) de la cuenta del modelo' : 'the usage limit (or the credit) of the model account was reached';
    // The work of a run that was not on the branch of the issue is on a branch of its own: it is not the branch fix reads.
    const own = String(values.rescue_branch).startsWith('rescue/');
    // On the branch of the issue a later run resumes (resume-check): from the last checkpoint, or from the work kept at the stop.
    // `checkpoints` is optional: the report says what it knows and never "from the start" there.
    const saved = Number(values.checkpoints);
    const resume = present(values.checkpoints) && Number.isInteger(saved) && saved >= 1
      ? { en: `resume from the last checkpoint (${saved} saved) and build only the pending tasks`, es: `reanudar desde el último checkpoint (${saved} ${saved === 1 ? 'guardado' : 'guardados'}) y construir solo las tareas pendientes` }
      : present(values.checkpoints) && saved === 0
        ? { en: 'resume from the work kept on the branch (no checkpoint was saved yet)', es: 'reanudar desde el trabajo guardado en la rama (todavía no hay ningún checkpoint)' }
        : { en: 'resume from the last point saved on the branch', es: 'reanudar desde el último punto guardado en la rama' };
    // A branch with only an unfinished specification is not continued: the recovery is said instead.
    const next = !own && isTrue(values.rescue_unfinished)
      ? (es ? ' La especificación no se terminó: la rama no tiene `tasks.md` ni código, así que no se puede continuar.' : ' The specification was not finished: the branch holds no `tasks.md` and no code, so it cannot be continued.') + ` ${recoveryStep({ kind: 'retry', issue: values.issue, language: es ? 'es' : 'en' }).line}`
      : own
        ? (es ? ` La ejecución no estaba en la rama del issue, así que el trabajo está en una rama aparte: cámbiate a ella y revísalo, o constrúyelo desde el principio (${REBUILD.es(values.issue)}):` : ` The run was not on the branch of the issue, so the work is on a branch of its own: check it out and review it, or build from the start (${REBUILD.en(values.issue)}):`)
        : (es ? ` Ejecuta \`/relevo:go ${values.issue}\` para continuarlo (en la nube, pon \`relevo:go\`): va a ${resume.es}. Si no se puede continuar (cambió el texto del issue o una persona hizo un commit en la rama), el mismo comando dice qué hacer:` : ` Run \`/relevo:go ${values.issue}\` to continue it (in the cloud, apply \`relevo:go\`): it will ${resume.en}. If it cannot be continued (the text of the issue changed or a person committed to the branch), the same command says what to do:`);
    return es
      ? `${mention(values)}La ejecución se detuvo antes de terminar (${why}). El trabajo hecho antes de detenerse se guardó en la rama \`${values.rescue_branch}\` como un commit de trabajo en curso.${next} ${values.run}`
      : `${mention(values)}The run stopped before it finished (${why}). The work done before the stop was kept on the branch \`${values.rescue_branch}\` as a work-in-progress commit.${next} ${values.run}`;
  }
  const kept = keptNote(values, es);
  // The retries after a usage limit were used up: the issue is not queued again and a person is asked.
  if (values.situation === 'usage_limit_stopped') {
    const max = present(values.max) ? values.max : 3;
    const keptBranch = values.rescue_state === 'kept' && present(values.rescue_branch)
      ? (es ? ` El trabajo hecho está en la rama \`${values.rescue_branch}\`: \`/relevo:go ${values.issue}\` continúa desde ahí.` : ` The work done is on the branch \`${values.rescue_branch}\`: \`/relevo:go ${values.issue}\` continues from it.`)
      : kept;
    return es
      ? `${mention(values)}La ejecución volvió a detenerse por el límite de uso (o el crédito) de la cuenta del modelo, tras ${max} reintentos automáticos. Los reintentos se detuvieron aquí para no gastar la cuota que esperan. El código no tiene ningún problema: cuando la cuota esté disponible, ${REBUILD.es(values.issue)}. ${values.run}${keptBranch}`
      : `${mention(values)}The run stopped at the usage limit (or the credit) of the model account again, after ${max} automatic retries. The retries stopped here so that they do not use the quota they wait for. Nothing is wrong with the code: when the quota is back, ${REBUILD.en(values.issue)}. ${values.run}${keptBranch}`;
  }
  // A usage limit, a quota or an empty credit balance is not a failure of the code: say so.
  if (values.situation === 'usage_limit') {
    return es
      ? `${mention(values)}La ejecución se detuvo porque se alcanzó el límite de uso (o el crédito) de la cuenta del modelo, así que no se construyó nada. El código no tiene ningún problema. Más tarde, ${REBUILD.es(values.issue)}: ${values.run}${kept}`
      : `${mention(values)}The run stopped because the usage limit (or the credit) of the model account was reached, so nothing was built. Nothing is wrong with the code. Later, ${REBUILD.en(values.issue)}: ${values.run}${kept}`;
  }
  if (!present(values.job_status)) throw new Error('message "run_no_outcome" needs "job_status" when the run ended without a result');
  const cutnote = values.cut === 'turns'
    ? (es ? ' El runner la detuvo en su límite de turnos (--max-turns).' : ' The runner stopped it at its turn limit (--max-turns).')
    : values.cut === 'cost'
      ? (es ? ' El runner la detuvo en su límite de costo (--max-budget-usd).' : ' The runner stopped it at its cost limit (--max-budget-usd).')
      : '';
  return es
    ? `${mention(values)}La ejecución terminó sin resultado (estado del job: ${values.job_status}), así que no se construyó ni se informó nada.${cutnote} Lee el log para ver por qué: ${values.run}. Cuando la causa esté resuelta, ${REBUILD.es(values.issue)}.${kept}`
    : `${mention(values)}The run ended without a result (job status: ${values.job_status}), so nothing was built or reported.${cutnote} Read the log to see why: ${values.run}. When the cause is fixed, ${REBUILD.en(values.issue)}.${kept}`;
}

// The comment of an issue that goes back to the queue after a usage limit. `at` is an ISO time: the log's reset time plus a minute
// (reason `reset`) or a back-off (reason `backoff`), which the comment says is a guess. The work kept on the branch is named.
function usageLimitRetry(values, es) {
  const when = Date.parse(values.at);
  if (!Number.isFinite(when)) throw new Error('message "usage_limit_retry" needs "at" to be an ISO time');
  const at = formatUtc(when);
  if (!Number.isInteger(Number(values.attempt)) || !['reset', 'backoff'].includes(values.reason)) throw new Error('message "usage_limit_retry" needs a whole "attempt" and a "reason" of reset or backoff');
  // The marker is built here from the checked fields, never taken from the data. Its format is the one of limit-retry.mjs.
  values.marker = `<!-- relevo:retry ${JSON.stringify({ at: new Date(when).toISOString(), attempt: Number(values.attempt), reason: values.reason })} -->`;
  const why = values.reason === 'reset'
    ? (es ? `La cuenta recupera su cuota después de ${at}, según el log de la ejecución.` : `The quota of the account resets at ${at}, according to the log of the run.`)
    : (es ? `El log de la ejecución no dice cuándo se restablece la cuota, así que el reintento es después de ${at}: es una espera creciente (30 minutos, 2 horas, 5 horas), no una predicción.` : `The log of the run does not say when the quota resets, so the retry is after ${at}: it is a growing wait (30 minutes, 2 hours, 5 hours), not a prediction.`);
  const keptBranch = values.rescue_state === 'kept' && present(values.rescue_branch)
    ? (es ? ` El trabajo hecho antes de detenerse está en la rama \`${values.rescue_branch}\` y el reintento continúa desde ahí.` : ` The work done before the stop is on the branch \`${values.rescue_branch}\` and the retry continues from it.`)
    : '';
  return es
    ? `${mention(values)}La ejecución se detuvo porque se alcanzó el límite de uso (o el crédito) de la cuenta del modelo. El código no tiene ningún problema. El issue volvió a la cola y se reintenta solo (reintento ${values.attempt} de ${values.max}). ${why} La cola lo mira cada 30 minutos, así que puede empezar un poco después.${keptBranch} ${values.run}`
    : `${mention(values)}The run stopped because the usage limit (or the credit) of the model account was reached. Nothing is wrong with the code. The issue is back in the queue and retries by itself (retry ${values.attempt} of ${values.max}). ${why} The queue looks every 30 minutes, so it can start a little later.${keptBranch} ${values.run}`;
}

// What kind of correction `fix` made, in the words of the comment. `defect` is the only one that QA could have caught.
const FIX_KIND_WORDS = {
  en: { defect: 'a defect', 'spec-gap': 'a gap in the specification', change: 'a change of mind', integration: 'an integration', unfinished: 'the completion of unfinished work' },
  es: { defect: 'un defecto', 'spec-gap': 'un vacío de la especificación', change: 'un cambio de idea', integration: 'una integración', unfinished: 'completar trabajo sin terminar' },
};
function kindLine(values, es) {
  if (!present(values.kind)) return '';
  if (!FIX_KINDS.includes(values.kind)) throw new Error(`message "fix_done" has an unknown kind "${values.kind}"`);
  return es ? `Tipo de corrección: ${FIX_KIND_WORDS.es[values.kind]}` : `Kind of correction: ${FIX_KIND_WORDS.en[values.kind]}`;
}

// A build that failed after QA passed, because the base branch could not be integrated.
const FAILED_AFTER_QA = new Set(['conflict with the base branch', 'automated validation failed after merging the base branch']);

// The hidden record of what QA stopped, in the comment that ends a run. `qa_record` ({ rounds, withText }) is what
// render-message.mjs read from the log of the run; without it the message is the one of a run with no record.
function qaRecordMarker(kind, values) {
  const command = { built: 'go', build_failed: 'go', fix_done: 'fix' }[kind];
  const record = values.qa_record;
  if (!command || !record?.rounds?.length) return '';
  const passed = kind !== 'build_failed' || FAILED_AFTER_QA.has(values.reason);
  return recordMarker({ command, passed, rounds: record.rounds, kind: values.kind, withText: record.withText === true });
}

/** A dependency in another repository that could not be read, with what GitHub answered when it is known ({ status, message }). */
export function unreadableDependency({ ref, repo, answer = null }, language = 'en') {
  const es = pickLanguage(language) === 'es';
  const answered = answer?.status ? `${es ? 'GitHub respondió' : 'GitHub answered'} ${answer.status}` : '';
  const said = [answered, answer?.message?.replace(/\.+$/, '')].filter(Boolean).join(': ');
  const why = said ? `${said}; ` : '';
  return es
    ? `${ref} (no se pudo leer: ${why}revisa el secreto RELEVO_LINKS_TOKEN y que ${repo} esté en links)`
    : `${ref} (could not be read: ${why}check the RELEVO_LINKS_TOKEN secret and that ${repo} is in links)`;
}

const PHASE_TEXT = {
  en: { title: 'Time by phase:', preflight: 'preflight', group: 'developer, group {n}', launch: 'developer, tasks {n}', fix: 'developer, corrections', gate: 'validation gate', lens: 'QA {n}', ci: 'CI', tokens: '{n} tokens', wait: 'Hand-off time before this build: {n}', locale: 'en-US' },
  es: { title: 'Tiempo por fase:', preflight: 'comprobaciones previas', group: 'desarrollador, grupo {n}', launch: 'desarrollador, tareas {n}', fix: 'desarrollador, correcciones', gate: 'validación automática', lens: 'QA {n}', ci: 'CI', tokens: '{n} tokens', wait: 'Tiempo de relevo antes de esta construcción: {n}', locale: 'es-ES' },
};

const isFigure = (value) => Number.isInteger(value) && value >= 0;

// One line per entry of `phaseSummary` (lib/run-budget.mjs), with the figures that are known.
function phaseLines(phases, text) {
  const lines = (Array.isArray(phases) ? phases : []).map(({ phase, group, tasks, duration_ms, tokens }) => {
    const name = LENSES.includes(phase) ? text.lens.replace('{n}', phase) : text[tasks ? 'launch' : phase]?.replace('{n}', tasks ?? group);
    const figures = [
      isFigure(duration_ms) ? formatDuration(duration_ms) : null,
      isFigure(tokens) ? text.tokens.replace('{n}', tokens.toLocaleString(text.locale)) : null,
    ].filter(Boolean);
    return name && figures.length ? `- ${name}: ${figures.join(', ')}` : null;
  }).filter(Boolean);
  return lines.length ? [text.title, ...lines].join('\n') : '';
}

// The hidden start of a fix run, which lib/hand-off.mjs reads from the comment that ends it.
function fixRunMarker(startedAt) {
  return /^[1-9]\d{0,14}$/.test(String(startedAt ?? '')) ? `<!-- relevo:fix-run {"started_at":${startedAt}} -->` : '';
}

export function renderMessage(kind, data = {}, language = 'en') {
  if (!REQUIRED[kind]) throw new Error(`unknown message kind "${kind}"`);
  const values = { ...data };
  // A files project has one person and no GitHub account to mention: `local: true` makes the mentions optional and leaves them out.
  // It has no remote either; a run on GitHub that only lacks a login says `remote: true` too.
  const local = values.local === true;
  const files = local && values.remote !== true;
  delete values.local;
  delete values.remote;
  if (local) MENTIONS.forEach((field) => { if (!present(values[field])) values[field] = NOBODY; });
  REQUIRED[kind].forEach((field) => {
    if (!present(values[field])) throw new Error(`message "${kind}" needs "${field}"`);
  });
  // A branch name is text that anyone with a push can write, and these messages are posted.
  ['branch', 'rescue_branch'].forEach((field) => { if (present(values[field])) values[field] = quote(values[field], 200); });
  const language_ = pickLanguage(language);
  const es = language_ === 'es';
  // The person who applied the label is mentioned when the run knows who it was.
  if (kind === 'ship_failed') {
    const who = present(values.actor) ? `@${values.actor} ` : '';
    values.log_line = es ? `${who}${who ? 'lee' : 'Lee'} el log para ver por qué: ${values.run}` : `${who}${who ? 'read' : 'Read'} the log to see why: ${values.run}`;
  }
  if (kind === 'run_progress') {
    const labels = es
      ? { planning: 'planificación', specification: 'especificación', development: 'desarrollo', qa: 'QA', delivery: 'entrega' }
      : { planning: 'planning', specification: 'specification', development: 'development', qa: 'QA', delivery: 'delivery' };
    values.phase_label = labels[values.phase] ?? values.phase;
    const of = present(values.of) ? ` ${es ? 'de' : 'of'} ${values.of}` : '';
    values.attempt_suffix = present(values.attempt) ? ` (${es ? 'intento' : 'attempt'} ${values.attempt}${of})` : '';
  }
  if (kind === 'run_progress_closed') {
    const after = present(values.minutes) ? (es ? ` tras ${values.minutes} min` : ` after ${values.minutes} min`) : '';
    const none = values.outcome === 'none';
    values.summary_line = es
      ? `La construcción de Relevo terminó${none ? ' sin resultado' : ''}${after}. ${none ? 'El motivo está' : 'El resultado está'} en el último comentario de este issue.`
      : `The Relevo build ended${none ? ' without an outcome' : ''}${after}. ${none ? 'The reason is' : 'The result is'} in the latest comment of this issue.`;
  }
  if (kind === 'approval_withdrawn') {
    const phrases = es
      ? { issue: 'el issue cambió', body: 'su descripción cambió', title: 'su título cambió', 'title and body': 'su título y su descripción cambiaron', 'title or body': 'su título o su descripción cambiaron' }
      : { issue: 'the issue changed', body: 'its body changed', title: 'its title changed', 'title and body': 'its title and body changed', 'title or body': 'its title or body changed' };
    if (!phrases[values.edited]) throw new Error(`message "approval_withdrawn" has an unknown edit "${values.edited}"`);
    values.edited_phrase = phrases[values.edited];
  }
  if (kind === 'approval_withdrawn_on_edit') {
    const what = es
      ? { body: 'La descripción', title: 'El título', 'title and body': 'El título y la descripción' }
      : { body: 'The body', title: 'The title', 'title and body': 'The title and body' };
    if (!what[values.edited]) throw new Error(`message "approval_withdrawn_on_edit" has an unknown edit "${values.edited}"`);
    const both = values.edited === 'title and body';
    const was = es ? (both ? 'se editaron' : 'se editó') : (both ? 'were edited' : 'was edited');
    const after = present(values.approver) ? (es ? `después de que @${values.approver} lo aprobara` : `after @${values.approver} approved it`) : (es ? 'después de que se aprobara' : 'after it was approved');
    values.edit_line = es
      ? `${what[values.edited]} de #${values.issue} ${was} por @${values.editor} ${after}, así que la aprobación se retiró y el issue vuelve a ser un borrador.`
      : `${what[values.edited]} of #${values.issue} ${was} by @${values.editor} ${after}, so the approval was withdrawn and the issue is a draft again.`;
  }
  if (kind === 'local_progress' || kind === 'local_status') {
    const labels = es
      ? { planning: 'planificación', specification: 'especificación', development: 'desarrollo', qa: 'QA', delivery: 'entrega' }
      : { planning: 'planning', specification: 'specification', development: 'development', qa: 'QA', delivery: 'delivery' };
    const of = present(values.of) ? ` ${es ? 'de' : 'of'} ${values.of}` : '';
    const attempt = present(values.attempt) ? ` (${es ? 'intento' : 'attempt'} ${values.attempt}${of})` : '';
    const parts = [`${labels[values.phase] ?? values.phase}${attempt}`];
    if (present(values.group) && present(values.groups)) parts.push(es ? `grupo ${values.group} de ${values.groups}` : `group ${values.group} of ${values.groups}`);
    if (present(values.tasks_done) && present(values.tasks_total)) parts.push(es ? `tareas ${values.tasks_done} de ${values.tasks_total}` : `tasks ${values.tasks_done} of ${values.tasks_total}`);
    const name = present(values.event_name) ? String(values.event_name).replace(/[^A-Za-z0-9:._-]/g, '') : '';
    if (values.event_kind === 'lens_start') parts.push(es ? `lente de QA ${name} empezó` : `QA lens ${name} started`);
    if (values.event_kind === 'lens_end') parts.push(es ? `lente de QA ${name} terminó` : `QA lens ${name} finished`);
    if (values.event_kind === 'agent') parts.push(es ? `agente ${name} terminó` : `agent ${name} finished`);
    values.line = `${present(values.minutes) ? `[${values.minutes} min] ` : ''}${parts.join(' · ')}`;
    if (present(values.last_change_minutes)) values.change_line = es ? `Último cambio: hace ${values.last_change_minutes} min` : `Last change: ${values.last_change_minutes} min ago`;
    if (present(values.ended)) {
      const outcome = present(values.outcome) ? values.outcome : null;
      values.end_line = es
        ? `Terminó${outcome ? `: ${outcome}` : ` con estado ${values.status}`}.`
        : `Ended${outcome ? `: ${outcome}` : ` with status ${values.status}`}.`;
    }
  }
  if (kind === 'built' && present(values.issue_hash)) values.issue_hash_short = shortHash(values.issue_hash);
  // Advisory notes of the QA lenses: how many, the lens of the first three, and all of them in a hidden marker for the review.
  if (kind === 'built' && Array.isArray(values.qa_notes) && values.qa_notes.length > 0) {
    const notes = values.qa_notes.filter((n) => n && present(n.lens) && present(n.text)).map((n) => ({ lens: String(n.lens), text: String(n.text).replace(/\s+/g, ' ').trim() }));
    if (notes.length > 0) {
      // No markup in the visible line: a note is text, never HTML or the end of a comment.
      const short = (t) => { const c = t.replace(/[<>]/g, ''); return c.length > 90 ? `${c.slice(0, 89).trimEnd()}…` : c; };
      const named = notes.slice(0, 3).map((n) => `${n.lens}: ${short(n.text)}`).join('; ');
      const more = notes.length > 3 ? (es ? ` y ${notes.length - 3} más` : ` and ${notes.length - 3} more`) : '';
      values.qa_notes_line = es
        ? `QA dejó ${notes.length} ${notes.length === 1 ? 'nota' : 'notas'} para ti (${named}${more}); están en el checklist.`
        : `QA left ${notes.length} advisory ${notes.length === 1 ? 'note' : 'notes'} for you (${named}${more}); they are in the checklist.`;
      // JSON that cannot close the comment: < and > are escaped.
      values.qa_notes_marker = `<!-- relevo:qa-notes ${JSON.stringify(notes).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')} -->`;
    }
  }
  // A wait for a file shared with another issue carries the hidden marker that dates the wait.
  if (kind === 'queued_shared_files') values.wait_marker = sharedWaitMarker(values.file, values.other);
  // An issue that started after the bound, sharing files with issues that were not merged yet, says which.
  if (kind === 'built' && Array.isArray(values.shared_files) && values.shared_files.length > 0) {
    const shared = values.shared_files.filter((s) => s && present(s.file) && present(s.issue)).map((s) => `${String(s.file).replace(/[`<>]/g, '')} (#${s.issue})`);
    if (shared.length > 0) {
      values.shared_files_line = es
        ? `Comparte archivos con issues que aún no se fusionaban cuando empezó: ${shared.join(', ')}. Puede haber conflictos al fusionar.`
        : `It shares files with issues that were not merged when it started: ${shared.join(', ')}. Expect conflicts when merging.`;
    }
  }
  // Urgent does not skip dependencies: an urgent issue that is blocked says so.
  if (kind === 'blocked_notice' && values.urgent === true) {
    values.urgent_note = es ? 'La etiqueta de urgente no salta las dependencias: empieza primero en la cola cuando se fusionen.' : 'The urgent label does not skip dependencies: it goes first in the queue once they are merged.';
  }

  // What the queue knows when an issue waits for a free agent. A figure the workflow could not read is written as unknown, never guessed.
  if (kind === 'queued_agents') {
    const unknown = es ? 'desconocido' : 'unknown';
    values.active_text = present(values.active) ? `${values.active}${present(values.active_issues) ? ` (${values.active_issues})` : ''}` : unknown;
    values.ahead_text = present(values.ahead) ? String(values.ahead) : unknown;
    values.typical_text = present(values.typical_minutes) && present(values.typical_samples)
      ? (es ? `unos ${values.typical_minutes} min (mediana de las últimas ${values.typical_samples} construcciones)` : `about ${values.typical_minutes} min (median of the last ${values.typical_samples} builds)`)
      : unknown;
  }
  if (kind === 'run_failed_early') values.body = runFailedEarly(values, es);
  if (kind === 'run_no_outcome') values.body = runNoOutcome(values, es);
  if (kind === 'usage_limit_retry') values.body = usageLimitRetry(values, es);

  // What is missing is a list, one point per line, never cut: it is the input of /relevo:issue and /relevo:think.
  if (kind === 'needs_spec' && present(values.missing)) {
    values.missing = String(values.missing).split(/\r?\n/).map((l) => l.trim().replace(/^[-*+]\s+/, '')).filter((l) => l !== '').map((l) => `- ${l}`).join('\n');
  }

  // The limits that a refused resume asks to raise: the names in `raise` (comma separated, as the planner gives them), or the three of them.
  if (kind === 'go_resume_stalled') values.limits = joinLimits(present(values.raise) ? String(values.raise).split(',').map((n) => n.trim()).filter(Boolean) : null, language_);

  // A refused `go` label says the line of the recovery.
  if (kind === 'go_use_fix') values.next_line = present(values.line) ? values.line : es ? `Tu siguiente paso: ejecuta \`/relevo:fix ${values.issue}\`.` : `Your next step: run \`/relevo:fix ${values.issue}\`.`;
  if (kind === 'go_resume_stalled') {
    values.next_line = present(values.line) ? values.line : es ? `Tu siguiente paso: sube ${values.limits} en relevo.yml, o parte el issue, y luego vuelve a poner go.` : `Your next step: raise ${values.limits} in relevo.yml, or split the issue, and then apply go again.`;
  }

  // The next step comes from one table. needs-spec depends on why the issue came back, build-failed on what the branch holds.
  if (STATE_OF[kind]) {
    const reason = kind === 'needs_spec' ? values.reason ?? 'missing' : kind === 'build_failed' ? values.recovery ?? (partialPush(values) ? 'partial' : partialWork(values) ? 'resume' : null) ?? (strandedPush(values) ? strandedReason(values) : null) ?? classReason(values) ?? policyStop(values)?.next ?? buildFailedReason(values) : kind === 'toolchain_missing' ? 'toolchain' : kind === 'installed_missing' ? 'installed' : null;
    const step = nextStep({ state: STATE_OF[kind], reason, issue: values.issue, language: language_, limits: kind === 'build_failed' ? stalledRaisable(values) : null, files });
    if (!present(values.command) && step.command) values.command = step.command;
    if (kind === 'toolchain_missing' || kind === 'installed_missing') values.next_line = `${nextStepPrefix(language_)}: ${step.hint}.`;
    if (kind === 'needs_spec') values.next_line = `${nextStepPrefix(language_)}: ${step.command}: ${step.hint}.`;
    if (kind === 'build_failed') {
      // For kept work the next step says what the command does and the other way forward; the others are the bare command.
      const kept = ['choose', 'kept', 'resume', 'input', 'spec', 'policy', 'protected', 'delete-branch', 'partial', 'stranded', 'stranded-protected', 'stranded-never'].includes(step.reason);
      // A read recovery gives the command, not what the caller typed.
      const command = values.decided ? step.command : values.command ?? step.command;
      const own = step.command ? `${nextStepPrefix(language_)}: ${command}${kept ? ` (${step.hint})` : ''}` : `${nextStepPrefix(language_)}: ${step.hint}.`;
      values.next_line = decidedLine({ decided: values.decided, step, line: own, issue: values.issue });
    }
  }
  // A build in progress is a wait; an issue that is already built or fixed has the next step of the state it is in.
  if (kind === 'go_building' || kind === 'run_progress') values.next_line = nextStep({ state: 'building', language: language_ }).line;
  if (kind === 'go_already_built') values.next_line = nextStep({ state: values.state, issue: values.issue, language: language_ }).line;
  if (kind === 'fix_done') {
    const { line } = nextStep({ state: values.state, issue: values.issue, language: language_ });
    // With no ask the person to tell is mentioned in front of the step; with one, the ask has its own line above.
    values.next_line = present(values.recipient) && !present(values.ask) ? `@${values.recipient} ${line}` : line;
  }
  // `phases` and `wait_ms` are what render-message.mjs read; the lines and the marker are only ever built here.
  values.phase_lines = kind === 'built' ? phaseLines(values.phases, PHASE_TEXT[language_]) : '';
  values.wait_line = kind === 'built' && isFigure(values.wait_ms) ? PHASE_TEXT[language_].wait.replace('{n}', formatDuration(values.wait_ms)) : '';
  values.fix_run_marker = ['fix_done', 'fix_stopped', 'build_failed'].includes(kind) ? fixRunMarker(values.run_started_at) : '';
  values.abandoned_marker = kind === 'build_abandoned' ? '<!-- relevo:run-abandoned -->' : '';
  values.qa_record_marker = qaRecordMarker(kind, values);
  // The last commit that passed QA: only the checked identifier is written, and only where QA passed.
  values.qa_commit_marker = ['built', 'fix_done', 'qa_passed'].includes(kind) ? commitMarker(kind === 'qa_passed' ? values.commit : values.qa_commit) : '';
  if (kind === 'qa_passed') values.commit_short = String(values.commit).slice(0, 7);
  values.kind_line = kind === 'fix_done' ? kindLine(values, es) : '';
  if (kind === 'build_failed') {
    values.class_line = classLine(values, es);
    values.contradiction_line = contradictionLine(values, es);
    Object.assign(values, stallParts(values, es));
    const location = present(values.file) ? `${values.file}${present(values.line) ? `:${values.line}` : ''}` : '';
    values.location_suffix = location ? ` (${location})` : '';
    // `pushed: false` is the older way to say that the branch was not pushed because of a credential or a marker.
    const state = values.branch_state ?? (values.pushed === false ? 'unsafe' : 'pushed');
    if (!['pushed', 'unsafe', 'not_pushed', 'existing', 'kept'].includes(state)) throw new Error(`message "build_failed" has an unknown branch_state "${state}"`);
    // A stop at a limit is not a rejection, so the text does not say that QA rejected the work. It says that QA did not judge it only
    // when no lens gave a verdict: a limit can also be reached after a rejection, or after a pass.
    const stoppedAtLimit = values.reason === 'run limit reached';
    const unjudged = lensJudged(values) ? '' : es ? ' QA no juzgó el trabajo.' : ' QA did not judge the work.';
    values.headline = stopsNotQa(values) ? (es ? 'se detuvo ❌' : 'stopped ❌') : (es ? 'no pasó QA ❌' : 'failed QA ❌');
    const branchLines = {
      pushed: es
        ? `La rama ${values.branch} está subida; el estado no avanzó y no se abrió ningún pull request.`
        : `The branch ${values.branch} is pushed; the state did not advance and no pull request was opened.`,
      unsafe: es
        ? `La rama ${values.branch} NO se subió (se encontró una posible credencial, un marcador temporal, una ruta protegida o un archivo restringido); el estado no avanzó y no se abrió ningún pull request.`
        : `The branch ${values.branch} was NOT pushed (a possible credential, a temporary marker, a protected path or a restricted file was found); the state did not advance and no pull request was opened.`,
      not_pushed: es
        ? `La rama ${values.branch} no se subió; el estado no avanzó y no se abrió ningún pull request.`
        : `The branch ${values.branch} was not pushed; the state did not advance and no pull request was opened.`,
      kept: UNJUDGED.has(values.reason)
        ? (es
          ? `La rama ${values.branch} tiene el trabajo hecho antes de detenerse${tasksInfo(values, es)}; se guardó como trabajo en curso para que no se pierda. El estado no avanzó y no se abrió ningún pull request.`
          : `The branch ${values.branch} holds the work done before the stop${tasksInfo(values, es)}; it was kept as work in progress so nothing is lost. The state did not advance and no pull request was opened.`)
        : (es
          ? `La rama ${values.branch} tiene el trabajo que QA no aprobó${tasksInfo(values, es)}; se guardó como trabajo en curso para que no se pierda. El estado no avanzó y no se abrió ningún pull request.`
          : `The branch ${values.branch} holds the work that QA did not approve${tasksInfo(values, es)}; it was kept as work in progress so nothing is lost. The state did not advance and no pull request was opened.`),
      existing: es
        ? `La rama ${values.branch} ya existía en el remoto, así que no se tocó; el estado no avanzó y no se abrió ningún pull request.`
        : `The branch ${values.branch} already existed on the remote, so it was not touched; the state did not advance and no pull request was opened.`,
    };
    // With no remote there is nothing to say of a push: `kept` names none already.
    const filesLines = {
      pushed: es ? `La rama ${values.branch} está en esta máquina` : `The branch ${values.branch} is on this machine`,
      unsafe: es
        ? `Se encontró una posible credencial, un marcador temporal, una ruta protegida o un archivo restringido, así que no se confirmó en la rama ${values.branch}`
        : `A possible credential, a temporary marker, a protected path or a restricted file was found, so it was not committed to the branch ${values.branch}`,
      not_pushed: es ? `Lo que se haya confirmado en la rama ${values.branch} está en esta máquina` : `Anything committed to the branch ${values.branch} is on this machine`,
      existing: es ? `La rama ${values.branch} ya existía, así que no se tocó` : `The branch ${values.branch} already existed, so it was not touched`,
    };
    const filesLine = filesLines[state] && `${filesLines[state]}; ${es ? 'el estado no avanzó.' : 'the state did not advance.'}`;
    values.branch_line = partialPush(values) ? partialLine(values, es, files) : partialWork(values) ? partialWorkLine(values, es, files) : strandedPush(values) ? strandedLine(values, es, files) : (files && filesLine) || branchLines[state];
    values.reason_suffix = present(values.reason) ? ` (${values.reason})` : '';
    // When no finding could be corrected by the developer agent the retries were never run, so the line says that.
    // QA passed, but the base branch could not be integrated before the hand-off, or the checks failed once it was.
    const integration = {
      'conflict with the base branch': es
        ? 'QA aprobó, pero no se pudo fusionar la rama base en esta rama sin conflictos (el detalle está en el hallazgo). La rama se subió sin la fusión.'
        : 'QA passed, but the base branch could not be merged into this branch cleanly (the details are in the finding). The branch was pushed without the merge.',
      'automated validation failed after merging the base branch': es
        ? 'QA aprobó, pero tras fusionar la rama base las comprobaciones automáticas fallaron. La rama se subió con la fusión hecha.'
        : 'QA passed, but the automated checks failed after the base branch was merged. The branch was pushed with the merge done.',
    }[values.reason];
    const filesIntegration = {
      'conflict with the base branch': es
        ? 'QA aprobó, pero no se pudo fusionar la rama base en esta rama sin conflictos (el detalle está en el hallazgo). La rama quedó sin la fusión.'
        : 'QA passed, but the base branch could not be merged into this branch cleanly (the details are in the finding). The branch was left without the merge.',
      'automated validation failed after merging the base branch': es
        ? 'QA aprobó, pero tras fusionar la rama base las comprobaciones automáticas fallaron. La rama quedó con la fusión hecha.'
        : 'QA passed, but the automated checks failed after the base branch was merged. The branch was left with the merge done.',
    }[values.reason];
    values.happened = (files ? filesIntegration : null) ?? integration ?? (stoppedAtLimit
      ? (es ? `La ejecución se detuvo en un límite antes de terminar${values.reason_suffix}.${unjudged}` : `The run stopped at a limit before it finished${values.reason_suffix}.${unjudged}`)
      : policyStop(values)
      ? `${es ? 'La ejecución se detuvo' : 'The run stopped'}${values.reason_suffix}: ${((files && policyStop(values).files) || policyStop(values))[es ? 'es' : 'en']}.`
      : stopsNotQa(values)
      ? (es ? `La ejecución se detuvo${values.reason_suffix}. QA no rechazó el trabajo.` : `The run stopped${values.reason_suffix}. QA did not reject the work.`)
      : contradicted(values)
      ? (es ? `QA la rechazó y los hallazgos de dos lentes se contradicen, así que no se hicieron más reintentos${values.reason_suffix}.` : `QA rejected it and the findings of two lenses contradict each other, so there were no more retries${values.reason_suffix}.`)
      : values.retries_skipped === true
      ? (es ? 'QA la rechazó y ningún hallazgo lo puede corregir el agente de desarrollo, así que no se hicieron reintentos.' : 'QA rejected it and no finding can be corrected by the developer agent, so there were no retries.')
      : (es ? `QA la rechazó otra vez tras los reintentos${values.reason_suffix}.` : `QA still rejected it after the retries${values.reason_suffix}.`));
  }

  // A language that lacks a kind uses the English text; tests/messages-language.test.mjs fails the build of Relevo before that happens.
  const lines = CATALOG[language_]?.[kind] ?? CATALOG.en[kind];
  const out = [];
  lines.forEach((template) => {
    const names = [...template.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]);
    const optionalEmpty = names.some((n) => !present(values[n]) && !n.endsWith('_suffix'));
    if (names.length > 0 && optionalEmpty) return;
    out.push(template.replace(/\{\{(\w+)\}\}/g, (_, n) => (n === 'checklist' || n === 'qa_notes_marker' || n === 'body' || n === 'wait_marker' || n === 'stalled_marker' || n === 'qa_record_marker' || n === 'qa_commit_marker' || n === 'fix_run_marker' || n === 'phase_lines' || n === 'missing' || n === 'next_line' || n === 'blockers' ? String(values[n] ?? '') : shorten(values[n] ?? ''))));
  });

  // Collapse repeated blank lines and trim the ends.
  if (local) out.forEach((l, i) => { out[i] = l.replace(new RegExp(`@${NOBODY}\\s?`, 'g'), '').replace(new RegExp(`${NOBODY}`, 'g'), ''); });
  const collapsed = out.filter((l, i) => !(l === '' && (out[i - 1] === '' || i === 0)));
  while (collapsed.length > 0 && collapsed[collapsed.length - 1] === '') collapsed.pop();
  return collapsed.join('\n');
}
