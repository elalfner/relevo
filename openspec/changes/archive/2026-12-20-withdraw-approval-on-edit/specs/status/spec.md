## ADDED Requirements

### Requirement: Status lists approved issues whose text changed as waiting on the person
`/relevo:status` SHALL list an issue assigned to the person that is `ready`, `queued` or `blocked` but whose title or body was edited after `ready` was applied under "Waiting on you" with "approve it again with ready", and SHALL NOT list it under "Approved, waiting for you to build them". When it cannot read when the body was last edited it SHALL list the issue under what it could not read, and never as approved.

#### Scenario: The text changed after ready
- **WHEN** an issue assigned to the person is `ready` and its body was edited after `ready` was applied
- **THEN** it is listed under "Waiting on you" with "approve it again with ready" and not under the approved issues

#### Scenario: A queued or blocked issue
- **WHEN** an issue assigned to the person is `queued` or `blocked` and its text was edited after `ready` was applied
- **THEN** it is listed under "Waiting on you" with "approve it again with ready"

#### Scenario: The edit cannot be read
- **WHEN** the last edit of the body of an approved issue cannot be read
- **THEN** it is listed under what could not be read and not as approved
