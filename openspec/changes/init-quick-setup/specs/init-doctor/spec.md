## MODIFIED Requirements

### Requirement: Init sets up the repository
`init` SHALL: detect the repository, provider and stack; in the quick setup ask only to confirm the detected stack and take the other values by default (see "The quick setup asks one confirmation"), and in `--full` ask for the platforms (name, stack, path and, where the stack has them, targets), team members, spec writer, review mode and language; write `relevo.yml` with `platforms`; create the lifecycle labels, including the `ship` label; create the base branch if missing; configure branch protection and secret scanning; add the workflows (`go`, queue, ship, and the daily digest only when `digest.issue` is set); add the evidence directory to the ignore file; offer a commented `.relevo/stacks/<stack>.md`, which it creates but does not commit and leaves for the person to commit with the other new files; and run `doctor`.

#### Scenario: Fresh repository
- **WHEN** `init` runs on a repository with none of the above
- **THEN** all items are created and `doctor` reports success

#### Scenario: Monorepo
- **WHEN** the person names two platforms with different stacks and paths
- **THEN** `relevo.yml` has both entries and `doctor` checks the tools of both

#### Scenario: Existing legacy configuration
- **WHEN** `init` runs where `relevo.yml` has `platform: flutter-android`
- **THEN** it keeps the setting as it is and changes nothing in it unless the person asks

#### Scenario: Profile file of the repository
- **WHEN** the person asks for a profile file for stack `flutter`
- **THEN** the plan line says `.relevo/stacks/flutter.md` is created and left for the person to commit, `init` does not commit it, and the report lists it among the new files to commit and push

#### Scenario: Local-only setup keeps the ship workflow
- **WHEN** the person chooses that `go` runs only on each person's machine
- **THEN** the ship workflow is still added, because it needs no model credential

#### Scenario: Digest added when digest.issue is set
- **WHEN** `init` runs, `digest.issue` is set and the repository has no `relevo-digest.yml`
- **THEN** `init` lists the task to add the digest workflow

#### Scenario: Digest not added without digest.issue
- **WHEN** `init` runs, `digest.issue` is not set and the repository has no `relevo-digest.yml`
- **THEN** `init` lists no task for the digest workflow and does not add it

#### Scenario: Existing digest without digest.issue
- **WHEN** `init` runs, `digest.issue` is not set and the repository has `relevo-digest.yml`
- **THEN** `init` lists a manual task saying the digest workflow is not needed without `digest.issue`, that the person can delete the file or set `digest.issue` to keep it, and deletes nothing

#### Scenario: Existing digest with digest.issue
- **WHEN** `init` runs, `digest.issue` is set and the repository has `relevo-digest.yml`
- **THEN** `init` checks and updates the file as for any workflow, keeping the changes of the person

#### Scenario: New relevo.yml
- **WHEN** `init` writes a new `relevo.yml` with no `digest.issue`
- **THEN** the digest workflow is not added, whether builds run in the cloud or on machines

### Requirement: Init asks for the linked repositories
`init --full` SHALL ask which repositories this one depends on, write `links`, and remind the person to create the read-only secret with read access to issues, pull requests and contents, without reading or writing it.

#### Scenario: Front and back
- **WHEN** `init --full` runs and the person names `acme/api`
- **THEN** `relevo.yml` has `links: [acme/api]` and `init` shows what token to create, with read access to issues, pull requests and contents

#### Scenario: Quick setup
- **WHEN** the quick setup runs
- **THEN** it asks nothing about linked repositories and writes no `links`

### Requirement: Init asks for the build runner
When the person says the repository uses a self-hosted runner, `init --full` SHALL also ask whether the builds have runners of their own. On a yes it SHALL write `runner.build_labels` into `relevo.yml` and into the `runs-on` of the build job of the `go` workflow, and of no other job. It SHALL keep that `runs-on` when it rewrites the workflow.

#### Scenario: Builds with their own runner
- **WHEN** the person gives `[self-hosted, linux]` for the workflows and `[self-hosted, relevo-build]` for the builds
- **THEN** `relevo.yml` has both settings, the build job of `relevo-go.yml` runs on `[self-hosted, relevo-build]`, and every other job of every Relevo workflow runs on `[self-hosted, linux]`

#### Scenario: No separate runner
- **WHEN** the person says the builds share the runners
- **THEN** `relevo.yml` has no `runner.build_labels` and every job runs on `runner.labels`

#### Scenario: Regenerating the go workflow
- **WHEN** `init` rewrites `relevo-go.yml` in a repository that sets `runner.build_labels`
- **THEN** the build job runs on those labels and the other jobs on `runner.labels`

