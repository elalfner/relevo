# Proposal

## Why

OpenSpec up to 1.6.0 refuses a change name that does not start with a letter (`Change name must start with a letter`), and the planner names every change `<issue number>-<slug>`, so `/relevo:go` fails for every issue there (#240; seen with issue 252). The issue attributes the rule to 2.2.0; the published packages do not bear that out (see design.md).

## What Changes

- The change id of an issue becomes `i<n>-<slug>`. The branch stays `feature/<n>-<slug>`, and the two are no longer derived from each other.
- `ship` (by command and by label), `review` and `fix` find the change folder as `i<n>-*`, and still accept an existing `<n>-*`.
- The inspection of a branch (retry refusal, held worktree, `branch-state`) recognises both folder forms as the change of the branch.
- A run resumed on a branch with an old folder works in that folder, and the task progress is read from it.
- The text of `go` that says the branch is `feature/<change_id>` is corrected.
- `GLOSSARY.md` gains the term "Change id".

Out of scope: auditing the rest of the plugin against OpenSpec 2.x, the `OPENSPEC_VERSION: '1.14.3'` pin of the workflows, and deleting the empty branch left by the failed run of issue 252.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `go`: the form of the change id, its independence from the branch name, and resuming a branch with an old folder.
- `ship`: which folders are the change of an issue.
- `review`: which folders are the change of an issue.
- `fix`: which folders are the change of an issue.
- `documentation`: the glossary names the change id.

## Impact

- Code: `scripts/lib/branch.mjs`, `scripts/lib/ship-unattended.mjs`, `scripts/lib/progress.mjs`, `scripts/lib/rescue-work.mjs`, `scripts/checkpoint.mjs`.
- Skills: `skills/go`, `skills/ship`, `skills/review`, `skills/fix`.
- `GLOSSARY.md`, `CHANGELOG.md`, tests.
- No change to branch names, labels, workflows or dependencies.
