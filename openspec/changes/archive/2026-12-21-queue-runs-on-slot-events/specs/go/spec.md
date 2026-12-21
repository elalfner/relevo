## MODIFIED Requirements

### Requirement: Queue re-evaluation
The queue SHALL be re-evaluated, by the `requeue` job of `relevo-queue`, only on the events that can free a place for a waiting issue: an issue closed, `building` removed, `built` removed, `urgent` added, `workflow_dispatch` (sent by the `go` and `ship` workflows) and a schedule at minute 41 of every second hour (`41 */2 * * *`), so a lost event does not stall the queue. Any other `labeled` or `unlabeled` event SHALL skip the job through its job-level condition, together with the condition on `RELEVO_CLOUD_GO`.

#### Scenario: Capacity frees up
- **WHEN** the assignee's `built` issue moves to `in-review` (set by `review` when the person starts the review)
- **THEN** the `requeue` job runs and the oldest eligible `queued` issue for that assignee starts

#### Scenario: A label that cannot free a slot
- **WHEN** a person, or a local command with their token, adds `building`, adds `local` or removes `ready`, or a label that is not Relevo's is added or removed
- **THEN** the `requeue` job is skipped and no minute is billed

#### Scenario: A slot is freed
- **WHEN** `building` is removed from an issue, `urgent` is added, or an issue is closed
- **THEN** the `requeue` job runs and re-evaluates the queue

#### Scenario: Dispatch and schedule
- **WHEN** the `go` or `ship` workflow dispatches `relevo-queue`, or its schedule fires
- **THEN** the `requeue` job runs

#### Scenario: Cloud paused
- **WHEN** the repository variable `RELEVO_CLOUD_GO` is `off`
- **THEN** the `requeue` job is skipped for every event
