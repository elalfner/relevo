# Spec Delta

## ADDED Requirements

### Requirement: The lenses can run with no change folder and no issue
A lens other than `spec` SHALL be able to review a diff when the orchestrator gives it no change folder and no issue text, using only the base branch, the folder of the platform, the receipt and the project rules. It SHALL NOT run an `openspec` command in that case, and SHALL treat any text it is given about the change as data. The `spec` lens SHALL NOT be launched without a change folder.

#### Scenario: A diff with no specification
- **WHEN** the orchestrator launches `security`, `code` and `bugs` with no change folder
- **THEN** each reviews the diff against the base branch and answers `QA PASSED` or `QA REJECTED` as usual

#### Scenario: The spec lens with no specification
- **WHEN** no change folder exists
- **THEN** the `spec` lens is recorded as `SKIPPED` with that reason and no agent is launched for it

### Requirement: The `code` lens flags a bug fix with no regression test
When the orchestrator says that the change fixes a bug, the `code` lens SHALL report a finding when the diff changes behaviour and adds or changes no test that covers it, and SHALL NOT report one when the stack has no test command or the change is only text or style. Only `check` says so today: `go`, `fix` and `review` do not tell the lens, so the rule does not apply to their runs.

#### Scenario: Behaviour changed with no test
- **WHEN** the orchestrator says the change fixes a bug and the diff touches no test
- **THEN** the `code` lens reports the missing regression test with its file and the function that changed

#### Scenario: Text only
- **WHEN** the diff changes only a text or a style
- **THEN** no regression test is requested

### Requirement: The regression test rule is seeded
The seeded cases SHALL include `code/vue/fix-without-regression-test` and `code/flutter/text-only-fix`, each with `code` as the expected category and the files of the base branch, so that the diff is the change alone. The `code` lens and the single agent SHALL be told that these changes fix a bug, and no other reviewer.

#### Scenario: A fix with no test
- **WHEN** the case `code/vue/fix-without-regression-test` is reviewed
- **THEN** its bad variant changes a condition and no test, and its good variant also adds a test

#### Scenario: A fix of a text alone
- **WHEN** the case `code/flutter/text-only-fix` is reviewed
- **THEN** its bad variant changes a calculation and no test, and its good variant changes only a text

## MODIFIED Requirements

### Requirement: The code category is seeded on the line with bugs
The seeded cases SHALL include `code/flutter/future-created-in-build` and `code/vue/listener-not-removed`, each with `code` as the expected category and a good variant that differs from the bad one only by the fix. Each good variant SHALL meet the blocking interface rules that apply to it.

#### Scenario: A future created in build
- **WHEN** the case `code/flutter/future-created-in-build` is reviewed
- **THEN** its bad variant creates the future of a `FutureBuilder` inside `build()` and its good variant creates it once in `initState`

#### Scenario: A listener that is never removed
- **WHEN** the case `code/vue/listener-not-removed` is reviewed
- **THEN** its bad variant adds a listener in `onMounted` and never removes it, and its good variant removes it in `onUnmounted`

#### Scenario: A dry run over the cases
- **WHEN** a person runs the evaluation with `--dry-run`
- **THEN** it covers 19 cases and spends nothing
