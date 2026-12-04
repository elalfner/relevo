## MODIFIED Requirements

### Requirement: A local build says what it used
When a build started by `go-local.mjs` ends, it SHALL print the totals of the run that the agent runner reports (turns, estimated cost and tokens) and SHALL keep in its state the whole usage that the runner reports: turns, cost, tokens, cached tokens, the agents, the models, the replicas and the quota windows of the account, in the format the cloud usage uses. When a build starts, it SHALL keep in its state the GitHub login of the person who runs it, read from the `gh` sign-in the build uses; when `gh` cannot say, the login SHALL be left out. With `tracker: github` it SHALL publish the Build report on the issue and nothing else; with `tracker: files` it SHALL publish nothing. When the runner reports no usage it SHALL keep and print nothing about usage. A failure to read or write the usage or the login SHALL NOT fail or stop the build.

#### Scenario: Totals reported
- **WHEN** a local build ends and its runner reports 18 turns, a cost and token counts
- **THEN** the terminal shows them in one sentence and the state keeps them

#### Scenario: Breakdown reported
- **WHEN** a local build ends and the final answer of the runner reports usage with agents and models
- **THEN** the state keeps the turns, cost, tokens, cached tokens, the list of agents and the list of models, not only the three totals

#### Scenario: Quota reported
- **WHEN** the runner also reports the quota windows of the account
- **THEN** the state keeps them with the rest of the usage

#### Scenario: No quota or no breakdown
- **WHEN** the runner reports totals but no quota windows, or no breakdown by agent or model
- **THEN** the state keeps what was reported and leaves out the rest, with no error

#### Scenario: Nothing reported
- **WHEN** the runner reports no usage
- **THEN** nothing is said or kept about usage and the build is not reported as failed

#### Scenario: Who ran the build
- **WHEN** a local build starts
- **THEN** the state records the GitHub login of the person who runs it, read from the `gh` sign-in the build already uses

#### Scenario: The login cannot be read
- **WHEN** `gh` cannot tell who is signed in
- **THEN** the login is left out and the build goes on

#### Scenario: The state cannot be written
- **WHEN** the state cannot be written
- **THEN** the build runs and ends as it does without it, and the failure is never the reason a build fails

#### Scenario: A github project publishes only the Build report
- **WHEN** a local build ends in a project with `tracker: github`
- **THEN** the only comment it wrote on the issue is the Build report

#### Scenario: A files project publishes nothing
- **WHEN** a local build runs in a project with `tracker: files`
- **THEN** nothing is published

## ADDED Requirements

### Requirement: A local build publishes a Build report on the issue
A local build in a project with `tracker: github` SHALL create one Build report comment on the issue when it starts, with the GitHub login of the person who runs it, the phase and the minutes so far, and SHALL edit that same comment, adding no other, when the phase, the group, the tasks done or an agent change, with at least 60 seconds between two edits. A change that arrives inside those 60 seconds SHALL be published by the next edit once they have passed, or by the closing edit. The comment SHALL show the time of its last edit. It SHALL be written in the configured language of the project.

#### Scenario: The build starts
- **WHEN** a local build of issue 42 starts in a project with `tracker: github`
- **THEN** one Build report comment is created on #42 with the login of the person who runs it, the phase and the minutes so far

#### Scenario: The build progresses
- **WHEN** the phase, the group, the tasks done or an agent of that build change
- **THEN** the same comment is edited and no other comment is added, with at least 60 seconds between two edits

#### Scenario: Two changes within 60 seconds
- **WHEN** two changes happen within 60 seconds
- **THEN** the first is published, and the later state is published by the next edit once 60 seconds have passed, or by the closing one

#### Scenario: A files project
- **WHEN** the project has `tracker: files`
- **THEN** nothing is published

#### Scenario: The build is killed
- **WHEN** the build is killed or the machine goes off
- **THEN** the comment stays as its last edit and shows the time of that edit

### Requirement: The Build report ends holding the consumption of the run
When a local build ends, whatever the outcome, the Build report SHALL be edited one last time without waiting for the 60 seconds, and it SHALL then hold the sentence and the hidden `relevo:usage` marker of the cloud usage comment with the turns, cost, tokens, agents and models, the quota windows of the account when the runner reported them, and a note that it was a local build run by that login. The marker SHALL say that the run was local and by whom. When the runner reports no quota windows the comment SHALL leave them out without error. When the runner reports no usage the comment SHALL say that the usage of the run is unknown and SHALL carry no marker. While the build runs the comment SHALL show turns, minutes and tokens, and the cost only once the run ends.

#### Scenario: The build ends with usage
- **WHEN** the local build ends and the runner reported usage
- **THEN** the comment is edited at once and holds the usage sentence, the marker and the note of the local build and its login

#### Scenario: No quota windows
- **WHEN** the runner reports no quota windows
- **THEN** the comment leaves the quota out, with no error

#### Scenario: No usage
- **WHEN** the runner reports no usage when the build ends
- **THEN** the comment says that the usage of the run is unknown and carries no marker

### Requirement: Resume and retry reuse the Build report
When a failed local build is continued with `--resume` or started again with `--retry`, the same Build report SHALL be edited: its totals SHALL be added and each attempt SHALL be listed with its result.

#### Scenario: A retry
- **WHEN** a build that failed is started again with `--retry`
- **THEN** the same comment is edited, the totals of both attempts are added, and each attempt is listed with its result

#### Scenario: A resume
- **WHEN** a build that failed is continued with `--resume`
- **THEN** the same comment is edited with the totals added and the attempts listed

### Requirement: A failure to publish never stops the build
A failure to create or edit the Build report SHALL NOT fail or stop the build. The terminal SHALL say so once, and the next change SHALL try again. When the Build report was deleted while the build runs, the next edit SHALL create a new one.

#### Scenario: GitHub refuses
- **WHEN** the comment cannot be created or edited (no network, no permission, GitHub refuses)
- **THEN** the terminal says so once, the build goes on, and the next change tries again

#### Scenario: The comment was deleted
- **WHEN** the Build report was deleted while the build runs
- **THEN** the next edit creates a new one and the build goes on
