## ADDED Requirements

### Requirement: A script of the plugin can create and edit a comment in a remote session
In a remote session, the comment verbs of the tracker that create one comment of an issue and edit one comment SHALL work over the REST API with the token of the session, and a refusal SHALL be reported with its reason, as for the other calls.

#### Scenario: Creating and editing a comment
- **WHEN** a script of the plugin creates a comment on an issue and then edits it in a remote session
- **THEN** the comment is created and changed through the REST API and nothing else is touched

#### Scenario: The edit is refused
- **WHEN** GitHub refuses the edit
- **THEN** the failure is reported with its reason and is not hidden
