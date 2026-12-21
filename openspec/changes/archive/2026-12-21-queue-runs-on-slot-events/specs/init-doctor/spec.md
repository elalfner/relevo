## ADDED Requirements

### Requirement: Init writes the effective label names into the queue condition
`init` SHALL write into the condition of the `requeue` job of `relevo-queue.yml` the effective names of the `building`, `built` and `urgent` labels, resolved from `labels` in `relevo.yml`, so renamed labels still run the job. When `labels` changes after the file was written, `init` SHALL report `relevo-queue.yml` as not up to date and offer the update with the new names. It SHALL keep a schedule the person edited by hand. `doctor` SHALL NOT add a check for this condition.

#### Scenario: Renamed labels
- **WHEN** `init` writes `relevo-queue.yml` and `labels` renames `building`, `built` or `urgent`
- **THEN** the condition of the `requeue` job names the renamed labels

#### Scenario: Labels change later
- **WHEN** `labels` in `relevo.yml` changes after `relevo-queue.yml` was written
- **THEN** `init` reports the file as not up to date and offers the update with the new names

#### Scenario: A hand-edited schedule
- **WHEN** a person edited the schedule of their `relevo-queue.yml` and `init` updates the file
- **THEN** their schedule is kept
