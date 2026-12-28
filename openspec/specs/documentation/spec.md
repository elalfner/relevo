# documentation Specification

## Purpose
Keeps the written guidance of Relevo true and complete, in English and in Spanish with the same structure. The guide says what to do next, the commands, configuration, stacks, execution, install and upgrade pages cover every command and setting, each rule is stated once, and the security model is stated honestly, naming nothing that does not exist.

## Requirements

### Requirement: A guide answers what to do next
The documentation SHALL have a guide, in English and Spanish, with the life of an issue and the command of each step, who runs it, what to do when a review finds a failure, a reviewer asks for changes, QA fails, the quota runs out or the correct behaviour is unknown, when to use `fix` and when to write a new issue, how to choose and switch between cloud, local or both, what the credentials and limits mean in each mode, and the practice for public repositories.

#### Scenario: A review found a failure
- **WHEN** a person reads the guide after a failure in a review
- **THEN** it says to run `/relevo:fix <n>` with what went wrong, and that the review resumes afterwards

#### Scenario: The quota ran out
- **WHEN** a cloud run stopped at a usage limit
- **THEN** the guide says the issue stays recoverable, that the cloud retries it by itself or the build can be requested again later with the `go` label, or to run `go` locally

### Requirement: The security model is stated honestly
The documentation SHALL have a page, in English and Spanish, that states what Relevo protects and how, and what it does not protect, including that prompt injection has no complete defence, that code run by the agent in the runner is only partly contained, and that the human review of the pull request is the last barrier.

#### Scenario: What is not protected
- **WHEN** a person reads the page
- **THEN** it names the risks that remain and what reduces each

### Requirement: Every page exists in both languages with the same structure
Every page of the documentation SHALL exist in English and Spanish with the same sections in the same order, the same commands and the same links, and every page SHALL be in the list that the parity test checks.

#### Scenario: A page without its translation
- **WHEN** a page exists in one language only
- **THEN** the test fails and names it

#### Scenario: A page missing from the checked list
- **WHEN** a page exists in `docs/` and is neither in the list that the parity test checks nor in the short list of pages that are English only by decision
- **THEN** the test fails and names it

#### Scenario: A section translated in one language only
- **WHEN** a page has a section in one language that the other language does not have
- **THEN** the parity test fails and names the page

### Requirement: The commands page gives the arguments and an example
For each command the page SHALL give the argument hint of its skill and an example of use.

#### Scenario: Argument of a command
- **WHEN** the skill of `fix` takes `[issue-number] [what is wrong]`
- **THEN** the commands page shows that form and an example

### Requirement: The configuration page covers every setting
The configuration page SHALL mention every setting that `relevo.yml` accepts, the layers of a stack profile, `checks` and what the limits mean with an API key and with a subscription.

#### Scenario: A new setting
- **WHEN** a setting is added to the code
- **THEN** a test fails until the page mentions it

### Requirement: The documentation does not name what does not exist
Every command, label, setting, script and file that a page names SHALL exist in the repository, and this SHALL be tested.

#### Scenario: A removed command
- **WHEN** a page names `/relevo:create`
- **THEN** the test fails

### Requirement: A Get started page takes a newcomer to a merged pull request
The documentation SHALL have a Get started page, in English and Spanish, with numbered steps from installing the plugin to shipping the first pull request. Each step SHALL give the command to run, what the person should see and what to do if they do not, and SHALL link the page that explains it in full. The page SHALL end with what to do next and a table of the problems a newcomer meets. It SHALL give one way to install the plugin, SHALL explain in one plain sentence each technical term the first time it appears, and SHALL say what the build installs and what the project still has to install.

#### Scenario: A step
- **WHEN** a person reads the step that sets the repository up
- **THEN** it gives `/relevo:init`, says what the plan will show and that nothing changes until they agree, and what to do if a tool is missing

#### Scenario: The credential
- **WHEN** a person reaches the step about the model credential
- **THEN** it names the two secrets, says they are created by the person in the repository settings and never written in a file or in the conversation

#### Scenario: A problem
- **WHEN** a newcomer's first build does not start
- **THEN** the table of problems names the likely causes and the fix for each

#### Scenario: One way to install
- **WHEN** a person reads the install step
- **THEN** it shows the two `claude plugin` commands once, run in the project folder with the project scope written out, and the npm command and `relevo` are left to the install page

#### Scenario: A project with dependencies
- **WHEN** a person with a Vue or Laravel project reads the step that builds
- **THEN** it says the build installs the toolchain but not the dependencies, and that the project enables the install of its dependencies in `relevo-go.yml` or QA fails; for Flutter it says nothing more is needed

#### Scenario: A term the newcomer may not know
- **WHEN** the page first uses ruleset, OpenSpec root, milestone, secret or QA
- **THEN** a short sentence in plain words says what it is

#### Scenario: A rare case in the setup step
- **WHEN** the repository has no OpenSpec root, is a free private repository without branch protection, or is not a clone with a GitHub remote
- **THEN** the step stays short and the table of problems says what to do for each

