## REMOVED Requirements

### Requirement: Fix says when the work is an unfinished build that resume continues
**Reason**: `fix` no longer offers to correct an unfinished build (`recovery`: the wrong command says it once).
**Migration**: `fix` changes nothing and gives the command of the recovery.

## MODIFIED Requirements

### Requirement: A branch without implementation is not corrected
When the branch of an issue holds only the specification, `fix` SHALL change nothing and SHALL show the line of the recovery, which starts over with `/relevo:go <n> --retry` after one confirmation. It SHALL NOT ask the person to delete the branch by hand.

#### Scenario: Branch with only the specification
- **WHEN** `fix` runs on an issue whose branch differs from the base only under its change folder
- **THEN** it changes nothing and says the recovery's line

#### Scenario: Branch with code
- **WHEN** the branch differs from the base outside the change folder
- **THEN** `fix` goes on as the recovery allows
