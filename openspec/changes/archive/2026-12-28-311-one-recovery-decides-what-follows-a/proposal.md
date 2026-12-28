# Proposal

## Why

After a failed build, `go` writes a recovery in the prose of its failure comment and `fix` decides again by reading git. When they disagree the person is sent back and forth between commands.

## What Changes

- One script decides the recovery of a failed build from the labels, the branch and the review state; `go`, `fix`, `review` and `status` show what it says.
- `/relevo:go <n>` with no flag resumes or builds from the beginning on a `build-failed` issue.
- `/relevo:go <n> --retry` on an issue with a branch asks one confirmation that names the branch and deletes it itself.
- Outcome: whatever command the person runs on a failed build, they get the same single next command, and running it never ends in "it was the other one".
- Glossary: **Resume**, **Fix**, **Retry** replaced and **Recovery** added.

Out of scope: resuming after the issue text changed or on a branch with only the specification; taking the defect for `fix` from the review and writing complete commands; releasing branches held by other folders; builds that died while `building`.

## Capabilities

### New Capabilities
- `recovery`: the one decision of how an issue continues after a failed build.

### Modified Capabilities
- `security`: a failed build that is recovered keeps its labels when nobody approves the edited text.
- `documentation`: what the commands page says about `--retry`.
- `issue-lifecycle`: the commands of the next steps and label of a failed build.
- `web-sessions`: `go` on the web shows the recovery of a failed build and offers the ways out only when it is to resume.
- `go`: the refusals of a retry and what a retry does with a branch.
- `fix`: what `fix` says on an unfinished build.
- `execution-modes`: what an interactive run does with the worktree and the local branch that a failed build left.
- `ship`: the command it names for a failed build.

## Impact

`scripts/` (new `recovery.mjs`, planner, next-step, status, messages), `skills/go`, `skills/fix`, `skills/review`, `skills/status`, `GLOSSARY.md`, tests.
