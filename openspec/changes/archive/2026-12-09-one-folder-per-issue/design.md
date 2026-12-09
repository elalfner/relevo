# Design

## Context

`branch-worktree.mjs` names the worktree that holds a branch and says whether it can be removed; `checkout-check.mjs` says whether a checkout is occupied (#271); `worktree-path.mjs` places worktrees in `<parent>/.relevo-worktrees/<repo>-<issue>`; `install-deps.mjs` installs a platform's dependencies; `go-worktree.mjs` creates and removes the worktree of a build. The skills of `review`, `fix` and `ship` call `branch-worktree.mjs` and stop when it exits 1. `EnterWorktree` of Claude Code only enters worktrees under `.claude/worktrees/` when the session is already in one.

## Goals / Non-Goals

**Goals:** a deterministic answer to "which folder is this issue worked in?", a safe and uniform way to create and prepare a worktree, and a cleanup that never loses work.

**Non-Goals:** reservations of devices and ports; touching worktrees Relevo did not create; changing `go`'s own worktree.

## Decisions

### One script resolves the folder
`issue-folder.mjs resolve --issue <n> --branch <b>` (injected runner, like `branch-worktree`) answers `{ folder, how }` with `how` one of `holder` (a worktree holds the branch, or holds the open review of the issue), `current` (not occupied by `checkout-check`), `create`. The skills only act on the answer, so the rule cannot vary between `review`, `fix` and `ship`. Alternative: prose in each skill, rejected as in #271.

### Entering the folder
When the folder is not the session's, the skill enters it with `EnterWorktree` if it is allowed; otherwise it stops with the path and changes nothing. Created worktrees live in `.relevo-worktrees` (as `go`'s), not in `.claude/worktrees`, so a session already inside another worktree falls in the "stops with the path" case; that is the specified edge case, not a failure.

### Created by Relevo is recorded
Each created worktree gets a marker file in the state folder beside it (`.relevo-worktrees/.state/<repo>-<issue>/created.json`: issue, branch, time). Only worktrees with a marker are ever removed. The marker lives in `.relevo-worktrees/.created/`, outside the state folder, which a new build empties. `go` keeps and removes its own worktree and writes no marker: the cleanup never touches it. A worktree found by `git worktree list` without a marker is "not created by Relevo". Alternative: infer from the path, rejected because a person can create one there by hand.

### Nothing would be lost
One function decides removal, used by `review`, `fix`, `ship` and the cleanup: not locked, not the main tree, not the current session's, a clean tree (no change, no untracked file), every commit on the remote or in a merged pull request (with no remote, commits in the local branch count as kept), no evidence waiting, and no restricted or environment file that the main checkout lacks, compared by name only. It reads no file contents. It returns the reasons, which become the one-line message.

### The setup command
`worktree.setup` is read with `git show origin/<base>:relevo.yml`, never from the worktree, so a branch cannot change it. It runs in the new worktree after the dependencies and before anything else, with its output shown on failure; a failure removes the worktree and changes no label or comment. With no key, Relevo prints the names of files that are in the main checkout, ignored by git and missing in the worktree.

### Cleanup
`worktree-cleanup.mjs` lists marked worktrees, reads the state of each issue (one `gh` read), and removes those of closed issues that pass "nothing would be lost". Without network it keeps them and goes on; a removal that fails is reported with its reason and never stops the command. `status`, `go` and `review` call it; it prints one line with the space freed.

### Antigravity
`review` and `fix` create the worktree and stop with its path. `ship` and the others do not change.

## Risks / Trade-offs

- A worktree with a restricted file stays on disk → the message names why; the person removes it.
- Space measured with `du` is approximate → the line says "about".
- The occupied check can be wrong in the first moments of a review (#271) → unchanged.
- `go` and the new worktrees share a folder naming scheme → `issue-folder` refuses to create over an existing `go` worktree and uses it as `holder`.
