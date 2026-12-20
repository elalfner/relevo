## ADDED Requirements

### Requirement: A files project compares the hash of the approved text
In a project whose tracker is `files` there is no workflow, so the tracker, `go` and `status` SHALL compare the stored hash of the approved text with the text on disk instead of edit times. `issue-edit-body` SHALL follow the same rules as for GitHub, and `status` SHALL list an approved issue whose text no longer matches its hash as a draft to approve again.

#### Scenario: Editing an approved issue
- **WHEN** `issue-edit-body` is asked to edit a `ready` issue of a files project without `--withdraw-approval`
- **THEN** it changes nothing and says that the approval would be withdrawn

#### Scenario: Status after the file was edited by hand
- **WHEN** the file of a `ready` issue was changed so that its hash no longer matches the one stored at approval
- **THEN** `status` lists it as a draft with "approve it again" and not as ready to build
