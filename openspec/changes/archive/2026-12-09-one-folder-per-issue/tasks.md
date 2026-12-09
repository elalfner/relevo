# Tasks

## 1. Configuration and the setup command

- [x] 1.1 Add the optional `worktree.setup` key to `scripts/lib/config.mjs` and the shipped `relevo.yml` template; verify a test for each scenario of "The worktree setup command is optional" (string, missing, non-string)
- [x] 1.2 Add reading of the command from `origin/<base>` and its run in a new worktree, with the failure path (stop, output, remove, no label or comment) and the by-name list of missing files when none is declared; verify with tests using made-up project names, including a command present only in the branch

## 2. The folder of an issue

- [x] 2.1 Make `go` (`go-worktree.mjs` and `go-local.mjs`) run the setup command in its worktree, with exit 6 and its skill text; verify in `tests/worktree-setup.test.mjs` and `tests/go-local.test.mjs` that `go` still removes its worktree on a good end
- [x] 2.2 Add the marker of a worktree created by Relevo (`worktree-path.mjs`) and `scripts/lib/issue-folder.mjs` and `scripts/issue-folder.mjs` (`resolve`, `create`) using `branch-worktree`, `checkout-check` and `install-deps`; verify in `tests/issue-folder.test.mjs` every scenario of "The folder of an issue" and the install-failure path
- [x] 2.3 Add the "nothing would be lost" decision (locked, current, not created, restricted file by name, remote or merged commits, evidence, no remote) as one function; verify each case in `tests/worktree-removal.test.mjs`

## 3. Cleanup

- [x] 3.1 Add `scripts/worktree-cleanup.mjs` (closed issues, space freed in one line, offline keeps, failed removal reported); verify with a temporary repository with two worktrees
- [x] 3.2 Call it from `status`, `go` and `review`; verify in the skill tests that it runs and never stops the command

## 4. The skills

- [x] 4.1 In `skills/review`, `skills/fix` and `skills/ship` replace the held-branch stop with `issue-folder resolve`, the one-line message, the entry into the folder or the stop with its path, and the Antigravity stop; verify in `tests/skill-review.test.mjs` and the equivalent for fix and ship that the stop is gone and the order holds
- [x] 4.2 Remove the worktree at the end of `review` and `fix` and after the merge in `ship`; give the start-the-app command with the full path; verify in the same tests

## 5. Documentation and integration

- [x] 5.1 Add `docs/adr/` record "Isolate a review only when its checkout is occupied" and update `docs/execution*.md`, `docs/configuration*.md` (English and Spanish), `docs/commands*.md` and `CHANGELOG.md` under `[Unreleased]`; verify `node --test tests/docs-claims.test.mjs` passes and no private project name appears
- [x] 5.2 Run the whole test suite and `openspec validate one-folder-per-issue`; verify both pass, and review two issues of two platforms at once on one machine without either folder changing branch
