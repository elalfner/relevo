# Proposal

## Why

The paid comparison of one QA agent with the five lenses (#280) ran on 2026-12-12 and 2026-12-13, and its result is written only in issue #282. The lens evaluation pages still say that no measurement of the single agent exists, so a reader cannot tell why the five lenses stay.

## What Changes

- `docs/lens-evaluation.md` and `docs/lens-evaluation.es.md` gain a section dated 2026-12-13 with the figures of D20, the decision rule, its outcome (neither model passes, the lenses stay) and what the run does not show.
- The two sentences that say there is no measurement or no recorded result point to that section.
- `CHANGELOG.md` gets an entry under Unreleased.
- No code, lens, command or evaluation script changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `documentation`: adds the requirement that the lens evaluation pages record the one-agent comparison and the decision taken from it.

## Impact

The two lens evaluation pages and `CHANGELOG.md`. The figures come from the issue (D20): the report of the run is not in the repository and is not committed.
