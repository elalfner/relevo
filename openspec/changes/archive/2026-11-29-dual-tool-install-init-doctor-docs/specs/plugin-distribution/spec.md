# Spec Delta

## MODIFIED Requirements

### Requirement: One command installs it
A command line, `relevo`, SHALL install the plugin for Claude Code, Antigravity or both, for the machine, the project or (Claude Code only) the local scope, update it, run the doctor and print the version, and SHALL tell the person how to fix a missing prerequisite instead of failing silently. `install` SHALL detect which of `claude` and `agy` are on the path and accept `--tools`. When no scope is given it SHALL ask in a terminal, with the project preselected, and otherwise use the project inside a git repository and the machine outside one, without waiting. `update` SHALL pass a scope only when one is given.

#### Scenario: Installing for a project
- **WHEN** a person runs `relevo install --scope project` on a machine with `claude` only
- **THEN** the marketplace is added and the plugin installed with the project scope, and the command says where the setting was written, as before this change

#### Scenario: Claude Code is not installed
- **WHEN** `claude` is not on the path and Claude Code is chosen, with `--tools claude` or at the list
- **THEN** the command stops, says Claude Code is required and how to install it, and changes nothing

#### Scenario: Only Antigravity is installed
- **WHEN** a person runs `relevo install` on a machine that has `agy` and no `claude`
- **THEN** the command does not fail for the missing `claude`, installs the rendered Antigravity plugin for the resolved scope, and ends by naming `/relevo:doctor` as the next step

#### Scenario: Neither tool is installed
- **WHEN** neither `claude` nor `agy` is on the path
- **THEN** the command stops, names both supported tools with the link to install each, and changes nothing

#### Scenario: Both tools, no terminal
- **WHEN** `relevo install` runs without `--tools` and without a terminal on a machine with both `claude` and `agy`
- **THEN** it does not wait: it installs for both tools with the scope rule above, and says which tools and scope it used and why

#### Scenario: Both tools, in a terminal
- **WHEN** `relevo install` runs without `--tools` in a terminal on a machine with both `claude` and `agy`
- **THEN** a list of the tools appears with both preselected, and each chosen tool is installed

#### Scenario: Choosing the tools
- **WHEN** a person runs `relevo install --tools antigravity`
- **THEN** only the Antigravity plugin is installed, whether or not `claude` is on the path

#### Scenario: A chosen tool is missing
- **WHEN** `--tools` names a tool whose command is not on the path
- **THEN** the command stops before installing anything, says which tool is missing and where to get it, and changes nothing

#### Scenario: The local scope with Antigravity
- **WHEN** Antigravity is among the tools to install and the scope is `local`
- **THEN** the command stops before installing anything, says that Antigravity has no local scope and names `project` and `user` as the choices

#### Scenario: Choosing in a terminal
- **WHEN** a person runs `relevo install` with no scope in a terminal
- **THEN** a list of the project (with its folder), the machine and, when Claude Code is among the tools, the local scope appears with the project selected, the arrows and Enter choose, and the install uses the choice

#### Scenario: Cancelling
- **WHEN** the person presses Ctrl-C or Esc at a list
- **THEN** nothing is installed or written, and the command says it was cancelled

#### Scenario: No terminal
- **WHEN** `relevo install` runs without a scope and without a terminal
- **THEN** it does not wait: it uses the project inside a git repository and the machine outside one, and says which and why

#### Scenario: Not inside a repository
- **WHEN** the folder is not inside a git repository
- **THEN** the list preselects the machine and says the folder is not a repository

#### Scenario: Updating
- **WHEN** a person runs `relevo update` without a scope
- **THEN** no scope is passed, so Claude Code updates the installation of the current project, and every Antigravity plugin that `relevo` rendered is rendered again

## ADDED Requirements

### Requirement: Doctor detects a raw Antigravity installation
`doctor` SHALL report a failure when a Relevo plugin folder for Antigravity, for the machine or the project, has no valid record of a rendered plugin or still contains `${CLAUDE_PLUGIN_ROOT}`. The failure SHALL say that such an installation, made with `agy plugin install <url>`, cannot run Relevo's scripts and agents, and SHALL give the exact `relevo init --tools antigravity` and `npx @elalfner/relevo init --tools antigravity` commands, with the scope, that replace it.

#### Scenario: Installed from the repository URL
- **WHEN** `~/.gemini/config/plugins/relevo/` exists without `.relevo-adapter.json`
- **THEN** doctor fails, explains why the raw installation breaks scripts and agents, and gives `relevo init --tools antigravity --scope machine` (or `npx @elalfner/relevo init --tools antigravity --scope machine`) as the fix

#### Scenario: Unresolved plugin root
- **WHEN** a Relevo Antigravity plugin folder of the project has a record but one of its files still contains `${CLAUDE_PLUGIN_ROOT}`
- **THEN** doctor fails with the same explanation and the command for the project scope

#### Scenario: A rendered plugin
- **WHEN** the plugin folder was rendered by `relevo init` or `relevo install` and has its record with no unresolved root
- **THEN** no raw-installation failure is reported, and the checks of the rendered plugin apply

#### Scenario: Replacing it
- **WHEN** the person runs the command the fix names
- **THEN** the raw plugin is replaced by a rendered one and the next `doctor` reports no raw-installation failure
