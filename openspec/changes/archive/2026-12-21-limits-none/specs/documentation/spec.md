# Spec Delta

## ADDED Requirements

### Requirement: The pages describe turning the turn and cost limits off
The configuration, execution, security and commands pages, in English and Spanish, SHALL describe `none` in `limits.run_max_turns` and `limits.run_max_cost` (what it means, that the time limit and `limits.run_max_tokens` stay, that the defaults do not change, and the init question), and SHALL NOT say that every unattended run has a cost limit or a turn limit without saying that both can be turned off.

#### Scenario: A page still says every run has a limit
- **WHEN** a page says that every unattended run has a cost limit or a turn limit
- **THEN** it also says that both can be set to `none`

#### Scenario: Both languages
- **WHEN** the English page describes `none`
- **THEN** the Spanish page says the same
