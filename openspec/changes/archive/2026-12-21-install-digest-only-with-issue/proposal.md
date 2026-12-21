# Proposal

## Why

`init` adds `relevo-digest.yml` to every repository, even when `digest.issue` is not set in `relevo.yml`. Without it the digest runs every working day and, whenever something is waiting, ends with an error that names `digest.issue`: in a private project, 18 of 34 runs (2 November to 19 December) failed this way (issue #289).

## What Changes

- `init` adds `relevo-digest.yml` only when `digest.issue` is set; without it, no task for the digest workflow is listed.
- When `digest.issue` is not set and the repository already has `relevo-digest.yml`, `init` lists a manual task saying the workflow is not needed, that the person can delete the file or set `digest.issue` to keep it. `init` deletes nothing.
- When `digest.issue` is set, `init` checks and updates the file as it does today (changes of the person are kept).
- `doctor` warns that the digest workflow is missing only when `digest.issue` is set.
- The documentation that lists the workflows `init` adds says the daily digest is added only when `digest.issue` is set.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `init-doctor`: the requirement that lists the workflows `init` adds (digest only with `digest.issue`, manual task for an existing one) and the requirement that judges the workflows that run (no missing-digest warning without `digest.issue`).

## Impact

- `scripts/lib/init.mjs` (loop over `WORKFLOW_FILES`), `scripts/lib/doctor.mjs` (workflow check), their tests, `docs/` (commands and configuration pages, English and Spanish) and `CHANGELOG.md`.
- Out of scope: the queue workflow, `scripts/digest.mjs` (a digest installed by hand without `digest.issue` still ends with the error), and the digest schedule.
