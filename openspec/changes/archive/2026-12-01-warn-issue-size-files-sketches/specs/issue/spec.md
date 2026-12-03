## ADDED Requirements

### Requirement: The check warns about an issue too large for a run
The check of a draft SHALL warn, and SHALL NOT fail, when the draft has more than 10 complete `WHEN` / `THEN` scenarios. The warning SHALL say how many scenarios the draft has. Edge cases SHALL NOT count towards the 10. `issue` SHALL show the warning and propose how to split the draft into issues that can be built and checked separately; the person decides. When the person decides not to split, `issue` SHALL create the issue as it is and SHALL NOT propose the split again. The limits of a run SHALL NOT change.

#### Scenario: More than 10 scenarios
- **WHEN** a draft has 12 scenarios
- **THEN** the check warns that it has 12 and `issue` proposes how to split it

#### Scenario: The person does not split
- **WHEN** the person decides not to split a draft that was warned about
- **THEN** the issue is created as it is and the split is not proposed again

#### Scenario: Exactly 10 scenarios
- **WHEN** a draft has exactly 10 scenarios
- **THEN** the check gives no size warning

#### Scenario: Edge cases do not count
- **WHEN** a draft has 10 scenarios and 6 edge cases
- **THEN** the check gives no size warning

### Requirement: The check warns about files outside the platform
The check of a draft SHALL warn, and SHALL NOT fail, when a line of the draft asks to change a file outside the folder of the platform of the issue and no `Allow-paths:` line covers it. The warning SHALL name the file and the line and propose the `Allow-paths:` line that would cover it. `issue` SHALL write that line only when the person accepts it. The sections that only point or exclude (`Out of scope`, `Code pointers`, `Design reference`, `External inputs`), fenced code and a line that says the opposite SHALL NOT be read. The check SHALL say nothing when the platform is the root of the repository or the repository declares no platforms, and SHALL NOT report `GLOSSARY.md`, a file under `docs/adr/` or a file under `openspec/`. A path that can never be allowed (a protected path) keeps its own warning and SHALL NOT also get this one.

#### Scenario: A file outside the folder
- **WHEN** the platform `api` has the path `api/` and a scenario says the build changes `web/src/app.ts`
- **THEN** the check warns about `web/src/app.ts` and proposes `Allow-paths: web/src/app.ts`, and `issue` writes it only if the person accepts

#### Scenario: The line covers it
- **WHEN** the same draft has `Allow-paths: web/src/**`
- **THEN** the check reports nothing for that file

#### Scenario: A file inside the folder
- **WHEN** the file is under the path of the platform of the issue
- **THEN** the check reports nothing for it

#### Scenario: The platform is the root
- **WHEN** the platform has the path `.`, or the repository declares no platforms
- **THEN** the check gives no warning about outside files

#### Scenario: Documentation and the specification
- **WHEN** a line asks to change `GLOSSARY.md`, a file under `docs/adr/` or a file of `openspec/changes/`
- **THEN** the check reports nothing for it

#### Scenario: The person declines the line
- **WHEN** the person does not accept the `Allow-paths:` line
- **THEN** the issue is created without it

### Requirement: A new screen asks for a reference
`issue` SHALL ask for a reference or an approved sketch, as a warning and not as a block, when the draft is for a screen that does not exist yet and has no `Design reference` section. `issue` SHALL NOT ask when the draft changes a screen that already exists. The person may answer with a reference, with a sketch they approve, or decide to go on without one, and the issue is created in every case.

#### Scenario: A new screen with no reference
- **WHEN** a draft is for a screen that does not exist yet and has no `Design reference` section
- **THEN** `issue` asks for a reference or an approved sketch before the draft is approved

#### Scenario: The person goes on without one
- **WHEN** the person decides to go on with no reference
- **THEN** the issue is created and the question is not asked again

#### Scenario: A screen that exists
- **WHEN** the draft changes a screen that already exists
- **THEN** `issue` does not ask for a reference

#### Scenario: A reference is there
- **WHEN** the draft for a new screen has a `Design reference` section
- **THEN** `issue` does not ask for a reference
