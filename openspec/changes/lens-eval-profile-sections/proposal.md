# Proposal

## Why

The first paid run of the single-agent comparison (2026-12-13) failed for both models on one defect, found but tagged `bugs` instead of `code`. The evaluation gave no reviewer the stack profile section a build gives, and its single agent had no rule for a finding that fits two categories, so the result cannot be trusted as measured (issue #283).

## What Changes

- The evaluation gives the `security` and `code` lenses their stack profile sections, as a build does, and the single agent both.
- The preamble of the single agent says that `bugs` yields to any other lens that also covers the finding.
- New option `--single-model <sonnet|opus>` to run and pay for one model of the single agent.
- Two new seeded `code` cases: `code/flutter/future-created-in-build` and `code/vue/listener-not-removed` (15 cases become 17).
- A saved call is reused only when everything the reviewer receives is the same. Today the orchestrator note and the interface rules are not part of the key.
- Both lens evaluation pages describe the above and say that the run of 2026-12-13 gave no reviewer a stack profile section.

Not changed: the `agents/qa-*.md` files, the stack profiles, how `go`, `fix` and `review` run QA, and the decision rule of #280. No paid run is part of this change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `qa-lenses`: inputs of the evaluation, category priority of the single agent, choice of one model, reuse of saved calls, two more seeded cases.
- `documentation`: the lens evaluation pages describe the new inputs and options and the limit of the 2026-12-13 run.

## Impact

`scripts/lib/lens-eval.mjs`, `scripts/eval-lenses.mjs`, `tests/eval-lenses.test.mjs`, `tests/fixtures/lens-defects/code/`, `docs/lens-evaluation.md`, `docs/lens-evaluation.es.md`, `CHANGELOG.md`. Calls saved before this change run again, because every prompt changes.