### Requirement: Init asks where go runs and with which credential
`init --full` SHALL ask whether `go` builds in the cloud, on each person's machine or both (default both) and, for the cloud, with an API key or a subscription token. It SHALL generate the `go` workflow with the credential line for the chosen mode, install no `go` and queue workflows for a local-only setup, set `limits.concurrent_agents` to 1 for a subscription, and remind the person to create the secret without reading it.

#### Scenario: Subscription in the cloud
- **WHEN** the person chooses the cloud with a subscription token
- **THEN** the workflow uses `claude_code_oauth_token`, `concurrent_agents` is 1, and `init` shows how to create the token and store it as `CLAUDE_CODE_OAUTH_TOKEN`

#### Scenario: Local only
- **WHEN** the person chooses their own machines
- **THEN** `go` and queue workflows are not added, and the plan says to run `/relevo:go <n>` or `go-local.mjs <n>`

#### Scenario: Default
- **WHEN** the person gives no answer
- **THEN** both is used, and the credential is taken from the secret that exists, or is an API key when that does not decide it

#### Scenario: Quick setup
- **WHEN** the quick setup runs
- **THEN** it asks neither where `go` builds nor the credential, takes both and the credential from the secret that exists (an API key when that does not decide it), and the summary says so

### Requirement: Init asks whether runs have limits
`/relevo:init --full` SHALL ask one question, with limits or without limit, that decides `limits.run_max_turns` and, with `claude`, `limits.run_max_cost` together, and SHALL say that without limit only the time limit and the quota of the account stop a run. "With limits" keeps the turn limit at 100 and asks for the cost limit as before; "without limit" writes `none` in those settings and the file validates.

#### Scenario: Question and wording
- **WHEN** `/relevo:init --full` creates `relevo.yml`
- **THEN** it asks one question, with limits or without limit, and says that without limit only the time limit and the quota of the account stop a run

#### Scenario: With limits
- **WHEN** the person answers "with limits" with `claude`
- **THEN** it asks for the cost limit as it does today, and the turn limit is 100

#### Scenario: Without limit
- **WHEN** the person answers "without limit"
- **THEN** the new `relevo.yml` has `none` in `limits.run_max_turns` and, with `claude`, in `limits.run_max_cost`, and it validates

### Requirement: Init suggests the answer by credential and leaves an existing file alone
`/relevo:init --full` SHALL suggest "without limit" when the credential is a subscription token, and "with limits" when it is an API key or when it cannot know the credential (for example `--local`); the person confirms or changes it. When `relevo.yml` already exists, it SHALL NOT change its limits.

#### Scenario: Subscription token
- **WHEN** the question is asked and the credential is a subscription token
- **THEN** it suggests "without limit" and the person confirms or changes it

#### Scenario: API key
- **WHEN** the question is asked and the credential is an API key
- **THEN** it suggests "with limits"

#### Scenario: Credential unknown
- **WHEN** `/relevo:init` cannot know the credential, for example with `--local`
- **THEN** it suggests "with limits"

#### Scenario: Existing relevo.yml
- **WHEN** `/relevo:init` runs again on a project that has `relevo.yml`
- **THEN** the limits in that file are not changed

#### Scenario: Quick setup applies the suggestion without asking
- **WHEN** the quick setup creates `relevo.yml`
- **THEN** it writes 100 turns and 5 USD with an API key, or `none` with `concurrent_agents: 1` with a subscription token, without asking

### Requirement: Init shows a plan first
`init` SHALL show the full list of changes it intends to make and apply them only after the person confirms. The quick setup SHALL show it as one short summary and take one yes; `--full` keeps the plan and its confirmation.

#### Scenario: Plan before changes
- **WHEN** `init` runs
- **THEN** it lists the files, labels, branches, rulesets and workflows it will create or change, and waits for confirmation

#### Scenario: One summary
- **WHEN** the quick setup has the confirmed stack
- **THEN** it shows one short summary that names the platforms, the files it creates, the installs with their exact commands, the commit and the push to the default branch, the branch rules, every write outside the repository and the read denials of restricted files, and waits for one yes

### Requirement: Installing dependencies is explicit
`init` MAY offer to install a missing dependency, but SHALL do so only after the person confirms the exact command, and SHALL NOT install anything silently. In the quick setup the summary names every install with its exact command and the one yes covers them; `--full` asks for a yes to each. Relevo SHALL NOT bundle or copy third-party tools into its own repository. When the dependency is the `openspec-explore` skill, the offer SHALL say where the command writes it, so that the yes is given knowing that on OpenSpec 2.x it writes outside the repository.

