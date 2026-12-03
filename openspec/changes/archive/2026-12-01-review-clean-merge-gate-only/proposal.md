# Proposal

## Why

`/relevo:review` runs the gate and every QA lens again whenever synchronising with the base branch brings in changes. With many issues merging at once that is almost every review, and it spends tokens re-reading work that already passed QA (issue #242).

## What Changes

- After a merge of the base branch with no conflict, `review` runs only the validation gate, launches no lens and says in one line that the base was merged, the gate is green and the lenses were not run again.
- A merge whose only conflicts are lock or generated files, rebuilt with the tool of the project, counts as clean.
- A pull that only brings commits of the issue branch runs only the gate.
- A conflict resolved by the developer agent (at least one file it wrote), and a micro-fix after a failed log audit, keep the gate and the active lenses.
- A red gate after a clean merge or a pull launches no lens, tells the person to run `/relevo:fix`, and leaves the issue `built`.
- With `tracker: files` the same rules apply to the merge of the local base, and the green gate is still recorded for `ship`.
- No new setting. The documentation in English and Spanish says the new behaviour.

## Capabilities

### New Capabilities

### Modified Capabilities
- `review`: the requirement "Synchronise with the base branch first" no longer re-runs QA for every change the synchronisation brings; the lenses run only when the developer agent wrote code in it.

## Impact

- `skills/review/SKILL.md` (step 1 and the files-project section), reusing section 1 of `skills/go/references/qa-run.md`.
- `tests/skill-review.test.mjs`.
- `docs/guide.md` and `docs/guide.es.md`.
- Out of scope: detecting commits that never passed QA, a setting to run the lenses on every merge, how a build or a correction runs QA.
