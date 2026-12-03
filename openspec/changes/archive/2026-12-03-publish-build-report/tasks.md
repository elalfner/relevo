# Tasks

## 1. Edit a comment through the tracker

- [x] 1.1 Add `commentCreate` and `commentEdit` to `VERBS` (`scripts/lib/tracker/index.mjs`), to the `github` backend (`scripts/lib/tracker/github.mjs`, `gh api` POST and PATCH with the body from stdin) and to `scripts/tracker.mjs` (`comment-create`, `comment-edit`); verify in `tests/` for the tracker that the `gh` call is the expected one and that a refusal throws.
- [x] 1.2 In `scripts/lib/gh-client.mjs` let `gh api` run the real `gh` in a remote session instead of throwing; verify in `tests/gh-web.test.mjs` that a create and an edit of a comment reach `gh api` and that a refusal is reported with its reason.

## 2. The report

- [x] 2.1 Add phrases (running body, closing note, unknown usage, "run by", `build_report_off`) to `scripts/lib/messages.mjs` in English and Spanish; verify with the catalog tests.
- [x] 2.2 Extend `usageMarker` in `scripts/lib/run-usage.mjs` with `local` and `by` and check that `parseUsageMarker` and the digest totals are unchanged; verify in the usage tests.
- [x] 2.3 Create `scripts/lib/build-report.mjs`: the body for running and for the end (usage, no usage, no quota, no cost while running), the attempts marker, the 60-second throttle, the immediate close, one terminal line on failure, retry on the next change and a new comment when the old one is gone; verify in `tests/build-report.test.mjs` with a fake tracker and clock for each scenario of the specification.

## 3. Wire it into the local build

- [x] 3.1 In `scripts/lib/go-local.mjs`, build the reporter only for `tracker: github`, create the comment at the start, publish from `tick()`, close after the usage is known whatever the status, and find the previous Build report on `--resume` and `--retry`; verify in `tests/go-local.test.mjs`: github publishes, files publishes nothing, a failing tracker never changes the status of the build, resume and retry list both attempts.

## 4. Documentation

- [x] 4.1 Append the **Build report** entry to `GLOSSARY.md` exactly as the issue gives it, and add the entry (#259) to `CHANGELOG.md` under `[Unreleased]`; verify with `git diff` that nothing else in those files changed.

## 5. Verification

- [x] 5.1 Run the full test suite and `openspec validate publish-build-report`; both pass.
