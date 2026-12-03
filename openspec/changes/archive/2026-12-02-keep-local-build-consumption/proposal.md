# Proposal

## Why

A local build ends with a one-line total of turns, cost and tokens, and `go-local.mjs` throws away the rest of what `readUsage` returned: the breakdown by agent and by model, the quota windows of the account, and nothing records who ran the build. Later issues publish and show that consumption, so it has to be kept first (issue #258).

## What Changes

- When a local build ends, the state keeps the whole usage that `readUsage` returns (turns, cost, tokens, cached tokens, agents, models, replicas and quota), not only three totals. Missing parts (no quota, no breakdown, no usage) are left out without error.
- When a local build starts, the state records the GitHub login of the person who runs it, read from the `gh` sign-in the build already uses. If `gh` cannot say, the login is left out and the build goes on.
- `go-local.mjs status <issue>` prints, after the line it prints today, the breakdown by agent and by model and the quota windows, in the configured language, and who ran the build.
- Failing to read or write the usage or the login never fails or stops the build.
- Not breaking: the terminal sentence at the end of a build and the format of `totals.json` readers keep working (new fields are additive). Nothing is posted to the issue.

## Capabilities

### New Capabilities

### Modified Capabilities
- `execution-modes`: the requirement "A local build says what it used" (no longer limited to three totals and no breakdown) and "The progress of a local build can be read while it runs" (the ended build shows the breakdown, the quota and who ran it).

## Impact

- `scripts/lib/go-local.mjs` (keep the full usage, record the login), `scripts/lib/build-state.mjs` (`totals.json` holds the usage, `build.json` the login, the snapshot reads both), `scripts/lib/local-status.mjs` (print the detail), reusing `usageLine` and `readUsage` from `scripts/lib/run-usage.mjs` unchanged.
- `scripts/lib/messages.mjs` only if a phrase for "run by" is needed (English and Spanish).
- Tests under `tests/` (`go-local`, `local-status`, `usage`); `CHANGELOG.md` and the version as `RELEASING.md` says.
- Out of scope: publishing to the issue (Build report issue), `/relevo:status` and the digest.
