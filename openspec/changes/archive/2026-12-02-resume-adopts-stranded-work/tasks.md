# Tasks

## 1. Assessment of stranded work

- [x] 1.1 Add `scripts/lib/stranded-work.mjs` with an injected `git`: find the kept worktree of the issue, return `none` / `adopt` / `refuse` (path, reason, step) using the branch precondition (only Relevo commits for the issue, no `wip: rejected by QA`, readable worktree and branch); verify with `node --test tests/stranded-work.test.mjs`.
- [x] 1.2 Classify the uncommitted paths with the rules of the safe commit in dry mode (hard-protected, restricted file, marker, credential, outside the platform or dependency file against the current `Allow-paths:`), reusing `lib/commit-change.mjs` (add a `dryRun` option if needed); a hard-protected path refuses the whole adoption; verify with the same test file against `commitChange` on the same fixtures.
- [x] 1.3 Write the refusal texts (hard-protected step, never adopted, `Allow-paths:` line with `/relevo:issue <n>`, `/relevo:fix <n>` for a QA rejection, what could not be read); verify in the tests that each names the path and the step.

## 2. The resume flow

- [x] 2.1 In `scripts/go-plan.mjs`, for local `--resume` (GitHub and files tracker), run the assessment before `resumeCheck` and before the claim: refuse on `refuse`, fall through to today's `absent` answer on `none`, and pass `adopt` on; verify with tests in `tests/go-plan-output.test.mjs` for each scenario of the specification, including that cloud keeps its behaviour.
- [x] 2.2 Add the adoption command (wrapper over `runRescue` / `commit-change.mjs`): subject `wip: checkpoint 1/1 (#<n>)`, `Issue-hash:` of the current text, `Relevo-Tasks:` for checked tasks that no earlier commit names (none when empty), then push without force; verify with a test that `resumeState` answers `resume` on the result and that a refusal pushes nothing and leaves the worktree.
- [x] 2.3 Make the resume path enter the kept worktree instead of creating one (`go-local.mjs`, `skills/go/SKILL.md`), leaving `go-worktree.mjs create` exit 3 for a fresh build; verify with `tests/go-worktree.test.mjs` and a dry run of `go-local.mjs <n> --resume`.

## 3. The failure comment and the skill

- [x] 3.1 In `scripts/lib/messages.mjs`, give `build_failed` with a refused first checkpoint and nothing pushed the `stranded` next step (English and Spanish) per the modified requirement, and stop saying to build again there; verify in `tests/messages.test.mjs` and `tests/messages-language.test.mjs`.
- [x] 3.2 Update `skills/go/SKILL.md` (the "Keep the work" path, the `build_failed` fields for the refused first checkpoint, and the `--resume` paragraph) and, if the doc lists them, the `go` docs; verify with the repository's doc/skill consistency tests.

## 4. Documentation

- [x] 4.1 Add the **Stranded work** entry to `GLOSSARY.md` after the existing ones, exactly as written in the issue, changing nothing else.
- [x] 4.2 Add the entry to `CHANGELOG.md` (#257) and set the version as `RELEASING.md` says.

## 5. Verification

- [x] 5.1 Run the full test suite and `openspec validate resume-adopts-stranded-work`; both pass.
