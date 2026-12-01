# Tasks

## 1. Change id and branch name

- [x] 1.1 In `scripts/lib/branch.mjs` make `changeId` return `i<n>-<slug>`, derive `branchName` from the slug on its own, and let `classifyBranchChanges` accept both folder forms; verify with tests for the naming rule (title starting with a digit, only symbols, over 40 characters), `issueFromBranch` and `branch-state` in both forms
- [x] 1.2 Update the planner tests and add one showing that `plan.mjs`, `plan-files.mjs` and `go-local.mjs` give the same change id; verify it passes

## 2. Lookup of the change folder

- [x] 2.1 Make `findChange` of the unattended ship accept both forms, active and archived; verify with tests that include the numbers 420 and 142
- [x] 2.2 Update the folder lookups in `skills/ship`, `skills/review` and `skills/fix`; verify the skill tests assert both forms

## 3. Resuming an old branch

- [x] 3.1 Resolve the existing folder in `progress.mjs`, `checkpoint.mjs` and `rescue-work.mjs`; verify with tests where the decision says `i7-x` and the folder is `7-x`
- [x] 3.2 In `skills/go/SKILL.md` say which folder a resumed run uses and correct the `feature/<change_id>` text; verify the skill tests

## 4. Documentation and checks

- [x] 4.1 Add the "Change id" entry of the issue, word for word, to `GLOSSARY.md` and a `[Unreleased]` / Fixed entry to `CHANGELOG.md`; verify with the diff
- [x] 4.2 Run `npm test` and `openspec validate openspec-change-id-prefix --strict`, and create a change named by `changeId` with OpenSpec in a scratch project; verify all succeed
