# Tasks

## 1. Make QA usable without a specification

- [x] 1.1 In `skills/go/references/qa-run.md`, make the change folder and `<issue_file>` optional: with none, the `spec` lens is skipped, no `openspec` command runs and the text given, if any, is passed as data. Keep `go`, `fix` and `review` unchanged.
- [x] 1.2 In `scripts/lens-plan.mjs`, record `spec` as `SKIPPED` with a reason when there is no change folder, and decide `interface` from the text given or from the changed paths when there is no issue; add tests.
- [x] 1.3 Add a way to resolve the platform from the changed paths (extend `scripts/platform-of.mjs` or a new script) that reports the ambiguity when several match; add tests.
- [x] 1.4 Make `agents/qa-security.md`, `agents/qa-bugs.md`, `agents/qa-code.md` and `agents/qa-interface.md` accept no change directory and no issue file, and run no `openspec` command in that case; update `tests/agents.test.mjs`.
- [ ] 1.5 Add to `agents/qa-code.md` the regression test rule and the flag that says the change fixes a bug; add an evaluation case to `scripts/eval-lenses.mjs` for a fix with no test and for a text-only change.

## 2. The `check` skill

- [x] 2.1 Create `skills/check/SKILL.md`: preflight, base branch and platform, the diff and the empty case, the optional text or issue number, the gate, the lens plan, the lenses, the aggregation and the report. It never launches `relevo:dev` and never writes to the project.
- [x] 2.2 Resolve the open point of the index: a diff that includes new files without staging them, and a test that proves `git status` and the index are the same before and after.
- [x] 2.3 Say in the report which lenses ran, which did not and why, and what is left for review on a device.
- [x] 2.4 Add the skill to the adapter for Antigravity and to the checks of the plugin; add tests for the skill file.

## 3. Documentation and the doctor

- [x] 3.1 Document `/relevo:check` in `docs/commands.md` and `docs/commands.es.md`, in `docs/guide.md`, and when to use it instead of `go`; update "the nine commands" in `docs/README.md`, `README.md`, `README.es.md` and `docs/README.es.md`.
- [x] 3.2 Make `/relevo:doctor` know the new skill, and update `skills-lock.json` if it lists skills.
- [x] 3.3 Add the entry to `CHANGELOG.md`.

## 4. Verify

- [x] 4.1 Run `openspec validate --all` and `npm test`; the failing test `the script prints the context through a fake gh` already failed before this change.
- [x] 4.2 Run `/relevo:check` by hand on a branch with a seeded bug and no test, on a clean branch, on an empty diff and on a diff with a screen, and check that nothing in the tree or the index changed.
