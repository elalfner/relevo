# Proposal

## Why

Relevo's QA (the validation gate and the five lenses) runs only inside `/relevo:go`, `/relevo:fix` and `/relevo:review`, always on a change that has an issue and an OpenSpec change. A small bug that a person fixes directly, or any change made outside `go`, gets none of it, and the only options are to pay the whole think, issue and spec process or to ship with no independent review. People who use Relevo choose the full process even for tiny bugs because they do not trust an unreviewed fix, which is slow.

## What Changes

- Add a read-only command `/relevo:check` that runs the validation gate and the QA lenses that need no specification (`security`, `code`, `bugs`, and `interface` when the diff has screens) on the diff of the current branch against its base.
- It reports `QA PASSED` or `QA REJECTED` with the findings and the notes, and a person decides what to do. It never edits code, commits, pushes, merges or changes an issue or a label.
- The `spec` lens does not run, because there is no specification. When the person gives a text (the description of the bug), it is passed to the lenses as the reference of what the change is meant to do.
- For a change described as a bug fix, the `code` lens flags a fix with no test that fails before it and passes after it.
- Make the QA run reference (`skills/go/references/qa-run.md`) usable without a change folder and without an issue, so that `check` reuses the same gate, plan, aggregation and rules as `go`, `fix` and `review`.
- Document the command in `docs/commands.md`, `docs/commands.es.md`, the READMEs and `/relevo:doctor`.

## Capabilities

### New Capabilities
- `check`: the `/relevo:check` command, which runs the gate and the lenses that need no specification on the current branch and reports the result without changing anything.

### Modified Capabilities
- `qa-lenses`: the lenses may run with no change folder and no issue, and the `code` lens flags a bug fix with no regression test.

## Impact

- New skill `skills/check/SKILL.md` and the adjustment of `skills/go/references/qa-run.md` (change folder and issue file become optional).
- Prompts of `agents/qa-security.md`, `agents/qa-bugs.md`, `agents/qa-code.md` and `agents/qa-interface.md`, which today expect a change directory; the regression-test rule goes in `agents/qa-code.md`.
- `scripts/lens-plan.mjs` and `scripts/platform-of.mjs` take their input from an issue text; `check` needs them to work from a text file or from the changed paths.
- Documentation and the doctor's list of skills; tests for the skill, the references and the doc counts ("the nine commands").
- No change to `go`, `fix`, `review` or `ship` behaviour, and no new dependency.
