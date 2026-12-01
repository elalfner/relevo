# Spec Delta

## ADDED Requirements

### Requirement: The change id of an issue starts with a letter
The change id of issue `<n>` SHALL be `i<n>-<slug>`, holding only lowercase letters, digits and hyphens. The branch SHALL stay `feature/<n>-<slug>`. Every planner and the local build SHALL derive the same change id from the same number and title.

#### Scenario: A new change
- **WHEN** `go` plans issue 252 titled "Zonas: ver, crear, editar y eliminar"
- **THEN** the change id is `i252-<slug>`, the branch is `feature/252-<slug>`, and OpenSpec accepts the change id as the name of a new change

#### Scenario: A title that starts with a digit
- **WHEN** the title of issue 7 is "2FA for admins"
- **THEN** the change id is `i7-2fa-for-admins`

#### Scenario: A title made only of symbols
- **WHEN** the title of issue 7 holds no letter or digit
- **THEN** the change id is `i7-task`

#### Scenario: A long title
- **WHEN** the title gives a slug of more than 40 characters
- **THEN** the slug is cut as for the branch and the change id is still valid

#### Scenario: The planners agree
- **WHEN** the GitHub planner, the files planner and the local build compute the id of one issue
- **THEN** all three give the same change id

### Requirement: A branch with an old change folder is still recognised
Where `go` and the checks of an existing branch ask whether a folder is the change of the branch, they SHALL accept `openspec/changes/i<n>-<slug>/` and `openspec/changes/<n>-<slug>/`. A resumed run whose branch holds only the old form SHALL work in that folder and SHALL NOT create a second one.

#### Scenario: Only the specification, in the old form
- **WHEN** a branch changes only files under `openspec/changes/31-summary/`
- **THEN** it is reported as holding only the specification

#### Scenario: Only the specification, in the new form
- **WHEN** a branch changes only files under `openspec/changes/i31-summary/`
- **THEN** it is reported as holding only the specification

#### Scenario: Resuming a build started before this change
- **WHEN** a resumed run is on a branch whose change folder is `31-summary`
- **THEN** it builds the pending tasks of that folder, and the progress and the checkpoints read its task list
