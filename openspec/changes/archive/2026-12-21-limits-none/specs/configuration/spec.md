# Spec Delta

## MODIFIED Requirements

### Requirement: Defaults and validation
Optional settings SHALL have documented defaults, the spending limit for the active `agent.build` (`limits.run_max_cost` for `claude`, `limits.run_max_tokens` for `antigravity`) SHALL be mandatory, and invalid values SHALL be rejected with an actionable message. The mandatory `limits.run_max_cost` is satisfied by a number or by the word `none`.

#### Scenario: Defaults
- **WHEN** an optional setting is absent
- **THEN** the documented default is used: base `dev`, release `main`, `review.mode` `peer`, `review.merger` `approver`, `built_unreviewed_per_person` 2, `concurrent_agents` 3, `review_sla_hours` 8, `run_max_turns` 100, `qa.retries` 1, `evidence.policy` `attach_to_pr`, `language` `en`, `trust` `private-team`

#### Scenario: Cost limit is mandatory
- **WHEN** `agent.build` is `claude` (or absent) and `limits.run_max_cost` is absent or empty
- **THEN** validation fails and unattended runs do not start, because an unattended Claude agent must always have a cost limit, written as a number or as `none`

#### Scenario: Token limit is mandatory for Antigravity
- **WHEN** `agent.build` is `antigravity` and `limits.run_max_tokens` is absent
- **THEN** validation fails and unattended runs do not start, because an unattended Antigravity agent must always have a token limit

#### Scenario: Invalid value
- **WHEN** a setting has a value outside its allowed set
- **THEN** validation fails and names the setting, the value and the allowed values

## ADDED Requirements

### Requirement: The turn and cost limits accept none
`limits.run_max_turns` and `limits.run_max_cost` SHALL accept the word `none`, meaning no limit, with any credential and any `agent.build`. Only that word turns a limit off: an empty or absent `limits.run_max_turns` SHALL be 100, as before. `0` and any other word in either limit SHALL fail validation naming the setting. `none` in `limits.run_max_minutes` or `limits.run_max_tokens` SHALL fail validation.

#### Scenario: Both limits off
- **WHEN** `relevo.yml` sets `limits.run_max_turns: none` and `limits.run_max_cost: none`
- **THEN** validation passes and no turn or cost limit is in force

#### Scenario: Empty turns
- **WHEN** `limits.run_max_turns` is empty or absent
- **THEN** its value is 100

#### Scenario: Another word or zero
- **WHEN** `limits.run_max_turns` or `limits.run_max_cost` is `0` or a word other than `none`
- **THEN** validation fails and names the setting

#### Scenario: None in the time or token limit
- **WHEN** `limits.run_max_minutes` or `limits.run_max_tokens` is `none`
- **THEN** validation fails and names the setting
