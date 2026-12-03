# Proposal

## Why

When a person builds an issue locally in a `tracker: github` project, nobody else sees how far the build is or what it spent: the only trace on GitHub is the `building` label. A Build report comment, edited as the build goes, lets the rest of the team follow it (issue #259, depends on #258, which keeps the full usage and the login in the local state).

## What Changes

- A local build in a `tracker: github` project creates one Build report comment on the issue when it starts: the GitHub login of who runs it, the phase and the minutes so far. With `tracker: files` nothing is published.
- The same comment is edited (never a second one) when the phase, the group, the tasks done or an agent change, at most once every 60 seconds; the closing edit when the build ends is never delayed.
- At the end, whatever the outcome, the comment holds the sentence and the hidden `relevo:usage` marker of the cloud usage comment (turns, cost, tokens, agents, models, quota windows when reported) plus a note that it was a local build run by that login. With no usage reported it says the usage is unknown and carries no marker.
- `--resume` and `--retry` edit the same comment: totals are added and every attempt is listed with its result.
- A failure to create or edit the comment is said once in the terminal, never stops the build, and the next change tries again; a deleted comment is created again.
- The text is in the configured language of the project.
- A tracker verb to edit one comment (`commentEdit`) is added to the `github` backend, to `scripts/tracker.mjs` and to the REST version used in web sessions.
- **Reworded**: the requirement "A local build says what it used" no longer says a local build posts nothing: with `tracker: github` it publishes the Build report and nothing else.
- `GLOSSARY.md` gets the term **Build report**.

## Capabilities

### New Capabilities

### Modified Capabilities
- `execution-modes`: reworded "A local build says what it used" (C1) and a new requirement for the Build report, its edits, its closing content and its attempts.
- `web-sessions`: a comment can be edited over the REST API in a remote session.

## Impact

- `scripts/lib/tracker/github.mjs`, `scripts/lib/tracker/index.mjs` (verb `commentEdit`; the `files` backend has no Build report), `scripts/tracker.mjs`, `scripts/lib/gh-web.mjs`.
- `scripts/lib/go-local.mjs` (create and edit from `tick()` and at the end), a new `scripts/lib/build-report.mjs` (body, throttle, attempts), `scripts/lib/run-usage.mjs` (`usageMarker` says the run was local and by whom), `scripts/lib/messages.mjs` (English and Spanish).
- Tests under `tests/`; `CHANGELOG.md`, `GLOSSARY.md`.
- Out of scope: the local state breakdown (#258), `/relevo:status`, the digest and the warning for a build with no news.
