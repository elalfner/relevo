# Proposal

## Why

A commit made by hand on an issue branch can reach the person who tests without any QA lens having read it. Since `review` runs only the gate after a clean merge of the base (issue #242), nothing else checks code written outside `go` and `fix` (issue #243).

## What Changes

- `go`, `fix` and a `review` that ran the lenses record the last commit that passed QA in a hidden marker of a comment of the issue (the delivery data of the issue with `tracker: files`).
- `review` reads that record and runs the validation gate and the active lenses before the person tests when the branch holds a commit after it, whatever its content, a base merge resolved by hand included.
- Clean merges of the base and merges that only rebuild generated files do not count as unreviewed commits; a branch with nothing to count launches no QA agent.
- When the lenses pass, the new commit is recorded so the next review does not run them again for the same commits. When they reject, `review` stops, the issue stays `built` and the person is told to run `/relevo:fix`.
- No record, an unreadable record, a record naming a commit that is not in the history of the branch, or a marker written by an account without write access that is not the automation of Relevo: treated as no record, so the gate and the lenses run once. With several valid records the most recent counts.
- The record holds only the commit identifier and what is needed to read it.
- `fix` records its commit only if its lenses read the whole diff of the branch against the base; otherwise it must not record a commit that leaves earlier ones unread.
- No new setting. The documentation in English and Spanish says the new behaviour.

## Capabilities

### New Capabilities

### Modified Capabilities
- `review`: "Synchronise with the base branch first" also decides, from the record, whether commits that never passed QA make the gate and the lenses run.
- `qa-record`: a new requirement for the record of the last commit that passed QA, who may write it and how it is read.

## Impact

- `scripts/lib/messages.mjs` (the `built` and `fix_done` comments carry the marker), a new reader beside `scripts/lib/qa-record.mjs` and `scripts/lib/review-brief.mjs`.
- `scripts/ship-local.mjs` (the approved commit kept with the local data of the issue).
- `skills/go/SKILL.md`, `skills/fix/SKILL.md`, `skills/review/SKILL.md` (step 1 and the files-project section).
- Tests for the marker, the reader and the skills; `docs/guide.md` and `docs/guide.es.md`.
- Out of scope: exceptions by type of file, and what a clean merge of the base runs (#242).
