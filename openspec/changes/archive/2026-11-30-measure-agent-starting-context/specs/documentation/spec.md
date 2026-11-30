# Spec Delta

## ADDED Requirements

### Requirement: The starting context of the agents is recorded
`docs/pilot-findings.md` SHALL record, dated, how many tokens each agent of Relevo starts with before it reads anything of the change, how that was measured and in which environment, the tokens of each part that could be told apart, and what, if anything, is worth changing. It SHALL give only measured figures and SHALL name no real project, client, person or identifying detail.

#### Scenario: The investigation ends
- **WHEN** a person reads the record
- **THEN** it says how many tokens each agent starts with, how it was measured, and how many belong to the tools, the skills, the project files and the instructions of the agent, and to any other part that could be told apart

#### Scenario: A part is a candidate to be reduced
- **WHEN** the record names a part as a candidate to be reduced
- **THEN** it says the saving measured and what could stop working without it

#### Scenario: Part of the context cannot be attributed
- **WHEN** some tokens cannot be attributed to a cause
- **THEN** the record reports them as unexplained, with their size, and gives no guessed cause

#### Scenario: Closing tools saves nothing measurable
- **WHEN** closing the tools of an agent saves nothing measurable
- **THEN** the record says so
