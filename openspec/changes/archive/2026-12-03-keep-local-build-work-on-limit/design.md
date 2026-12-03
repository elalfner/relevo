# Design

## Context

See proposal.md for the motivation. Today `runLocal` (`scripts/lib/go-local.mjs`) keeps the worktree and commits nothing when the runner ends with a status other than 0; the issue stays `building` and `local`. `--resume` is planned by `go-plan.mjs` and accepts only `build-failed`; with `reuse` it already enters a kept worktree that holds stranded work (#257), assessed by `lib/stranded-run.mjs` and committed by `adopt-stranded.mjs` as a checkpoint. The cloud keeps cut work with `rescue-work.mjs` / `lib/rescue-run.mjs` (`runRescue`), which applies the safe commit scans and pushes only a fast-forward. The local state (`lib/build-state.mjs`) has `build.json`, `ended.json` and the modification times of its files, and no process id.

## Goals / Non-Goals

**Goals:**
- A cut local build leaves its work on the remote branch and the issue in `build-failed`, without the person remembering anything.
- `--resume` also covers a `go-local` that died (Ctrl-C, a machine that went off) and so left no state.
- Reuse the rescue and the adoption step; write neither twice.

**Non-Goals:**
- Changing the cloud rescue, `resume-check.mjs` rules, or what #257 adopts.
- Any way to force a resume of a build that seems to be running.

## Decisions

- **Two pieces (D2).** (1) In `runLocal`, after the runner ends with a status other than 0 (and also when it could not start, if the worktree has work), run the rescue in the worktree through `runRescue` with the subject `wip: stopped by limit (#N)` and the decision of the issue; then move the labels. (2) In `--resume`, before replacing a kept worktree, rescue what it holds through the same adoption step. Alternative: only (1); a killed process would still lose its work.
- **The commit is the one Relevo already recognises (D1).** `wipSubject(issue, 'limit')` with `Issue-hash:` and tasks trailers, as `rescueWork` writes. No new subject, so `fix` and the resume check keep working.
- **One new script, `rescue-local.mjs`, over the pieces #257 and the cloud already have.** #257 commits as a checkpoint; here the issue asks for `wip: stopped by limit`, which is what `rescueWork` writes by default. The script runs in the worktree, assesses the work with `assessKept` (the stranded-work rules: only Relevo commits, no QA rejection, scans in dry mode) and then calls `runRescue`, so the scans, the trailers and the fast-forward push stay one piece of code. `adopt-stranded.mjs` is unchanged and `go-local.mjs` no longer enters a kept worktree.
- **State change.** On a successful rescue the issue goes `building`+`local` → `build-failed` through the tracker (`tracker.mjs` for `files`, `gh` labels otherwise), no comment (D8). The Build report of #259 is closed as it is today.
- **Resume gate on `building` and `local` (D5).** `go-local` (not the planner, which stays as it is) treats such an issue as `build-failed` for `--resume`, moving its labels before the planner runs, when `ended.json` exists, or when it does not and `now - lastChange > 15 min` (strictly more). Otherwise it refuses with the minutes since the last change. The decision is a pure function over `{ labels, ended, lastChange, now }` in `lib/build-state.mjs` or beside the resume lookup, injected with the clock so the boundary (exactly 15 minutes is running) is tested. The claim moves `building` → `building` safely: it re-applies the labels rather than demanding `build-failed`.
- **"Already exists" message (D4).** `runLocal` checks `git status --porcelain` of the worktree: with changes it says `--resume` saves the work; clean, the current message stays.
- **Scans refuse, remote ahead, other failures (D6, D7, C1, C2).** `runRescue` already returns `kept`, `not_pushed` or `nothing`; any state other than a saved push leaves the worktree and the labels as they are and surfaces the detail (file and line). The old worktree is removed only after `kept`, or when it had nothing uncommitted.

## Risks / Trade-offs

- [A build that is alive but quiet for more than 15 minutes could be resumed on top of itself] → Accepted trade-off of D5, there is no process id; the age is measured from the newest file of the state folder, which the running build keeps touching. A quiet-for-15-minutes build is reported as abandoned.
- [The rescue at the end of a run could push work that is partial] → It is the same `wip: stopped by limit` the cloud pushes, and `--resume` builds only the pending tasks.
- [Failing to move the label after a successful push] → The work is already safe; the next `--resume` accepts `building`+`local` once the build ended.

## Open Questions

None that change the specs or the tasks.
