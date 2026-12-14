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
When the orchestrator says that the change fixes a bug, the `code` lens SHALL report a finding when the diff changes behaviour and adds or changes no test that covers it, and SHALL NOT report one when the stack has no test command or the change is only text or style. This applies to every run of the lens, in `go`, `fix`, `review` and `check`.

#### Scenario: Behaviour changed with no test
- **WHEN** the orchestrator says the change fixes a bug and the diff touches no test
- **THEN** the `code` lens reports the missing regression test with its file and the function that changed

#### Scenario: Text only
- **WHEN** the diff changes only a text or a style
- **THEN** no regression test is requested
