# Design

## Context

The cloud workflow runs `tree-baseline.mjs record` after its install step; `preflight.mjs`, `rescue-work.mjs` and the stranded-work scans read that baseline from `RELEVO_PROGRESS_DIR` and ignore files still matching their fingerprint. The local build has the same consumers but nobody records: `prepareDependencies` installs in the new worktree, and `runLocal` (and `createWorktree` for the interactive `go`) then empties and creates the state folder. See proposal.md for the symptom.

Order matters: the state folder is emptied after the install, so the baseline must be recorded after `prepare`/`prepareState`, not inside the install step.

## Goals / Non-Goals

**Goals:**
- The local build gets the same baseline as the cloud one, for any stack, with no per-stack list of files.
- Best effort: never stops a build.

**Non-Goals:**
- Changing what the install does or committing the lock it rewrote.
- Changing the preflight, which already honors a baseline.

## Decisions

1. **Record the whole working tree, not a list of lock files.** Reuse `takeBaseline`/`saveBaseline` (every file that differs from the commit right now, restricted files never opened). Alternative: teach the preflight the lock files of each stack. Rejected: `analysis_options.yaml` is not a lock file, and it would diverge from the cloud.
2. **A function `recordTreeBaseline({ worktree, dir })` in `tree-baseline.mjs`** that runs git with `cwd` of the worktree, reads the restricted list from the `relevo.yml` of the worktree and saves into `dir`; returns the number recorded or `null` on any failure. Both local entries call it, injected like the other effects so tests need no git. Alternative: spawn `tree-baseline.mjs record` as the cloud does. Rejected: it reads `progressDir()` from the environment and cwd, which is more moving parts than a direct call.
3. **Only when the install ran** (`deps.status === 'installed'`) and the state folder was made. A reused worktree keeps its state folder and baseline; a worktree that installed nothing has a clean tree, so there is nothing to record.
4. **Call it after the state folder is prepared** in `runLocal` and in `createWorktree`, before the agent or the session starts.

## Risks / Trade-offs

- [Install changed a file the agent must also change] → The fingerprint changes when the agent edits it, so it is judged as the agent's change.
- [Baseline hides a real uncommitted file] → Only files that already differ right after a fresh worktree and install are recorded; the worktree is created from the base, so those are the install's.
- [Recording fails] → Empty baseline: the previous behavior, never worse.
