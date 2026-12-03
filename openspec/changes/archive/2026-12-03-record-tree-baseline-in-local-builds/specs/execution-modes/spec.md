# Spec Delta

## ADDED Requirements

### Requirement: A local build does not take its own install for uncommitted work
When the install of a local build left tracked files changed (a lock file, `analysis_options.yaml`), Relevo SHALL record the state of the working tree before the agent starts, as the cloud build does, so that the clean-tree preflight, the rescue and the checkpoints leave out a file still as the install left it. A failure to record SHALL NOT stop the build.

#### Scenario: The install rewrote a lock file
- **WHEN** a local build of a Flutter issue installs its dependencies and `pubspec.lock` and `analysis_options.yaml` differ from the commit
- **THEN** the clean-tree preflight of the build passes and the agent starts

#### Scenario: The agent changes the file after the install
- **WHEN** the agent edits `pubspec.lock` after the install
- **THEN** the file is judged like any change of the agent, not left out

#### Scenario: Another file is uncommitted
- **WHEN** a file that the install did not change differs from the commit before the preflight
- **THEN** the clean-tree preflight still stops the build and names it

#### Scenario: Nothing was installed
- **WHEN** the worktree installed nothing, or the build resumes a kept worktree
- **THEN** no baseline is recorded again and the one kept in the state folder, if any, stays

#### Scenario: The baseline cannot be recorded
- **WHEN** recording the state of the working tree fails
- **THEN** the build goes on with an empty baseline, so every change counts as before
