# Spec Delta

## REMOVED Requirements

### Requirement: A branch held by another worktree stops ship before it changes anything
**Reason**: `ship` works in the folder that holds the branch of the issue instead of stopping.
**Migration**: See "The folder of an issue" in the `issue-folder` capability.

### Requirement: A held branch says whether its worktree can be removed
**Reason**: A worktree that holds the branch is where `ship` works; removal follows "A worktree is removed when its work ends well".
**Migration**: See the `issue-folder` capability.

## ADDED Requirements

### Requirement: Ship works in the folder of the issue
`ship` SHALL work in the folder that `issue-folder` chooses for the issue: the one that holds its branch or open review, the current checkout when it is not occupied, or a worktree it creates. It SHALL say which folder in one line when it is not the current one. A worktree it created and in which nothing would be lost SHALL be removed when it ends well.

#### Scenario: A failed go left its worktree
- **WHEN** `ship` runs for an issue whose branch is checked out in a worktree that a failed `go` kept
- **THEN** `ship` works in that worktree, with no stop and no question

#### Scenario: Worktree cannot be entered
- **WHEN** the session cannot enter the folder of the issue
- **THEN** `ship` stops with the path, archiving, pushing or merging nothing
