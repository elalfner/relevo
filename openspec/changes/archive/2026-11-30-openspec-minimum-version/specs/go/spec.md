# Spec Delta

## ADDED Requirements

### Requirement: Go refuses an OpenSpec below the minimum version
The environment check of `go` SHALL fail when the installed OpenSpec is older than 1.13.2, naming the installed version, the minimum and the command that upgrades it, before anything is claimed or written. A version output with no readable version SHALL NOT fail the check for its age.

#### Scenario: Too old
- **WHEN** `openspec --version` answers `1.6.0`
- **THEN** the `openspec` check fails and names 1.6.0, 1.13.2 and the install command

#### Scenario: The minimum and newer
- **WHEN** it answers `1.13.2`, `1.14.3` or `2.2.0`
- **THEN** the check passes

#### Scenario: A longer output or a pre-release
- **WHEN** the output holds the version among other text, or with a pre-release suffix
- **THEN** the version number is read from it

#### Scenario: An unreadable version
- **WHEN** the command runs and its output holds no version
- **THEN** the check does not fail for its age
