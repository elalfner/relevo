# Proposal

## Why

A run reports one total of turns, cost and tokens, so nobody can tell which phase made it slow or expensive, nor how much of the elapsed time was the agent working and how much was a person being needed.

## Outcome

After a build, a person can read in the `built` comment which phase took the time and the tokens, and how long the work waited for a person.

## What Changes

- The budget ledger of a run also keeps the duration of the phases that are not agents (preflight, validation gate, CI), and an optional label (the developer group) for an agent.
- The `built` comment shows one line per phase that ran, with duration and, for agents, tokens, and the hand-off time before this build.
- A script reads an issue and prints the work time of each run apart from the hand-off time between runs.
- A `fix` run records when it started in the comment that ends it.

## Capabilities

### New Capabilities

### Modified Capabilities
- `go`: the built hand-off reports time by phase and hand-off time apart from work time.

## Out of scope

- Changing any limit or deciding which lens runs: the issues about the turn limit and the QA rounds do that, with these figures.
- Measuring the cost of the starting context of an agent: #228 already did.

## Impact

`scripts/lib/run-budget.mjs`, `scripts/run-budget.mjs`, `scripts/preflight.mjs`, `scripts/validation-gate.mjs`, `scripts/lib/hand-off.mjs` and `scripts/hand-off.mjs` (new), `scripts/lib/messages.mjs`, `scripts/render-message.mjs`, `skills/go`, `skills/fix`, `GLOSSARY.md`, tests.
