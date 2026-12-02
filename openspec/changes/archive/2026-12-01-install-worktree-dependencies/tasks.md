# Tasks

## 1. Installation module

- [x] 1.1 Add `scripts/lib/install-deps.mjs` with the planner (`none`, `install`, `stop`): missing or linked installed paths, the lock-file table with scripts disabled, Yarn Berry versus classic, stop without a lock file; verify with unit tests for each lock file, an existing path, a link, no installed path, no lock file and a platform in a subfolder
- [x] 1.2 Add the runner of the plan: say the command, remove a link without touching its target, run the install in the folder, return the last lines of the error; verify with tests for success, failure and a missing tool (ENOENT)

## 2. Both entry points

- [x] 2.1 Resolve the platform of the issue and its profile in `createWorktree` and run the install after `git worktree add`; on `stop` or failure remove the worktree and return the new exit `5` with the message; verify with tests of `go-worktree` for install, nothing to install, failure and an unresolvable platform
- [x] 2.2 Run the same step in `runLocal` between the worktree and the agent launch, so a failure launches no agent and removes the worktree; verify with tests of `go-local` that the runner never starts the agent after a failure and that the order is worktree, install, agent
- [x] 2.3 Teach `skills/go/SKILL.md` to read exit `5` (show the message and stop) and verify with the skill tests that cover its exit codes

## 3. Documentation and checks

- [x] 3.1 Describe the installation in `docs/execution.md` and `docs/execution.es.md` and add an `[Unreleased]` entry to `CHANGELOG.md`; verify with the diff and the messages-language test
- [x] 3.2 Run `npm test` and `openspec validate install-worktree-dependencies --strict`; verify both succeed
