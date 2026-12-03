## ADDED Requirements

### Requirement: The Build report carries its progress in its hidden marker
The hidden marker `relevo:build-report` of the Build report SHALL also carry the progress of the build while it runs (phase, group, tasks done and minutes), so that a reader does not depend on the wording. Readers that do not know the key SHALL ignore it.

#### Scenario: Progress in the marker
- **WHEN** a local build edits its Build report while it runs
- **THEN** the marker holds the phase, the group, the tasks done and the minutes of that moment
