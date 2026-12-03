## MODIFIED Requirements

### Requirement: Status shows the builds of this machine
`status` SHALL list the builds of the repository that are running on the machine where it is run, with the issue, the phase, the group, the tasks done, the minutes and when the progress last changed. It SHALL read them from the state kept beside the worktrees and SHALL NOT interrupt them. The builds of other machines are shown from their Build report, not from this state.

#### Scenario: A build running here
- **WHEN** issue 42 is being built on this machine and the person runs `status`
- **THEN** a section shows issue 42 with its phase, "group 2 of 3", its tasks and its minutes

#### Scenario: Nothing running here
- **WHEN** no build of the repository runs on this machine
- **THEN** the section is not shown

#### Scenario: A build on another machine
- **WHEN** issue 43 is `building` with `local`, its state is not on this machine and its Build report cannot be read
- **THEN** `status` lists it as being built on another machine, without progress

## ADDED Requirements

### Requirement: Status shows the progress of a local build of another machine
For an issue `building` with `local` whose state is not on this machine, `status` SHALL read the Build report of the issue and show the phase, the group, the tasks done, the minutes, who runs it and how long ago the report was last edited. With `tracker: files` nothing SHALL be read and nothing changes.

#### Scenario: A build on another machine with a Build report
- **WHEN** issue 43 is `building` with `local`, its state is not on this machine and its Build report was last edited 5 minutes ago
- **THEN** `status` shows the phase, group, tasks done, minutes and who runs it, and not the line that says there is no progress

#### Scenario: Project with tracker files
- **WHEN** the project has `tracker: files`
- **THEN** no Build report is read and nothing changes

### Requirement: Status says when a local build has gone quiet
`status` SHALL show a local build that has not ended, whose Build report was last edited more than 15 minutes ago, as "no news for N min, may have stopped", with the minutes since the last edit. The threshold SHALL be fixed and SHALL NOT be a key of `relevo.yml`. `status` SHALL NOT claim to know that the process died. A build that ended SHALL never be flagged.

#### Scenario: Quiet build
- **WHEN** a local build has not ended and its Build report was last edited 20 minutes ago
- **THEN** `status` shows it as "no news for 20 min, may have stopped"

#### Scenario: Exactly at the threshold
- **WHEN** the Build report was last edited exactly 15 minutes ago
- **THEN** the build is not flagged

#### Scenario: Ended build
- **WHEN** the last attempt of the Build report has ended and it was last edited an hour ago
- **THEN** the build is not flagged as quiet

### Requirement: The digest counts local builds on a line of their own
The digest SHALL add one line for the local builds of the last seven days whose Build report carries the usage marker, with their runs, turns, cost and tokens, and SHALL mark the cost as notional when the mode is a subscription. Local runs SHALL NOT be added to the line of the cloud runs, which stays as it is. A Build report without the usage marker SHALL add nothing; when the Build reports cannot be read the digest SHALL be posted without the line.

#### Scenario: Local builds in the digest
- **WHEN** the digest of seven days has two local builds whose Build report carries the usage marker
- **THEN** one separate line gives their runs, turns, cost and tokens, and the line of the cloud runs is unchanged

#### Scenario: Notional cost
- **WHEN** the local builds ran on a subscription
- **THEN** their cost is marked notional

#### Scenario: Build report without a marker
- **WHEN** a Build report is still running or ended with unknown usage
- **THEN** it adds nothing to the totals of the digest

#### Scenario: Unreadable
- **WHEN** the comments of the issues cannot be read
- **THEN** the digest is posted without the local line

#### Scenario: Language
- **WHEN** the project language is Spanish
- **THEN** the lines of the local builds are in Spanish
