# Spec Delta

## ADDED Requirements

### Requirement: Status cleans up the worktrees of closed issues
`status` SHALL remove the worktrees that Relevo created for closed issues when nothing in them would be lost, and SHALL say in one line how much space was freed, as the cleanup of the `issue-folder` capability defines. It SHALL NOT change an issue, label or branch.

#### Scenario: Closed issue with a clean worktree
- **WHEN** `status` runs and a worktree created by Relevo belongs to a closed issue
- **THEN** it is removed and one line says how much space was freed

#### Scenario: Offline
- **WHEN** `status` cannot read the state of the issues
- **THEN** it keeps every worktree and reports the rest as usual
