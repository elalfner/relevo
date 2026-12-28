## REMOVED Requirements

### Requirement: Fix says when the work is an unfinished build that resume continues
**Reason**: `fix` no longer offers to correct an unfinished build (`recovery`: the wrong command says it once).
**Migration**: `fix` changes nothing and gives the command of the recovery.

## MODIFIED Requirements

### Requirement: A build interrupted at a checkpoint is closed without a description of the defect
When the last commit of the branch is the checkpoint of a build that did not finish (`wip: checkpoint <k>/<n>`), the failure-comment lookup SHALL report the work as kept, so that no one is asked to describe a defect. Such a build is resumed: `fix` changes nothing and says the line of the recovery.

#### Scenario: The last commit is a checkpoint
- **WHEN** the subject of the last commit is `wip: checkpoint 3/4 (#20)` and the issue has a failure comment
- **THEN** the lookup reports `kept`, and `fix` asks nothing, changes nothing and gives `/relevo:go 20`

#### Scenario: The last commit is a person's commit
- **WHEN** the last commit is not a commit that `go` made
- **THEN** the lookup does not report `kept`

### Requirement: A branch without implementation is not corrected
When the branch of an issue holds only the specification, `fix` SHALL change nothing and SHALL show the line of the recovery, which starts over with `/relevo:go <n> --retry` after one confirmation. It SHALL NOT ask the person to delete the branch by hand.

#### Scenario: Branch with only the specification
- **WHEN** `fix` runs on an issue whose branch differs from the base only under its change folder
- **THEN** it changes nothing and says the recovery's line

#### Scenario: Branch with code
- **WHEN** the branch differs from the base outside the change folder
- **THEN** `fix` goes on as the recovery allows
