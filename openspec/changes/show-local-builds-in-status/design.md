# Design

## Context

#259 made a local build create and edit one comment, the Build report, by the person who runs it (a user, not a Bot). Its hidden marker `relevo:build-report` holds the attempts (`running | ok | failed | interrupted`); at the end it also holds the `relevo:usage` marker with `local: true` and `by`. `parseUsageMarker` accepts only Bot comments, so the digest ignores it today. `status` has `buildingElsewhere` (issue and title only) and `digestUsageLine`. The progress is only in the wording (`local_progress`), which must not be parsed.

## Goals / Non-Goals

**Goals:** progress, runner and age for a build elsewhere (D5, D8); a quiet warning at more than 15 minutes; a separate digest line (D5); the language of the project (C3).
**Non-Goals:** publishing (#259), a threshold key, detecting a dead process, `tracker: files`.

## Decisions

- **Progress in the marker.** `renderReport` adds `progress: { phase, group, tasks, minutes }` (the fields of `local_progress`) to the hidden JSON while running; `parseReport` returns it when well formed and drops it otherwise. Additive: older reports have none and are shown as "another machine" with the author and age only.
- **Reading for status.** In `gatherStatus`, for each `building` + `local` issue, the comments are read (as the progress comment already is) and `findReport` (relaxed to take the newest Build report whoever wrote it, since the reader is another person) gives `{ attempts, progress, by: comment author login, updatedAt: comment updated_at }`. A read that fails is not added to `unread` (the spec says status says what it says today) and the issue stays in `buildingElsewhere` without progress. Issues whose state exists on this machine are not read. `tracker: files` never reaches this code (status for files reads files).
- **Ended and quiet.** A build has ended when its last attempt is not `running`. Quiet means `now - updatedAt > 15 min` strictly, computed in whole minutes shown as N; a fixed constant `QUIET_MINUTES = 15` in `status.mjs`.
- **Output.** `buildingElsewhere` entries gain `report` (or null). The section "Building on another machine" shows `#n phase… (@by, last edit N min ago)` or `#n no news for N min, may have stopped (@by)`; entries with no report keep today's text.
- **Digest.** `gatherRuns` also keeps the comments that carry both a `relevo:build-report` marker and one `relevo:usage` marker with `local: true`, read by a new `parseLocalUsage` in `run-usage.mjs` that reuses the figure parsing of `parseUsageMarker` without the Bot check (the Build-report marker and `local: true` take its place). They are returned as `localUsage`, never mixed into `usage`. `buildStatus` sums them with `sumUsage` and `digestLocalLine` writes "Local builds, last 7 days: …" next to the usage line with the same notional wording. A comment without the usage marker adds nothing; a failed read yields none.
- **Trust.** A person can type a marker, but a Build report is by a person by design; both markers and `local: true` are required, and the totals never come from the wording.

## Risks / Trade-offs

- [A person's comment counted in the digest] -> accepted for the local line; the cloud line keeps the Bot check.
- [Extra reads] -> one comments read per local building issue, only when not on this machine.
- [Clock skew between machines] -> the age uses GitHub's `updated_at` against the reader's clock; a skew of minutes can flag early, accepted.

## Open Questions

None.
