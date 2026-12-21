## ADDED Requirements

### Requirement: One recovery decides what follows a failed build
One script SHALL decide the recovery of a failed build from the labels, the branch (local in a files project) and the review state as they are now. It SHALL return at most one command. `go`, `fix`, `review` and `status` SHALL show that command and SHALL NOT word or derive a recovery of their own. The failure comment SHALL give only what failed, never what to do.

#### Scenario: Every command shows the recovery
- **WHEN** `go`, `fix`, `review` or `status` has to say how a `build-failed` issue continues
- **THEN** it shows the one command the recovery gives, and no skill words or derives a recovery of its own

#### Scenario: The comment and the branch disagree
- **WHEN** the failure comment names fix and the last commit of the branch is `wip: stopped by limit`
- **THEN** the recovery follows the labels and the branch as they are now, and takes from the comment only what failed

#### Scenario: The failure comment is missing or cannot be read
- **WHEN** there is no readable failure comment
- **THEN** the recovery decides from the labels and the branch alone

### Requirement: go with no flag chooses
`/relevo:go <n>` with no flag on a `build-failed` issue SHALL resume when the branch holds work that QA did not judge, and SHALL build from the beginning when there is no branch. The flags only force.

#### Scenario: Unjudged work is resumed without a flag
- **WHEN** `/relevo:go <n>` runs with no flag on a `build-failed` issue whose branch holds work that QA did not judge
- **THEN** it resumes, building only the open tasks, without asking for `--resume`

#### Scenario: No branch is built from the beginning without a flag
- **WHEN** `/relevo:go <n>` runs with no flag on a `build-failed` issue whose failed build left no branch
- **THEN** it builds from the beginning, without asking for `--retry`

#### Scenario: Resume forced on judged work
- **WHEN** `--resume` is given for work that QA judged
- **THEN** it says once that this is a fix and gives the fix command

#### Scenario: The last resume finished no task
- **WHEN** the last resume finished no task and stopped at a limit again, and no limit was raised since
- **THEN** the recovery asks to raise a limit or split the issue and names no command to run again

### Requirement: The wrong command says it once
A command run in the wrong case SHALL change nothing and SHALL say once which case this is and the command of the recovery, in full. The command the recovery gave SHALL accept the issue. If a command would answer with a different recovery after the person ran the one given, it SHALL say that this is a defect of Relevo and SHALL NOT send the person to another command.

#### Scenario: Fix on a resume, or go on a fix
- **WHEN** `/relevo:fix <n>` runs on an issue whose recovery is to resume, or `/relevo:go <n>` on one whose recovery is to fix
- **THEN** it changes nothing and says once which case this is and the command the recovery gives

#### Scenario: The given command is accepted
- **WHEN** the person runs the command the recovery gave
- **THEN** that command accepts the issue and does not answer with a different recovery

#### Scenario: A contradiction is a defect
- **WHEN** a command would report a different recovery after the person ran the one given
- **THEN** the message says it is a defect of Relevo and names no other command

### Requirement: Retry asks once and deletes the branch
`/relevo:go <n> --retry` on an issue with a branch SHALL ask one confirmation that names the branch, SHALL delete it and build from the beginning on a yes, and SHALL change nothing on a no. Nothing SHALL be deleted without that yes. A run nobody watches SHALL never delete a branch and SHALL say that a person runs it on a machine.

#### Scenario: Retry with a branch
- **WHEN** the person runs `--retry` and the issue has a branch
- **THEN** one question names the branch; yes deletes it and builds from the beginning, no changes nothing

#### Scenario: Retry in a run nobody watches
- **WHEN** `--retry` meets a branch in a run nobody watches
- **THEN** no branch is deleted and the message says a person runs it on a machine

### Requirement: The recovery says when it cannot decide
When the branch has commits that are not Relevo's, or a fact cannot be read, the recovery SHALL say once that it cannot decide, SHALL list the facts it saw and ask one question, and SHALL NOT name a command.

#### Scenario: Foreign commits or unreadable facts
- **WHEN** the recovery cannot decide
- **THEN** it says so once, lists the facts and asks one question, and names no command
