## ADDED Requirements

### Requirement: Editing an approved issue withdraws the approval when the edit happens
The queue workflow SHALL withdraw the approval of an issue that is `ready`, `queued` or `blocked` when its title or body is edited, by anyone, with a job of its own that uses only the token of its run, reads no secret and is not paused by `RELEVO_CLOUD_GO`. It SHALL remove the lifecycle label and `go`, and comment who edited, who approved and the next step: read the issue and approve it with `ready`.

#### Scenario: An approved issue is edited
- **WHEN** the title or body of an issue that is `ready`, `queued` or `blocked` is edited in a repository with the Relevo workflows
- **THEN** the lifecycle label and `go` are removed and the comment names the editor, the approver, what was edited and the next step

#### Scenario: The text is saved unchanged
- **WHEN** the event holds the same value as the text the issue already had
- **THEN** nothing is withdrawn and nothing is posted

#### Scenario: Something other than the text changes
- **WHEN** labels, assignees, milestone or comments change
- **THEN** the approval stays

#### Scenario: An issue that is not approved or is already claimed
- **WHEN** the edited issue is `building` or later, has no lifecycle label, or is `needs-spec`
- **THEN** the workflow does nothing

#### Scenario: The cloud is paused
- **WHEN** the text of an approved issue is edited while `RELEVO_CLOUD_GO` is `off`
- **THEN** the approval is still withdrawn

#### Scenario: The workflow fails
- **WHEN** the job cannot remove the label or post the comment
- **THEN** its run fails visibly in Actions, and `go` still withdraws the approval at build time

### Requirement: An interactive go offers to approve the text that was edited
When `/relevo:go <n>` runs interactively on an issue edited after `ready` and the person may approve issues, it SHALL say who approved it and when and what was edited and when, and ask one question before claiming anything: approve the current text and build, or stop. Approving applies `ready` again; any other case withdraws the approval as before.

#### Scenario: The person approves
- **WHEN** the person answers approve
- **THEN** `ready` is applied again, the planner runs again and the build goes on if the other gates pass

#### Scenario: The person stops
- **WHEN** the person answers stop
- **THEN** the labels leave and the `approval_withdrawn` comment is posted

#### Scenario: Nobody can answer
- **WHEN** `go` runs in the cloud or a non-interactive session
- **THEN** the approval is withdrawn as before and nothing is asked

#### Scenario: The person may not approve
- **WHEN** a person who may not build or approve issues runs `go`
- **THEN** nothing is asked and nothing is built, as before

#### Scenario: A session on the web
- **WHEN** the planner can only date the last change of the whole issue
- **THEN** nothing is asked and the approval is withdrawn as before
