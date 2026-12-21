# Spec Delta

## ADDED Requirements

### Requirement: Init asks whether runs have limits
`/relevo:init` SHALL ask one question, with limits or without limit, that decides `limits.run_max_turns` and, with `claude`, `limits.run_max_cost` together, and SHALL say that without limit only the time limit and the quota of the account stop a run. "With limits" keeps the turn limit at 100 and asks for the cost limit as before; "without limit" writes `none` in those settings and the file validates.

#### Scenario: Question and wording
- **WHEN** `/relevo:init` creates `relevo.yml`
- **THEN** it asks one question, with limits or without limit, and says that without limit only the time limit and the quota of the account stop a run

#### Scenario: With limits
- **WHEN** the person answers "with limits" with `claude`
- **THEN** it asks for the cost limit as it does today, and the turn limit is 100

#### Scenario: Without limit
- **WHEN** the person answers "without limit"
- **THEN** the new `relevo.yml` has `none` in `limits.run_max_turns` and, with `claude`, in `limits.run_max_cost`, and it validates

### Requirement: Init suggests the answer by credential and leaves an existing file alone
`/relevo:init` SHALL suggest "without limit" when the credential is a subscription token, and "with limits" when it is an API key or when it cannot know the credential (for example `--local`); the person confirms or changes it. When `relevo.yml` already exists, it SHALL NOT change its limits.

#### Scenario: Subscription token
- **WHEN** the question is asked and the credential is a subscription token
- **THEN** it suggests "without limit" and the person confirms or changes it

#### Scenario: API key
- **WHEN** the question is asked and the credential is an API key
- **THEN** it suggests "with limits"

#### Scenario: Credential unknown
- **WHEN** `/relevo:init` cannot know the credential, for example with `--local`
- **THEN** it suggests "with limits"

#### Scenario: Existing relevo.yml
- **WHEN** `/relevo:init` runs again on a project that has `relevo.yml`
- **THEN** the limits in that file are not changed

### Requirement: Doctor warns about a cost limit of none with an API key
`/relevo:doctor` SHALL warn that a run has no ceiling on spending when `limits.run_max_cost` is `none` and the cloud builds with an API key.

#### Scenario: None with an API key
- **WHEN** `limits.run_max_cost` is `none` and the cloud builds with an API key
- **THEN** `/relevo:doctor` warns that a run has no ceiling on spending

#### Scenario: None with a subscription token
- **WHEN** `limits.run_max_cost` is `none` and the cloud builds with a subscription token
- **THEN** `/relevo:doctor` does not warn about spending
