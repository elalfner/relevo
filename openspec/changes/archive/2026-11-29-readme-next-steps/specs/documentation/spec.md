# Spec Delta

## ADDED Requirements

### Requirement: The cover says what comes next at each hand-off
The cover, in both languages, SHALL have, right below the three hand-off cards, a collapsed section whose title says that it holds what comes next at each step. It SHALL give one line per hand-off with the state, the command that follows and who runs it, and SHALL link "The life of an issue" of the guide in its language for the rest, copying no table of the guide.

#### Scenario: A visitor reads the cover in English
- **WHEN** a person opens the section below the cards of `README.md`
- **THEN** it has one line each for `draft`, `ready`, `built`, `in-review`, `pr-open`, `needs-spec`, `build-failed`, `changes-requested` and `needs-reviewer`, and a link to "The life of an issue" of `docs/guide.md`

#### Scenario: A visitor reads the cover in Spanish
- **WHEN** a person opens the section below the cards of `README.es.md`
- **THEN** it has the same lines in Spanish, in the same place, with the same commands, and the link goes to "La vida de un issue" of `docs/guide.es.md`

#### Scenario: A hand-off with no command
- **WHEN** a person reads the line of `needs-reviewer`
- **THEN** it says that there is no command, what to do and who does it

#### Scenario: A wait
- **WHEN** a person looks for `queued`, `building`, `blocked` or `ship`
- **THEN** none of them has a line, and one sentence says that the other states are waits and sends to the guide

#### Scenario: The section about the logo
- **WHEN** the collapsed sections of the cover are read in order
- **THEN** the one about the logo and the commands is still the last one

### Requirement: The commands of the cover come from the table of next steps
Each line of that section SHALL give the command and the role that the table of next steps gives for its state, or for its default variant when the state has more than one, and SHALL give no command when the table gives none. A test SHALL check this in both languages.

#### Scenario: The table changes a command
- **WHEN** the table gives another command for a state that has a line and a cover still says the former one
- **THEN** the test fails and names the cover and the state

#### Scenario: A state with variants
- **WHEN** a person reads the line of `build-failed`
- **THEN** it gives the command of the default variant, says the case it applies to, and the link to the guide covers the other cases
