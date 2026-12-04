# Design

## Context

See proposal.md. `planLocalRun` builds `claude -p <prompt> ...runFlags(config, { json: true })`, so Claude prints one final object. `readUsage` and `quotaOf` (`lib/run-usage.mjs`) already accept the text of a log with one JSON entry per line (`entries()`), which is how the cloud reads `stream-json` logs, so they need no change. The progress lines and the Build report come from the state folder (`build-state.mjs` snapshot), not from stdout; `agent-guard.mjs` belongs to Antigravity.

## Goals / Non-Goals

**Goals:**
- Keep the quota windows of a Claude local build, with the same shape the cloud uses.
- Keep the answer text and the usage totals exactly as they are now.

**Non-Goals:**
- Changing the cloud flags, Antigravity, or how windows are computed.
- Showing the stream live (stdout is still read once at the end).

## Decisions

- **Switch the format in `runFlags` under the existing `json` option.** With `json: true` it returns `--output-format stream-json --verbose` (Claude requires `--verbose` with `stream-json` in print mode). The option keeps its name and its single caller; the workflow calls without it, so its literal flags and the test that compares them do not change. Alternative: a new option; rejected, nothing else asks for a single object.
- **`readAnswer` reads lines.** Parse the stdout as entries; if there is a `result` entry take its `result` string as the text and call `readUsage` on the whole stdout. When stdout is one JSON object (a `result` itself, the old format) it is the same path, since a single entry is also an entries list. When no entry parses the raw output is the text with no usage, as today. The Antigravity branch is untouched.
- **No change to `quotaOf`.** It already filters `rate_limit_event` entries and returns the windows from the first and last event.

## Risks / Trade-offs

- [The stream is larger than one object and is held in memory until the run ends] → `go-local.mjs` already collects stdout as a string; a run's stream is megabytes at most. Accepted.
- [A future `claude` version changes the event shape] → `quotaOf` ignores what it does not know and returns no windows, so the build is unaffected.
