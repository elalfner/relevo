# Spec Delta

## ADDED Requirements

### Requirement: The change folder of an issue is found in either form for ship
`ship`, by command and by label, SHALL take as the change folder of issue `<n>` the folder named `i<n>-*`, or the one named `<n>-*` when that is the one that exists. A folder of another issue whose number only begins or ends alike SHALL NOT match.

#### Scenario: A new folder
- **WHEN** `ship` looks for the change of issue 42 and the branch holds `openspec/changes/i42-total/`
- **THEN** that folder is the change

#### Scenario: An old folder
- **WHEN** `ship` looks for the change of issue 42 and the branch holds `openspec/changes/42-total/`
- **THEN** that folder is the change

#### Scenario: Another issue
- **WHEN** `ship` looks for the change of issue 42 and the only folders are `i420-total` and `142-total`
- **THEN** neither is taken as the change

#### Scenario: An archived change
- **WHEN** a ship run again finds `openspec/changes/archive/<date>-i42-total` and no active folder of the issue
- **THEN** the change of issue 42 is recognised as already archived
