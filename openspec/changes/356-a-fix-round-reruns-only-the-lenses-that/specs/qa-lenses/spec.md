# Spec Delta

## REMOVED Requirements

### Requirement: Every active lens runs every round
**Reason**: A retry now runs only what blocked, and one full pass closes it.
**Migration**: See "The first round runs every active lens", "A retry runs what blocked" and "A final pass runs every active lens".

## ADDED Requirements

### Requirement: The first round runs every active lens
In the first round of QA that launches lenses, every active lens SHALL review the change, so that the developer agent receives all the findings at once.

#### Scenario: The first round of a build
- **WHEN** the first round of QA of a build runs
- **THEN** the gate and all the active lenses run

#### Scenario: Findings from two lenses
- **WHEN** the `spec` lens and the `security` lens each reject
- **THEN** the developer agent receives both reports together

### Requirement: A retry runs what blocked
After a rejection and a fix, the next round SHALL run the gate, the `spec` lens and the lenses that blocked in the last round that ran lenses, and no other. A script SHALL say which lenses blocked and which lenses the round runs. No lens is turned off or lowered: an earlier approval of a lens that does not run is kept until the final pass.

#### Scenario: One or more lenses blocked
- **WHEN** one or more lenses block and the developer agent fixes the findings
- **THEN** the next round runs the gate, the lenses that blocked and the `spec` lens

#### Scenario: The gate is red in a retry
- **WHEN** the gate is red in a retry
- **THEN** no lens runs

#### Scenario: The diff changed after the gate
- **WHEN** the diff changed after the gate ran
- **THEN** the receipt is checked again and the gate runs before any lens

#### Scenario: A lens that did not block
- **WHEN** the fix leaves a lens that did not block with nothing new to read
- **THEN** its earlier approval is kept for the retry rounds and is checked again only in the final pass

#### Scenario: The bugs lens in advisory mode
- **WHEN** the `bugs` lens is in `advisory` mode and reported findings that did not block
- **THEN** it does not run in the retry

### Requirement: A final pass runs every active lens
When a round that did not run every active lens passes, every active lens SHALL review the final result once more before the hand-off. The final pass SHALL use no developer attempt, SHALL start only on a diff whose checks ran, and a blocking finding in it SHALL end the run as a rejection after the retries. Only the commit that passed it SHALL be recorded as approved by QA.

#### Scenario: The lenses that blocked now pass
- **WHEN** the lenses that blocked now pass and other active lenses did not run in that round
- **THEN** all the active lenses run once more on the final result before the pull request is opened

#### Scenario: A blocking finding in the final pass
- **WHEN** the final pass finds a blocking finding
- **THEN** the build takes the same path as a rejection after the retries and the developer agent is not launched

#### Scenario: The final pass passes
- **WHEN** the final pass passes
- **THEN** the commit that passed is recorded as the one QA approved

#### Scenario: The retry already ran every active lens
- **WHEN** the round that passes ran every active lens on the final diff
- **THEN** that round is the full pass and no other runs
