# Spec Delta

## MODIFIED Requirements

### Requirement: Skill files are not changed by an unattended run
The folders of skills and `skills-lock.json` SHALL be protected paths. `doctor` SHALL NOT compare a skill folder with its hash in `skills-lock.json`, and SHALL report nothing about those hashes.

#### Scenario: Lock file in the diff
- **WHEN** the diff touches `skills-lock.json`
- **THEN** the run ends in `build-failed` with the reason "protected path in the diff"

#### Scenario: Altered skill
- **WHEN** a skill folder does not match its hash in the `skills-lock.json` at the root
- **THEN** `doctor` reports no `skills.lock.*` warning and no other message about the hash

#### Scenario: Altered skill in the folder of a platform
- **WHEN** `app/.claude/skills/dart-add-unit-test` does not match its hash in `app/skills-lock.json`
- **THEN** `doctor` reports no `skills.lock.*` warning and no other message about the hash

## REMOVED Requirements

### Requirement: The lock file next to the skills is the one checked
**Reason**: `doctor` no longer compares skills with a lock file: the hash the skills CLI writes cannot be reproduced, so the comparison reported untouched skills as different.
**Migration**: None. `skills-lock.json` stays committed and protected.
