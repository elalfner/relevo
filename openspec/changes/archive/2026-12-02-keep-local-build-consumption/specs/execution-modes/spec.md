## MODIFIED Requirements

### Requirement: A local build says what it used
When a build started by `go-local.mjs` ends, it SHALL print the totals of the run that the agent runner reports (turns, estimated cost and tokens) and SHALL keep in its state the whole usage that the runner reports: turns, cost, tokens, cached tokens, the agents, the models, the replicas and the quota windows of the account, in the format the cloud usage uses. When a build starts, it SHALL keep in its state the GitHub login of the person who runs it, read from the `gh` sign-in the build uses; when `gh` cannot say, the login SHALL be left out. It SHALL NOT post anything on the issue. When the runner reports no usage it SHALL keep and print nothing about usage. A failure to read or write the usage or the login SHALL NOT fail or stop the build.

#### Scenario: Totals reported
- **WHEN** a local build ends and its runner reports 18 turns, a cost and token counts
- **THEN** the terminal shows them in one sentence, the state keeps them, and no comment is posted on the issue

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

### Requirement: The progress of a local build can be read while it runs
A command SHALL print the progress of the build of an issue on this machine: the phase, the group, the tasks, the minutes, when it last changed, and, once it ended, how it ended and what it used. What it used SHALL include the breakdown by agent and by model and the quota windows of the account when the state has them, in the configured language of the project, after the line of totals, and who ran the build when the state has the login. It SHALL read only, and SHALL NOT interrupt the build. For an issue with no build on this machine it SHALL say so.

#### Scenario: Build in progress
- **WHEN** a person runs the command for issue 42 while it is being built
- **THEN** it prints the phase, "group 2 of 3", the tasks done, the minutes and the time of the last change

#### Scenario: Build ended
- **WHEN** the build of issue 42 ended in `built`
- **THEN** the command says so, with the totals of the run

#### Scenario: Build ended with a breakdown
- **WHEN** the build of issue 42 ended and its state holds agents, models and quota windows
- **THEN** the command prints them after the line it prints today, with the login of the person who ran it, in the configured language

#### Scenario: Build ended with totals only
- **WHEN** the state holds totals but no breakdown, no quota or no login
- **THEN** the command prints the line of totals and leaves out what the state does not have, with no error

#### Scenario: No build here
- **WHEN** issue 42 was never built on this machine
- **THEN** the command says that there is no local build of issue 42 here
