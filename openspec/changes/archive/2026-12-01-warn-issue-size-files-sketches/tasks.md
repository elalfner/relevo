# Tasks

## 1. Size warning

- [x] 1.1 Add `SCENARIOS_WARN = 10` and the warning with the count to `checkIssueDraft` in `scripts/lib/issue-check.mjs`; verify with tests in `tests/issue-check.test.mjs` for 11 and 12 scenarios, exactly 10, 10 scenarios with edge cases, and that `ok` stays true

## 2. Outside files warning

- [x] 2.1 Add `scripts/lib/outside-files.mjs` (changed paths outside the platform folder, `Allow-paths:` globs, `GLOSSARY.md`, `docs/adr/`, `openspec/`, protected paths skipped) and wire it into `checkIssueDraft` with the proposed `Allow-paths:` line; verify with a new `tests/outside-files.test.mjs` for each scenario and edge case of the spec
- [x] 2.2 Add `--platform-paths name=path,...` to `scripts/check-issue.mjs`; verify with a test that the warning appears with several platforms, and not with path `.` or no platforms

## 3. Skill

- [x] 3.1 Teach `skills/issue/SKILL.md` to show the size warning and propose a split without repeating it after a refusal, to propose the `Allow-paths:` line and write it only on acceptance, to ask for a reference or approved sketch for a new screen with no `Design reference`, and to pass `--platform-paths`; verify with `tests/skill-issue.test.mjs`

## 4. Documentation and checks

- [x] 4.1 Describe the three warnings in `docs/issue-format.md` (and its Spanish version if it exists) and add an `[Unreleased]` entry to `CHANGELOG.md`; verify with the diff and the messages-language test
- [x] 4.2 Run `npm test` and `openspec validate warn-issue-size-files-sketches --strict`; verify both succeed
