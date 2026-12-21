## Context

`relevo-queue.yml` listens to `issues: closed, labeled, unlabeled, edited` and a 30-minute schedule; its `requeue` job is billed at least one minute per run. A job skipped by its job-level `if` is billed nothing. `init` already rewrites the template per project (`runnerLine`) and compares the wanted text with the file; a mismatch goes through the three-way update that keeps the person's changes.

## Goals / Non-Goals

**Goals:** run `requeue` only on events that can free a slot; space the schedule; keep renamed labels working.
**Non-goals:** the digest, local dispatch of the queue (D14), a variable-gated schedule (D8), the pause between builds (D6), moving logic into `go`/`ship` (D7), the back-off values (D11).

## Decisions

- **Job-level condition (D13).** The `requeue` `if` becomes `vars.RELEVO_CLOUD_GO != 'off' && github.event.action != 'edited' && (github.event_name != 'issues' || github.event.action == 'closed' || (github.event.action == 'unlabeled' && (github.event.label.name == 'relevo:building' || github.event.label.name == 'relevo:built')) || (github.event.action == 'labeled' && github.event.label.name == 'relevo:urgent'))`. Schedule and dispatch events have a non-`issues` event name and pass.
- **Effective names (D9).** A new `queueLabelsLine(workflow, names)` in `scripts/lib/init.mjs`, applied next to `runnerLine`, replaces the default names with `resolveLabelNames(facts.config?.labels)` values; it throws if the template lacks them. Because `wanted` changes with `labels`, the existing comparison reports the file as not up to date and the update flow applies.
- **Schedule in the template (D10).** `cron: '41 */2 * * *'`, no key in `relevo.yml`; the existing update keeps a hand-edited schedule (C4).
- **Docs (D11).** The 30-minute sentences in `docs/execution.md` and `docs/guide.md` (and `.es`) say the queue looks every 2 hours and after every build.
- **`doctor` unchanged (A2).**

## Risks / Trade-offs

- A label changed by hand that would let an issue start but is not in the list waits for the next listed event or the schedule, at most about 2 hours. Accepted.
- A retry after a usage limit can start up to about 2 hours after its time. Documented.
- Measured saving is an estimate (about 1,790 to about 400 minutes).
