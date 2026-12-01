# Spec Delta

## ADDED Requirements

### Requirement: Doctor refuses an OpenSpec below the minimum version
`/relevo:doctor` SHALL report `tools.openspec` as a failure, with the command that upgrades it, when the installed OpenSpec is older than the minimum that `go` accepts, and SHALL use the same minimum and the same reading of the version as `go`.

#### Scenario: Too old
- **WHEN** doctor runs with OpenSpec 1.13.1
- **THEN** `tools.openspec` fails, naming 1.13.1, 1.13.2 and the install command

#### Scenario: Supported
- **WHEN** doctor runs with OpenSpec 1.13.2 or newer
- **THEN** `tools.openspec` passes
