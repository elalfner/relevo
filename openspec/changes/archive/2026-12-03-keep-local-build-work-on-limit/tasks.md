# Tasks

## 1. Keep the work when a local build is cut

- [x] 1.1 Add `scripts/rescue-local.mjs` and `scripts/lib/local-rescue.mjs`: inside the worktree, assess the work with `assessKept` (stranded-work rules) and commit it through `runRescue` as `wip: stopped by limit (#N)` with the `Issue-hash:` and tasks trailers, pushing without force; `adopt-stranded.mjs` stays as it is. Verify with `node --test tests/local-rescue.test.mjs` (decision from the issue, what counts as saved).
- [x] 1.2 In `runLocal` (`scripts/lib/go-local.mjs`), when the runner ends with a status other than 0, run the rescue in the worktree through `runRescue`; on a saved push (or nothing uncommitted) move the issue `building`+`local` → `build-failed` through the tracker (`gh` labels, or the files tracker) with no comment; on a refusal, remote ahead or any other failure keep the worktree and the labels and print the detail (file and line for a scan). Verify in `tests/go-local.test.mjs`: work saved, clean worktree, scan refusal, remote ahead, push failure, Antigravity, `tracker: files`.
- [x] 1.3 Change the "already exists" refusal in `runLocal`: with uncommitted changes say that `go-local <n> --resume` saves the work and never mention `git worktree remove --force`; clean, keep today's message; verify in `tests/go-local.test.mjs` both messages.
- [x] 1.4 Add the English and Spanish texts to `scripts/lib/messages.mjs`; verify with `tests/messages.test.mjs` and `tests/messages-language.test.mjs`.

## 2. Resume from an abandoned or cut build

- [x] 2.1 Add a pure decision over `{ labels, ended, lastChange, now }` (`building`+`local`: accepted when `ended.json` exists, or when none and more than 15 minutes since the last change; exactly 15 is running) next to `lib/build-state.mjs`, with the refusal text naming the minutes; verify with unit tests at 14, 15 and 16 minutes and with/without `ended.json`.
- [x] 2.2 In `runLocal`, let `--resume` accept a `building`+`local` issue per 2.1 by moving it to `build-failed` before the planner runs (the planner is unchanged), and refuse without changing anything when it seems to be running or has no state here, with no way to force it; verify in `tests/go-local.test.mjs`, including 14, 15 and 16 minutes.
- [x] 2.3 In `go-local --resume` (`go-local.mjs` passes `rescue` and `stateTracker` and no longer enters the kept worktree), before replacing a kept worktree, rescue its uncommitted work through the adoption of 1.1 (only when its branch holds Relevo commits for the issue), push without force, then remove the old worktree and continue from the branch; a clean old worktree is removed without a rescue; on a scan refusal, remote ahead or another failure keep the worktree and stop naming the file and line or the resume-check message. Verify in `tests/go-local.test.mjs` for each scenario of the specs, including that only pending tasks are built.

## 3. Documentation and release

- [x] 3.1 Update `skills/go/SKILL.md` (the keep-the-work path, the `--resume` paragraph and the 15-minute rule) and any doc that lists the `--resume` requirements; verify with the repository's skill/doc consistency tests.
- [x] 3.2 Add the entry to `CHANGELOG.md` (#262) and set the version as `RELEASING.md` says; verify the changelog test passes.

## 4. Integration

- [x] 4.1 Run the full test suite and `openspec validate keep-local-build-work-on-limit`; both pass.
