# Proposal

## Why

A local build with Claude never keeps the quota windows of the account. `go-local` runs `claude -p --output-format json`, whose stdout is one final JSON object with no `rate_limit_event` entries. `readAnswer` hands that object to `readUsage`, `quotaOf` finds no event, and `totals.json` has no `quota`, so neither `status` nor the Build report can show it. With Antigravity it works, because its summary carries the events. Found while testing #258 (issue #264).

## What Changes

- The local run with Claude asks for `--output-format stream-json --verbose`, which prints one JSON entry per line, including the `rate_limit_event` entries and the final `result`. The flags of the cloud workflow do not change.
- `readAnswer` reads that stream: the text of the answer is the `result` of the last `result` entry, and the usage (turns, cost, tokens, agents, models and now the quota windows) comes from the whole stream through `readUsage`, which already reads one entry per line. A stdout that is one JSON object (as before) or plain text is read as it is today.
- Nothing else changes: the progress lines and the Build report read the state folder, not the stdout, and the run guard of Antigravity is a different command.
- Not breaking.

## Capabilities

### New Capabilities

### Modified Capabilities
- `execution-modes`: a local build with Claude keeps the quota windows of the account when the runner reports them.

## Impact

- `scripts/lib/run-flags.mjs` (the `json` option asks for the stream), `scripts/lib/go-local.mjs` (`readAnswer`).
- Tests: `tests/go-local.test.mjs` (the dry-run command line and `readAnswer` with a stream), `tests/run-flags.test.mjs`; `CHANGELOG.md` and the version as `RELEASING.md` says.
- Out of scope: the cloud workflow flags, the Antigravity runner, how `quotaOf` or `readUsage` compute windows.