### Requirement: The first page a visitor reads leads to it
The cover and the documentation index SHALL link the Get started page before every other page, and the install page SHALL point to it.

#### Scenario: From the cover
- **WHEN** a visitor opens the README
- **THEN** the first link in the documentation list is Get started

### Requirement: The install page does not contradict the stacks
The install page SHALL NOT say that a stack is the only one when the plugin ships more than one profile.

#### Scenario: Stacks
- **WHEN** the plugin ships the profiles flutter, vue and laravel
- **THEN** the install page names all three

### Requirement: An upgrade page says what to update and in what order
The documentation SHALL have a page `upgrading`, in English and Spanish, that names the three things that carry a version (the plugin on each machine, the pin and text of the workflows, and the plugin the cloud agent loads), the order that avoids breaking a project, how to read the versions in `doctor`, and how `init` updates a workflow. It SHALL state that a newer plugin reads an older `relevo.yml`, and that an older one rejects the keys a newer one adds.

#### Scenario: The order
- **WHEN** a person reads the page
- **THEN** it says to update the plugins first, then the workflows through one pull request to the default branch, then run `init` for the labels and workflows that are new, and only then add the new keys to `relevo.yml`

#### Scenario: The page exists in both languages
- **WHEN** the parity test runs
- **THEN** `docs/upgrading.md` and `docs/upgrading.es.md` exist, have the same sections in the same order and are in the list that the test checks

#### Scenario: The commands it names exist
- **WHEN** the page names a command or a flag
- **THEN** the test that checks the documentation finds it in the code

#### Scenario: A visitor finds it
- **WHEN** a person reads the install page or the README
- **THEN** each links to the upgrade page

### Requirement: The stacks page explains the recommended Flutter skills
The stacks page, in both languages, SHALL say that the default set of official Dart and Flutter skills is recommended and never required, give the command that installs it and where it lands, and say that a plugin installed on a machine does not reach the cloud runner while a committed folder does. It SHALL say that `dev` and `qa` receive the set when it is committed, and how to switch a skill off. It SHALL NOT say that Relevo hands no skill to these agents.

#### Scenario: Routes by tool
- **WHEN** the section on Flutter of the stacks page is read
- **THEN** it gives the `npx skills add flutter/agent-plugins` command with `--agent claude-code`, the one with `--agent universal` for the Antigravity CLI, the settings path of the Antigravity IDE, and the two `claude plugin` commands as an optional extra for working on a machine

#### Scenario: Nothing is required
- **WHEN** the section is read
- **THEN** it says that the Flutter profile works without these skills, that `doctor` reports a missing one as a note, and that `init` offers the install as optional

#### Scenario: Cloud runner
- **WHEN** the section is read
- **THEN** it says that a plugin installed on a machine does not reach the cloud runner and that a skills folder committed to the repository does

#### Scenario: Handed to the agents
- **WHEN** the section is read
- **THEN** it says that `dev` and `qa` receive the skills of the set that are committed, that the others are left out with a note, and that `skills.disable` in `.relevo/stacks/flutter.md` switches one off

#### Scenario: Rules and MCP
- **WHEN** the section is read
- **THEN** it says that the official rules are copied by hand into the project's rules file, and that the plugin of Claude Code brings the Dart MCP server while the Antigravity CLI needs `.agents/mcp_config.json`

#### Scenario: Both languages
- **WHEN** the English and the Spanish stacks pages are compared
- **THEN** both carry the same section with the same commands

### Requirement: The documentation says how building in the session differs from --local
The commands page SHALL compare the two ways to build an issue by hand, `/relevo:go <n>` in a Claude Code session and `/relevo:go <n> --local`, on who builds, the tools, the limits, what the person sees, whose context it uses and where the worktree is, and SHALL give a rule to choose between them. The guide SHALL say which to use by hand and link to that comparison, and the page about where `go` runs SHALL link to it instead of describing the difference again. Both languages SHALL have the same headings, the same commands and the same links.

#### Scenario: Choosing how to build by hand
- **WHEN** a person reads the `go` entry of the commands page
- **THEN** it shows that the session run is built by their own session with its own tools and no cost or turn limit and that `--local` runs a separate process with the closed tool lists and the limits of `relevo.yml`, and says to use the session to watch and step in and `--local` to leave it running under the same limits as the cloud

#### Scenario: Not described as the same
- **WHEN** a page describes `--local`
- **THEN** it does not say it does the same as the session run, because only the worktree is the same

#### Scenario: The guide points to the comparison
- **WHEN** a person reads "Cloud, local or both" in the guide
- **THEN** a bullet says which way to build by hand and links to the comparison in the commands page, in English and in Spanish

### Requirement: The execution page says which branch the cloud reads and where a build starts
The page on where `go` runs SHALL state, in English and Spanish, that a label event runs the workflows of the default branch and reads `relevo.yml` from it, that the branch of a build always starts from `origin/<branches.base>` in the cloud and on a machine whatever the default branch is, and what changes when the base branch is the default branch.

