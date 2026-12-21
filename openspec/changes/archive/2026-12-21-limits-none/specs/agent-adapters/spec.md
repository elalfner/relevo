# Spec Delta

## ADDED Requirements

### Requirement: The run guard honours none in the turns
When `agent.build` is `antigravity` and `limits.run_max_turns` is `none`, the run guard SHALL NOT stop the agent for its number of steps, and `limits.run_max_tokens` SHALL still stop it. A flag of the guard SHALL still be able to set a lower number of turns.

#### Scenario: No step limit
- **WHEN** `agent.build` is `antigravity`, `limits.run_max_turns` is `none` and the event stream shows more than 100 agent steps
- **THEN** the guard does not stop the agent for its steps

#### Scenario: The token limit still holds
- **WHEN** `limits.run_max_turns` is `none` and the agent passes `limits.run_max_tokens`
- **THEN** the guard stops the agent
