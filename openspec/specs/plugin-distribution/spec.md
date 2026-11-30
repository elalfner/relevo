# plugin-distribution Specification

## Purpose
Defines what an installation of Relevo contains, how it is installed, and what a workflow runner downloads, so that an installation holds only what runs and the runner always finds it.

## Requirements

### Requirement: An installation holds only what runs
The published package SHALL contain the plugin manifest, scripts, skills, agents, stack profiles, the knowledge folder, templates, the licence and the notice, and nothing else from the repository, and the marketplace entry SHALL install the plugin from that package.

#### Scenario: Installing at project scope
- **WHEN** a person installs the plugin with the project scope
- **THEN** the plugin cache holds the contents of the package and no documentation, tests, OpenSpec history, changelog or brand material

#### Scenario: A file outside the package is needed at run time
- **WHEN** a skill or script reads a file that the package does not contain
- **THEN** a test fails, because an installation would not have it

#### Scenario: The knowledge is in the package
- **WHEN** the package is packed
- **THEN** it contains the knowledge folder with the rules and the translations of each stack, and no fixture of the tests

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

### Requirement: The runner installs the pinned package
The workflow templates SHALL install the plugin scripts and the plugin for the model action from the package at the version the project pins, so that one pin decides both and a run downloads no documentation, tests or OpenSpec history.

#### Scenario: Reading the template
- **WHEN** a person reads a workflow template
- **THEN** the plugin scripts and the plugin for the agent come from an npm package at a pinned version and the repository is not cloned for them

#### Scenario: Raising the pin
- **WHEN** a project raises `RELEVO_VERSION` and its workflow text is current
- **THEN** the next cloud run takes both the scripts and the skills from that version

### Requirement: The runner stops when the plugin is incomplete
A workflow SHALL verify, before it runs any plugin script, that the files the job needs exist in what it installed, and SHALL stop with a message that names the missing path instead of continuing with less.

#### Scenario: A package that lacks a script
- **WHEN** the installed package has no `scripts/go-plan.mjs`
- **THEN** the run stops before claiming the issue and says which path is missing

### Requirement: A release is published before it is promoted
A tag `vX.Y.Z` SHALL publish the package with that version, using the identity of the workflow run and no stored token, and the release steps SHALL publish before the promotion to `main`, so that the templates on `main` never pin a package version that does not exist.

#### Scenario: Version and tag differ
- **WHEN** the tag does not match the version in the package
- **THEN** the release workflow stops without publishing

#### Scenario: Promoting before publishing
- **WHEN** `main` receives the release before the package is published
- **THEN** a project that copies a template from `main` pins a version that the registry does not have, and the release steps forbid that order

#### Scenario: A release with no stored token
- **WHEN** the repository has no `NPM_TOKEN` secret and npm trusts the workflow
- **THEN** the tag publishes the package, with provenance

#### Scenario: npm does not trust the workflow
- **WHEN** the trusted publisher on npm does not match the repository or the workflow file
- **THEN** the publish step fails with npm's message and nothing is published

#### Scenario: Reading the workflow
- **WHEN** a person reads the release workflow
- **THEN** it holds no reference to a publish token, and asks for the identity permission and for a Node version whose npm supports it

### Requirement: Doctor checks the installation
`doctor` SHALL report whether the installed plugin has the folders it needs and whether the workflows of the project pin a package version.

#### Scenario: Workflows that clone the repository
- **WHEN** a project has workflows that clone the plugin repository for its scripts
- **THEN** `doctor` reports it and says to run `/relevo:init`, which lists the difference

### Requirement: One command sets up the plugin of each tool
`relevo init` SHALL ask which tools to set up and whether the scope is the project or the machine, SHALL install each tool's plugin, and SHALL run without waiting when `--tools`, `--scope` and `--yes` are given or when there is no terminal.

#### Scenario: Asking in a terminal
- **WHEN** a person runs `relevo init` in a terminal inside a repository
- **THEN** a list of tools appears, then a list of scopes with the project preselected, and each tool is installed with the choice

#### Scenario: Cancelling
- **WHEN** the person presses Ctrl-C or Esc at a list
- **THEN** nothing is installed and the command says it was cancelled

#### Scenario: No terminal
- **WHEN** `relevo init --tools antigravity` runs without a terminal and without `--scope`
- **THEN** it does not wait: it uses the project inside a git repository and the machine outside one, and says which

#### Scenario: Claude chosen
- **WHEN** `claude` is among the tools
- **THEN** the command does what `relevo install` does for the scope and renders nothing for Claude

#### Scenario: Antigravity is not installed
- **WHEN** `agy` is not on the path and the machine scope is chosen
- **THEN** the command stops, says that Antigravity CLI is required and where to get it, and changes nothing

