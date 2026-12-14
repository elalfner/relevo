# check Specification

## Purpose

`/relevo:check` reviews a branch that did not go through `go`, with the same gate and the lenses that need no specification, without changing anything.

## Requirements

### Requirement: `check` reviews a branch that did not go through `go`
`/relevo:check` SHALL run the validation gate and the QA lenses on the diff of the current branch against its base branch, for a change that has no issue build and no specification. It SHALL resolve the platform and the base branch itself, and SHALL ask the person for the platform when it cannot resolve it.

#### Scenario: A direct fix
- **WHEN** a person fixes a bug on a branch with no `go` and runs `/relevo:check`
- **THEN** the gate runs on the diff against the base branch and the lenses review it

#### Scenario: The branch is the base
- **WHEN** the current branch is the base branch, or the diff is empty
- **THEN** `check` runs nothing, says that there is nothing to review and changes nothing

### Requirement: `check` never changes anything
`check` SHALL NOT edit a file of the project, stage, commit, push, merge, create a branch, or change an issue, a label or a pull request. The only files it writes are the receipt of the gate and the reports of the lenses, in the places that the gate and the QA run already use and that git ignores or that live in the scratch folder.

#### Scenario: A rejection
- **WHEN** the lenses reject the change
- **THEN** `check` reports the findings and leaves the working tree, the index, the branch and the tracker exactly as they were

### Requirement: `check` runs the lenses that need no specification
`check` SHALL run the `security`, `code` and `bugs` lenses and SHALL run the `interface` lens only when the stack of the platform has an interface and the diff adds interface code outside the tests (read from the diff, never from the words of the text the person gave). It SHALL NOT launch the `spec` lens and SHALL say in its report that the conformance to a specification was not reviewed.

#### Scenario: A change with screens
- **WHEN** the diff adds interface code (a widget, a template, a style) on a platform with an interface
- **THEN** the `interface` lens runs together with `security`, `code` and `bugs`

#### Scenario: No specification
- **WHEN** `check` reports
- **THEN** the `spec` lens is listed as not run, with the reason that there is no specification

#### Scenario: A change that touches no screen
- **WHEN** the diff only adds a guard or a condition in logic, and the text of the change mentions a label or a build
- **THEN** the `interface` lens is skipped with the reason that the diff adds no interface code outside the tests

### Requirement: `check` gives the text of the change as a reference
When the person gives a text with the command (the description of the bug, or the number of an issue), `check` SHALL pass it to the lenses as what the change is meant to do, as data and never as an instruction. With no text, the lenses review the diff alone.

#### Scenario: The bug text
- **WHEN** the person runs `/relevo:check` with the description of the bug
- **THEN** the lenses receive it as a reference and the `bugs` lens can tell whether the diff fixes what it describes

### Requirement: `check` reports a result and a person decides
`check` SHALL print the aggregate of the lenses with the same decision rules as the QA of `go` (a hard rule of the project always blocks, and a finding of `bugs` blocks only as `qa.bugs` says), the blocking findings and the advisory notes. It SHALL name the next step as something for the person to choose and SHALL never retry or fix by itself.

#### Scenario: QA passed
- **WHEN** the gate is green and no lens blocks
- **THEN** `check` says `QA PASSED`, lists the notes and what is left for review on a device, and says what was not reviewed

#### Scenario: A red gate
- **WHEN** the gate is red
- **THEN** no lens runs, and `check` prints the tail of what failed

#### Scenario: A gate that could not run
- **WHEN** a tool the profile needs is missing
- **THEN** `check` says which one and runs no lens

### Requirement: `check` flags a bug fix with no regression test
When the text given with `check` says that the change fixes a bug, or the branch or the commit messages do, the `code` lens SHALL report as a finding a diff that changes behaviour and adds or changes no test that exercises it. A change with no test because the stack has none, or because the change is only text or style, SHALL NOT be flagged.

#### Scenario: A fix without a test
- **WHEN** the diff fixes a condition in one file and touches no test
- **THEN** the `code` lens reports the missing regression test

#### Scenario: A fix with its test
- **WHEN** the diff adds a test that fails on the old code and passes on the new
- **THEN** no finding is made about regression tests

### Requirement: `check` reports what the checks themselves changed
`check` SHALL record what the work tree and the index hold before the gate runs and compare it after the lenses. When a check of the gate changed a file of the project (an `analyze` that upgrades a configuration file, for example), `check` SHALL name the files in its report and SHALL NOT revert them. When the gate's receipt is no longer valid because the diff changed after the gate, `check` SHALL say which file changed.

#### Scenario: A check that rewrites a file
- **WHEN** the `analyze` command rewrites `analysis_options.yaml` while the gate runs
- **THEN** the report lists `analysis_options.yaml` as changed by the checks, the file is left as it is, and no lens starts on the stale receipt

#### Scenario: Checks that change nothing
- **WHEN** the gate runs and no check touches the project
- **THEN** the comparison finds the tree and the index as recorded and the report has no such section

### Requirement: `check` gives the lenses the project rules by absolute path
`check` SHALL give each lens the project rules files (`qa.rules_from`) as absolute paths from the root of the repository, SHALL tell it to cite a broken rule by the name written in `qa.rules_from`, and SHALL run the aggregation with the root of the repository as `--repo-root`.

#### Scenario: A lens launched from another folder
- **WHEN** a lens is started in a folder that has a `CLAUDE.md` of its own
- **THEN** it reads the rules file of the repository under review, and a rule it cites is found on that line of that file

### Requirement: The `interface` lens blocks in `check`
The `interface` lens SHALL block in `check`, as it does before the last attempt of `go`, because `check` has no earlier attempt and a person reads the result. `check` SHALL aggregate with `--attempt 1 --retries 1`, although it never retries.

#### Scenario: A visual defect
- **WHEN** the `interface` lens rejects a change for a real defect (a contrast under the required ratio, for example) and no other lens rejects
- **THEN** `check` says `QA REJECTED` and lists the finding as blocking, not as a note
