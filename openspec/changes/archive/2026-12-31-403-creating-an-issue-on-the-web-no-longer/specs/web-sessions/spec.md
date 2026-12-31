## ADDED Requirements

### Requirement: A new issue gets its milestone in a second request in a remote session
In a remote session an issue with a milestone SHALL be created without it, and a second request SHALL set it. A failure of the second request SHALL NOT count as a failed creation: the issue is neither deleted nor created again, its link is given, and the person is told that the milestone is missing, why, and how to set it. Outside a remote session the creation does not change.

#### Scenario: Creating with a milestone
- **WHEN** `/relevo:issue` creates an issue with a milestone in a web session
- **THEN** the issue is created without the milestone, a second call sets it, and the person gets the link of the issue

#### Scenario: Setting the milestone fails
- **WHEN** the call that sets the milestone fails
- **THEN** the issue stays, its link is given, and the person is told that the milestone is missing, why, and how to set it

#### Scenario: The milestone does not exist
- **WHEN** the named milestone does not exist
- **THEN** no issue is created and the message is unchanged

#### Scenario: No milestone
- **WHEN** the issue has no milestone
- **THEN** one call creates it

#### Scenario: A terminal
- **WHEN** the session is not remote
- **THEN** the GitHub CLI creates the issue with the arguments it was given
