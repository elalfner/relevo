# Proposal

## Why

When the `relevo:ship` run has to merge the base branch, the new head often gets no checks and the label stops with "no check ran on this pull request". GitHub does create the runs but holds them until a person approves them, and the comment does not say so, so applying the label again cannot help.

## What Changes

- A person who applies `relevo:ship` in this situation is told exactly what to do so that the next `relevo:ship` can succeed.
- Nothing is asked when the checks of the approved head still vouch for the code, also after the run merged the base branch.
- The texts that say a push with the workflow token starts no workflow are corrected.

## Capabilities

### New Capabilities

### Modified Capabilities
- `ship`: held workflow runs stop the unattended ship with instructions; checks of the approved head also count after merging the base.

## Impact

`scripts/lib/ship-unattended.mjs`, `scripts/lib/ship-github.mjs`, `scripts/lib/ship.mjs`, `scripts/lib/messages.mjs`, `scripts/lib/doctor.mjs`, `templates/workflows/relevo-ship.yml`, `docs/`, `GLOSSARY.md`, tests.
