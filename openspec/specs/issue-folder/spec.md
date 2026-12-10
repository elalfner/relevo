# issue-folder Specification

## Purpose

Decides in which folder of the clone `review`, `fix` and `ship` work on an issue, creates and prepares a worktree when needed, and removes the worktrees Relevo created when nothing in them would be lost.

## Requirements

### Requirement: The folder of an issue
`review`, `fix` and `ship` SHALL work in the folder of the clone where the branch or the open review of the issue already is. Otherwise they SHALL work in the current checkout when it is not occupied, and otherwise in a new worktree, with no question.

#### Scenario: The issue is already in a folder
- **WHEN** the branch or the open review of the issue is in a folder of the clone
- **THEN** the command works in that folder

#### Scenario: Free checkout
- **WHEN** the issue is in no folder and the current checkout is not occupied
- **THEN** the command works in the current checkout

#### Scenario: Occupied checkout
- **WHEN** the issue is in no folder and the current checkout is occupied
- **THEN** the command creates a worktree for the issue, installs the dependencies of its platform, works there and says so with the path in one line, without asking

#### Scenario: The session cannot enter the folder
- **WHEN** the folder of the issue is not the session's and the session cannot enter it
- **THEN** the command stops with the path for the person to open and changes nothing

#### Scenario: Dependencies cannot be installed
- **WHEN** the dependencies of the new worktree cannot be installed
- **THEN** the command stops, removes the new worktree and changes no label or comment

### Requirement: The command to start the app names the folder
When a person has to start the app of an issue that lives in a worktree, the command given SHALL include the full path of that folder.

#### Scenario: App of an issue in a worktree
- **WHEN** the command to start the app is shown for an issue in a worktree
- **THEN** it starts with a change to the full path of that folder

### Requirement: A new worktree runs the setup command
When Relevo creates a worktree for `go`, `review`, `fix` or `ship` and the project declares `worktree.setup`, it SHALL run that command in the new worktree before anything else, as written on the base branch. When no command is declared it SHALL say, by name only, which files the main checkout has and the new worktree lacks.

#### Scenario: Setup command declared
- **WHEN** a worktree is created and `worktree.setup` is declared on the base branch
- **THEN** the command runs there before the dependencies are used by anything else

#### Scenario: No setup command
- **WHEN** a worktree is created and no setup command is declared
- **THEN** Relevo lists the names of the files the main checkout has and the worktree lacks, and reads none of them

#### Scenario: The setup command fails
- **WHEN** the setup command fails
- **THEN** Relevo stops, shows its output, removes the new worktree and changes no label or comment

#### Scenario: The command is only in the branch
- **WHEN** `worktree.setup` appears in the branch of the issue but not on the base branch
- **THEN** it does not run

### Requirement: What nothing would be lost means
A worktree SHALL be removed only when nothing in it would be lost: no uncommitted change, every commit on the remote or in a merged pull request (in a project with no remote, in the local branch), and no evidence waiting. A worktree that holds an environment or other restricted file that the main checkout lacks, compared by name, SHALL NOT be removed and the message SHALL say why. A worktree that Relevo did not create, a locked one and the one the session is in SHALL never be removed.

#### Scenario: Unsaved work
- **WHEN** the worktree has an uncommitted change or a commit that is nowhere else
- **THEN** it is kept and the message names what would be lost

#### Scenario: Restricted file
- **WHEN** the worktree has a restricted file that the main checkout does not have
- **THEN** it is kept and the message says why

#### Scenario: Not created by Relevo, locked or current
- **WHEN** the worktree was not created by Relevo, is locked, or is where the session runs
- **THEN** it is never removed

### Requirement: A worktree is removed when its work ends well
When `review` or `fix` ends well in a worktree that Relevo created and nothing in it would be lost, it SHALL remove it. When it cannot, it SHALL tell the person why, and `ship` SHALL remove it after the merge when it runs on that machine.

#### Scenario: Review ends well
- **WHEN** `review` ends well in a worktree it created and nothing would be lost
- **THEN** the worktree is removed

#### Scenario: Removal not possible
- **WHEN** the worktree cannot be removed at the end of `review` or `fix`
- **THEN** the person is told why and the worktree stays

#### Scenario: Ship after the merge
- **WHEN** `ship` merges on the machine where the worktree is
- **THEN** it removes the worktree if nothing would be lost

### Requirement: The worktrees of closed issues are cleaned up
When `status`, `go` or `review` runs, it SHALL remove each worktree that Relevo created whose issue is closed and in which nothing would be lost, and SHALL say in one line how much space was freed. Without network the state of an issue cannot be read, so that worktree SHALL be kept and the command SHALL go on. A removal that fails SHALL NOT stop the command, which SHALL say which worktree and why.

#### Scenario: Closed issue
- **WHEN** `status` runs and a worktree created by Relevo belongs to a closed issue with nothing to lose
- **THEN** it is removed and one line says how much space was freed

#### Scenario: No network
- **WHEN** the state of an issue cannot be read
- **THEN** that worktree is kept and the command goes on

#### Scenario: Removal fails
- **WHEN** a worktree cannot be removed during the cleanup
- **THEN** the command goes on and says which worktree and why

### Requirement: Antigravity creates the worktree and stops
When `review` or `fix` needs a new worktree in Antigravity, it SHALL create it and stop with its path for the person to open there.

#### Scenario: Interactive Antigravity session
- **WHEN** `fix` needs a new worktree in Antigravity
- **THEN** it creates the worktree, prints its path and stops
