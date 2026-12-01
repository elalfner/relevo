# Spec Delta

## ADDED Requirements

### Requirement: A disallowed tool with no counterpart changes nothing in the render
For each tool that the agents of Relevo disallow and that has no counterpart in the list built for Antigravity, the renderer SHALL finish and SHALL give each agent the same Antigravity tools as without that entry.

#### Scenario: The agents with their disallow lists
- **WHEN** the plugin is rendered for Antigravity
- **THEN** the render finishes and each agent has the same tools as before the lists

#### Scenario: A name nobody mapped
- **WHEN** an agent disallows a name that the table does not know
- **THEN** the render stops and names it
