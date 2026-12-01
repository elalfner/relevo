# Spec Delta

## ADDED Requirements

### Requirement: The evaluation runs each lens with the tools of its agent
The evaluation harness SHALL run each lens without the tools that its agent file disallows, so that a change of that list can change the result of the evaluation.

#### Scenario: A lens with a disallow list
- **WHEN** the harness runs a lens whose agent file disallows tools
- **THEN** the lens is offered none of those tools

#### Scenario: A case that fails without the list too
- **WHEN** a case fails with the list applied and also without it
- **THEN** the record does not count it as a loss and says so
