# Tasks

## 1. Record

- [x] 1.1 Add `scripts/lib/qa-commit.mjs`: build the `relevo:qa-commit` marker (identifier only) and read the most recent valid one from comments, ignoring authors that are neither a Bot nor `OWNER`/`MEMBER`/`COLLABORATOR`, markers that are not exactly one and invalid ones. Verify: a new test file passes.
- [x] 1.2 Put the marker in the `built` and `fix_done` messages in `scripts/lib/messages.mjs` and keep the visible text unchanged. Verify: the messages tests pass.
- [x] 1.3 Add `record-qa` to `scripts/ship-local.mjs` (stores `qa: { commit, at }` in the delivery data) and read it for a files project. Verify: its test passes.
- [x] 1.4 Check that the lenses of `fix` read the whole diff of the branch against the base (`skills/fix/SKILL.md`, `skills/go/references/qa-run.md`); if not, make `fix` skip the record. Verify: a test asserts the text.
- [x] 1.5 In `skills/go/SKILL.md` and `skills/fix/SKILL.md`, record the final commit once QA passes. Verify: the skill tests assert it.

## 2. Review

- [x] 2.1 Add `scripts/unreviewed-commits.mjs` and its helper: no record or a commit outside the history means run; clean base merges and generated-only merges do not count; a hand-resolved merge counts. Verify: tests over a temporary repository cover every scenario and edge case.
- [x] 2.2 In `skills/review/SKILL.md` step 1 and the files-project section, run it after the merge, run the gate and the active lenses when it says so, record the new commit when they pass, and stop with `built` and `/relevo:fix` when they reject. Verify: `node --test tests/skill-review.test.mjs`.

## 3. Documentation and gate

- [x] 3.1 Update `docs/guide.md` and `docs/guide.es.md` ("A branch that conflicts with the base") with the new behaviour. Verify: both files describe it and the docs tests pass.
- [x] 3.2 Run the full validation gate of the repository. Verify: all checks green.
