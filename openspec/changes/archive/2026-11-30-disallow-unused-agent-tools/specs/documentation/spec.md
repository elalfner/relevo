# Spec Delta

## ADDED Requirements

### Requirement: The trial of the tool lists is recorded
`docs/pilot-findings.md` SHALL record, dated, the starting tokens of each agent in a cloud build without the lists and in one with them, run the same day on the same issue, the result of the lens evaluation and of the builds, and which tools were left in or taken out of the lists and why. It SHALL give only measured figures and SHALL name no real project, client, person or identifying detail.

#### Scenario: The tests end
- **WHEN** a person reads the record
- **THEN** it gives the tokens of each agent, the result of the evaluation and of the builds, and the tools applied

#### Scenario: A loss with an identified tool
- **WHEN** a defect is missed, a good variant is flagged or a build does not end `built`, and the tool that causes it is identified
- **THEN** that tool is taken out of the list, the test is repeated and the record says so

#### Scenario: A loss with no identified cause
- **WHEN** something is lost and its cause cannot be identified
- **THEN** no list is applied and the record gives the result

#### Scenario: The cloud shows no saving
- **WHEN** the agents that ran do not start with fewer tokens than in the reference build
- **THEN** the lists are not applied and the record says so

#### Scenario: A smaller saving than the controlled one
- **WHEN** the cloud saving is smaller than the one of the controlled run
- **THEN** the lists are applied and the record gives the real figure
