## MODIFIED Requirements

### Requirement: The approval covers the text as it was approved
Before an issue is claimed, in the cloud or on a machine, the last edit of its title and of its body SHALL be compared with the moment `ready` was last applied. When either was edited later, by anyone, the issue SHALL NOT be built: `ready` and `go` are removed, the issue is a draft again, and one comment names who had approved it and asks for a new approval. It SHALL NOT become `needs-spec` or `build-failed`. A `build-failed` issue that is recovered on a machine, or with `--retry`, is the exception: it is not built, no label changes and no branch is deleted until a person who may approve the current text does so.

#### Scenario: Body edited days after the approval
- **WHEN** issue 42 was approved on Monday, its body was edited on Wednesday and `go` is applied on Thursday
- **THEN** nothing is built, the issue has no lifecycle label, and one comment names the approver and asks to approve it again

#### Scenario: Edited by the person who approved
- **WHEN** the person who applied `ready` edits the body afterwards and then starts a local build
- **THEN** nothing is built and the issue loses `ready`, as for an edit by anyone else

#### Scenario: Title changed
- **WHEN** only the title was changed after `ready` was applied
- **THEN** the issue is treated as edited

#### Scenario: Unchanged
- **WHEN** neither the title nor the body was edited after `ready` was applied
- **THEN** the gates go on

#### Scenario: A failed build edited after the approval
- **WHEN** a `build-failed` issue whose text was edited after `ready` is rebuilt or resumed on a machine, or retried, and nobody approves the current text
- **THEN** nothing is built, no branch is deleted and no label changes
