## ADDED Requirements

### Requirement: One launch builds several groups
A Pipeline build SHALL give each launch of the developer the next groups in order while their pending tasks add up to 8 or fewer. A group with more than 8 pending tasks SHALL be a launch of its own. A change with a pending `[replica]` task, and a build with Antigravity, SHALL launch one group at a time.

#### Scenario: Eight tasks in three sections
- **WHEN** `go` runs a Pipeline build with 8 pending tasks in 3 sections
- **THEN** the developer is launched once, with the tasks of the 3 sections in order

#### Scenario: Twenty tasks in six sections
- **WHEN** `go` runs a Pipeline build with 20 pending tasks in sections of 4, 4, 3, 3, 4 and 2 tasks
- **THEN** the developer is launched three times: sections 1 and 2, sections 3 and 4, sections 5 and 6

#### Scenario: A section with more than 8 tasks
- **WHEN** a section has more than 8 pending tasks
- **THEN** it is built whole in a launch of its own

#### Scenario: A resumed build
- **WHEN** a build is resumed
- **THEN** the launches are made from the pending tasks only

#### Scenario: Replicas and Antigravity
- **WHEN** the change has `[replica]` tasks, or the build uses Antigravity
- **THEN** the launches are the groups of today and no checkpoint is made in the middle of a launch

### Requirement: The work is saved while the developer builds
During a build or fix launch of the developer a script run by a plugin hook after each of its tool calls SHALL commit, through the safe commit, and push without force. It SHALL never fail or block the tool call, SHALL run no git command in the developer's name other than the safe commit and push, and SHALL do nothing and print nothing when no launch of a build is in progress or the call is not of the developer.

#### Scenario: A section is finished
- **WHEN** the developer marks the last pending task of a section and its launch has more sections to build
- **THEN** a checkpoint that names the tasks of that section is committed and pushed, and the developer goes on in the same launch

#### Scenario: Several sections are finished at once
- **WHEN** the developer finishes sections in another order, or marks several tasks in one edit
- **THEN** each complete section is named by one checkpoint

#### Scenario: Five minutes without a checkpoint
- **WHEN** 5 minutes have passed since the last checkpoint, or since the launch began, and there are changes that no commit holds
- **THEN** a checkpoint is committed and pushed after the next tool call of the developer, whether or not a task is marked

#### Scenario: A refused path
- **WHEN** a checkpoint in the middle of a launch is refused for a protected path, a restricted file or a file outside the platform
- **THEN** the developer is told which file and why and goes on; if the file is still there when the launch ends, the build stops as it does today

#### Scenario: A possible credential
- **WHEN** a checkpoint in the middle of a launch is refused for a possible credential or temporary marker
- **THEN** the developer is told nothing about it, and the build stops when the launch ends if the finding is still there

#### Scenario: The script or the push fails
- **WHEN** the script fails, or the push does not go out
- **THEN** the tool call of the developer does not fail and a later checkpoint tries again

#### Scenario: No build in progress
- **WHEN** a session has no build in progress
- **THEN** the script does nothing and prints nothing

#### Scenario: A Direct build
- **WHEN** a Direct build runs
- **THEN** its only launch gets the same checkpoints and it still has no automatic retry

#### Scenario: A retry after QA
- **WHEN** the developer corrects the findings of QA in a retry of `go`
- **THEN** the 5 minute checkpoints also apply

#### Scenario: The machine dies in the middle of a launch
- **WHEN** the machine dies in the middle of a launch and the build is resumed
- **THEN** the work of the last checkpoint is on the branch and only the unmarked tasks are built

#### Scenario: A section already saved when the launch ends
- **WHEN** the last section is already saved when the launch ends
- **THEN** the final checkpoint commits only what is left, or nothing

#### Scenario: A launch ends with unmarked tasks
- **WHEN** a launch ends with unmarked tasks
- **THEN** they are handled as today in each route

### Requirement: The records follow the launches
The progress comment SHALL keep counting groups and move on as each one is saved. Time and tokens SHALL be recorded per launch, with its tasks.

#### Scenario: A launch of several groups
- **WHEN** a launch builds several groups
- **THEN** the progress moves as each is saved and the usage record names the tasks of the launch

## MODIFIED Requirements

### Requirement: The developer builds one section of tasks at a time
`go` SHALL split the pending tasks of the change into groups, one per section of `tasks.md` in file order, and one group when three tasks or fewer are pending. It SHALL launch the developer with the groups that "One launch builds several groups" gives that launch, and only their tasks.

#### Scenario: A change with three sections
- **WHEN** `tasks.md` has sections 1, 2 and 3 with pending tasks in each, 8 tasks or fewer in all
- **THEN** the developer is launched once, with the tasks of the three sections in order

#### Scenario: A small change
- **WHEN** three tasks or fewer are pending
- **THEN** the developer is launched once with all of them
