# Proposal

## Why

A write can reach the server and its answer can be lost. If the person then changes the input and retries, the screen can report success for data that was never saved. In the first comparison run all three builds had this defect and the `bugs` lens did not report it in the build of Relevo.

## What Changes

- The developer agent is told the case of a lost answer followed by a retry, and to report an open question when what the person should see is not settled.
- The `bugs` lens gets no new lines: the evaluation shows it already reports a retry that can report success for an input the server did not save. The requirement states that behaviour.
- The lens evaluation gets a seeded case of this defect, with a bad and a good variant.

A build whose write can be retried does not report success for an input that the server did not save. Out of scope: new questions in `issue` or `think`; leaving a view while a write is in flight and typed text lost when the layout changes; the other lenses.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `go`: the developer of a build handles a retry after a lost answer.
- `qa-lenses`: the `bugs` lens reports that defect and the evaluation measures it.

## Impact

`agents/dev.md`, `docs/lens-evaluation.md`, `tests/fixtures/lens-defects/bugs/`, tests of the evaluation and of the agent files. No new dependency.
