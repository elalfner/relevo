## ADDED Requirements

### Requirement: The plugin ships a Node profile
The plugin SHALL ship the `node` profile with `npm test` as `test`, read-only commands except `format`, `interface: none`, `installed: [node_modules]`, and the sections Verification, Hygiene for the developer and What the auditor looks for in the diff.

#### Scenario: Node profile
- **WHEN** the `node` profile is resolved
- **THEN** `test` runs the project's `npm test`, no command writes except `format`, and the body has the three sections

#### Scenario: A change touches scripts, tests or skills
- **WHEN** a change touches `scripts/`, `tests/` or `skills/` of this repository
- **THEN** the gate runs `npm test` and the lenses read the Node profile

### Requirement: The plugin ships a minimal Astro profile
The plugin SHALL ship the `astro` profile with the commands `astro check` and `npm run build` run in the platform folder, `interface: web`, and a short Verification section. It SHALL have no hygiene notes for the developer or the auditor, and its commands SHALL run only where the platform folder exists.

#### Scenario: Astro profile
- **WHEN** the `astro` profile is resolved
- **THEN** it has `analyze` (`astro check`), `test` (`npm run build`) and `interface: web`, and no hygiene or auditor section

#### Scenario: A change touches website
- **WHEN** a change touches `website/`
- **THEN** the gate runs the Astro commands from `website/` and the interface lens treats the platform as `web`

#### Scenario: website does not exist yet
- **WHEN** the profile is shipped and `website/` is missing
- **THEN** the profile still validates and its commands are not run

### Requirement: This repository declares its own platforms
`relevo.yml` of this repository SHALL declare `relevo` (stack `node`, path `.`) and `website` (stack `astro`, path `website`), base branch `dev`, and `qa.rules_from` listing `CLAUDE.md` and `website/CLAUDE.md`; `website/CLAUDE.md` SHALL exist. It SHALL hold no secret and pass `node scripts/validate-config.mjs relevo.yml`.

#### Scenario: Valid configuration
- **WHEN** `node scripts/validate-config.mjs relevo.yml` runs
- **THEN** it passes

#### Scenario: Platform by path
- **WHEN** an issue names `Platform: website` or mentions only paths under `website/`
- **THEN** it is built with the Astro profile, and any other issue with the Node profile
