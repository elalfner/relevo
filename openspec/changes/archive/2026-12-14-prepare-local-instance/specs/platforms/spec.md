# Spec Delta

## ADDED Requirements

### Requirement: A profile can declare how to prepare the local instance
The `review` block MAY carry `prepare`, a project command that leaves the local instance up to date with the checkout. It SHALL be accepted in the profile of any stack, and no profile of the plugin SHALL set it. A `prepare` that names a remote target SHALL be invalid by the same rules as `review.test`, the rules of a declared adapter included.

#### Scenario: Any stack
- **WHEN** a repository profile of any stack sets `review.prepare`
- **THEN** the profile is accepted and the resolved `review` block has it

#### Scenario: Remote target
- **WHEN** `review.prepare` carries `--linked`, `--db-url`, `link`, `push` or `pull`
- **THEN** resolving the profile fails and names `review.prepare`

#### Scenario: Remote address of a declared adapter
- **WHEN** `review.prepare` of a declared adapter contains an address whose host is not local or is a variable
- **THEN** resolving the profile fails and names `review.prepare`

#### Scenario: No default
- **WHEN** the profile of any stack of the plugin is resolved with no repository file
- **THEN** its `review` block has no `prepare`

### Requirement: The documentation of the stack profile describes prepare
The documentation of the stack profile, in English and in Spanish, SHALL describe `review.prepare` and SHALL say that the command must be safe to run more than once.

#### Scenario: A person reads about the profile
- **WHEN** a person reads the documentation of the stack profile in either language
- **THEN** it describes `review.prepare` and says the command must be safe to run more than once
