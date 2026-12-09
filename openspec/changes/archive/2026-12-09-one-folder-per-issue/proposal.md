# Proposal

## Why

A person who works on two issues has to remember to open a second worktree and clean it up later (issue #272). After #271 `review` stops when its checkout is occupied; this delivery makes `review`, `fix` and `ship` find or create the folder of the issue on their own, and makes Relevo remove the folders it created. It is the second of three deliveries (reservations of devices and ports come next).

## What Changes

- `review`, `fix` and `ship` work in the folder of the clone where the branch or the open review of the issue already is; otherwise in the current checkout when it is not occupied; otherwise they create a worktree, install its dependencies and say so in one line, without asking.
- The stop "A branch held by another worktree stops ... before it changes anything" is replaced by working in that folder.
- New optional `worktree.setup` key in `relevo.yml`: a command that runs in every worktree Relevo creates (`go`, `review`, `fix`, `ship`), read from the base branch. Without it Relevo lists, by name, the files the main checkout has and the new worktree lacks.
- A worktree that Relevo created is removed when `review` or `fix` ends well and nothing would be lost, by `ship` after the merge, and by `status`, `go` and `review` when its issue is closed. One line says how much space was freed.
- In Antigravity, `review` and `fix` create the worktree and stop with its path.
- The command to start the app of an issue in a worktree carries the full path of the folder.
- `docs/adr/` gets the decision record "Isolate a review only when its checkout is occupied"; execution and configuration pages (English and Spanish) describe the rule, the setup command and the cleanup.

Out of scope: reservations of devices, ports and local instances; one backend instance per issue; a disk warning in `doctor`; removing anything Relevo did not create. `go` keeps its own worktree as it is.

## Capabilities

### New Capabilities

- `issue-folder`: which folder an issue is worked in, how a worktree is created and prepared, and when Relevo removes it.

### Modified Capabilities

- `review`: working in the folder of the issue replaces the stop for a held branch; removal at the end.
- `fix`: the same replacement; removal at the end.
- `ship`: the same replacement; removal after the merge.
- `go`: runs the setup command in the worktree it creates.
- `status`: removes the worktrees of closed issues.
- `configuration`: the `worktree.setup` key.

## Impact

- `skills/review/SKILL.md`, `skills/fix/SKILL.md`, `skills/ship/SKILL.md`, `skills/go/SKILL.md`, `skills/status/SKILL.md`.
- `scripts/lib/branch-worktree.mjs`, `worktree-path.mjs`, `go-worktree.mjs`, `install-deps.mjs`, `checkout-check.mjs`; new `issue-folder` and `worktree-cleanup` scripts with tests.
- `scripts/lib/config.mjs` and the shipped `relevo.yml` template (the `worktree.setup` key).
- `docs/execution*.md`, `docs/configuration*.md`, `docs/commands*.md`, `docs/adr/`, `CHANGELOG.md`.
- No new dependency. No new required configuration.
