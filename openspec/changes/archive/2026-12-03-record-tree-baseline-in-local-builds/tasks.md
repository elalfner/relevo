# Tasks

## 1. Record the baseline

- [x] 1.1 Add `recordTreeBaseline({ worktree, dir })` to `scripts/lib/tree-baseline.mjs` (git with the cwd of the worktree, restricted list from its `relevo.yml`, `saveBaseline`; `null` on any failure) and test it in `tests/tree-baseline.test.mjs`: it records a changed lock file, never opens a restricted file, and returns `null` instead of throwing.
- [x] 1.2 In `runLocal` (`scripts/lib/go-local.mjs`) call an injected `baseline({ worktree, dir })` after the state folder is prepared when `deps.status === 'installed'` and the state is ok; wire the real function in `scripts/go-local.mjs`. Test in `tests/go-local.test.mjs`: called after an install, not called for none, reused or `stop`, and a throwing or failing hook does not stop the run.
- [x] 1.3 Do the same in `createWorktree` (`scripts/lib/go-worktree.mjs`) after `prepareState`, wired in `scripts/go-worktree.mjs`; test in `tests/go-worktree.test.mjs`.
- [x] 1.4 Add a test that the preflight passes in a tree where only a recorded file changed and fails when another file changed (`tests/preflight.test.mjs`), if it is not already covered.

## 2. Documentation and release

- [x] 2.1 Say in `docs/execution.md` and `docs/execution.es.md` (where the cloud baseline is described) that a local build records it too; verify both files agree.
- [x] 2.2 Add the `CHANGELOG.md` entry and bump the version in `.claude-plugin/plugin.json` as `RELEASING.md` says; run `npm test` and `openspec validate record-tree-baseline-in-local-builds` and verify both pass.