#### Scenario: One yes in the quick setup
- **WHEN** the quick setup finds OpenSpec missing and OpenSpec 2.x would write the skill outside the repository
- **THEN** the summary names the install, its command and `~/.agents/skills`, and the single yes covers it

#### Scenario: Offer to install
- **WHEN** `init` finds OpenSpec missing
- **THEN** it shows the command, asks for confirmation, and runs it only on a yes

#### Scenario: Declined
- **WHEN** the person declines
- **THEN** `init` continues, marks the dependency as missing, and `go` and `ship` refuse to run until it is installed

#### Scenario: Offer to install the OpenSpec skill
- **WHEN** `init` or `init --local` finds `openspec-explore` missing
- **THEN** the offer shows `openspec init` and says where the skill will be written, for OpenSpec 1.x and for 2.x, before it asks for the yes


## ADDED Requirements

### Requirement: The quick setup asks one confirmation
`/relevo:init` without `--full` SHALL detect the stack from the project files and ask only to confirm it. It SHALL ask nothing about roles, review mode, language, limits, where `go` builds, runners, linked repositories or the agent. `/relevo:init --full` SHALL keep every question of the former `init`.

#### Scenario: One shipped stack detected
- **WHEN** `/relevo:init` runs with no valid `relevo.yml` and one stack that Relevo ships is detected
- **THEN** it asks only "This project is Flutter, is that right?"

#### Scenario: Another stack detected
- **WHEN** no shipped stack is detected and `pyproject.toml`, `go.mod`, `Cargo.toml`, `Gemfile` or `pom.xml` exists
- **THEN** it asks "I detect Python, is that right?" and on a yes proposes `.relevo/stacks/<stack>.md` with `analyze` and `test` commented for the person to write

#### Scenario: Nothing detected
- **WHEN** no stack is detected
- **THEN** it asks what the project is

#### Scenario: Several stacks in different folders
- **WHEN** `app/` is Flutter and `backend/` is Supabase
- **THEN** it shows the platforms with their folders and asks one yes for the whole list

#### Scenario: Valid relevo.yml
- **WHEN** a valid `relevo.yml` exists
- **THEN** nothing is asked and `init` plans only what differs

### Requirement: The quick setup takes defaults and lists them
The quick setup SHALL write `team.members: []`, `team.spec_writer: null`, `review.mode: none`, `language` as the language the person writes in and the agent `claude`, with limits of 100 turns and 5 USD for an API key, or `none` with `concurrent_agents: 1` for a subscription token. It SHALL end with an "Assumed values" block that lists each of them and how to change it (edit `relevo.yml` or run `/relevo:init --full`). With `team.members` empty and `review.mode: none`, `doctor` SHALL raise no warning for it and `status` SHALL raise no review-capacity warning.

#### Scenario: Defaults written
- **WHEN** the quick setup writes `relevo.yml`
- **THEN** it holds the values above and the run ends with the "Assumed values" block

#### Scenario: No warning for an empty team
- **WHEN** `team.members` is empty, `review.mode` is `none` and a milestone has a due date
- **THEN** neither `doctor` nor `status` warns about it

### Requirement: Init finishes on its own
After the yes, `init` SHALL print "Configuring your project, wait a moment" and one line per stage ("1/6 Detecting... done"), showing no plan, no raw command output and no secret unless a stage fails. It SHALL commit only the paths it created, push them to the default branch, apply the branch rules in the same run, run `doctor`, apply once what it knows how to fix (labels, workflows, the ignore line, the branch rules), run `doctor` once more and stop with a "what is left to you" list (the model secret, an administrator setting). It SHALL change no secret, repository variable or administrator setting the summary did not name. `doctor` stays read-only. `--full` executes the same way after its questions.

#### Scenario: Stage lines
- **WHEN** the person says yes
- **THEN** the screen shows the loading line and one line per stage, and no command output

#### Scenario: Commit of its own paths only
- **WHEN** other files are staged or modified
- **THEN** the commit holds only the paths `init` created, never `git add -A`

#### Scenario: Push refused
- **WHEN** the push is refused (no permission, a protected branch or a session that cannot push)
- **THEN** `init` takes the manual path (commit and push by hand, then the branch rules) and says exactly what to do

#### Scenario: Fix and recheck once
- **WHEN** `doctor` reports failures `init` knows how to fix
- **THEN** `init` applies them once, runs `doctor` once more, stops, and lists what remains for the person

#### Scenario: Optional skills
- **WHEN** the quick setup finishes
- **THEN** it has installed no optional skill of a stack and a note says that `--full` offers them
