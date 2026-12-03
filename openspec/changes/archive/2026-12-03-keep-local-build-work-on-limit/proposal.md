# Proposal

## Why

When the runner of a local build dies at the usage limit or quota, the work of the group in progress stays uncommitted in the kept worktree and the issue stays `building` and `local`. `--resume` refuses to start (it needs `build-failed`), `go-local` will not reuse the worktree, and the message that refuses tells the person to run `git worktree remove --force`, which deletes that work. The cloud keeps this work (`rescue-work.mjs` commits it as `wip: stopped by limit`); a local build does not (issue #262; #257, which it builds on, is merged).

## What Changes

- When the runner of a local build ends with an error, `go-local` commits what the worktree holds through the safe commit as `wip: stopped by limit (#N)` with the `Issue-hash:` trailer, pushes it to the branch of the issue without force, and moves the issue from `building` and `local` to `build-failed`, with no comment. With nothing uncommitted nothing is committed and the issue still moves to `build-failed`.
- `go-local <n> --resume` on a kept worktree with uncommitted work (whose branch holds only Relevo commits for the issue) commits that work first through the adoption step of #257 as `wip: stopped by limit (#N)`, pushes it without force, removes the old worktree and continues from the branch, building only the pending tasks. A kept worktree with nothing uncommitted is removed without a rescue.
- `--resume` also accepts an issue that is still `building` and `local` when `ended.json` of its local state exists, or when it does not and the last change of the build is more than 15 minutes old. Within 15 minutes (inclusive) it refuses, says how many minutes ago the build last changed and changes nothing; nothing forces it.
- `go-local <n>` without `--resume` no longer tells the person to run `git worktree remove --force` when the worktree has uncommitted changes: it says that `go-local <n> --resume` saves that work first. With no uncommitted changes the message stays as it is.
- When the scans of the safe commit refuse the work, the remote branch has commits this build lacks, or the commit or push fails for another reason, nothing is pushed or deleted, the worktree stays and `--resume` says why (the file and line when a scan refused).
- The rescue does not depend on the runner (Claude or Antigravity) and works with `tracker: files`.
- Not breaking. Cloud runs and `resume-check.mjs` keep their behaviour.

## Capabilities

### New Capabilities

### Modified Capabilities
- `execution-modes`: a local build cut by a limit keeps its work and ends `build-failed`; the "worktree already exists" message does not offer to delete uncommitted work.
- `go`: `--resume` rescues the work of an old kept worktree, and accepts a `building` and `local` issue whose build ended or has been quiet for more than 15 minutes.

## Impact

- `scripts/lib/go-local.mjs` (end of a run with an error, the "already exists" refusal, the resume of a kept worktree), `scripts/go-local.mjs`, `scripts/go-plan.mjs` and `scripts/lib/resume-lookup.mjs` / `retry-refusal.mjs` (the `--resume` gates), reusing `scripts/lib/rescue-run.mjs`, `scripts/lib/rescue-work.mjs`, `scripts/lib/stranded-run.mjs` and `scripts/adopt-stranded.mjs`; `scripts/lib/build-state.mjs` is read for `ended.json` and the last change (no process id exists).
- `scripts/lib/messages.mjs` (English and Spanish) and `skills/go/SKILL.md` (the keep-the-work and `--resume` paragraphs).
- Tests under `tests/`; `CHANGELOG.md` and the version as `RELEASING.md` says.
- Out of scope: adopting the work of a refused first checkpoint (#257, reused); cloud runs; showing progress and consumption to the team (#259, #260).
