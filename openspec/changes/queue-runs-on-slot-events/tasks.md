## 1. Workflow template

- [ ] 1.1 In `templates/workflows/relevo-queue.yml`, set the schedule to `41 */2 * * *` and update the header comment.
- [ ] 1.2 Replace the `requeue` job condition with the D13 condition on the default label names, keeping `RELEVO_CLOUD_GO` and the `edited` exclusion.

## 2. init

- [ ] 2.1 Add `queueLabelsLine` in `scripts/lib/init.mjs` that writes the effective `building`, `built` and `urgent` names (from `resolveLabelNames`) into the condition, and apply it for `relevo-queue.yml` in the workflow loop.
- [ ] 2.2 Check that a change in `labels` makes `init` report the file as not up to date, and that a hand-edited schedule survives the update.

## 3. Tests

- [ ] 3.1 `tests/queue-workflow.test.mjs`: the schedule, the condition for each event in the scenarios (skipped/runs), and `RELEVO_CLOUD_GO`.
- [ ] 3.2 `tests/init.test.mjs` / `tests/workflow-upgrade.test.mjs`: renamed labels in the condition, not-up-to-date after `labels` changes, schedule kept.

## 4. Docs

- [ ] 4.1 Update the retry sentences in `docs/execution.md`, `docs/guide.md` and their `.es` versions (queue looks every 2 hours and after every build).
- [ ] 4.2 Add the **Queue re-evaluation** entry at the end of `GLOSSARY.md`, exactly as in the issue.
- [ ] 4.3 Add the `CHANGELOG.md` entry.

## 5. Verify

- [ ] 5.1 Run the test suite and `openspec validate queue-runs-on-slot-events`.
