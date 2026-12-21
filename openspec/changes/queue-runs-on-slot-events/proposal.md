## Why

`relevo-queue` re-evaluates the queue on every label change of every issue, and each run is billed at least one minute. In a private project measured from 2 November to 19 December the queue used about 1,790 minutes: 84 % came from label changes made by people and local commands, and no issue was ever `queued`, `blocked` or carried a `go` label. Only a few events can let a waiting issue start.

## What Changes

- The `requeue` job of `templates/workflows/relevo-queue.yml` runs only for an issue closed, `building` removed, `built` removed, `urgent` added, the schedule and `workflow_dispatch`; every other `labeled`/`unlabeled` event skips it at its job-level condition (billed nothing), together with the existing `RELEVO_CLOUD_GO` condition.
- The schedule changes from `*/30 * * * *` to `41 */2 * * *`, fixed in the template (no new key in `relevo.yml`).
- `init` writes the effective names of `building`, `built` and `urgent` (from `labels` in `relevo.yml`) into that condition, and reports `relevo-queue.yml` as not up to date when `labels` changes.
- `docs/execution.md`, `docs/guide.md` and their `.es` versions say the queue looks every 2 hours and after every build; the waits of a usage-limit retry (30 minutes, 2 hours, 5 hours) stay as minimum waits.
- `GLOSSARY.md` gets the entry **Queue re-evaluation**.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `go`: the requirement "Queue re-evaluation" names the events that trigger it instead of "a label change" and sets the 2-hour schedule.
- `init-doctor`: `init` writes the effective label names into the queue workflow condition and reports the workflow as not up to date when `labels` changes.
- `usage-limit-retry`: the waits are minimum waits; the retry starts at the first queue look after its time.

## Impact

- `templates/workflows/relevo-queue.yml`, `scripts/lib/init.mjs` (a new rewrite step next to `runnerLine`), `scripts/lib/labels.mjs` (read only).
- Tests: `tests/queue-workflow.test.mjs`, `tests/init.test.mjs`, `tests/workflow-upgrade.test.mjs`.
- Docs: `docs/execution.md`, `docs/guide.md`, `.es` versions, `GLOSSARY.md`.
- Out of scope: the digest workflow, local commands dispatching the queue (D14), a schedule gated by a variable (D8), the pause between builds (D6), moving the logic into `go`/`ship` (D7), the back-off values (D11). `doctor` gets no new check (A2).
