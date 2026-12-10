# Design

## Context

`skills/review/SKILL.md` step 1 runs `branch-worktree.mjs` (other worktrees only) and then `git switch`. `evidence/review-state.json` is first read in step 2, after the switch. The state records `change` (whose name starts with the issue number) but not whether the review is over.

## Goals / Non-Goals

**Goals:** a deterministic, read-only answer to "is this checkout occupied?", and an explicit end for a review.

**Non-Goals:** guarding `go`, `fix` or `ship`; creating worktrees; locking devices or ports.

## Decisions

### The check is a script
`checkout-check.mjs --issue <n> --branch <branch>` (exit 0 free, 1 occupied, 2 usage), logic in `lib/checkout-check.mjs` with an injected runner, like `branch-worktree`. It reads `git status --porcelain=v1 -z --untracked-files=all`, the platform paths of `relevo.yml` and the state of this checkout. "On the branch of the issue" means the current branch matches `feature/<n>-`; a detached HEAD does not. The skill runs it in step 0 right after validating the configuration, so nobody is asked to connect a device first. Alternative: prose in the skill, rejected because these rules must not vary.

### The end is a field of the state
`openedAt` is set by `init`; `ended: { how, at }` by `review-state.mjs end <pr|passed|failed|closed>`; `reopen` clears it. A state with no `ended` is open, including states written by earlier versions (their "since" is the file's modification time). Alternative: deleting or renaming the state, rejected because it loses what a resume needs.

### A review starts when it claims the issue
`init` follows the claim, so the state file is the only marker. During step 1 (synchronisation) there is none: uncommitted changes still protect the folder, a clean tree does not. Alternative: a marker written before the switch, rejected because every early stop of step 1 would have to remove it, and a missed one would occupy the folder for a review that never started.

### Closing searches every worktree
`checkout-check.mjs --open --issue <n>` lists the checkouts of `git worktree list` holding an open review of the issue, with what each started (servers, Supabase stack). The skill changes the label first and ends the state after, so a failed label change can be run again. It stops those servers with `extra-server.mjs stop --all --dir <folder>/evidence`.

### Evidence of an ended review is moved, not removed
`init` moves everything in `evidence/` except `previous/`, `servers.json` and `servers/` to `evidence/previous/<change>[-2]/`. Without this a closed review would still block the folder at `init`, and capture names such as `01_initial` would overwrite its images.

## Risks / Trade-offs

- A second `review` in the same folder during another's step 1 with a clean tree is not stopped → accepted, see above; one folder per issue (next delivery) removes it.
- A `tracker: files` review recorded by an earlier version looks open → `--close` ends it and changes no label unless the issue is `in-review`.
- `evidence/previous/` grows → the person deletes it; it is ignored by git.
