# Spec Delta

## MODIFIED Requirements

### Requirement: Init can set up a local project
`/relevo:init --local` SHALL, after the person confirms the plan, create the git repository when there is none, write a `relevo.yml` with `tracker: files`, `git_provider: local`, `review.mode: none`, `depth: prototype`, the agent that builds and the limit of an unattended run of each chosen tool, and create `.relevo/issues/`. It SHALL ask for nothing from GitHub, install no workflow and create no label. Running it again SHALL list only what differs.

#### Scenario: Empty folder
- **WHEN** the person runs `/relevo:init --local` in a folder with no repository
- **THEN** the plan lists the repository, `relevo.yml` and `.relevo/issues/`, and nothing else

#### Scenario: Second run
- **WHEN** it runs again with nothing changed
- **THEN** it reports that nothing needs to change

#### Scenario: Antigravity only
- **WHEN** the person chooses `antigravity` as the only tool and gives a token limit
- **THEN** the written `relevo.yml` has `agent.build: antigravity` and `limits.run_max_tokens`, no `limits.run_max_cost`, and validates

#### Scenario: Claude Code only
- **WHEN** the person chooses `claude` as the only tool and gives a cost limit
- **THEN** the written `relevo.yml` has `limits.run_max_cost`, the default `agent.build`, and validates, as before this change

#### Scenario: Both tools
- **WHEN** the person chooses both tools and gives a cost limit and a token limit
- **THEN** the written `relevo.yml` has `agent.build: claude`, both `limits.run_max_cost` and `limits.run_max_tokens`, and validates, so `/relevo:go <n> --local --agent antigravity` can run without editing it

### Requirement: Init asks no question the setup can answer
`--local` SHALL take the base branch from the repository (or `main` for a new one), and SHALL ask only for the tool or tools the person uses, the cost limit when `claude` is among them, the token limit when `antigravity` is among them, and the language of the messages.

#### Scenario: New repository
- **WHEN** the repository is created by init
- **THEN** its branch is `main` and `branches.base` says so

#### Scenario: A missing limit
- **WHEN** the answers name `antigravity` among the tools and give no token limit
- **THEN** the plan says it needs the token limit and writes nothing

## ADDED Requirements

### Requirement: Init and doctor scope their checks to the tools a repository uses
`init` and `doctor` SHALL treat Claude Code as used when `.claude/settings.json` exists or `agent.build` is not `antigravity`, and Antigravity as used when `agent.build` is `antigravity` or a Relevo Antigravity plugin exists for the project or the machine. They SHALL plan and check what only Claude Code needs only when Claude Code is used, and SHALL check both tools when both are used.

#### Scenario: Antigravity only
- **WHEN** `init` or `doctor` runs in a repository with no `.claude/settings.json` and `agent.build: antigravity`
- **THEN** it checks what Antigravity needs and reports no Claude-only item or check: no `install.plugin-project`, `install.web-hook`, `install.web-plugin-hook` or Claude read-denial item, and no `plugin.declared`, `plugin.versions` or web-hook warning

#### Scenario: Both tools
- **WHEN** the repository has `.claude/settings.json` and builds with Antigravity, or has a rendered Antigravity plugin
- **THEN** `doctor` reports the checks of the Claude Code plugin and of the Antigravity plugin, suppressing neither, and `init` plans the items of both

#### Scenario: Claude Code only
- **WHEN** the repository has no Antigravity plugin and `agent.build` is `claude` or absent
- **THEN** `init` and `doctor` report what they reported before this change

#### Scenario: Unapplied Antigravity settings
- **WHEN** Antigravity is used and `relevo.yml` sets a field Antigravity does not apply, such as `effort` on a subagent role
- **THEN** `doctor` and `init` warn naming that field, and confirm that `agents.main` and the subagent tiers are applied, never ignoring the field silently
