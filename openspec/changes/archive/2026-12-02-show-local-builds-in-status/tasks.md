# Tasks

## 1. The Build report carries its progress

- [x] 1.1 In `scripts/lib/build-report.mjs` add `progress` to the hidden marker while running and read it back in `parseReport` (dropped when malformed); verify in `tests/build-report.test.mjs` that the marker holds it and that a report without it parses.
- [x] 1.2 Pass the snapshot fields from `publish` in `scripts/lib/go-local.mjs`; verify in `tests/go-local.test.mjs`.

## 2. Read it

- [x] 2.1 In `scripts/lib/status-data.mjs` read the Build report of each `building` + `local` issue not on this machine (author, `updated_at`, attempts, progress); an unreadable one goes to `unread`; verify with a fake `gh` for readable, missing and failing.
- [x] 2.2 Add `parseLocalUsage` to `scripts/lib/run-usage.mjs` and return `localUsage` from `gatherRuns`; verify that a Bot-less comment with both markers counts, one without the usage marker or without `local` does not, and that `usage` is unchanged.

## 3. Show it

- [x] 3.1 In `scripts/lib/status.mjs` show progress, who and the age for a build elsewhere, the quiet warning (more than 15, not exactly 15, never when ended), and today's line when there is no report; English and Spanish; verify in `tests/status.test.mjs` for each scenario.
- [x] 3.2 Add the digest line for local builds, notional when a subscription, absent without data, cloud line untouched; verify in the digest tests, English and Spanish.

## 4. Documentation and verification

- [x] 4.1 Add the entry (#260) to `CHANGELOG.md` under `[Unreleased]`.
- [x] 4.2 Run the full test suite and `openspec validate show-local-builds-in-status`; both pass.
