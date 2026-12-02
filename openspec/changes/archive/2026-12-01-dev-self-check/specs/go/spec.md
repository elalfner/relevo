## ADDED Requirements

### Requirement: The developer checks its own work once before it reports
In `build`, `fix` and `replica` mode, the developer agent SHALL, once at the end of a launch and before its report, check only the files it wrote in that launch: that each test can fail, that no scenario is tested twice, that nothing dead is left, that each task it marked is done and that the rules of the project are met. A rule of the project that asks for something else SHALL win.

#### Scenario: A launch in build mode ends
- **WHEN** the developer finishes a launch in `build`, `fix` or `replica` mode
- **THEN** it runs the check once, over the files it wrote in that launch, before its report

#### Scenario: Integrate mode
- **WHEN** the developer runs in `integrate` mode
- **THEN** it does not run the self-check

#### Scenario: The time limit was reached
- **WHEN** the time limit of the run was reached
- **THEN** it does not run the self-check and writes the report as it does today

#### Scenario: A rule of the project asks for something else
- **WHEN** a rule of the project contradicts an item of the list
- **THEN** the rule of the project wins

### Requirement: The developer corrects what the self-check finds
A problem in the developer's own files and inside the scope of its tasks SHALL be corrected, and the affected checks run again. A problem it cannot correct SHALL be reported as an open question. No new agent and no second launch SHALL be added, and what the QA lenses check SHALL NOT change.

#### Scenario: A problem in its own files
- **WHEN** the check finds a test that cannot fail
- **THEN** the developer corrects it and runs the affected checks again before its report

#### Scenario: A problem it cannot correct
- **WHEN** the check finds a problem outside the scope of its tasks
- **THEN** it reports it as an open question

#### Scenario: A problem that comes from the template
- **WHEN** in `replica` mode the problem comes from the template
- **THEN** it is reported as an open question and the template is not corrected

### Requirement: The report says what the self-check did
The report of the developer SHALL carry one line saying what the self-check checked and what it corrected.

#### Scenario: Nothing to correct
- **WHEN** the self-check finds nothing to correct
- **THEN** the report line says so

### Requirement: The glossary defines a first-pass build
`GLOSSARY.md` SHALL have the entry **First-pass build** after the existing entries, as the issue gives it.

#### Scenario: The entry is added
- **WHEN** the change is built
- **THEN** `GLOSSARY.md` ends with the entry **First-pass build** and nothing else in the file changes
