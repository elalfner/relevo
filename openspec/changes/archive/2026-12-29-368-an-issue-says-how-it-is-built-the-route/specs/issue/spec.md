## ADDED Requirements

### Requirement: An issue can say its route
An issue MAY carry one line `Route: direct` or `Route: pipeline`, outside fenced code. The check of the issue SHALL fail on any other value, naming the two accepted values, and on more than one `Route:` line, naming both lines. The line SHALL NOT interfere with a `Model:` line.

#### Scenario: A value that is not a route
- **WHEN** the body has `Route: fast`
- **THEN** the check of the issue fails and names `pipeline` and `direct`

#### Scenario: Two route lines
- **WHEN** the body has two `Route:` lines
- **THEN** the check of the issue fails and names both lines

#### Scenario: Route and model lines together
- **WHEN** the body has a `Route:` line and a `Model:` line
- **THEN** both apply
