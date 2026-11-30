## ADDED Requirements

### Requirement: The reports recommend a new conversation
When a command that a person ran ends or stops, and its next step is a command that the same person can run, now or later, the report in the conversation SHALL say in one short sentence, next to the next step, to run it in a new conversation, in the language of the repository (`en` or `es`). It SHALL NOT say so when nobody has a command to run, when the step waits for the approval of another person, when the build was requested from the cloud, or when nobody is watching the run. A message that Relevo posts on an issue SHALL NOT carry the sentence. The exception is the hand-off of `think` to `issue` in this same conversation, which the capability `think` defines.

#### Scenario: A command to run
- **WHEN** a command that a person ran ends and its next step is `/relevo:review <n>`
- **THEN** the report says next to it to run it in a new conversation

#### Scenario: A command to run later
- **WHEN** the next step has no command to run now and its text names a command the person can run afterwards, such as a retry after deleting a branch
- **THEN** the report carries the sentence

#### Scenario: Nothing to run
- **WHEN** the next step is a wait (`queued`, `closed`) or a build requested from the cloud
- **THEN** the report has no recommendation of a new conversation

#### Scenario: Waiting for another person
- **WHEN** the next step is that of a pull request that waits for the approval of another person
- **THEN** the report has no recommendation of a new conversation

#### Scenario: Nobody watching
- **WHEN** a build runs in the cloud or in the process that `--local` starts
- **THEN** neither its report nor its comments carry the sentence

#### Scenario: Local build typed in a conversation
- **WHEN** `/relevo:go <n> --local` was typed in a conversation and the build ends with a command for the person
- **THEN** the report shown in that conversation carries the sentence

#### Scenario: A posted message
- **WHEN** Relevo posts a message on an issue
- **THEN** the message does not carry the sentence

#### Scenario: Spanish repository
- **WHEN** `language` is `es`
- **THEN** the sentence is in Spanish
