# Design

## Context

`go-local.mjs` already prints a line from `tick()` when `snapshotKey` changes, and at the end keeps the full usage (#258) and the login in the state. The tracker has `commentAdd` and `commentsList` but no way to edit a comment; `gh-web.mjs` (REST version for web sessions) covers `issue view/list/create/edit` only. `usageLine` and `usageMarker` build the cloud sentence and marker; `parseUsageMarker` accepts only comments of a Bot, so the digest will not count this comment until the issue that shows local builds reads it (out of scope).

## Goals / Non-Goals

**Goals:** one Build report per issue, created at start, edited at most once a minute, closed with the usage (D3, D4, D6, D7, D9, D10); a failure never stops the build (C2); language of the project (C3).
**Non-Goals:** `/relevo:status`, digest, stale-build warning, anything for `tracker: files`.

## Decisions

- **New verbs `commentCreate(n, body) -> { id, url }` and `commentEdit(n, id, body)`** in `VERBS`, the `github` backend (`gh api -X POST repos/{owner}/{repo}/issues/{n}/comments` and `-X PATCH repos/{owner}/{repo}/issues/comments/{id}`, `--input -` with a JSON body on stdin, `--repo` scope turned into the explicit repository) and `scripts/tracker.mjs` (`comment-create`, `comment-edit`). `commentAdd` stays as it is. A refused edit that says 404 means the comment is gone. `gh api` already passes through in every session (web-sessions), but `ghClient` in a remote session throws for it: it is made to run the real `gh api`. The `files` backend gets no verb: with `files` the build never calls them.
- **`scripts/lib/build-report.mjs`** (pure): `renderReport({ snapshot, attempts, login, usage, final, language, now })` and a `createReporter({ tracker, issue, ... })` that owns the throttle. It keeps the comment id in memory and in `report.json` of the state folder, creates the comment on the first publish, and creates a new one when an edit says the comment no longer exists (404). The reporter takes `now`, so tests need no real clock.
- **Throttle (D7):** `publish(snapshot)` edits only if `snapshotKey` changed and `now - lastEditAt >= 60000`; a skipped change stays pending and the next `tick()` publishes it. `close()` edits at once. The first publish (create) is never delayed.
- **Attempts (D9):** the comment carries a hidden `<!-- relevo:build-report {"attempts":[...]} -->` with `{ started, result, turns, cost, tokens }` per attempt. `--resume` and `--retry` find the existing Build report by that marker among the comments of the issue (`commentsList`, written by the same login), keep its attempts, and add the new one; the totals shown are the sums. `state.prepare` empties the state folder, so the marker on the issue is the memory across attempts, not the disk.
- **Closing body (D6):** `usageLine(totals, { language })` plus `usageMarker(totals)` extended with `local: true` and `by: <login>` (additive keys; the digest ignores them), plus a note "local build run by <login>" from a new phrase. No usage: the sentence "the usage of the run is unknown" as the cloud comment says it, no marker. The quota is in `usageLine` already and is left out when absent. While running, the body shows login, phase, group, tasks, minutes, turns and tokens, never the cost (A2), and the time of the edit (`updated <UTC>`) so a killed build shows its age.
- **Failures (C2):** every tracker call in the reporter is in try/catch; the first failure prints one terminal line (`build_report_off`) and later ones are silent; the next publish tries again. A `files` project builds no reporter, as `localRefs(config)` already tells.
- **Wording (C3):** new phrases in `messages.mjs`, English and Spanish, with the existing catalog check.
- **Glossary:** the entry **Build report**, exactly as the issue gives it, appended to `GLOSSARY.md`.

## Risks / Trade-offs

- [Rate limits] -> at most one edit a minute per build, plus create and close.
- [Reporter finds another person's Build report on `--resume`] -> it looks only at comments carrying the marker and the login of whoever runs now; otherwise it creates its own.
- [Digest ignores a comment by a person] -> accepted here; the issue that shows local builds changes the reader.
- [Kill leaves a stale comment] -> the edit time is in the body.

## Open Questions

None.
