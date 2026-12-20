## ADDED Requirements

### Requirement: In a remote session the approval holds only if nothing changed after ready
In a remote session the planner SHALL treat the approval as valid only when nothing in the issue changed after `ready` was applied, because REST dates the last change of an issue and not an edit of its text. Any change SHALL withdraw it. Outside a remote session the rule of the last edit of the text and the title is unchanged.

#### Scenario: Nothing changed
- **WHEN** the planner checks an issue in a remote session and nothing changed after `ready` was applied
- **THEN** the approval is valid and the issue can be claimed

#### Scenario: Something changed
- **WHEN** the planner checks an issue in a remote session and anything in it changed after `ready` was applied
- **THEN** nothing is claimed, the labels stay as they are, and the message says to remove `ready` and apply it again

#### Scenario: A dependency in a repository the session cannot reach
- **WHEN** a dependency lives in another repository that the session cannot read
- **THEN** nothing is claimed and the answer of GitHub is shown

#### Scenario: Only a comment, a label or the assignee changed
- **WHEN** only a comment, a label or the assignee changed after `ready`
- **THEN** it counts as a change and the issue is not claimed

#### Scenario: The moment cannot be read
- **WHEN** the moment of the last change or of the approval cannot be read
- **THEN** nothing is claimed and the reason is said
