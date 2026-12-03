## ADDED Requirements

### Requirement: A local build with Claude keeps the quota windows
A local build with Claude SHALL read what the run used from the stream of entries that `claude -p` prints, which includes its rate-limit events, so that the quota windows of the account are kept in the state of the build, in the format the cloud usage uses, whenever Claude reports them. The text printed as the answer SHALL be the result of the final entry of the stream, not the stream. The flags of the cloud workflow SHALL NOT change.

#### Scenario: The stream has rate-limit events
- **WHEN** a local build with Claude ends and its output has rate-limit events with windows and a final result entry
- **THEN** the state keeps the quota windows with their utilisation at the start and at the end, and the terminal prints the text of the final result, not the stream

#### Scenario: The stream has no rate-limit events
- **WHEN** the output of a local build with Claude has a final result and no rate-limit events (an API-key repository)
- **THEN** the state keeps the totals and no quota, with no error

#### Scenario: The output is not a stream
- **WHEN** the output is one JSON object or plain text
- **THEN** it is read as before: the object gives the answer and the usage, plain text is printed as it came with no usage
