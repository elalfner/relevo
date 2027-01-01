# Proposal

## Why

Every round of the QA retry runs the validation gate and all the active lenses again, even when a single lens blocked and the fix touched a small area. In #300 and #311 the rounds after a rejection took hours.

A fix round costs the gate and the lenses that rejected, and the work is still reviewed by every active lens before it reaches a pull request.

## What Changes

- The first round of QA runs the gate and all the active lenses, as today.
- A retry runs the gate, the `spec` lens and the lenses that blocked.
- When a narrowed retry passes, every active lens runs once more on the final result. A blocking finding there takes the path of a rejection after the retries and uses no developer attempt.

## Out of scope

- Turning off or skipping a lens by the risk of the diff: the lenses stay always on (#280 to #283).
- The rounds that `review` runs after a base merge: #242 and #243 already cover them.

## Capabilities

### New Capabilities

### Modified Capabilities

- `qa-lenses`: which lenses run in each round of QA, and the final full pass.

## Impact

`scripts/lib/lens-plan.mjs`, `scripts/lens-plan.mjs`, `scripts/lib/qa-aggregate.mjs`, `skills/go/references/qa-run.md`, the Antigravity adapter that rewrites it, and their tests. No new dependency.
