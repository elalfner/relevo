# Tasks

## 1. Skill

- [x] 1.1 In `skills/review/SKILL.md` step 1, replace "If the merge brought in changes ... the gate and the active lenses" with the rule: lenses only when the developer agent wrote a file; otherwise run only the gate (section 1 of `qa-run.md`) and print the one-line summary. Verify: `node --test tests/skill-review.test.mjs`.
- [x] 1.2 Merge the base with `integrate-base.mjs --base <base> --within <platform path>` in step 1 (on `conflict`, `git merge --no-edit` and the existing agent flow); treat `regenerated` as clean; keep gate + lenses when generated and agent-written files mix, and on retries after a red gate once the agent writes files. Verify: test asserts the text.
- [x] 1.3 Red gate with no agent code: no lens, tell the person to run `/relevo:fix`, issue stays `built`. Verify: test asserts the text.
- [x] 1.4 Update the files-project section so the same rule applies to the local base and `record-gate` still runs after a green gate. Verify: test asserts the text.
- [x] 1.5 Leave the micro-fix step with gate and lenses. Verify: existing micro-fix test still passes.

## 2. Tests and documentation

- [x] 2.1 Add or adjust assertions in `tests/skill-review.test.mjs` per scenario of the delta spec. Verify: the test file passes.
- [x] 2.2 Update `docs/guide.md` and `docs/guide.es.md` ("A branch that conflicts with the base") with the new behaviour. Verify: both files describe it and the repository's docs tests pass.
- [x] 2.3 Run the full validation gate of the repository. Verify: all checks green.
