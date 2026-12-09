# Spec Delta

## ADDED Requirements

### Requirement: The worktree setup command is optional
`relevo.yml` SHALL support `worktree.setup`, a command that Relevo runs in every worktree it creates. The key SHALL be optional, SHALL be read only from the base branch, and its absence SHALL need no other configuration.

#### Scenario: Key declared
- **WHEN** `worktree.setup` is a string on the base branch
- **THEN** validation passes and the command is the setup of new worktrees

#### Scenario: Key missing
- **WHEN** `worktree.setup` is not set
- **THEN** validation passes and no command runs

#### Scenario: Value is not a string
- **WHEN** `worktree.setup` is a list or a number
- **THEN** validation fails and says the key takes one command
