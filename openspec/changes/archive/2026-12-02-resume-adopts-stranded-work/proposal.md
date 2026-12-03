# Proposal

## Why

When the commit guard refuses the first checkpoint of a local build, the work of the developer exists only as uncommitted files in the kept worktree. Nothing can continue from there: `--resume` needs a remote branch whose tip is a checkpoint with the hash of the issue, `--retry` refuses, `go-worktree.mjs create` exits 3 because the worktree exists, and the `build_failed` comment says to build again, which cannot work. The work is stranded and is lost or recovered by hand (issue #257).

## What Changes

- `--resume` on a local run first looks for the kept worktree of the issue with uncommitted work (stranded work). When its branch holds only Relevo commits for the issue, the planner assesses the work before claiming anything:
  - a hard-protected path, a restricted file, a temporary marker or a possible credential refuses the resume, names the path and the step (or says the file is never adopted), and leaves the worktree as it is;
  - a path outside the platform or a dependency file that `Allow-paths:` does not list refuses the resume and names the `Allow-paths:` line to add with `/relevo:issue <n>`;
  - a `wip: rejected by QA` commit on the branch refuses and sends the person to `/relevo:fix <n>`.
- When the work is acceptable, the run commits it through `commit-change.mjs` as one Relevo commit that `resume-check.mjs` accepts as a tip (subject, hash of the current text, tasks trailer for the checked tasks no earlier commit names), pushes without force and builds only the pending tasks.
- With no stranded work and no remote branch, `--resume` answers as today and names `--retry`.
- The `build_failed` comment for a first checkpoint that was refused with nothing pushed recommends `/relevo:go <n> --resume` when `Allow-paths:` can allow the path, explains the step of the person when the path is hard-protected, and no longer says to build again.
- `GLOSSARY.md` gains the entry **Stranded work**.
- Not breaking. Cloud runs, refusals after earlier pushed checkpoints, and `resume-check.mjs` itself keep their behaviour.

## Capabilities

### New Capabilities

### Modified Capabilities
- `go`: adds the requirements that `--resume` adopts or refuses stranded work; the requirements "A refused checkpoint after earlier checkpoints is reported as a partial push" (its first-checkpoint scenario) and "A build that stopped before it finished is continued with resume" (its no-branch scenario) are modified.

## Impact

- `scripts/go-plan.mjs` (the `--resume` flow and refusals), a new `scripts/lib/stranded-work.mjs` and its command-line wrapper, reusing `scripts/lib/commit-change.mjs`, `scripts/lib/rescue-work.mjs`, `scripts/lib/wip-commit.mjs` and `scripts/lib/resume-check.mjs` (unchanged rule); `scripts/go-local.mjs` / `scripts/go-worktree.mjs` so a resume enters the kept worktree instead of creating one.
- `scripts/lib/messages.mjs` (`build_failed`, English and Spanish) and `skills/go/SKILL.md` (the "Keep the work" failure path and the `--resume` paragraph).
- Tests under `tests/`; `GLOSSARY.md`; `CHANGELOG.md` and the version as `RELEASING.md` says.
- Out of scope: cloud runs; stopping a build before it starts when a task names a file no run may change (#256); recovering by hand the work of issue 34 of another repository.
