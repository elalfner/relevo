# Spec Delta

## ADDED Requirements

### Requirement: A worktree of go runs the setup command
When `go` creates a worktree and `worktree.setup` is declared on the base branch, it SHALL run that command there before anything else and, if it fails, SHALL stop, show its output, remove the worktree and change no label or comment. When none is declared it SHALL name the files that the main checkout has and the worktree lacks. `go` SHALL keep its own worktree and remove it when the build ends well.

#### Scenario: Setup before the build
- **WHEN** `go` creates the worktree of an issue and a setup command is declared
- **THEN** the command runs there before the dependencies are used

#### Scenario: Setup fails
- **WHEN** the setup command fails
- **THEN** `go` stops, shows the output, removes the worktree and leaves the labels and comments as they were

#### Scenario: Build ends well
- **WHEN** a build ends well in the worktree of `go`
- **THEN** the worktree is removed as before
