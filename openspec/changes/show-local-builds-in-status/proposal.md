# Proposal

## Why

`/relevo:status` says "Building on another machine, no progress here" for an issue that someone builds locally, and the weekly digest adds up only cloud runs. Since #259 a local build publishes a Build report on the issue; this change reads it so a teammate sees how far the build is, whether it may have stopped, and what local builds spent (issue #260, depends on #259).

## What Changes

- `status` reads the Build report of each issue that is `building` with `local` and is not built on this machine, and shows the phase, group, tasks done, minutes, who runs it and how long ago the comment was last edited, instead of the line with no progress.
- A local build that has not ended and whose Build report was last edited more than 15 minutes ago is shown as "no news for N min, may have stopped". Exactly 15 minutes is not flagged; an ended build never is. The threshold is fixed; `relevo.yml` gets no key.
- The digest adds one separate line for local builds (runs, turns, cost, tokens; the cost is marked notional when the mode is a subscription), read from the usage marker of the Build report. The cloud line is unchanged and local runs are never added to it.
- A Build report with no usage marker adds nothing to the digest. An unreadable Build report leaves the line "on another machine, no progress here" and the digest without the local line. `tracker: files` and a build on this same machine are unchanged.
- The hidden marker of the Build report (`relevo:build-report`) also carries the progress of the build (phase, group, tasks, minutes), so a reader does not parse the wording.
- Text in the configured language of the project.

## Capabilities

### New Capabilities

### Modified Capabilities
- `status`: the builds of other machines show their progress and a warning when quiet; the digest has a line for local builds.
- `execution-modes`: the Build report carries its progress in the hidden marker.

## Impact

- `scripts/lib/build-report.mjs` (progress in the marker, a reader for it), `scripts/lib/run-usage.mjs` (reader of the usage of a local Build report), `scripts/lib/status-data.mjs` (read the Build reports and the local usage), `scripts/lib/status.mjs` (lines for status and digest), `scripts/lib/messages.mjs` if phrases are shared.
- Tests under `tests/`; `CHANGELOG.md`.
- Out of scope: publishing and editing the Build report (#259, only the marker gains a key), a configurable threshold, detecting that the process died.
