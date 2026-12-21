# Spec Delta

## ADDED Requirements

### Requirement: CLAUDE.md is protected at any depth
A file named `CLAUDE.md`, in any folder of the repository and whatever its letter case, SHALL be a protected path that a commit of an unattended run refuses, whether or not `qa.rules_from` lists it, and no `Allow-paths:` line SHALL allow it. A file whose name only contains the text SHALL NOT be protected by this rule. The protected paths shown to the person who writes an issue SHALL list a `CLAUDE.md` at any depth with `AGENTS.md` and `GEMINI.md`.

#### Scenario: A subfolder CLAUDE.md
- **WHEN** an unattended run stages a change to `website/CLAUDE.md`
- **THEN** the commit is refused and names the file and the rule that protects it

#### Scenario: The root CLAUDE.md outside qa.rules_from
- **WHEN** an unattended run stages a change to the root `CLAUDE.md` and `qa.rules_from` does not list it
- **THEN** the commit is refused

#### Scenario: Allow-paths cannot allow it
- **WHEN** an issue lists a `CLAUDE.md` in an `Allow-paths:` line
- **THEN** the file stays protected and the issue check says it can never be allowed

#### Scenario: Letter case
- **WHEN** an unattended run stages `docs/claude.md`
- **THEN** the commit is refused

#### Scenario: Similar names
- **WHEN** an unattended run stages `NOTCLAUDE.md` or `claude.md.bak`
- **THEN** they are not protected by this rule

#### Scenario: The list shown to the issue writer
- **WHEN** the protected paths are shown to the person who writes an issue
- **THEN** a `CLAUDE.md` at any depth is listed with `AGENTS.md` and `GEMINI.md`
