# Spec Delta

## MODIFIED Requirements

### Requirement: The limits of a run are written once
The turn and cost limits and the closed lists of allowed and disallowed tools SHALL be produced by one function from `relevo.yml`, used by the local run, and the go workflow SHALL take the turn and cost limits from `relevo.yml` through the decision of the `decide` job, so no number is written in the workflow. A limit that is `none` SHALL produce no flag. A test SHALL compare the tool lists of the template and the function.

#### Scenario: Template and local run agree
- **WHEN** the tool lists of the template and the shared function differ
- **THEN** a test fails

#### Scenario: The workflow carries no number
- **WHEN** `relevo.yml` has numbers in both limits and the installed go workflow is the current one
- **THEN** the agent step of the cloud build receives those numbers, read from `relevo.yml`, with nothing to edit in the workflow file

#### Scenario: A workflow of an earlier version
- **WHEN** the installed go workflow was installed by an earlier version
- **THEN** it keeps the numbers written in it until `/relevo:init` updates it

### Requirement: A resume that finishes no task stops the loop
When a resumed run stops again at a limit with no task finished, the `build-failed` comment SHALL say that resuming again will not help and what to change, SHALL NOT name `--resume`, and SHALL record the limits in force. A later `--resume` or `go` label SHALL be refused until a limit of `relevo.yml` is higher than the recorded one, where turning a limit to `none` counts as higher.

#### Scenario: A resume makes no progress
- **WHEN** a resumed run ends at the minutes limit with the same tasks done as when it started
- **THEN** the comment says that resuming again will not help, names the limits to raise and the option to split the issue, and does not name `--resume`

#### Scenario: Resume after the limit was raised
- **WHEN** the previous resume made no progress, `limits.run_max_minutes` is now higher than the recorded value and `--resume` is requested
- **THEN** the planner accepts it

#### Scenario: Resume with the same limits
- **WHEN** the previous resume made no progress, no limit is higher than the recorded one and `--resume` is requested
- **THEN** nothing changes and the message says which limits to raise

#### Scenario: A resume that finished tasks
- **WHEN** a resumed run finishes two tasks and then stops at a limit
- **THEN** the comment names `--resume` as the next step with the tasks done

#### Scenario: A limit turned off
- **WHEN** a resume finished no task and was stopped, and a person then changes one of the recorded limits to `none`
- **THEN** the resume is allowed, as when the limit is raised

#### Scenario: Stopped by time with turns and cost off
- **WHEN** a run is stopped by the time limit while `limits.run_max_turns` and `limits.run_max_cost` are `none`
- **THEN** the comments and the next step show no number for a turn or cost limit and do not ask the person to raise one, because a limit that is `none` is never shown as a number nor asked to be raised

## ADDED Requirements

### Requirement: A limit of none passes no flag
A cloud or local run SHALL be started without `--max-turns` when `limits.run_max_turns` is `none` and without `--max-budget-usd` when `limits.run_max_cost` is `none`, and no turn or cost limit SHALL stop it; the time limit still applies.

#### Scenario: Both limits off
- **WHEN** `relevo.yml` sets `limits.run_max_turns: none` and `limits.run_max_cost: none`, and a cloud or local build runs
- **THEN** the run is started without `--max-turns` and `--max-budget-usd`, and no turn or cost limit stops it

#### Scenario: Only one limit off
- **WHEN** only `limits.run_max_cost` is `none`
- **THEN** the run keeps `--max-turns` with its number and has no `--max-budget-usd`

### Requirement: The budget guard of the subagents honours none
When `limits.run_max_turns` is `none`, the budget guard SHALL NOT stop the launch of the next agent for the turns of the subagents, in a cloud, local or interactive run, and SHALL still stop it when the time limit is reached.

#### Scenario: Many turns with no limit
- **WHEN** `limits.run_max_turns` is `none` and the subagents of a run have used more than 100 turns
- **THEN** the next agent is launched, unless the time limit was reached