#### Scenario: The default branch is the release branch
- **WHEN** a person whose default branch is `main` and base branch is `dev` reads the page
- **THEN** it says that builds still branch from `dev`, and that a change to `relevo.yml` on `dev` reaches the cloud only after promotion

#### Scenario: The base setting on the configuration page
- **WHEN** a person reads the `branches.base` row of the configuration page
- **THEN** it says that every build branch starts from it and its pull request targets it

### Requirement: Several runners on one machine are explained
The page on self-hosted runners SHALL say, in English and Spanish, what several runners on one machine keep apart (workspace, temporary folder, tool cache, branch) and what they share (the home of the runner's user, package caches, the Docker daemon and the ports of the machine).

#### Scenario: A person registers a second runner
- **WHEN** a person reads the page before adding a second runner to a machine
- **THEN** it lists what each runner keeps for itself and what the runners share, so the person knows what can collide

#### Scenario: A stack that needs fixed ports
- **WHEN** the platform of an issue uses the Supabase stack, whose checks start containers on the machine
- **THEN** the page says that two such builds on one machine can collide and that they should not run at the same time

### Requirement: The number of runners is explained
The page on self-hosted runners SHALL say which jobs run on which runners: every job of the Relevo workflows on `runner.labels`, except the build job on `runner.build_labels` when it is set. It SHALL say that the builds that run at once are at most the smaller of `limits.concurrent_agents` and the free runners that can take a build job, and that when builds share the runners of the other jobs the runners should outnumber `limits.concurrent_agents` so the pull request checks and the other workflows still find one.

#### Scenario: Limit equal to the number of runners
- **WHEN** a person has three runners, the builds share them and `limits.concurrent_agents` is 3
- **THEN** the page tells them that three builds can occupy every runner and hold up the checks and the other workflows

### Requirement: The limit on concurrent agents is stated honestly
The documentation SHALL say that `limits.concurrent_agents` counts the issues labelled `building` when the gates of an issue run, so that on runners where gates run at the same time (two or more runners, or the runners of GitHub) two issues labelled together can both find a free slot and exceed it, and that with a single runner the gates queue and the limit holds.

#### Scenario: Two issues labelled together
- **WHEN** a person reads the page to decide how strictly `limits.concurrent_agents` is kept
- **THEN** it says the limit is not exact when gates overlap, by at most the number of gates that overlap, and that a later evaluation of the queue sees the real count

### Requirement: Runners of one user share what the agent can read
The security page SHALL say that runners registered under one user of the machine share what the agent of any of them can read, including the workspaces of the other runners, and that a user or a container for each runner is the barrier.

#### Scenario: Several runners under one user
- **WHEN** a person reads what a self-hosted runner does not protect
- **THEN** the page says that the agent of one runner can reach the files of the others when they share a user

### Requirement: The stacks page explains how to define your own stack
The stacks page, in both languages, SHALL have a section on a stack that the plugin does not ship. It SHALL name the file `.relevo/stacks/<stack>.md`, give a worked example for Go with the header (commands, tools, generated files) and a short body, say that the file must be committed, say that the build in the cloud needs a step of `relevo-go.yml` guarded by the name of the stack, and say that `doctor` warns about each of these. It SHALL NOT say that the plugin ships a profile for that stack.

#### Scenario: The section on your own stack
- **WHEN** the stacks page is read
- **THEN** it explains the file, shows a Go profile with `analyze`, `test` and `format`, names the cloud step and says to commit the file

#### Scenario: Both languages agree
- **WHEN** the English and the Spanish stacks pages are compared
- **THEN** both have the section, the same example and the same commands

### Requirement: The execution page says how to start worktrees from the base branch
The page on where `go` runs SHALL say, in English and Spanish, that the Worktree button of Claude Code branches from the remote's default branch and cannot be given a branch name, and SHALL give, as an optional recipe, a `WorktreeCreate` hook that fetches `origin/<base>` and creates the worktree from it. It SHALL say that the hook replaces the default creation, so that `.worktreeinclude` and the branch prefix of the app no longer apply, and that `/relevo:init` does not install it.

#### Scenario: Work happens on a base branch that is not the default
- **WHEN** a person whose default branch is `main` and base branch is `dev` reads the page
- **THEN** it says that the button starts from `main`, shows the hook that starts from `dev`, and says what the hook gives up

#### Scenario: Not described as part of Relevo
- **WHEN** a person reads the recipe
- **THEN** it says that it is optional, that Relevo does not install it, and that `go` builds from `origin/<branches.base>` with or without it

### Requirement: The execution page says review, ship and fix can run in a worktree
The page SHALL say, in English and Spanish, that `review`, `ship` and `fix` also run in a worktree the person opened, that a branch held by another worktree stops them with a message that names it, and that a runner registered under the user of the person shares its home with that user's interactive sessions.

#### Scenario: A person runs review from the Worktree button
- **WHEN** a person reads the page before running `review` or `ship` in a worktree
- **THEN** it says that the local tidy of `review` and `ship` is skipped there and that the worktree stays on its branch

#### Scenario: A runner under the person's own user
- **WHEN** a person reads the page before registering a runner under their own user
- **THEN** it says that the runner shares `~/.claude` with their interactive sessions

### Requirement: The stacks page explains the Laravel skills
The stacks page, in both languages, SHALL give the Laravel Boost commands, say that Boost chooses skills from `composer.json` and that `--skills` installs neither guidelines nor the MCP server, say that the generated skills must be committed even though Laravel allows ignoring them, and name the two skills the profile uses.

#### Scenario: Laravel
- **WHEN** the section on Laravel of the stacks page is read
- **THEN** it gives `composer require laravel/boost --dev` and `php artisan boost:install --skills --no-interaction` run from the folder of the platform, says to commit `.claude/skills/`, `boost.json`, `composer.json` and `composer.lock`, and names `laravel-best-practices` and `testing-best-practices`

#### Scenario: Skills of other packages
- **WHEN** the section is read
- **THEN** it says that Boost installs skills for the packages the project uses and that a project lists those it wants under `skills` in `.relevo/stacks/laravel.md`

#### Scenario: Switch off
- **WHEN** the section is read
- **THEN** it says to name a skill under `skills.disable` in `.relevo/stacks/laravel.md` to switch it off

### Requirement: The stacks page explains the Vue skills
The stacks page, in both languages, SHALL say that Vue publishes no official skills, that the two offered come from a community project that calls itself an early experiment, give their install command, and say that the profile uses them only when installed and how to switch one off.

#### Scenario: Vue
- **WHEN** the section on Vue of the stacks page is read
- **THEN** it says that Vue publishes no skills, that `vuejs-ai/skills` is a community project that calls itself an early experiment, gives the install command, and says that `dev` and `qa` use `vue-best-practices` and `vue-testing-best-practices` only when installed

#### Scenario: Switch off
- **WHEN** the section is read
- **THEN** it says to name a skill under `skills.disable` in `.relevo/stacks/vue.md` to switch it off

#### Scenario: Both languages
- **WHEN** the English and the Spanish stacks pages are compared
- **THEN** both carry the same sections with the same commands

### Requirement: The stacks page tells a required skill from a recommended one
The stacks page, in both languages, SHALL say that a skill under `requires_skills` is required and that `doctor` fails when it is missing, that a skill listed under `skills` is given to a role, and that a recommended skill only produces a note. It SHALL say that a stack can use both, and give `supabase` as the example.

#### Scenario: Difference
- **WHEN** the section on skills of the stacks page is read
- **THEN** it says that a required skill missing is a failure, that a recommended one missing is a note, and that a skill can be both required and listed for a role

### Requirement: A page states a rule once
A page of the documentation SHALL NOT repeat the same bullet. A repeated bullet SHALL be removed and the page keeps the place where it belongs.

#### Scenario: Commands that do not rewrite code
- **WHEN** the stacks page is read in either language
- **THEN** the sentence that the commands QA runs never rewrite the code appears once

### Requirement: The documentation describes the checks before the agent, the new reasons and the records
The guide, the issue format, the execution page and the security page SHALL describe the checks that run before the agent, the reasons `inputs` and `policy`, the `External inputs` section, the classes of QA findings, the handling of a conflict in `review` and the records of phases and outcome classes, in English and Spanish. They SHALL state that these checks are not a security control.

#### Scenario: A reader looks for why an issue went back
- **WHEN** a person reads the guide after an issue went to `needs-spec` with the reason `inputs` or `policy`
- **THEN** the guide says what each reason means and what to do

#### Scenario: Both languages
- **WHEN** a page gains a section about these checks
- **THEN** its Spanish page gains the same section with the same structure

#### Scenario: The security page
- **WHEN** a person reads the security page
- **THEN** it says that the guards remain the enforcement and that the checks before the agent only save cost

### Requirement: The documentation describes the interface step, the rules and the keys
The guide, the commands page, the issue format, the stacks page and the configuration page SHALL describe the interface step of `think`, the previews and their check, the rules and how a repository adds to them, the keys of `design.system`, the reading of the tokens and what it cannot resolve, and the vague-word warning, in English and Spanish.

#### Scenario: A reader looks for how to get a preview
- **WHEN** a person reads the commands page for `think`
- **THEN** it says when the interface step runs, that previews are written outside the repository after a yes, and what the check reports

#### Scenario: Both languages
- **WHEN** a page gains a section about these parts
- **THEN** its Spanish page gains the same section with the same structure

### Requirement: The external design skills that were evaluated are listed, and none is recommended by default
The documentation SHALL list the design skills that were evaluated, with the date they were read, the licence they state, the role each suits and the cost of loading it, and SHALL say that none is recommended by default and that `init` installs none. It SHALL say that a design skill with an optional hook edits a settings file, which is a protected path in an unattended run.

#### Scenario: A reader considers a skill
- **WHEN** a person reads the list
- **THEN** each skill has its date, licence, role and cost, and the page says how to add one to a role

#### Scenario: Init
- **WHEN** `init` runs
- **THEN** it installs none of these skills and offers none by default

### Requirement: The documentation describes the gate, the lenses and the settings
The guide, the configuration page, the stacks page, the execution page and the security page SHALL describe the gate and its receipt, the four lenses and what each owns, the blocking rule over the attempts, the advisory notes, the settings of model and effort with their defaults and their cost, and what is not applied with Antigravity, in English and Spanish.

#### Scenario: A reader looks for why a build was rejected
- **WHEN** a person reads the guide after a rejection
- **THEN** it says which lens or the gate can reject, and what each means

#### Scenario: A reader changes a model
- **WHEN** a person reads the configuration page
- **THEN** it lists the keys, the defaults and how to set each lens to the model that QA used before

#### Scenario: Both languages
- **WHEN** a page gains a section about these parts
- **THEN** its Spanish page gains the same section with the same structure

### Requirement: The evaluation is recorded on a dated page
The documentation SHALL have a page with the result of each run of the evaluation, with its date, the lenses, the defects and the good variants, what was found and flagged, and the cost, and SHALL say which default was kept or changed because of it.

#### Scenario: A default changes
- **WHEN** a default model or effort changes
- **THEN** the page records the evaluation that justified it

### Requirement: The release notes say that the cost of QA changes
The notes of the release that introduces the lenses SHALL say that two lenses use the stronger model by default, and how to keep the cost of QA as it was.

#### Scenario: The release notes
- **WHEN** a person reads the notes of that release
- **THEN** they say which lenses use the stronger model and which settings restore the previous cost

### Requirement: The full output option is documented with its risk
The security, configuration and execution pages SHALL describe `run.full_output`, the `full_output` input of the manual start, what is printed and saved with the option on and off, that the rendering appears after the agent step and not while it runs, that the redactor can miss a secret it does not know, that the option is off by default and refused for `trust: public`, and how long the summary is kept. The Spanish pages SHALL carry the same headings and commands. `action-parameters.md` SHALL say that the template never sets `show_full_output` and why.

#### Scenario: Pages agree
- **WHEN** the English and Spanish pages are compared
- **THEN** they name the same setting, input and limits

### Requirement: The documentation explains shared files and integration
The configuration page, the guide and the execution page SHALL describe how the queue holds issues that name the same file, the bound on that wait, the settings `queue.append_only`, `integration.generated`, `integration.regenerate` and `limits.shared_file_wait_hours`, and the integration of the base branch before the hand-off, in English and in Spanish.

#### Scenario: Every page has both languages
- **WHEN** a page that describes the new behaviour exists in English
- **THEN** its Spanish counterpart describes the same behaviour and the same setting names

#### Scenario: The settings table lists the new keys
- **WHEN** the configuration page lists the settings
- **THEN** the four new keys appear with their type and default

### Requirement: The documentation explains the share of the main agent
The execution page SHALL explain, in English and in Spanish, the line of the digest about the main agent: that its figures come from the agents listed in the usage comment of each run, which runs are counted, that a share above half is a prompt to decide and not a decision, and that the runner counts only the turns of the main agent against `limits.run_max_turns`.

#### Scenario: Both languages
- **WHEN** the English page describes the line
- **THEN** the Spanish page describes the same line with the same figures and the same setting names

#### Scenario: The decision is named
- **WHEN** a reader looks for what to do when the share is above half
- **THEN** the page names the three options (a cheaper model for the orchestrator, fewer turns, leaving it) and says that none is applied automatically

### Requirement: The guide tells the approval from the build request
The guide SHALL say that `ready` approves an issue and starts nothing, that the `go` label asks the cloud to build it and the `go` command builds it on a machine, and what the `local` label marks. It SHALL describe the path for three kinds of user: one person who writes and builds, a team that builds in the cloud, and a team with machines only. It SHALL say what a draft is and how one becomes an approved issue with `think` and `issue`.

#### Scenario: One person
- **WHEN** a person who writes and builds alone reads the guide
- **THEN** it says to answer "`ready` and `go`" in `issue`, or to run `/relevo:go <n>` after approving, and that one step is enough

#### Scenario: Machines only
- **WHEN** a team without the `go` workflow reads the guide
- **THEN** it says that the `go` label has no effect there and that an approved issue is built with `/relevo:go <n>`

#### Scenario: Upgrading
- **WHEN** a person who used an earlier version reads the guide
- **THEN** it says that `ready` no longer starts a build, and gives the steps of the migration

### Requirement: The guide says what each way to build shows, costs and limits
The page on where `go` runs SHALL compare the cloud build, the local build and the interactive build: what a person sees while each runs, which limits each has, and what each spends. It SHALL give the command that prints the progress of a build on a machine, and SHALL say that an interactive build has no hard limit of turns or cost.

#### Scenario: Choosing how to build on a machine
- **WHEN** a person wants to watch a build and to bound what it spends
- **THEN** the page points to the local build and to the command that prints its progress

#### Scenario: Interactive build
- **WHEN** a person reads about the interactive build
- **THEN** the page says that it shows its subagents, runs on the model and the context of the session, and is not cut by a turn or cost limit

#### Scenario: Permission prompts
- **WHEN** a person asks why an interactive build stops to ask before each command
- **THEN** the page says whether the skill allows its own tools and, if it does not, how to allow them by hand

### Requirement: The limit of a shared machine is explained
The page on self-hosted runners SHALL say that `limits.concurrent_agents` limits the builds of one repository, that nothing limits builds across repositories except the number of runners that can take a build job, and how to give builds their own runners with `runner.build_labels`. It SHALL say that runners on one machine share its memory and processors whatever their labels, and that the build runner of an Antigravity build must be Linux x86-64.

#### Scenario: One server, several repositories
- **WHEN** a person has four runners on one server that every repository uses
- **THEN** the page says that four builds can start at once there, and how to label one runner for builds so that only one does

#### Scenario: Light jobs on the runners of GitHub
- **WHEN** a person wants their server to do nothing but build
- **THEN** the page says to leave `runner.labels` unset and to name the server only in `runner.build_labels`

#### Scenario: The checks of the project
- **WHEN** a person asks how to keep their pull request checks from waiting behind a build
- **THEN** the page says that those workflows are the project's, and to give them labels that the build job does not use

### Requirement: The documentation tells resume, retry and fix apart
The pages that describe `go`, the commands and the failure comments, in English and in Spanish, SHALL present `--resume`, `--retry` and `fix` as three different things, say what each does with the branch, and say how a person starts over when a branch exists. `GLOSSARY.md` SHALL define the three terms and the words to avoid.

#### Scenario: A person reads the commands page
- **WHEN** a person looks for what to run after a build stopped at a limit
- **THEN** the page names `--resume`, says that it keeps the branch, and says that `--retry` starts from the beginning and asks once before it deletes a branch, and that `go` with no flag chooses

#### Scenario: Both languages
- **WHEN** one language has the section on resume
- **THEN** the other has it too, and the structure test fails when one lacks it

#### Scenario: The glossary
- **WHEN** `GLOSSARY.md` is read
- **THEN** it defines resume, retry and fix, each with the words to avoid, and holds no implementation detail

### Requirement: The cover says what Relevo is before explaining it
The cover, in both languages, SHALL open with the logo, a headline about what the person gains, a line that calls Relevo an AI agent orchestrator from issue to merge, and the demo of a session, which says that it is simulated. The install commands SHALL come before the first section heading, followed by the instruction to restart Claude Code and run `/relevo:doctor`.

#### Scenario: A visitor wants to install
- **WHEN** a person opens the README
- **THEN** the two `claude plugin` commands appear before any `##` heading

#### Scenario: A visitor asks what it is
- **WHEN** a person reads the lines above the install commands
- **THEN** they name an AI agent orchestrator that goes from issue to merge

### Requirement: The cover claims only what the repository records
The cover SHALL NOT call Relevo early development, and SHALL say that it is in use on real projects and that configuration and commands can change before 1.0. Each usage figure on the cover SHALL be recorded in the pilot findings with its date and how it was counted, and the cover SHALL link that record.

#### Scenario: A figure
- **WHEN** the cover gives a number of merged pull requests or lines of code
- **THEN** the pilot findings hold the number, the date and the counting rule

#### Scenario: Status
- **WHEN** a person reads the status line
- **THEN** it says in use on real projects, links the changelog for breaking changes and does not say early development

#### Scenario: Where code goes
- **WHEN** a person reads the FAQ entry on whether their code leaves their infrastructure
- **THEN** it says that the code the agent reads is sent to the model provider, also with an own runner

### Requirement: Published usage evidence names no private project
The cover and the pilot findings entry about usage SHALL NOT name a private project, client, organisation, repository, person or runner label.

#### Scenario: The usage record
- **WHEN** the entry describes the projects that were measured
- **THEN** it gives their number, stacks and size only

### Requirement: The cover does not advertise what was not tried end to end
The cover SHALL NOT present Antigravity as a supported way to build. The install page and the security page SHALL keep describing it with what was and was not tried.

#### Scenario: Antigravity
- **WHEN** a person reads the README
- **THEN** Antigravity is not named, and the install page still describes `relevo init`

### Requirement: The cover shows the handoffs and keeps the command table
The cover SHALL show the three handoffs (`think`, `go`, `review`), each with its state picture, and SHALL keep the table of the seven commands of the flow, with the explanation of the logo, in a collapsed section near the end whose title says that it holds the commands.

#### Scenario: Looking for a command
- **WHEN** a person opens the section titled with the meaning of the logo and its commands
- **THEN** the table lists the seven commands in order and the page names `status` and `doctor`

### Requirement: The cover follows the brand
Every logo and picture of the cover SHALL be black on light or white on dark, with a variant for each theme, and the logo files SHALL be those of the brand folder, unchanged.

#### Scenario: Dark theme
- **WHEN** the README is read with a dark theme
- **THEN** each picture has a source for it

### Requirement: The package describes itself as the cover does
The descriptions of `package.json`, of the plugin manifest and of the marketplace entry SHALL call Relevo an AI agent orchestrator from issue to merge.

#### Scenario: The three descriptions
- **WHEN** the three files are read
- **THEN** each description holds the same words about what Relevo is

### Requirement: The cover shows what each QA agent looks for
Before the section about the queue, the cover SHALL have a section whose title says that Relevo catches mistakes before the person tests, with a picture of the flow that has one card for each QA agent the plugin ships and what it looks for, and an alternative text that names them. It SHALL say that these agents did not write the code, that the project's checks run first and that what blocks is fixed and reviewed again.

#### Scenario: A visitor asks what Relevo catches
- **WHEN** a person reads the section
- **THEN** the picture shows spec, security, code, bugs and interface with what each hunts

#### Scenario: A new agent
- **WHEN** a QA agent is added to the plugin
- **THEN** a test fails until the pictures of both covers show it

### Requirement: The cover does not overstate what a QA agent does
The section SHALL say that the interface agent runs when there are screens and that the bugs agent advises unless the project turns its blocking on. It SHALL NOT say that every finding is fixed, nor that Relevo prevents all mistakes.

#### Scenario: The bugs agent
- **WHEN** a person reads the note under the picture
- **THEN** it says that bugs advises, or blocks if turned on

### Requirement: The documentation says to run one command per conversation
The guide and the commands page SHALL each hold the paragraph below, word for word, in English, and the commands page SHALL have it next to the comparison between `go` in a session and `--local`: "**One conversation per command.** Every turn of a conversation sends again everything said before it, so the longer a conversation is, the more tokens each step costs. Run each Relevo command in a new conversation: the issue, its branch and its comments hold what the next command needs. The one step that depends on the conversation is `think` followed by `issue`: save the agreement when `think` offers it, then run `/relevo:issue <path>`."

The Spanish pages SHALL each hold this one, word for word, in the same place: "**Una conversación por comando.** Cada turno de una conversación vuelve a enviar todo lo dicho antes, así que cuanto más larga es, más tokens cuesta cada paso. Ejecuta cada comando de Relevo en una conversación nueva: el issue, su rama y sus comentarios guardan lo que necesita el siguiente. El único paso que depende de la conversación es `think` seguido de `issue`: guarda el acuerdo cuando `think` lo ofrezca y luego ejecuta `/relevo:issue <ruta>`."

#### Scenario: English pages
- **WHEN** a person reads the guide or the commands page in English
- **THEN** each holds the English paragraph, and the commands page has it next to the comparison

#### Scenario: Spanish pages
- **WHEN** a person reads the same two pages in Spanish
- **THEN** each holds the Spanish paragraph in the same place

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

### Requirement: The documentation installs Relevo for Antigravity
The README and the install page, in English and Spanish, SHALL give the Antigravity installation next to the Claude Code one, with the `relevo install` / `relevo init --tools antigravity` command, and SHALL warn that installing the repository URL with `agy plugin install` does not work and say what to run instead.

#### Scenario: A person without Claude Code
- **WHEN** a person who uses only Antigravity reads `README.md` or `docs/install.md`
- **THEN** they find one command that installs Relevo for Antigravity, the next step `/relevo:doctor`, and the warning against a raw `agy plugin install <url>`

### Requirement: The documentation describes Claude Code and Antigravity together
The configuration and execution pages, in English and Spanish, SHALL describe the Gemini 4 defaults of Antigravity, the `agents.main`, `agents.claude` and `agents.antigravity` blocks, that `limits.run_max_cost` and `limits.run_max_tokens` can coexist with the one of `agent.build` required, and `/relevo:go <n> --local --agent`. No page SHALL say that a limit is refused with the other agent.

#### Scenario: A dual-tool team
- **WHEN** a person reads `docs/configuration.md` and `docs/execution.md`
- **THEN** they learn how to declare both tools in one `relevo.yml` and how to build locally with the other tool without editing it

#### Scenario: A stale statement
- **WHEN** a page says that `limits.run_max_tokens` is refused with `claude`, or that `limits.run_max_cost` is refused with `antigravity`
- **THEN** the documentation check fails and names the page

### Requirement: The Antigravity guarantees are recorded from live runs
`docs/pilot-findings.md` SHALL record a full local and a full cloud Antigravity build on `agy 1.5.18` with the Gemini 4 defaults (turns, tokens, parallel QA lenses, the run-time hook and the usage comment), and the security page SHALL state for Antigravity only the controls those runs or the tests verified.

#### Scenario: A claim without a run
- **WHEN** a control of Antigravity was not exercised in a live run or a test
- **THEN** the security page does not claim it, and the pilot findings say it was not exercised

### Requirement: The starting context of the agents is recorded
`docs/pilot-findings.md` SHALL record, dated, how many tokens each agent of Relevo starts with before it reads anything of the change, how that was measured and in which environment, the tokens of each part that could be told apart, and what, if anything, is worth changing. It SHALL give only measured figures and SHALL name no real project, client, person or identifying detail.

#### Scenario: The investigation ends
- **WHEN** a person reads the record
- **THEN** it says how many tokens each agent starts with, how it was measured, and how many belong to the tools, the skills, the project files and the instructions of the agent, and to any other part that could be told apart

#### Scenario: A part is a candidate to be reduced
- **WHEN** the record names a part as a candidate to be reduced
- **THEN** it says the saving measured and what could stop working without it

#### Scenario: Part of the context cannot be attributed
- **WHEN** some tokens cannot be attributed to a cause
- **THEN** the record reports them as unexplained, with their size, and gives no guessed cause

#### Scenario: Closing tools saves nothing measurable
- **WHEN** closing the tools of an agent saves nothing measurable
- **THEN** the record says so

### Requirement: The trial of the tool lists is recorded
`docs/pilot-findings.md` SHALL record, dated, the starting tokens of each agent in a cloud build without the lists and in one with them, run the same day on the same issue, the result of the lens evaluation and of the builds, and which tools were left in or taken out of the lists and why. It SHALL give only measured figures and SHALL name no real project, client, person or identifying detail.

#### Scenario: The tests end
- **WHEN** a person reads the record
- **THEN** it gives the tokens of each agent, the result of the evaluation and of the builds, and the tools applied

#### Scenario: A loss with an identified tool
- **WHEN** a defect is missed, a good variant is flagged or a build does not end `built`, and the tool that causes it is identified
- **THEN** that tool is taken out of the list, the test is repeated and the record says so

#### Scenario: A loss with no identified cause
- **WHEN** something is lost and its cause cannot be identified
- **THEN** no list is applied and the record gives the result

#### Scenario: The cloud shows no saving
- **WHEN** the agents that ran do not start with fewer tokens than in the reference build
- **THEN** the lists are not applied and the record says so

#### Scenario: A smaller saving than the controlled one
- **WHEN** the cloud saving is smaller than the one of the controlled run
- **THEN** the lists are applied and the record gives the real figure

### Requirement: The one-agent comparison is recorded
`docs/lens-evaluation.md` and `docs/lens-evaluation.es.md` SHALL record, dated 2026-12-13, the comparison of one QA agent with the five lenses: its figures for each side, the rule fixed before the run, its outcome, why the single agent failed, the good variants that the lenses rejected and the limits of the run. They SHALL give no time figure for it and SHALL name no local path, account or private project.

#### Scenario: The figures
- **WHEN** a person reads the lens evaluation page
- **THEN** a section dated 2026-12-13 gives, for the five lenses and for the single agent with `sonnet` and with `opus`, both at `high` effort, the defects found, the wrong categories, the good variants flagged, in total and per category, the cut calls, the cost and the cost difference against the lenses

#### Scenario: The decision
- **WHEN** a person reads that section
- **THEN** it states the rule (100 % of the defects with the right category, no more good variants flagged than the lenses, at least 30 % cheaper), that neither model passes and that the lenses stay

#### Scenario: Why the single agent failed
- **WHEN** a person reads why the single agent failed
- **THEN** it says that both models found the defect of `code/flutter/state-update-after-await` and tagged it `bugs` with the label `PLAUSIBLE` instead of `code`, and that with the default `advisory` mode of `bugs` such a finding is a note that does not block

#### Scenario: The rejected good variants
- **WHEN** a person reads about the good variants
- **THEN** it says, as a finding of its own, that the lenses rejected 7 of the 15 good variants with 10 rejections by single lenses, names each case with the lenses that rejected it, and says that the rejections were not classified as faults of the agent or of the case

#### Scenario: The limits of the run
- **WHEN** a person reads what the run does not show
- **THEN** it says that the seeded cases are isolated and easier than a real diff, that the comparison ran once with repeats only for unexpected results, that the times are not reliable because the computer was suspended, that the cost is the notional figure of a subscription run (7.18 USD estimated, 41.68 USD for the three sides) and that the run stopped at usage limits and was resumed, reusing the finished calls

#### Scenario: The older text
- **WHEN** a person reads the rest of the page
- **THEN** no sentence says that the single agent was never measured, the section about the single-agent mode points to the recorded result, and the earlier sections keep their figures and their threshold

### Requirement: The lens evaluation pages describe the inputs of a run
`docs/lens-evaluation.md` and `docs/lens-evaluation.es.md` SHALL describe the stack profile sections the reviewers receive, the priority rule of the single agent, `--single-model` and the two `code` cases added with them, and SHALL say that the run of 2026-12-13 gave no reviewer a stack profile section.

#### Scenario: A person reads either page
- **WHEN** a person reads the lens evaluation page in English or in Spanish
- **THEN** it describes those four things and says what the run of 2026-12-13 did not give

### Requirement: The pages describe turning the turn and cost limits off
The configuration, execution, security and commands pages, in English and Spanish, SHALL describe `none` in `limits.run_max_turns` and `limits.run_max_cost` (what it means, that the time limit and `limits.run_max_tokens` stay, that the defaults do not change, and the init question), and SHALL NOT say that every unattended run has a cost limit or a turn limit without saying that both can be turned off.

#### Scenario: A page still says every run has a limit
- **WHEN** a page says that every unattended run has a cost limit or a turn limit
- **THEN** it also says that both can be set to `none`

#### Scenario: Both languages
- **WHEN** the English page describes `none`
- **THEN** the Spanish page says the same
