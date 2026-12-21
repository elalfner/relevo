## ADDED Requirements

### Requirement: The developer sees the time limit of the run
Every launch of `relevo:dev` by `go` in build, fix, replica or integrate mode, in a build whose limits the budget guard can read, SHALL give the UTC time of the minutes limit and of the hard stop, the same times the time guard enforces. The budget guard (`run-budget.mjs check`) SHALL print both times. The instructions of the developer SHALL say that a cut loses no work, because the checkpoint keeps it and a resume continues from it, that it uses the time it has instead of wrapping up early, that it reads the current time with `date`, and that it uses the times only to decide whether the full test run can still end before the hard stop. The QA lenses and the orchestrator SHALL NOT receive the times. `limits.run_max_minutes` and the time guard hook SHALL NOT change.

#### Scenario: A launch of the developer in a build
- **WHEN** `go` launches `relevo:dev` in build, fix, replica or integrate mode, in a build whose limits can be read
- **THEN** the launch gives the UTC time of the minutes limit and of the hard stop, equal to the ones the time guard enforces

#### Scenario: The developer works with time left
- **WHEN** the developer works with time left
- **THEN** its instructions say that a cut loses no work and that it uses the time it has instead of wrapping up early

#### Scenario: The full test run cannot end in time
- **WHEN** the developer judges, from what it knows (for example the seconds the full test run took in the receipt), that the full test run will not end before the hard stop
- **THEN** it does not start that run and says so in its report, and it still builds its tasks

#### Scenario: The developer needs the current time
- **WHEN** the developer needs the current time
- **THEN** it reads it with `date`

#### Scenario: The limits cannot be read
- **WHEN** the budget guard cannot read the limits (`known: false`)
- **THEN** the launch gives no times and the developer works as before

#### Scenario: No minutes limit
- **WHEN** `/relevo:fix` or `/relevo:review` launches the developer
- **THEN** the launch gives no times

#### Scenario: Antigravity
- **WHEN** a build runs on Antigravity
- **THEN** the launch of the developer gives the same two times as on Claude Code

#### Scenario: A resumed run
- **WHEN** a run is resumed
- **THEN** the times given are the ones the time guard enforces for that run

#### Scenario: The job timeout is earlier
- **WHEN** the job timeout of a cloud build puts the hard stop earlier than the limit plus 10 minutes
- **THEN** the hard stop given is that earlier one

#### Scenario: Only the developer
- **WHEN** `go` launches a QA lens
- **THEN** the launch gives no times

#### Scenario: The documentation
- **WHEN** a person reads the section on limits of `docs/execution.md` or `docs/execution.es.md`
- **THEN** it says that the developer receives the time of the minutes limit and of the hard stop, and that a cut loses no work
