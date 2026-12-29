## ADDED Requirements

### Requirement: The built comment shows the time by phase
The system SHALL record the duration of the phases of a run that are not agents (preflight, the validation gate, CI) in the same ledger as the agents' figures, and the `built` comment SHALL show one line per phase that ran (preflight, each developer group, the validation gate, each QA lens, CI) with its duration and, for the phases that run an agent, its tokens. The lines carry figures only and are written in the configured language.

#### Scenario: One line per phase that ran
- **WHEN** a build ends and passes to `built`
- **THEN** the `built` comment shows one line per phase that ran (preflight, each developer group, the validation gate, each QA lens, CI) with its duration, and with its tokens for the phases that run an agent

#### Scenario: A phase that is not an agent is recorded with the agents
- **WHEN** a phase that is not an agent (preflight, the validation gate, CI) runs in a build
- **THEN** its duration is recorded in the same place as the agents' figures and appears in that summary

#### Scenario: A phase did not run
- **WHEN** a phase did not run, such as the lenses after a red gate
- **THEN** it has no line, and no zero stands in for it

#### Scenario: Duration without tokens
- **WHEN** a runner reports a duration but no tokens
- **THEN** the line shows the duration only

#### Scenario: Figures that cannot be recorded or read
- **WHEN** the figures cannot be recorded or read
- **THEN** the build goes on and nothing fails because of it, and the comment leaves the lines out

#### Scenario: A local build
- **WHEN** a local build has no progress folder of a cloud run
- **THEN** the figures are kept in the local state of the build and the summary reads them from there

### Requirement: Hand-off time is recorded apart from work time
The system SHALL give the time between a hand-off and the action of the person it names apart from the time a run works. It SHALL read it from the dates of the state labels of the issue and, for a `fix` run, from the start that the comment ending the run records. A time it cannot read SHALL be shown as not recorded and never as zero.

#### Scenario: A fix or a resume after a failure
- **WHEN** a build stops with a failed QA or a limit and a person later runs `/relevo:fix` or `/relevo:go --resume`
- **THEN** the time between the failure and that command is recorded as hand-off time, apart from the time the run worked

#### Scenario: The start of a review
- **WHEN** an issue is `built` and a person later starts its review
- **THEN** the time between `built` and the start of the review is recorded as hand-off time, apart from the time the run worked

#### Scenario: An abandoned local build
- **WHEN** a local build ends without saying so and a later command marks the issue `build-failed`
- **THEN** neither the work time of that build nor the hand-off time after it is recorded

#### Scenario: A fix that stops before its commit
- **WHEN** a `fix` stops after its iteration started and before it commits
- **THEN** the run records that it ran, so that its time is not counted as hand-off time

#### Scenario: Reading the runs of an issue
- **WHEN** a person reads the figures of #300 and #311
- **THEN** the work time of each run and the hand-off time between its runs can be read apart, and a time that was never recorded says so
