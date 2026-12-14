# local-instance Specification

## Purpose
Keeps the gate from judging code against a local instance that lags behind the checkout: the project can prepare the instance after the person agrees, and a failing test says that the instance may be outdated.

## Requirements

### Requirement: Preparation is offered before the gate of review and fix
When the profile declares `review.prepare`, `review` (after integrating the base branch, before its first gate) and `fix` (before it first launches the developer agent) SHALL offer to run it, in every run and in every `review.autopilot` mode, whether or not the instance matches the folder and branch.

#### Scenario: Review
- **WHEN** the profile declares `review.prepare` and `review` has integrated the base branch and is about to run the gate
- **THEN** the agent asks, and runs the command only after a yes, before the gate

#### Scenario: Autopilot off
- **WHEN** `review.autopilot` is `off` and the profile declares `review.prepare`
- **THEN** the same question is asked

#### Scenario: Fix
- **WHEN** `fix` is about to launch the developer agent for the first time and the profile declares `review.prepare`
- **THEN** the same question is asked and the command runs only after a yes, before the developer and the first gate

#### Scenario: Nothing declared
- **WHEN** the profile declares no `review.prepare`
- **THEN** no question to prepare is asked

### Requirement: The question shows the command and covers the data
The question SHALL show the whole command, SHALL say that it can change or delete local data, and SHALL ask in one question for a yes and for the confirmation that the data is not production. A command whose text changed during the run SHALL need a new yes.

#### Scenario: The person says yes
- **WHEN** the person answers yes and confirms the data is not production
- **THEN** the command runs from the folder of the platform

#### Scenario: The person says no
- **WHEN** the person says no
- **THEN** the review or fix goes on without preparing and says so

#### Scenario: The text changed
- **WHEN** the text of `review.prepare` differs from the one the person agreed to
- **THEN** the command does not run until the person says yes to the new text

### Requirement: One yes covers the run
After a yes, the command SHALL run again, with no new question, before a later gate of the same run whose diff differs from the one of the last successful preparation, and the agent SHALL say so in one line. With the same diff it SHALL NOT run again.

#### Scenario: The diff changed
- **WHEN** the person said yes, a gate is about to be repeated and the diff changed since the last preparation
- **THEN** the command runs again without a new question and the agent says so in one line

#### Scenario: The diff did not change
- **WHEN** a gate is repeated on the same diff as the last preparation
- **THEN** the command does not run again

### Requirement: A yes lasts one run
The answers of a run SHALL be kept in a file that a script creates for that run, and a file the script did not create SHALL be refused.

#### Scenario: Another run
- **WHEN** the person said yes in one run and another run is about to prepare
- **THEN** it asks again

### Requirement: A failed preparation spends no attempt the developer did not cause
A failed `review.prepare` before the developer agent changed a file in the run SHALL stop the run before the gate and show the output, with no developer attempt. After the developer agent changed a file, it SHALL count as a red gate whose output the developer receives.

#### Scenario: Before any change
- **WHEN** the command fails and the developer has changed no file in this run
- **THEN** the run stops before the gate, shows the output and launches no developer

#### Scenario: Fix before the developer
- **WHEN** the command fails in `fix` before the developer agent was launched
- **THEN** `fix` saves the specification changes so they can be restored, and stops with no attempt used

#### Scenario: After a change
- **WHEN** the command fails and the developer has changed something in this run
- **THEN** it counts as a red gate and the developer receives the output

### Requirement: The instance reservation is checked before preparing
`review` and `fix` SHALL check the reservation of the local instance before preparing it. When an open review of another issue holds it, the person SHALL be asked as for any held instance, and nothing SHALL be prepared without a yes.

#### Scenario: Held by another review
- **WHEN** an open review of another issue holds the local instance and `review` or `fix` is about to prepare
- **THEN** it says which issue holds it and since when, asks, and prepares nothing without a yes

#### Scenario: Reservations cannot be read
- **WHEN** the reservations cannot be read
- **THEN** it says so and asks before preparing

### Requirement: A failing test says the instance may be outdated
In a project with a local instance (a `compose:` log, a declared adapter or the `supabase` stack), a failing `test` check of the gate SHALL come with a notice that the instance may be outdated, with or without `review.prepare`. The notice SHALL NOT claim a cause.

#### Scenario: With a command declared
- **WHEN** `test` fails, the project has a local instance and declares `review.prepare`
- **THEN** the notice says the instance may be outdated and names `review.prepare`

#### Scenario: With no command declared
- **WHEN** `test` fails, the project has a local instance and declares no `review.prepare`
- **THEN** the notice asks the person to update the instance by hand and names no command

#### Scenario: No local instance
- **WHEN** `test` fails and the project has no local instance
- **THEN** there is no notice

#### Scenario: Only other checks fail
- **WHEN** only `analyze` or a scan of the gate fails
- **THEN** there is no notice

### Requirement: Review offers to repeat the gate before a developer attempt
While the developer agent has changed no file in the run, a `test` failure in `review` with a local instance SHALL show the notice and offer to prepare or wait for the person to update, and repeat the gate, before `relevo:dev` is launched or `/relevo:fix` is recommended. Repeating it SHALL use no attempt.

#### Scenario: No lens ran
- **WHEN** the gate of `review` fails on `test`, no lens ran and the project has a local instance
- **THEN** before recommending `/relevo:fix` the review shows the notice and offers to prepare or wait, and repeat the gate

#### Scenario: Lenses to run
- **WHEN** `review` has lenses to run, `test` fails and the developer has changed no file in this run
- **THEN** it asks before launching `relevo:dev`: prepare or update and repeat the gate, or go on with the developer

#### Scenario: The person goes on with the developer
- **WHEN** the person chooses to go on with the developer
- **THEN** the run behaves as it does without this change

#### Scenario: Still red after updating
- **WHEN** the repeated gate still fails
- **THEN** the run follows its usual failure path

### Requirement: Fix ends with the notice and the offer
When `fix` ends with `test` still failing and the project has a local instance, it SHALL show the notice before the next command it recommends and SHALL offer to prepare or update and repeat the gate, before it saves the unfinished work away. A declared `review.prepare` SHALL be offered even when the person said no earlier in the run. The notice SHALL NOT shorten the retries of `fix`.

#### Scenario: Fix ends red
- **WHEN** `fix` ends with `test` still failing and the project has a local instance
- **THEN** the notice comes before the next command and offers to prepare or update and repeat the gate

#### Scenario: After a no
- **WHEN** the person said no before the developer and `fix` ends with `test` still failing
- **THEN** the offer includes preparing, asked with the whole command and the data again

#### Scenario: The repeated gate passes
- **WHEN** the person prepares or updates and the repeated gate is green
- **THEN** `fix` goes on with the lenses

### Requirement: Go and check only warn
`go` and `check` SHALL NOT run `review.prepare`. On a failing `test` in a project with a local instance, the report of `go` and the result of `check` SHALL carry the notice.

#### Scenario: Go
- **WHEN** a build of `go` fails on `test` and the project has a local instance
- **THEN** its report says the instance may be outdated and names `review.prepare`, and runs nothing

#### Scenario: Check
- **WHEN** `check` gets a red `test` and the project has a local instance
- **THEN** its result says the instance may be outdated and names `review.prepare`, and runs nothing

### Requirement: Preparing never manages the instance or reads environment files
Preparing SHALL NOT change that the agent never starts or stops the local instance and never reads `.env` files.

#### Scenario: The instance is down
- **WHEN** the local instance is not running
- **THEN** the agent does not start it