#### Scenario: Not to be confused with the skill
- **WHEN** `relevo init` finishes
- **THEN** it tells the person that the skill `init` sets up the repository's labels and rules, as a separate step

### Requirement: Doctor checks the rendered plugin
`relevo doctor` SHALL report, for each rendered plugin, a missing file, a file from another package version and a file edited by hand.

#### Scenario: Outdated plugin
- **WHEN** the recorded version is older than the installed package
- **THEN** doctor warns and names `relevo update` as the fix

### Requirement: The cloud agent loads the plugin from the pinned package
The model step of a Claude build SHALL load the plugin from the folder where the job unpacked the pinned package, SHALL NOT add a marketplace or install a plugin from one, and SHALL NOT need a credential to read the plugin repository. The commands SHALL keep their names, such as `/relevo:go`.

#### Scenario: No marketplace in the workflow
- **WHEN** a person reads the Claude model step of the go workflow
- **THEN** it names no `plugin_marketplaces` and no `plugins`, and it passes the folder of the unpacked package as the plugin directory

#### Scenario: A private plugin repository
- **WHEN** the plugin repository is private
- **THEN** the cloud build needs no `RELEVO_PLUGIN_TOKEN`, because nothing is cloned from it

#### Scenario: The package has no manifest
- **WHEN** the unpacked package lacks `.claude-plugin/plugin.json`
- **THEN** the run stops before the agent and names the missing path

#### Scenario: The command names
- **WHEN** the agent starts with the plugin loaded from the folder
- **THEN** the prompt `/relevo:go <n>` resolves to the skill `go`

### Requirement: A workflow template carries the version of its text
Each workflow template SHALL start its comments with `# relevo-template: X.Y.Z`, where `X.Y.Z` is the version of the package it is published in, and a test SHALL fail when a template's stamp differs from the version of the package.

#### Scenario: A release
- **WHEN** the version of the package is raised to 0.9.0
- **THEN** the stamp of every template reads `0.9.0` or the test fails

#### Scenario: A pin raised by hand
- **WHEN** a person raises `RELEVO_VERSION` in a workflow and leaves its stamp
- **THEN** the stamp still shows the version of the text that was copied

### Requirement: The workflow templates pin the actions that run on a current Node.js, by commit
The workflow templates SHALL NOT use an action whose `action.yml` declares a Node.js runtime that GitHub has deprecated. An action that the templates use for a step that handles a token, a package or the checkout SHALL be pinned to a full commit SHA with the release it is, in a comment on the same line (`uses: owner/name@<40 hex> # vX.Y.Z`), and the SHA SHALL be the commit of that release in the action's own repository. The agent step (`anthropics/claude-code-action`) is not changed by this requirement.

#### Scenario: A template renders
- **WHEN** `init` copies a workflow template
- **THEN** each of `actions/checkout`, `actions/setup-node`, `actions/create-github-app-token`, `actions/cache` and `oven-sh/setup-bun` is pinned to a full commit SHA followed by its version, and none runs on Node.js 20

#### Scenario: A floating tag is introduced
- **WHEN** a template uses one of those actions with a tag or a branch
- **THEN** a test fails and names the template and the action

#### Scenario: A repository pinned older actions on purpose
- **WHEN** `init` finds a workflow whose pin of one of those actions differs from the template
- **THEN** it reports the difference like any other and keeps the repository's line unless the person accepts the merge

### Requirement: The downloads of a build are cached by the version that is pinned
The build job of `relevo-go.yml` SHALL install Bun at the exact version in `BUN_VERSION`, hand it to the agent action through `path_to_bun_executable`, and cache Bun and the OpenSpec package under a key that contains the pinned version, the runner OS and the architecture. The cache SHALL be saved by a step that runs immediately after the install and before the agent starts, and a restored Bun SHALL be checked against `BUN_VERSION` before it is used.

#### Scenario: Second run with the same pins
- **WHEN** a build runs with the same `BUN_VERSION` and `OPENSPEC_VERSION` as an earlier one
- **THEN** both are restored from the cache and no download of Bun is made

#### Scenario: A pin is raised
- **WHEN** `BUN_VERSION` or `OPENSPEC_VERSION` changes
- **THEN** the key changes, nothing of the old version is restored, and the new one is installed and cached

#### Scenario: A restored Bun reports another version
- **WHEN** the restored binary does not report `BUN_VERSION`
- **THEN** the step fails before the agent starts, with the two versions in the message

#### Scenario: The cache is unavailable
- **WHEN** the cache service cannot be reached
- **THEN** the build installs both tools as it did before and continues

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
