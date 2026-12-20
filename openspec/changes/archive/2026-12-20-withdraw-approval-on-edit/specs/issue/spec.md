## ADDED Requirements

### Requirement: The tracker refuses to edit an approved issue unless told to withdraw the approval
`tracker.mjs issue-edit-body` SHALL apply the rules of `can-edit-issue`: it edits an editable issue, refuses a `ready` issue with no `go` unless `--withdraw-approval` is given, which removes `ready` before it writes, and changes nothing for any other refusal or for a body equal to the current one.

#### Scenario: A ready issue without the option
- **WHEN** `issue-edit-body` is asked to edit an issue that is `ready` with no `go`, without `--withdraw-approval`
- **THEN** it changes nothing, exits with a non-zero code and says that the issue is approved, that editing it withdraws the approval, and that the person must be asked before passing `--withdraw-approval`

#### Scenario: A ready issue with the option
- **WHEN** `issue-edit-body --withdraw-approval` edits an issue that is `ready` with no `go`
- **THEN** it removes `ready`, then writes the new body, and prints that the approval was withdrawn and that the issue is built only after it is approved again with `ready`, which the person is offered next

#### Scenario: Any other refusal
- **WHEN** `issue-edit-body` is asked to edit an issue that `can-edit-issue` refuses (`queued`, `blocked`, `go`, `building` or later), with or without `--withdraw-approval`
- **THEN** it changes nothing and names the label and the reason `can-edit-issue` gives

#### Scenario: The same text
- **WHEN** the body given to `issue-edit-body` equals the current one
- **THEN** nothing is written and no label is removed, with or without `--withdraw-approval`

#### Scenario: An editable issue
- **WHEN** `issue-edit-body` is asked to edit an issue with no lifecycle label or with `needs-spec`
- **THEN** it writes the body as before
