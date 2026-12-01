# Spec Delta

## ADDED Requirements

### Requirement: The agents are not offered the tools that they do not use
No agent of Relevo SHALL be offered `Skill` or the other tools of the applied disallow list, and each lens SHALL still be offered no tool that writes or edits files. Each agent SHALL name what it is not offered and SHALL NOT be limited to a closed list, so that the tools of the MCP servers of a project stay available. A tool SHALL be left in the list only when the tests of the trial show no loss from it.

#### Scenario: An agent starts
- **WHEN** an agent of Relevo starts
- **THEN** it is offered none of the tools of its list

#### Scenario: A project has an MCP server connected
- **WHEN** an agent starts in a project with a connected MCP server
- **THEN** it is still offered the tools of that server

#### Scenario: The developer agent still writes
- **WHEN** the developer agent starts
- **THEN** it is offered the tools that write and edit files

#### Scenario: An extra skill of a role
- **WHEN** the project configures an extra skill for a role
- **THEN** the agent of that role still receives its path and can read it
