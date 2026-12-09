# Spec Delta

## ADDED Requirements

### Requirement: A build reports a local instance in use
When `go` builds for a platform whose local instance an open review holds, the build SHALL go on, because it runs unattended, and its report SHALL say that the instance was in use.

#### Scenario: The instance is held by a review
- **WHEN** `go` builds for a platform whose local instance an open review holds
- **THEN** the build goes on and its report says that the instance was in use
