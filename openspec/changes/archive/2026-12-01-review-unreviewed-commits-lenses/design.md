# Design

## Context

`review` step 1 merges the base and, since #242, runs only the gate unless the developer agent wrote a file. Nothing records which commit last passed QA, so a commit made by hand reaches the person unread. `go` and `fix` already end with a comment (`built`, `fix_done`) that carries hidden markers (`relevo:qa-record`, `relevo:qa-notes`) built in `scripts/lib/messages.mjs` and read by `qa-record.mjs` and `review-brief.mjs`; with `tracker: files`, `ship-local.mjs` keeps the gate and the review of a commit in the delivery data of the issue. See proposal.md.

## Goals / Non-Goals

**Goals:**
- Record the last commit that passed QA where any machine can read it (D8).
- Make `review` run the gate and lenses only for commits after it (D9, D10, D11), once.
- Keep the record unforgeable by commenters (D12) and free of findings and personal data (C8).

**Non-Goals:**
- Exceptions by type of file, and changing what a clean base merge runs (#242).

## Decisions

- **A new hidden marker `relevo:qa-commit {"v":1,"commit":"<sha>"}`** in the `built` and `fix_done` comments and in a short comment posted by a `review` that ran the lenses. Only the 40-hex identifier is validated and kept (C8). Alternative: reuse `relevo:qa-record`; rejected, it holds findings and is optional for public repositories.
- **A reader in `scripts/lib/qa-commit.mjs`** (beside `qa-record.mjs`) takes the comments as the REST API gives them and returns the most recent valid commit. A comment counts if its author is a Bot or has `OWNER`, `MEMBER` or `COLLABORATOR` association, as `parseRecord` does, and holds exactly one valid marker; anything else is ignored.
- **A script `scripts/unreviewed-commits.mjs --base <base> --commit <sha>`** answers whether lenses must run. No record, or a commit that is not an ancestor of `HEAD`, means "run". Otherwise it walks `<sha>..HEAD`: a merge commit counts as reviewed only if its tree equals a clean merge (`git merge-tree` of its parents) or its changed files all match `integration.generated`; every other commit counts. It prints `{ run, commits }`. With none to count, no QA agent is launched (C7).
- **`review` step 1** runs this script after the merge; the existing rule (developer agent wrote a file) is kept and is OR-ed with it. When lenses pass, `review` records the new `HEAD`; when they reject it stops with the issue `built` and points to `/relevo:fix` (D13).
- **Files project (D14):** `ship-local.mjs` gains `record-qa --issue <n>` storing `qa: { commit, at }` in the delivery data, written beside `gate` and `review`; the same script decides from it. The reader for a files project is the delivery data, so no comment trust rule is needed.
- **`go` and `fix` record after QA passes**, on the final commit. `fix` records only if its lenses read the diff of the branch against the base (assumption of the issue); task 1.4 checks it in `skills/fix/SKILL.md` and `qa-run.md`, and `fix` skips the record if not.

## Risks / Trade-offs

- A hand-resolved merge is indistinguishable from a clean one except by tree comparison → compare the merge tree with `git merge-tree`; when in doubt it counts as unreviewed (D11).
- Recording after a rejected review would hide code → the record is written only after lenses pass.
- A forged marker → the author check in the reader (D12) and the ancestor check.
