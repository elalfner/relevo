# Design

## Context

A refused first checkpoint leaves the files uncommitted in the kept worktree (`worktreePath(issue)`), on a local branch with no remote counterpart. `resumeState` returns `absent` for it, `go-plan.mjs` refuses `--resume` with "nothing to continue", and `go-worktree.mjs create` exits 3 because the worktree exists. The safe commit (`commit-change.mjs`) already applies every scan (protected paths, restricted files, markers, credentials, platform folder, `Allow-paths:`), and `rescue-work.mjs` already commits a working tree with a subject, the issue hash and a tasks trailer (used by `checkpoint.mjs`). See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**
- `--resume` adopts stranded work when the guard would now accept it, and otherwise refuses before claiming, naming the path and the step (D2, D6, D7, D8; C1-C5).
- The `build_failed` comment after a refused first checkpoint points to `--resume`.

**Non-Goals:**
- Relaxing `resume-check.mjs` (D2), cloud runs, discarding work (D1), the preflight of #256, and a refusal after earlier pushed checkpoints.

## Decisions

- **A separate assessment step in `scripts/lib/stranded-work.mjs`**, run by `go-plan.mjs` for local `--resume` before `resumeCheck`. Inputs: the issue, its branch, the kept worktree (found with `worktreePath`), the `git` runner. It returns `none` (no worktree, or a clean one: go on as today, which ends in the existing `absent` refusal naming `--retry`), `adopt` (with the paths) or `refuse` (with path, reason and step). Alternative: loosen `resumeState` (rejected, D2).
- **Branch precondition**: every commit over the base on the local branch is `isOwnCommit` for the issue and none is `wip: rejected by QA`; otherwise `refuse` (`/relevo:fix <n>` for the QA commit, the existing foreign-commit wording otherwise). An unreadable branch or worktree refuses with what could not be read, before any claim.
- **A dry run of the commit guard**: the assessment classifies each uncommitted path with the same rules `commit-change` uses (hard-protected first, then restricted file, marker, credential, then platform / `Allow-paths:`) without staging or committing, using the current `Allow-paths:` of the issue. Findings map to the messages of the spec; a hard-protected path refuses the whole adoption even when other paths are fine (C5). Reusing `lib/commit-change.mjs` avoids a second copy of the rules; if the library cannot run dry, add a `dryRun` option to it rather than duplicate.
- **The adoption**: after the claim, a command-line wrapper commits through `commit-change.mjs` / `runRescue` in the worktree. Subject: `wip: checkpoint 1/1 (#<n>)`, which `isCheckpoint` and `resumeState` accept as a tip (D6: the builder fixes the subject and records it here). Trailers: `Issue-hash:` of the current text and `Relevo-Tasks:` for the tasks checked in `tasks.md` that no earlier commit names (found like `replica-plan.mjs`); none when no task is checked. Then `git push -u origin <branch>`, fast-forward only. If the safe commit refuses after all, nothing is pushed, the issue goes to `build-failed` as any refusal does and the worktree stays.
- **Continuing**: after the push the run goes on as any resume (D7): the resume check now sees a remote branch with a checkpoint tip and the current hash, and only pending tasks are built. The run enters the kept worktree: `go-worktree.mjs create` keeps exit 3 for a fresh build, and the resume path reuses the existing worktree instead of creating one (the skill and `go-local.mjs` read the path from the assessment).
- **Messages**: the `build_failed` next step for `branch_state` `unsafe` with no pushed groups gains a `stranded` variant: `--resume` plus the `Allow-paths:` line when the refused reason is `outside the platform` or a dependency file, the step of the person for a hard-protected path, "never adopted" for a restricted file, marker or credential. The `rebuild` text is no longer used after a refused first checkpoint in a local build; it stays for `not_pushed` and for runs where nothing was kept (cloud). English and Spanish both.
- **Local only (D8)**: the assessment runs only when `place` is local; the cloud paths are not touched.

## Risks / Trade-offs

- [A hand edit in the worktree is adopted as developer work] -> accepted (C4): the scans and the final QA are the defence.
- [The dry run and the real commit disagree] -> the real commit is authoritative and nothing is pushed on refusal; one shared rule set keeps the drift small, and a test compares both on the same fixtures.
- [A stale specification (A2): the issue text was edited to add `Allow-paths:`] -> the specification lens of QA is the check.
- [`wip: checkpoint 1/1` hides that the group is partial] -> the tasks trailer, not `k/n`, identifies what a checkpoint covers (see `checkpoint.mjs`).
