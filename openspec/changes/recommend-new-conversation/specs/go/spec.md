## ADDED Requirements

### Requirement: An interactive build warns once about the conversation
`/relevo:go <n>` started by a person in an interactive session without `--local` SHALL say once, before it builds and in the language of the repository, that if this conversation already had history a new one or `--local` spends fewer tokens and that the orchestrator uses the model of the chat. It SHALL go on without waiting for an answer. It SHALL NOT say it with `--local`, in the cloud, in the process that `--local` starts or in a session on the web.

#### Scenario: Interactive build
- **WHEN** `/relevo:go <n>` starts in an interactive session without `--local`
- **THEN** it says the warning once and goes on without waiting

#### Scenario: A new conversation
- **WHEN** the command is the first one of its conversation
- **THEN** the warning still appears, worded as a condition

#### Scenario: With --local
- **WHEN** `/relevo:go <n> --local` is typed in a conversation
- **THEN** no warning is shown

#### Scenario: Nobody watching
- **WHEN** the build runs in the cloud or in the process that `--local` starts
- **THEN** no warning is printed
