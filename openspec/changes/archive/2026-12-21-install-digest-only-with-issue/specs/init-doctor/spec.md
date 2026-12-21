# Spec Delta

## MODIFIED Requirements

### Requirement: Init sets up the repository
`init` SHALL: detect the repository, provider and stack; ask for the platforms (name, stack, path and, where the stack has them, targets), team members, spec writer, review mode and language; write `relevo.yml` with `platforms`; create the lifecycle labels, including the `ship` label; create the base branch if missing; configure branch protection and secret scanning; add the workflows (`go`, queue, ship, and the daily digest only when `digest.issue` is set); add the evidence directory to the ignore file; offer a commented `.relevo/stacks/<stack>.md`, which it creates but does not commit and leaves for the person to commit with the other new files; and run `doctor`.

#### Scenario: Fresh repository
- **WHEN** `init` runs on a repository with none of the above
- **THEN** all items are created and `doctor` reports success

#### Scenario: Monorepo
- **WHEN** the person names two platforms with different stacks and paths
- **THEN** `relevo.yml` has both entries and `doctor` checks the tools of both

#### Scenario: Existing legacy configuration
- **WHEN** `init` runs where `relevo.yml` has `platform: flutter-android`
- **THEN** it keeps the setting as it is and changes nothing in it unless the person asks

#### Scenario: Profile file of the repository
- **WHEN** the person asks for a profile file for stack `flutter`
- **THEN** the plan line says `.relevo/stacks/flutter.md` is created and left for the person to commit, `init` does not commit it, and the report lists it among the new files to commit and push

#### Scenario: Local-only setup keeps the ship workflow
- **WHEN** the person chooses that `go` runs only on each person's machine
- **THEN** the ship workflow is still added, because it needs no model credential

#### Scenario: Digest added when digest.issue is set
- **WHEN** `init` runs, `digest.issue` is set and the repository has no `relevo-digest.yml`
- **THEN** `init` lists the task to add the digest workflow

#### Scenario: Digest not added without digest.issue
- **WHEN** `init` runs, `digest.issue` is not set and the repository has no `relevo-digest.yml`
- **THEN** `init` lists no task for the digest workflow and does not add it

#### Scenario: Existing digest without digest.issue
- **WHEN** `init` runs, `digest.issue` is not set and the repository has `relevo-digest.yml`
- **THEN** `init` lists a manual task saying the digest workflow is not needed without `digest.issue`, that the person can delete the file or set `digest.issue` to keep it, and deletes nothing

#### Scenario: Existing digest with digest.issue
- **WHEN** `init` runs, `digest.issue` is set and the repository has `relevo-digest.yml`
- **THEN** `init` checks and updates the file as for any workflow, keeping the changes of the person

#### Scenario: New relevo.yml
- **WHEN** `init` writes a new `relevo.yml` with no `digest.issue`
- **THEN** the digest workflow is not added, whether builds run in the cloud or on machines

## ADDED Requirements

### Requirement: Doctor warns about a missing digest only with digest.issue
`doctor` SHALL warn that `relevo-digest.yml` is missing, with the fix next to it, only when `digest.issue` is set.

#### Scenario: Missing digest with digest.issue
- **WHEN** `doctor` runs, `digest.issue` is set and the repository has no `relevo-digest.yml`
- **THEN** `doctor` warns that the digest workflow is missing, with the fix

#### Scenario: Missing digest without digest.issue
- **WHEN** `doctor` runs, `digest.issue` is not set and the repository has no `relevo-digest.yml`
- **THEN** `doctor` reports nothing about the missing digest workflow
