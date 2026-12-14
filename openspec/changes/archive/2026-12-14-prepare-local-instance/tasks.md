# Tasks

## 1. The profile key

- [x] 1.1 Accept `review.prepare` in `scripts/lib/stack-profile.mjs`, refusing remote targets like `review.test` (declared adapters included) and naming `review.prepare` in the error; verify with tests in `tests/stack-profile.test.mjs` for acceptance, both refusals and that no shipped stack sets it.
- [x] 1.2 Describe `review.prepare` in `docs/stacks.md` and `docs/stacks.es.md`, with "safe to run more than once"; verify with a claim in `tests/docs-claims.test.mjs`.

## 2. The script

- [x] 2.1 Create `scripts/lib/local-instance.mjs` and `scripts/local-instance.mjs` (`status`, `approve`, `decline`, `run`, `notice`); verify in `tests/local-instance.test.mjs`: no yes refuses, a changed command refuses, same diff skips, changed diff runs, a failure records nothing, and the notice for each local-instance kind, `analyze`-only, a scan only, no instance and with or without `prepare`, in `en` and `es`.

## 3. The skills

- [x] 3.1 Add the preparation step and the offer on a red `test` to `skills/go/references/qa-run.md`, applied only with a `<prepare_file>`; verify in `tests/local-instance.test.mjs` (or the skill tests) that the text carries the question's three parts and the no-change stop.
- [x] 3.2 Wire `skills/review/SKILL.md`: the reservation check before preparing, `<prepare_file>` in step 1 and in the micro-fix loop, the offer before `/relevo:fix` on a red gate with no lens; verify in `tests/skill-review.test.mjs`.
- [x] 3.3 Wire `skills/fix/SKILL.md`: the reservation check, `<prepare_file>` in step 4 and the offer before `fix-stash.mjs save`; verify in `tests/skill-fix.test.mjs`.
- [x] 3.4 Make `skills/check/SKILL.md` print the notice and run nothing; verify in `tests/check-skill.test.mjs`.

## 4. The notice of go

- [x] 4.1 Add the optional notice line to `build_failed` in `scripts/lib/messages.mjs` (`en`, `es`) and have `skills/go/SKILL.md` fill it from `local-instance.mjs notice`, running nothing; verify in `tests/messages.test.mjs` and `tests/skill-go.test.mjs`.

## 5. Documentation and check

- [x] 5.1 Document the behaviour of `review`, `fix`, `go` and `check` in `docs/commands.md` and `docs/commands.es.md`, and that a project command runs only after a yes in `docs/security.md` and `docs/security.es.md`; verify with `tests/docs-claims.test.mjs`.
- [x] 5.2 Add the **Local instance** entry of the issue to `GLOSSARY.md`, word for word, after the existing entries, and the entry to `CHANGELOG.md`; verify with `git diff`.
- [x] 5.3 Run `npm test` and `openspec validate --all`.

## Workflow follow-up

- In a backend project whose local instance was started from another branch, run a review, accept the command and see the gate go green (the verification of issue #284).
- Archive the change after review.
