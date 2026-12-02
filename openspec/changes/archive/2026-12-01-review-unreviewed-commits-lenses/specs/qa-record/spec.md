## ADDED Requirements

### Requirement: The last commit that passed QA travels with the issue
`go`, `fix` and a `review` that ran the lenses SHALL record, when QA passes, the last commit that passed it in a hidden marker of a comment of the issue, so it can be read from any machine; with `tracker: files` it SHALL be kept with the local data of the issue. The record SHALL hold only the commit identifier and what is needed to read it: no code, findings or personal data. `fix` SHALL record its commit only when its lenses read the whole diff of the branch against the base.

#### Scenario: QA passes
- **WHEN** QA passes in `go`, in `fix`, or in a `review` that ran the lenses
- **THEN** the last commit that passed QA is recorded in a hidden marker in a comment of the issue

#### Scenario: Project with tracker files
- **WHEN** the project uses `tracker: files`
- **THEN** the approved commit is kept with the local data of the issue and the same rules apply

#### Scenario: The lenses of a fix did not read earlier commits
- **WHEN** the lenses of `fix` did not read the whole diff of the branch against the base
- **THEN** `fix` does not record a commit that leaves earlier ones unread

### Requirement: Only a trusted record of the approved commit is read
The record of the approved commit SHALL count only from the automation of Relevo or from an author with write access to the repository, and a marker written by any other account SHALL be ignored. When several valid records exist the most recent one SHALL count; a record that cannot be read SHALL be treated as no record.

#### Scenario: A marker from an account without write access
- **WHEN** an account without write access that is not the automation of Relevo writes the marker
- **THEN** it is ignored, as if it did not exist

#### Scenario: Several valid records
- **WHEN** the issue holds several valid records
- **THEN** the most recent one counts

#### Scenario: An unreadable record
- **WHEN** the record cannot be read
- **THEN** it is treated as no record
