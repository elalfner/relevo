# Spec Delta

## ADDED Requirements

### Requirement: Held workflow runs stop an unattended ship
Without the ship App, when the commit to merge has workflow runs waiting for approval and the checks of the approved head do not count for it, the run SHALL stop without merging and say to open the pull request, select **Approve workflows to run** and apply the label again when the checks pass. It SHALL never approve the runs, SHALL allow for the delay with which GitHub creates them, and `review.ship_without_ci` SHALL NOT skip them.

#### Scenario: Runs waiting and no checks that count
- **WHEN** the merged head has workflow runs waiting for approval and the checks of the approved head do not count for it
- **THEN** the run stops at once, without merging, and the comment gives the three steps

#### Scenario: Shipped after the approval
- **WHEN** the person approves the runs, the checks pass and they apply `relevo:ship` again
- **THEN** the pull request is shipped without setting `review.ship_without_ci`

#### Scenario: Applied again while still waiting
- **WHEN** the label is applied again and the runs are still waiting for approval
- **THEN** the run stops again with the same instructions

#### Scenario: Ship without CI does not skip held runs
- **WHEN** `review.ship_without_ci` is `true` and runs on the head are waiting for approval
- **THEN** the run stops and asks for the workflow approval instead of merging

#### Scenario: Stale review and held runs
- **WHEN** `review.mode` is `peer` or `roles`, the runs are waiting for approval and the approval of the pull request is out of date
- **THEN** one comment asks for both the new review and the workflow approval

#### Scenario: Held runs that appear late
- **WHEN** GitHub takes some seconds to create the held runs after the push
- **THEN** the run waits for them before it concludes that there is none

#### Scenario: Archive commit with held runs and passing approved checks
- **WHEN** the head is an archive commit with no merge of the base, its runs are waiting for approval and the checks of the approved head passed
- **THEN** those checks count and the pull request is shipped

#### Scenario: Pull request closed or merged during the wait
- **WHEN** the pull request is closed or merged while the run waits for held runs
- **THEN** the run merges nothing and the comment gives that reason, not an unexpected error

#### Scenario: Ship without CI and an approved head without checks
- **WHEN** `review.ship_without_ci` is `true`, the approved head has no checks, and runs are waiting on the commit to merge
- **THEN** the run stops and asks for the workflow approval

### Requirement: A merged head without checks says how to get them
When the approved head had checks and the commit to merge has no checks and no run waiting for approval, and the checks of the approved head do not count for it, the unattended ship SHALL NOT merge unless `review.ship_without_ci` is `true`, and SHALL say that no check ran on the merged head, to close and reopen the pull request and apply the label again when the checks pass, and that `/relevo:ship <n>` merges without checks only if the person confirms it.

#### Scenario: No checks and nothing waiting
- **WHEN** the approved head had checks, and the merged head has no checks and no run waiting for approval
- **THEN** the run does not merge and the comment gives both ways

#### Scenario: Ship without CI accepts a merged head without checks
- **WHEN** `review.ship_without_ci` is `true`, the approved head had checks, and the merged head has no checks and no run waiting
- **THEN** the run merges

#### Scenario: Repository without CI
- **WHEN** neither head has checks or runs waiting
- **THEN** the message and the meaning of `review.ship_without_ci` stay as before

## MODIFIED Requirements

### Requirement: Checks of the approved head count for the archive commit
When the current head differs from the head recorded before the archive only by files under `openspec/` and the current head has no checks of its own, `ship` SHALL judge the checks of the recorded head. When the current head has checks, they SHALL be judged instead. An unattended ship without the ship App SHALL do the same after it merged the base branch.

#### Scenario: Archive pushed with a token that starts no workflows
- **WHEN** the checks passed on the recorded head and the archive commit, which changes only `openspec/`, has no checks
- **THEN** `ship` treats the checks as passing and goes on to merge

#### Scenario: Head changed outside openspec
- **WHEN** a commit between the recorded head and the current head changes a file outside `openspec/`
- **THEN** the checks of the recorded head do not count

#### Scenario: Checks ran on the archive commit
- **WHEN** the archive commit has checks of its own and one fails
- **THEN** `ship` stops and names the failing check

#### Scenario: After merging a base that changed only specifications
- **WHEN** the run merged the base branch and the merged head differs from the approved head only under `openspec/`, and has no checks of its own
- **THEN** the checks of the approved head count, no workflow approval is asked, and in `peer` and `roles` modes the pull request review is still asked again
