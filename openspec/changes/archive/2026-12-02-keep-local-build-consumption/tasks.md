# Tasks

## 1. Keep the usage and the login

- [x] 1.1 In `scripts/lib/go-local.mjs`, write the whole `answer.usage` to the state (`state.totals`) instead of three fields, keeping the terminal sentence as it is; verify in `tests/go-local.test.mjs` with a runner answer that has agents, models and quota, one with totals only, and one with no usage.
- [x] 1.2 Read the GitHub login at the start of a local build through the existing `runner.capture` (`gh api user --jq .login`) and pass it to `writeBuildStart` (`scripts/lib/build-state.mjs`, new optional `login` in `build.json`, exposed by the snapshot); leave it out when `gh` fails; verify in `tests/go-local.test.mjs` and the build-state tests, including that a failing `gh` or an unwritable state never changes the status of the build.

## 2. Print it in status

- [x] 2.1 In `scripts/lib/local-status.mjs`, give `usageLine` the full `snapshot.totals` so the breakdown by agent and model and the quota print after the line of totals in the language of the project, and print who ran the build when the snapshot has a login (phrase `run_by` in `scripts/lib/messages.mjs`, English and Spanish); verify in `tests/local-status.test.mjs` for the full state, totals only, no quota, no login and the Spanish language.

## 3. Documentation

- [x] 3.1 Add the entry to `CHANGELOG.md` (#258) under `[Unreleased]`; the version is bumped at release time, as `RELEASING.md` says.

## 4. Verification

- [x] 4.1 Run the full test suite and `openspec validate keep-local-build-consumption`; both pass.
