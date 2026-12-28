# execution-modes Specification

## Purpose
Decides where `go` and `ship` run and what each way shows. The cloud runs when a credential is installed and falls back to the local machine when it is not, a variable pauses it at once, and a local run uses the same limits, tools and budget guard in its own worktree. Every run reports its consumption by agent and by model, and says when it stopped at a limit.

## Requirements

### Requirement: Where go builds is decided by what is installed, not by a setting
Whether `go` builds in the cloud, on a person's machine or both SHALL follow from the workflow files that are installed, the model credential that exists as a repository secret and the repository variable `RELEVO_CLOUD_GO`, and `relevo.yml` SHALL have no setting for it. With nothing changed the default SHALL be both. Which of the two builds one issue SHALL follow from what a person does with it: the `go` label asks the cloud, and the `go` command builds on the machine where it is run.

#### Scenario: Both
- **WHEN** the `go` workflow is installed, a credential secret exists and the variable is not set
- **THEN** a `go` label on a `ready` issue starts a cloud build, and a person can still run `/relevo:go <n>` on their machine for another `ready` issue

#### Scenario: Local only
- **WHEN** the `go` and queue workflows are not installed
- **THEN** nothing builds in the cloud, a `go` label has no effect, and `/relevo:go <n>` works as usual

### Requirement: A variable pauses the cloud at once
With the repository variable `RELEVO_CLOUD_GO` set to `off`, a `go` label SHALL start no cloud build and the queue SHALL dispatch none. Changing the variable SHALL need no change to any file. A `go` label applied during the pause SHALL stay on the issue as a pending request, and the cloud SHALL serve it after it resumes with nothing applied again.

#### Scenario: Paused
- **WHEN** `RELEVO_CLOUD_GO` is `off` and `go` is applied to a `ready` issue
- **THEN** no workflow run builds it, and the issue stays `ready` with `go`, which a local build can still take

#### Scenario: Resumed
- **WHEN** the variable is deleted or set to anything else
- **THEN** the next `go` label or queue run builds in the cloud again, and the requests made during the pause are served

### Requirement: A cloud without a credential falls back instead of failing
When neither `ANTHROPIC_API_KEY` nor `CLAUDE_CODE_OAUTH_TOKEN` exists, the gate SHALL NOT claim the issue or start the build job. It SHALL leave the issue `ready`, remove the `go` label and comment that the cloud is not configured, naming `/relevo:go <n>` for a local run and the two secrets for the cloud.

#### Scenario: No credential
- **WHEN** a person applies `go` to a `ready` issue in a repository with the `go` workflow and no model credential
- **THEN** the issue stays `ready` without `go`, the build job does not run, and one comment says what to do

### Requirement: Two credentials are supported and the mode is deduced
A repository SHALL be able to use a Console API key (secret `ANTHROPIC_API_KEY`) or a subscription token (secret `CLAUDE_CODE_OAUTH_TOKEN`). The mode SHALL be deduced from the name of the secret that exists, never stored in `relevo.yml`. If both exist the check SHALL warn, because the workflow uses one of them and the other is ambiguous.

#### Scenario: Subscription
- **WHEN** only `CLAUDE_CODE_OAUTH_TOKEN` exists
- **THEN** the mode is `subscription`, `run_max_cost` is a notional ceiling, and the quota is shared with the use of the person who owns the token

#### Scenario: API key
- **WHEN** only `ANTHROPIC_API_KEY` exists
- **THEN** the mode is `api_key` and `run_max_cost` is a real ceiling on spending

#### Scenario: Both
- **WHEN** both secrets exist
- **THEN** `doctor` warns and says which one the workflow uses

### Requirement: A usage limit is reported as a usage limit
When a cloud run ends because the usage limit, the quota or the credit was reached, the final step SHALL say so and say when the issue will retry (see the capability `usage-limit-retry`), instead of the generic "ended without a result" and instead of telling a person to apply `ready` again later. When the retry is not possible (the retries are used up or the work could not be kept) it SHALL say so and ask a person.

#### Scenario: Limit reached
- **WHEN** the execution log of the failed run shows that a usage limit was reached: its final result is an error whose text says so, or a rate-limit event has a status other than `allowed`
- **THEN** the issue returns to the queue with a retry time, is not marked `build-failed`, and the comment says the usage limit was reached and when it will retry

#### Scenario: Retries used up
- **WHEN** the run of the third retry ends at a usage limit
- **THEN** the issue is marked `build-failed` and the comment says the usage limit was reached again and asks a person

#### Scenario: Another failure
- **WHEN** the run failed for any other reason, including a log whose rate-limit events all report `allowed`
- **THEN** the comment is the generic one with the link to the run

### Requirement: The consumption of a run is visible
After a cloud run, a comment on the issue SHALL give the number of turns, the cost and the tokens that the execution log reports, and say that the cost is notional when the mode is a subscription. The comment SHALL also carry a hidden, machine-readable marker with those figures and whether the cost is notional, so that they can be added up without reading the sentence. When the agent ran and the log reports none of them, a comment SHALL say that the usage is unknown and why, with a link to the run and without the marker.

#### Scenario: Log with usage
- **WHEN** the execution log has a result with turns, cost and token counts
- **THEN** one comment states them and carries the marker with the same figures

#### Scenario: Log with partial usage
- **WHEN** the execution log reports the turns but not the cost
- **THEN** the sentence and the marker both give the turns and leave the cost out

#### Scenario: Log without usage
- **WHEN** the agent step ran and the execution log is missing or has no result
- **THEN** one comment says that the usage of the run is unknown and which of the two happened, it carries no usage marker, and the run is not reported as failed

#### Scenario: The agent never started
- **WHEN** the job ends before the agent step
- **THEN** no usage comment is posted

### Requirement: A local run uses the same limits and tools as the cloud
`go-local.mjs <issue>` SHALL run `/relevo:go <issue>` in a separate git worktree using the selected runner (`--agent claude|antigravity`, else auto-detected from the Antigravity runtime environment, else `agent.build` in `relevo.yml`), applying the respective turn, cost or token limits from `relevo.yml` and the tool restrictions of the workflow. When running on Antigravity, `go-local.mjs` SHALL require `limits.run_max_tokens` before creating a worktree, SHALL resolve `agents.antigravity` settings (`--model` and `--effort`, omitting `--effort` on effort-suffixed slugs), SHALL write a temporary per-session `--settings <tmp>` file outside the worktree (omitting `modelProvider` when `GEMINI_API_KEY` is unset so cached subscription login works without modifying `~/.gemini/antigravity-cli/settings.json`, and cleaning it up after the run), SHALL set `RELEVO_AGENT=antigravity` in the child environment, and SHALL pass the guard only arguments the guard accepts; a run the guard refuses to start SHALL keep the worktree and print its path. It SHALL NOT warn that the cloud can also build the issue, because a local build does not start the cloud.

#### Scenario: Local build
- **WHEN** the person runs `go-local.mjs 42` on a Claude repository outside Antigravity
- **THEN** a worktree is created from the base branch, `claude -p` runs there with the limits and flags of the workflow, and on a clean end the worktree that the run created is removed

#### Scenario: Local build with Antigravity override on a Claude repository
- **WHEN** `relevo.yml` has `agent.build: claude`, `limits.run_max_cost: 5` and `limits.run_max_tokens: 2000000`, and the person runs `go-local.mjs 42 --agent antigravity` (or runs `go-local.mjs 42` inside an Antigravity runtime)
- **THEN** a worktree is created from the base branch, `agent-guard.mjs run` starts `agy` there with `limits.run_max_tokens`, `agents.antigravity` `--model`/`--effort`, `RELEVO_AGENT=antigravity`, a temporary `--settings <tmp>` (omitting `modelProvider` when `GEMINI_API_KEY` is unset) leaving `~/.gemini/antigravity-cli/settings.json` untouched, and a summary file outside the repository, and on a clean end the worktree that the run created is removed

#### Scenario: Dry run on a Claude repository with Antigravity override
- **WHEN** `relevo.yml` has `agent.build: claude` and `limits.run_max_tokens: 2000000` and the person runs `go-local.mjs 42 --agent antigravity --dry-run`
- **THEN** it prints the worktree and the `agent-guard.mjs run` command showing `--settings`, `--model` and `--effort` without creating a worktree or writing files

#### Scenario: Missing token limit on Antigravity local run
- **WHEN** `relevo.yml` has `agent.build: claude` without `limits.run_max_tokens` and the person runs `go-local.mjs 42 --agent antigravity`
- **THEN** `go-local.mjs` exits 2 before creating a worktree and tells the user to set `limits.run_max_tokens` in `relevo.yml`

#### Scenario: Local build with Antigravity
- **WHEN** `agent.build` is `antigravity` and the person runs `go-local.mjs 42`
- **THEN** a worktree is created from the base branch, `agent-guard.mjs run` starts `agy` there for `/relevo:go 42` with the turn and token limits of `relevo.yml`, `--settings <tmp>`, `--model`/`--effort`, a time limit and a summary file outside the repository, and on a clean end the worktree that the run created is removed

#### Scenario: The guard rejects the command
- **WHEN** Antigravity runs and `agent-guard.mjs` exits with its usage code
- **THEN** the run is reported as failed, the worktree is kept and its path is printed

### Requirement: A local run can be started from the go command
`/relevo:go <issue> --local` SHALL run `go-local.mjs` for the issue and stop, instead of building in the interactive session, so that the build runs in its own process with the closed tool lists of the workflow, which an interactive session does not have. It SHALL start the build in the background, give the command that prints its progress and end its turn. It SHALL NOT ask for the progress again at intervals. When the build ends, the session SHALL report its result.

#### Scenario: Local flag
- **WHEN** the person runs `/relevo:go 42 --local`
- **THEN** the skill starts `go-local.mjs 42` in the background, shows the command that prints its progress and does not build in the session

#### Scenario: The build ends
- **WHEN** that build ends
- **THEN** the session says how it ended, from what `go-local.mjs` printed, without the person asking

#### Scenario: While it runs
- **WHEN** the build is running and the person asks nothing
- **THEN** the session spends no turn asking how it goes

### Requirement: A local run has its own working tree
`go-local.mjs`, interactive Antigravity local builds and interactive Claude Code builds SHALL run in a separate working tree outside the repository's main working tree, so that the person's uncommitted changes and concurrent sessions do not stop it or collide, SHALL remove a worktree that the run created when the run ends cleanly and SHALL keep it, printing its path, otherwise; a worktree that the run entered again SHALL always be kept.

#### Scenario: Uncommitted changes in the repository
- **WHEN** the working tree of the repository has uncommitted changes
- **THEN** the local run is not affected, because it works in its own worktree

#### Scenario: Run fails
- **WHEN** the local run ends with an error
- **THEN** the worktree stays for inspection and its path is printed

#### Scenario: Cloud can also build it
- **WHEN** the go workflow is installed, a credential exists and the variable is not `off`
- **THEN** no warning is printed and the local build goes on

### Requirement: An interactive Antigravity run executes in an isolated workspace
When `/relevo:go <issue>` is executed in an interactive Antigravity chat without `--local`, the skill SHALL NOT switch branches or commit files on the repository root working tree. It SHALL delegate execution to an isolated builder subagent using `invoke_subagent` with `TypeName: "self"`, `Role: "relevo-builder"`, and `Workspace: 'share'`. The chat orchestrator SHALL arm a defensive timeout watchdog via `schedule` with `TimerCondition` referencing the builder's conversation ID, and SHALL explicitly terminate the builder subagent with `manage_subagents(Action: "kill")` upon receiving the final completion report or upon timeout, ensuring that ephemeral worktrees are destroyed and concurrent chat conversations do not collide.

#### Scenario: Multiple concurrent Antigravity chats
- **WHEN** a user triggers `/relevo:go 1` in Chat 1 and `/relevo:go 2` in Chat 2 within the same Antigravity window
- **THEN** each chat dispatches its build via `Workspace: 'share'`, keeping the main repository root intact on its base branch and isolating commits and OpenSpec changes to their respective worktrees

#### Scenario: Explicit self builder subagent
- **WHEN** the skill `go` is rendered for Antigravity
- **THEN** the interactive instructions mandate invoking `invoke_subagent` with `TypeName: "self"` and `Role: "relevo-builder"` rather than referencing an unregistered agent type name

#### Scenario: Defensive watchdog timer
- **WHEN** the interactive orchestrator launches the builder subagent
- **THEN** it sets a safety timer via `schedule` with `TimerCondition` set to the builder conversation ID, waking up and taking the failure path if the builder hangs or crashes silently

#### Scenario: Ephemeral worktree cleanup on completion
- **WHEN** the interactive orchestrator receives the builder subagent's final report or reaches watchdog timeout
- **THEN** it terminates the subagent via `manage_subagents(Action: "kill")`, releasing session memory and ensuring the ephemeral worktree is deleted

### Requirement: The build installs the toolchain of the stack of the issue
The build job of the go workflow template SHALL install, without the project editing the template, the toolchain of each stack Relevo ships a profile for, each step guarded by the stack output of the decision job, so that only the toolchain of the platform of the issue is installed and the agent and QA can run the project's checks. Installing the dependencies of the project SHALL stay a choice of the project.

#### Scenario: An issue for a Flutter platform
- **WHEN** the decision job reports the stack `flutter`
- **THEN** the build job sets up Flutter before the agent runs, and the steps of the other stacks are skipped

#### Scenario: An issue for a platform of a stack with no step
- **WHEN** the stack of the platform has no toolchain step in the template
- **THEN** the build job installs none, and the project adds its own step

#### Scenario: Reading the template
- **WHEN** a person reads the build job of the template
- **THEN** every toolchain step is active and guarded by the stack it installs, and the installation of dependencies is a commented example that says why

### Requirement: An interactive Claude Code run builds in its own worktree
When `/relevo:go <issue>` runs in a Claude Code session without `--local` and without `--decision`, and the session is not already in a linked worktree, the skill SHALL create a worktree for the issue from `origin/<base>`, or enter the one that a run of the issue that has ended left, enter it before the preflight and do every later step there. It SHALL NOT switch branches or commit in the main working tree. It SHALL NOT remove a worktree or discard a commit in order to continue an issue.

#### Scenario: Two issues at once
- **WHEN** the person runs `/relevo:go 1` in one session and `/relevo:go 2` in another
- **THEN** each builds in its own worktree and neither changes the branch or the OpenSpec files of the other or of the main working tree

#### Scenario: Uncommitted changes in the main working tree
- **WHEN** the main working tree has uncommitted changes and the person runs `/relevo:go 42`
- **THEN** the preflight passes in the worktree and the changes of the main working tree are untouched

#### Scenario: The same issue twice
- **WHEN** the worktree of the issue already exists and its run has not ended
- **THEN** the run stops before any change and names the worktree and the command that removes it

#### Scenario: The worktree of a failed build
- **WHEN** the worktree of the issue already exists, its run has ended and the person runs the command the recovery gave
- **THEN** that same worktree is entered and nothing in it is removed, its ignored and restricted files included, and a second run that starts while it is being prepared stops as for the same issue twice
- **THEN** when it holds no uncommitted work it starts from `origin/<base>` as a new one does (the local base in a files project), its commits stay on their branch, and when that cannot be done it is left as it is and the run stops with the reason

#### Scenario: A failed build whose recovery is not to build
- **WHEN** `go`, without `--retry`, would enter the kept worktree of a failed build whose recovery is to fix, to raise a limit or undecided, where `fix` may be working
- **THEN** the worktree is not moved or changed

#### Scenario: A retry with the kept worktree of a failed build
- **WHEN** the person runs `--retry`, with or without `--local`, on an issue with a branch whose failed build left a clean worktree and its run has ended, whatever the recovery is
- **THEN** the one confirmation is asked before the worktree is touched; on a yes the worktree is taken off the branch, the branch is deleted and the build enters that worktree; on a no nothing changes. Uncommitted work, a run that has not ended and a worktree that `review` or `fix` made still stop it

#### Scenario: A worktree that review or fix is using
- **WHEN** `go` meets the worktree of the issue and the issue is built or later, or `review` or `fix` made that worktree
- **THEN** the worktree is left as it is, on its branch, and the run stops as it did before

#### Scenario: The install left a tracked file modified
- **WHEN** a kept worktree has to move to the base and a tracked file that the install rewrote is still modified as the install left it
- **THEN** the file is restored, the worktree moves and the dependencies are installed again; a file that no longer matches what the install left is not discarded

#### Scenario: A worktree moved to a newer base
- **WHEN** a worktree that is entered again moves to another commit of the base
- **THEN** the dependencies are installed again when an installed path is missing or the lock file differs, and the setup command of the project runs again, as for a new worktree; when either fails, nothing is removed, the run stops with the error and the worktree can be entered again

#### Scenario: A confirmed retry moves the kept worktree
- **WHEN** a confirmed retry moves a kept worktree to the base before the run that builds in it starts
- **THEN** that run still installs the dependencies and runs the setup command as for a worktree that moved, before the developer starts

#### Scenario: The preparation writes files or fails
- **WHEN** the dependencies or the setup command run again in a re-entered worktree
- **THEN** what they write is not counted as uncommitted work of the person, and when either fails the worktree goes back to the branch or commit it was on, so that the recovery and the command it gives still accept the issue

#### Scenario: A run in a re-entered worktree ends
- **WHEN** a run that entered a kept worktree ends, with an error or without one
- **THEN** the run does not remove that worktree or any file in it, and it says where the worktree is

#### Scenario: The local branch is already there
- **WHEN** the branch that the run is about to create already exists on the machine
- **THEN** a remote branch with no commit over the base counts as none; when the remote has no branch with commits, a local branch with no commit of its own is moved to the base and nothing is renamed; the run switches to a local branch that a fast-forward brings to the remote branch; a local branch with commits is renamed aside, keeping them, when the remote has no such branch or only an empty one and the run builds from the beginning, and the message names the new name; otherwise the run stops and says why

#### Scenario: No worktree where one exists or is not needed
- **WHEN** `go` runs with `--decision`, or inside the worktree that `go-local.mjs` made, or in any linked worktree
- **THEN** no further worktree is created and the build runs where it is

#### Scenario: Clean end and failure
- **WHEN** the issue ends `built`, or a gate decision stops the run before anything is built
- **THEN** the session returns to the original folder, and the worktree is removed when this run created it; a re-entered one is kept, and so is one that a `review` or `fix` holds, that holds a change the preparation did not leave, that holds a commit no branch holds, or whose state cannot be read. `go-worktree.mjs remove` SHALL check this itself, and `go-local.mjs` SHALL check the same before it removes its worktree
- **WHEN** the run ends on the failure path or stops for any other reason
- **THEN** the session returns to the original folder, the worktree is kept and its path is printed

#### Scenario: Review stays in the main working tree
- **WHEN** the person runs `/relevo:review` for the issue
- **THEN** it runs in the main working tree, as before

### Requirement: Where ship runs follows what is installed
Whether a ship can run on GitHub SHALL follow from the ship workflow being installed on the default branch and the repository variable `RELEVO_CLOUD_SHIP`; it SHALL need no model credential. `/relevo:ship <n>` SHALL keep working in every case.

#### Scenario: Ship workflow not installed
- **WHEN** the ship workflow is not installed
- **THEN** the `ship` label does nothing and `/relevo:ship <n>` works as usual

#### Scenario: No model credential
- **WHEN** neither `ANTHROPIC_API_KEY` nor `CLAUDE_CODE_OAUTH_TOKEN` exists and the ship workflow is installed
- **THEN** the `ship` label still ships

### Requirement: A variable pauses the ship workflow
With the repository variable `RELEVO_CLOUD_SHIP` set to `off`, the `ship` label SHALL start no ship. Changing the variable SHALL need no change to any file.

#### Scenario: Paused
- **WHEN** `RELEVO_CLOUD_SHIP` is `off` and a person applies the `ship` label
- **THEN** nothing is archived or merged, and the label stays for when the variable is changed back and the label is applied again

### Requirement: A local run can retry a build-failed issue
`go-local.mjs <issue> --retry` SHALL run `/relevo:go <issue> --retry` in the same worktree, with the same limits and tool lists, and `/relevo:go <issue> --local --retry` SHALL run it. `go` with `--retry` SHALL plan and claim the issue with the planner's `--retry`. Because the issue is never labelled `ready`, the cloud workflow SHALL NOT start, and the warning that the cloud can also build the issue SHALL NOT be shown for a retry.

#### Scenario: Local retry
- **WHEN** the person runs `go-local.mjs 67 --retry`
- **THEN** a worktree is created and the agent runs `/relevo:go 67 --retry` there, with the limits and flags of the workflow

#### Scenario: Local flag with retry
- **WHEN** the person runs `/relevo:go 67 --local --retry`
- **THEN** the skill runs `go-local.mjs 67 --retry`, shows its output and does not build in the session

#### Scenario: No cloud warning
- **WHEN** the cloud is able to build and the run is a retry
- **THEN** no warning about the cloud is printed, because the issue is not `ready`

### Requirement: The credential line of the go workflow agrees with the secret that exists
The secret that exists decides the mode, and the active credential line of the `go` workflow SHALL be the one for that mode. A repository where only one secret exists and the workflow uses the other SHALL be reported as a configuration error, because the cloud passes the build gate and the agent step then stops with no credential.

#### Scenario: Build with a mismatch
- **WHEN** only `CLAUDE_CODE_OAUTH_TOKEN` exists and the workflow passes only `anthropic_api_key`
- **THEN** `doctor` reports it before any build, naming the line to change

#### Scenario: Agreement
- **WHEN** the line and the secret are for the same mode
- **THEN** the mode is reported as before and nothing is added

### Requirement: The consumption of a run is shown by agent and by model
When the execution log or guard summary has them, the comment about a cloud run SHALL list for the main agent and each subagent its model, effort, turns, minutes, tokens and an estimated cost, and SHALL give the real cost of each model when available. The cost of an agent SHALL be written as an estimate. The launches of replicas SHALL NOT be in that list: they are shown apart (see "The usage comment shows the replicas apart from the rest"). The hidden marker of the comment SHALL carry the same figures under `agents` and `models`. A figure the log does not have SHALL be left out, and a log with none of these figures SHALL give the comment it gives today.

#### Scenario: A run with subagents
- **WHEN** the Claude log shows a developer and four QA lenses, each with its model and tool calls
- **THEN** the comment lists each of them with model, effort, turns, minutes and "about" its cost, and the real cost of each model

#### Scenario: An Antigravity run with subagents
- **WHEN** an `agent-guard.mjs` summary records `agents` entries with turns and tokens for `main` and each subagent (such as `relevo-dev` and QA lenses)
- **THEN** `readUsage` preserves `usage.agents`, `usageLine` lists each agent with its turns and token count in English or Spanish, and `usageMarker` / `parseUsageMarker` preserve the per-agent turns and tokens

#### Scenario: The costs add up
- **WHEN** the estimated costs of the agents of a model are added
- **THEN** they equal the real cost of that model in the log

#### Scenario: A log without the details
- **WHEN** the log has only the totals of the run
- **THEN** the comment and the marker are the same as before this requirement

#### Scenario: The marker is read by the digest
- **WHEN** the daily digest reads a marker that carries `agents` (including per-agent `tokens`) and `models`
- **THEN** it reads the totals as before and ignores the breakdown keys

### Requirement: A run that stopped at a limit says so
The comment about a run that stopped at a limit SHALL name the limit that was reached (turns of the subagents, minutes or cost) and the agents that did not run.

#### Scenario: A time limit
- **WHEN** a run stops because `limits.run_max_minutes` passed
- **THEN** the comment says the minutes limit was reached, how many minutes the run had used and which agents did not run

#### Scenario: A limit of the runner
- **WHEN** the runner cuts the agent at its turn limit or its cost limit and the log says which
- **THEN** the comment says which of the two it was

#### Scenario: The log does not say
- **WHEN** the job was cancelled or timed out, or the log has no such result
- **THEN** the comment keeps its general wording

### Requirement: The comment says which model each role used and why
The comment about a cloud run SHALL say, for each role of the model plan, the model and the effort that were used, the source (`config`, `auto` or `issue`) and the reason, in addition to the consumption by agent. The hidden marker SHALL carry the same under `plan`. A log without a plan SHALL give the comment it gives today, and the daily digest SHALL read the totals as before and ignore the new key.

#### Scenario: A run with a plan
- **WHEN** a run launched the developer on `haiku` because the issue was small and the lenses on their defaults
- **THEN** the comment says that, with the reason, and the marker has the `plan` key

#### Scenario: A run without a plan
- **WHEN** a run made before this requirement has no plan
- **THEN** the comment and the marker are the same as before

#### Scenario: The digest
- **WHEN** the daily digest reads a marker with `plan`
- **THEN** it reads the totals as before and ignores the key

### Requirement: The comment says when the developer went up
When the developer ran a retry on a model higher than the one of the attempt before, the usage comment SHALL say, for each step, the models, the attempt and whether the gate was red or QA rejected, and the usage marker SHALL carry the same steps under `escalated`. A run with no step SHALL give the comment and the marker it gave before.

#### Scenario: A retry went up
- **WHEN** the developer ran on `haiku` and the retry on `sonnet` after a QA rejection
- **THEN** the comment says "The developer went up on a retry: haiku to sonnet on attempt 2 (QA rejected)" and the marker carries `escalated`

#### Scenario: No retry went up
- **WHEN** no retry ran or none changed the model
- **THEN** the comment and the marker have no mention of it

### Requirement: The run comment shows the seconds of each check
When the receipt of the validation gate exists in the working folder, the usage comment SHALL list each check with its seconds, marking those that were reused, and the hidden marker SHALL carry the same figures. When there is no readable receipt, nothing is added.

#### Scenario: A run ends
- **WHEN** a run ends and the gate wrote a receipt
- **THEN** the comment shows the seconds per check, with "reused" where the gate did not run it

#### Scenario: No receipt
- **WHEN** the run ended before the gate
- **THEN** the comment is as it was

### Requirement: The usage comment shows the quota window and its utilisation
When the execution log carries rate-limit events with a window and a utilisation, the usage comment SHALL say, for each window, the utilisation at the start and at the end of the run, and the reset time when the log has it; the hidden marker SHALL carry the same under `quota`. When the log has none (an API-key repository has no weekly window), no quota phrase and no `quota` key SHALL be written, and nothing SHALL be estimated.

#### Scenario: Subscription run
- **WHEN** the log has rate-limit events for the 5-hour and the weekly window
- **THEN** the comment says each window went from its first utilisation to its last

#### Scenario: API-key repository
- **WHEN** the log has no rate-limit events with a window
- **THEN** the comment is as it was, with no quota line

#### Scenario: A malformed figure
- **WHEN** an event has a utilisation that is not a number between 0 and 1
- **THEN** that figure is left out and the others are shown

### Requirement: The usage comment shows the replicas apart from the rest
When a log has launches of replicas, the usage comment SHALL list each target apart from the other agents, with its model, its attempts (launches), its turns and an estimated cost, and SHALL say what the replicas cost together and what the rest of the run cost, when the figures are there. The hidden marker SHALL carry the same under `replicas`. When no replica ran, no replica phrase and no `replicas` key SHALL be written, and the comment SHALL be the one it was.

#### Scenario: Replicas ran
- **WHEN** a run has two replica targets, one of them launched twice
- **THEN** the comment lists both targets with model, attempts, turns and cost, apart from the other agents, with the cost of the replicas and of the rest

#### Scenario: No replica ran
- **WHEN** the log has no replica launch
- **THEN** the comment and the marker have no replica phrase or key

#### Scenario: The cost of a replica is not in the log
- **WHEN** a replica's cost cannot be estimated
- **THEN** the target is listed without a cost and no total is claimed

#### Scenario: The marker is read by the digest
- **WHEN** the daily digest reads a marker with `replicas`
- **THEN** it reads the totals as before and ignores the key

### Requirement: The usage comment says why each replica ran on its model
When the usage comment lists the replicas of a run, it SHALL say after each target why its replica ran on that model: the reason the model was chosen with, from the last launch of that target, quoted as written, with the words around it from the message catalog in English and Spanish. The hidden marker SHALL carry the same reason in each replica's entry. A target with no recorded reason SHALL be listed as before.

#### Scenario: The developer is not on auto
- **WHEN** a replicated build runs with a developer whose model is written in `relevo.yml`
- **THEN** each replica is listed with its model and the reason that the repository decided the model

#### Scenario: The replicas ran on a cheaper model
- **WHEN** the developer is on `auto` and a replica ran one name below the planned model
- **THEN** the replica is listed with its model and the reason that it is one name below the planned model, not below the floor

#### Scenario: A target launched again on a stronger model
- **WHEN** a target failed twice and its last launch used the planned model
- **THEN** the reason shown for that target is the one of the last launch

#### Scenario: No reason was kept
- **WHEN** the reasons were not recorded for the run (an older `go` skill, or no progress folder)
- **THEN** the replicas are listed as before, with no reason, and the marker has no `why`

#### Scenario: Spanish repository
- **WHEN** `language` is `es`
- **THEN** the words around the reason are in Spanish and the reason is quoted as written

#### Scenario: The marker is read by the digest
- **WHEN** the daily digest reads a marker whose replicas carry `why`
- **THEN** it reads the totals as before and ignores the key

### Requirement: A local build needs no build request
`/relevo:go <issue>`, `/relevo:go <issue> --local` and `go-local.mjs <issue>` SHALL build an issue that is `ready`, with no `go` label, when the person who runs them has the permission that `ready` requires and the approval of the issue is valid. The claim SHALL move the issue from `ready` to `building` with the `local` label. The cloud workflow SHALL NOT start because of it.

#### Scenario: Approved issue built on a machine
- **WHEN** issue 42 is `ready`, the cloud builds other issues, and a person with write access runs `/relevo:go 42`
- **THEN** issue 42 becomes `building` with `local`, it is built on that machine, and no workflow run starts for it

#### Scenario: Draft
- **WHEN** issue 42 has no lifecycle label and a person runs `/relevo:go 42`
- **THEN** nothing is built and the report says that the issue needs `ready` first

#### Scenario: Person without the permission
- **WHEN** a person with read access runs `/relevo:go 42` for a `ready` issue
- **THEN** nothing is built or claimed, and the report says that building needs write access

### Requirement: A local build skips the gates that ration automatic work
A local build SHALL pass the gates that protect the build: a valid approval, an assignee, a complete text and merged dependencies. A milestone SHALL NOT be one of them. It SHALL NOT wait for the limit of concurrent agents or for the review capacity of the assignee. A file shared with an issue that is not merged SHALL NOT hold it: the build goes on and its hand-off lists the shared files.

#### Scenario: Limit of agents reached
- **WHEN** `limits.concurrent_agents` cloud builds are running and a person starts a local build
- **THEN** the local build starts

#### Scenario: Shared file
- **WHEN** issue 42 names a file that issue 40, built and not merged, also names, and a person starts a local build of 42
- **THEN** the build starts at once, and its hand-off message lists the file and issue 40

#### Scenario: Incomplete text
- **WHEN** the text of the issue lacks a required section and a person starts a local build
- **THEN** nothing is built and the issue goes to `needs-spec`, as it would in the cloud

#### Scenario: No milestone
- **WHEN** an approved issue with an assignee has no milestone and a person starts a local build
- **THEN** the build starts, as it would in the cloud

### Requirement: A local build never joins the cloud queue
A local build that cannot start because it would have to wait SHALL report why and SHALL leave the labels of the issue as they were: it SHALL NOT move an issue to `queued` or `blocked`. A decision that sends the issue back to its writer (an incomplete text, an approval that is not valid, a missing assignee) SHALL be applied as in the cloud.

#### Scenario: Dependency not merged
- **WHEN** issue 42 is `ready`, depends on issue 12, which is not merged, and a person runs `/relevo:go 42`
- **THEN** nothing is built, the report names issue 12, and issue 42 stays `ready` with no comment that says it is blocked

#### Scenario: Nothing for the queue to pick up
- **WHEN** that dependency merges later
- **THEN** the queue does not start issue 42, because nobody requested its build

### Requirement: A local build can take an issue that waits in the cloud
A local build SHALL be able to claim a `queued` issue: it passes the gates of a local build and the issue becomes `building` with `local`, so the queue no longer sees it. A `blocked` issue SHALL be refused, because its dependency is not merged.

#### Scenario: Queued for capacity
- **WHEN** issue 42 is `queued` because the limit of agents is reached and a person runs `/relevo:go 42`
- **THEN** the issue is built on that machine and the queue does not start it

#### Scenario: Blocked
- **WHEN** issue 42 is `blocked` and a person runs `/relevo:go 42`
- **THEN** nothing is built, the issue stays `blocked`, and the report names the dependency

### Requirement: A local build reports its progress in the terminal
A build started by `go-local.mjs` SHALL print a line when its phase, its group in progress, its tasks done or one of its agents changes, each with the minutes so far. The lines SHALL come from files that scripts write, with no model and without reading the event stream of the agent, in the language of `relevo.yml`, and with either agent runner. Reporting SHALL never fail or stop the build.

#### Scenario: A build with three groups
- **WHEN** a person runs `go-local.mjs 42` in a terminal and the change has three groups
- **THEN** the terminal shows a line for each phase, a line when each group starts and ends with the tasks done, and a line for each lens and each agent that finishes

#### Scenario: Nothing changes
- **WHEN** the agent works for several minutes inside one group
- **THEN** no line is repeated, and the next line carries the minutes that passed

#### Scenario: The progress cannot be written
- **WHEN** the folder of the progress cannot be created or read
- **THEN** the build runs as it runs today and says once that its progress is not available

### Requirement: The state of a local build is kept beside the worktrees
The progress of a build on a machine SHALL be kept in a folder beside the worktrees of the repository, named by the repository and the issue number, outside every working tree. It SHALL survive the removal of the worktree and SHALL stay until another build of the same issue on that machine replaces it. It SHALL hold nothing that a commit of the build could pick up.

#### Scenario: A build that ended cleanly
- **WHEN** a local build of issue 42 ends and its worktree is removed
- **THEN** the folder of issue 42 still says how the build ended and what it used

#### Scenario: A second build of the same issue
- **WHEN** issue 42 is built again on the same machine
- **THEN** the state of the earlier build is replaced, not added to

#### Scenario: Clean tree
- **WHEN** the build checks that its working tree is clean
- **THEN** nothing of its progress is in the tree

### Requirement: The progress of a local build can be read while it runs
A command SHALL print the progress of the build of an issue on this machine: the phase, the group, the tasks, the minutes, when it last changed, and, once it ended, how it ended and what it used. What it used SHALL include the breakdown by agent and by model and the quota windows of the account when the state has them, in the configured language of the project, after the line of totals, and who ran the build when the state has the login. It SHALL read only, and SHALL NOT interrupt the build. For an issue with no build on this machine it SHALL say so.

#### Scenario: Build in progress
- **WHEN** a person runs the command for issue 42 while it is being built
- **THEN** it prints the phase, "group 2 of 3", the tasks done, the minutes and the time of the last change

#### Scenario: Build ended
- **WHEN** the build of issue 42 ended in `built`
- **THEN** the command says so, with the totals of the run

#### Scenario: Build ended with a breakdown
- **WHEN** the build of issue 42 ended and its state holds agents, models and quota windows
- **THEN** the command prints them after the line it prints today, with the login of the person who ran it, in the configured language

#### Scenario: Build ended with totals only
- **WHEN** the state holds totals but no breakdown, no quota or no login
- **THEN** the command prints the line of totals and leaves out what the state does not have, with no error

#### Scenario: No build here
- **WHEN** issue 42 was never built on this machine
- **THEN** the command says that there is no local build of issue 42 here

### Requirement: A local build obeys the budget guard
A build on a machine SHALL have the progress folder that the budget guard reads, so the turns of its subagents and its minutes are counted and checked against `limits.run_max_turns` and `limits.run_max_minutes` before each launch, as in the cloud.

#### Scenario: Minutes used up
- **WHEN** a local build has run longer than `limits.run_max_minutes` and is about to launch another agent
- **THEN** the guard stops the launch and the build takes the failure path with the reason `run limit reached`

#### Scenario: Within the limits
- **WHEN** the turns and the minutes are below the limits
- **THEN** the launch goes on

### Requirement: A local build says what it used
When a build started by `go-local.mjs` ends, it SHALL print the totals of the run that the agent runner reports (turns, estimated cost and tokens) and SHALL keep in its state the whole usage that the runner reports: turns, cost, tokens, cached tokens, the agents, the models, the replicas and the quota windows of the account, in the format the cloud usage uses. When a build starts, it SHALL keep in its state the GitHub login of the person who runs it, read from the `gh` sign-in the build uses; when `gh` cannot say, the login SHALL be left out. With `tracker: github` it SHALL publish the Build report on the issue and nothing else; with `tracker: files` it SHALL publish nothing. When the runner reports no usage it SHALL keep and print nothing about usage. A failure to read or write the usage or the login SHALL NOT fail or stop the build.

#### Scenario: Totals reported
- **WHEN** a local build ends and its runner reports 18 turns, a cost and token counts
- **THEN** the terminal shows them in one sentence and the state keeps them

#### Scenario: Breakdown reported
- **WHEN** a local build ends and the final answer of the runner reports usage with agents and models
- **THEN** the state keeps the turns, cost, tokens, cached tokens, the list of agents and the list of models, not only the three totals

#### Scenario: Quota reported
- **WHEN** the runner also reports the quota windows of the account
- **THEN** the state keeps them with the rest of the usage

#### Scenario: No quota or no breakdown
- **WHEN** the runner reports totals but no quota windows, or no breakdown by agent or model
- **THEN** the state keeps what was reported and leaves out the rest, with no error

#### Scenario: Nothing reported
- **WHEN** the runner reports no usage
- **THEN** nothing is said or kept about usage and the build is not reported as failed

#### Scenario: Who ran the build
- **WHEN** a local build starts
- **THEN** the state records the GitHub login of the person who runs it, read from the `gh` sign-in the build already uses

#### Scenario: The login cannot be read
- **WHEN** `gh` cannot tell who is signed in
- **THEN** the login is left out and the build goes on

#### Scenario: The state cannot be written
- **WHEN** the state cannot be written
- **THEN** the build runs and ends as it does without it, and the failure is never the reason a build fails

#### Scenario: A github project publishes only the Build report
- **WHEN** a local build ends in a project with `tracker: github`
- **THEN** the only comment it wrote on the issue is the Build report

#### Scenario: A files project publishes nothing
- **WHEN** a local build runs in a project with `tracker: files`
- **THEN** nothing is published

### Requirement: An interactive build shares the state and the guard
A build that a person runs in their own session, in its worktree, SHALL keep the same progress folder as a local build, so the command that prints the progress and the budget guard work for it. Its main agent SHALL have no turn or cost limit of Relevo, because a session cannot set one for itself.

#### Scenario: Progress of an interactive build
- **WHEN** a person builds issue 42 in a session and runs the command that prints the progress from another terminal
- **THEN** it prints the phase, the group and the tasks of that build

#### Scenario: Guard in a session
- **WHEN** the subagents of an interactive build have used `limits.run_max_turns` turns
- **THEN** the guard stops the next launch, as in an unattended run

### Requirement: The go skill declares no tool beyond those of an unattended run
If the `go` skill declares a list of tools so that an interactive build does not ask for permission at each step, the list SHALL be the allowed tools of the workflow and SHALL NOT include a tool that the workflow refuses. Whether the skill declares it SHALL follow the result of a recorded check that a session honours such a list; without that result the skill SHALL declare none.

#### Scenario: The list is declared
- **WHEN** the skill declares its tools
- **THEN** they are exactly the allowed tools of the workflow, and the web tools and the download commands are not among them

#### Scenario: A session does not honour it
- **WHEN** the recorded check found that a session ignores the list
- **THEN** the skill declares none and the guide says how to allow the tools by hand

### Requirement: A new worktree of a local build gets the dependencies of its platform
Before the developer runs in the new worktree of a local build (an interactive `go`, or `go --local`), Relevo SHALL install the dependencies of the platform of the issue when a path that the profile of its stack lists as `installed` is missing. It SHALL say that it installs, install from the lock file with its frozen command and install scripts disabled where the tool has them, and leave the main working tree unchanged.

#### Scenario: A path of the platform is missing
- **WHEN** Relevo creates the worktree of a build, the profile of the stack lists `node_modules` and the folder has none
- **THEN** Relevo says that it installs, runs the frozen install of the lock file with scripts disabled, and only then does the build go on to the developer

#### Scenario: The dependencies are already there
- **WHEN** every installed path of the platform exists in the new worktree
- **THEN** nothing is installed

#### Scenario: A stack with no installed path
- **WHEN** the profile of the stack lists no installed path, or the platform of the issue cannot be resolved
- **THEN** nothing is installed and the build goes on

#### Scenario: Several platforms
- **WHEN** the repository has several platforms
- **THEN** only the dependencies of the platform of the issue are installed, in the folder of that platform

#### Scenario: A Flutter lock made with another SDK
- **WHEN** the platform is Flutter and its `pubspec.lock` was made with another SDK than the one of the machine
- **THEN** the install keeps the versions of the lock that the SDK allows and does not stop for the packages that the SDK pins, and the message does not claim that scripts are disabled

#### Scenario: A link to the main checkout
- **WHEN** an installed path of the worktree is a link to the main checkout
- **THEN** the link is replaced by an installation of its own, and the files of the main checkout are unchanged

### Requirement: A build whose dependencies cannot be installed stops before the developer
When the dependencies of a new worktree cannot be installed, the build SHALL stop before any developer launch, spend no model and change no label or comment of the issue. Relevo SHALL show the error of the tool or what is missing, install nothing without a lock file, and tell how to build the issue again.

#### Scenario: The installation fails
- **WHEN** the install command exits with an error
- **THEN** the build stops before the developer, the error of the tool is shown, the worktree is removed, and the message gives `/relevo:go <n>`, which with no flag chooses how a failed build continues

#### Scenario: No lock file
- **WHEN** the folder of the platform has a missing installed path and no lock file
- **THEN** the build stops before the developer, the message says that the lock file is missing, and nothing is installed

#### Scenario: The tool is not installed
- **WHEN** the package manager of the lock file does not run on the machine
- **THEN** the build stops before the developer and names the tool; Relevo does not install it

#### Scenario: Cloud builds and other commands
- **WHEN** the build runs in the cloud, or the command is `fix` or `review`
- **THEN** this installation does not run

### Requirement: A local build does not take its own install for uncommitted work
When the preparation of a local build, its install or `worktree.setup`, left files changed (a lock file, `analysis_options.yaml`, a file the setup wrote that git does not ignore), Relevo SHALL record the state of the working tree before the agent starts, as the cloud build does, so that the clean-tree preflight, the rescue and the checkpoints leave out a file still as the preparation left it. It SHALL record a path only when its content can be read, or when it is a file that the preparation deleted. The content of a symbolic link is the target it names, whether that target is a file, a folder or nothing. A path whose content cannot be read, such as a nested repository or a name that is not valid UTF-8, counts as any change. The executable bit of a file is part of what is recorded. Every switch and every record SHALL use the restricted paths of the configuration that started the run, in every layout of the repository, together with those of the worktree. The place of the record SHALL be written, when the worktree is created or entered, in the data git keeps for that worktree, which no content of a repository can write; every step inside it SHALL read the record from there, in every layout, links included. A place that is written and cannot be read SHALL stop the step like a damaged record. One case is not covered: a run killed while git is still writing the files of a new worktree can leave it without its place, so that behind a link the worktree uses its own list alone; with `go-worktree create` it is left without the list of the run in every layout. Every reader of the working tree SHALL compare the same names, and the end of a clean build SHALL also leave the record out when it decides whether the worktree holds uncommitted work. A failure to record SHALL NOT stop the build.

#### Scenario: The install rewrote a lock file
- **WHEN** a local build of a Flutter issue installs its dependencies and `pubspec.lock` and `analysis_options.yaml` differ from the commit
- **THEN** the clean-tree preflight of the build passes and the agent starts

#### Scenario: The agent changes the file after the install
- **WHEN** the agent edits `pubspec.lock` after the install
- **THEN** the file is judged like any change of the agent, not left out

#### Scenario: Another file is uncommitted
- **WHEN** a file that the install did not change differs from the commit before the preflight
- **THEN** the clean-tree preflight still stops the build and names it

#### Scenario: Nothing was installed
- **WHEN** the worktree installed nothing and ran no setup command, or the build resumes a kept worktree that did not move
- **THEN** no baseline is recorded again and the one kept in the state folder, if any, stays

#### Scenario: The baseline cannot be recorded
- **WHEN** recording the state of the working tree fails
- **THEN** the build goes on with an empty baseline, so every change counts as before

#### Scenario: The setup command wrote a file
- **WHEN** `worktree.setup` writes a file that git does not ignore in a new worktree, of `go-local.mjs` or of an interactive `go`, with or without something to install
- **THEN** the clean-tree preflight of the build passes, and the file is not taken for stranded work of a kept worktree

#### Scenario: A file of the setup is edited
- **WHEN** a file that `worktree.setup` wrote differs from what it left
- **THEN** it is judged like any other change

#### Scenario: A path that cannot be read
- **WHEN** the preparation leaves a path whose content cannot be read, such as a nested repository
- **THEN** it is not recorded, so what is done in it is never left out

#### Scenario: The preparation made a link
- **WHEN** the preparation leaves a symbolic link that git does not ignore, also one to a folder, such as a linked `node_modules`
- **THEN** it is left out while it names the same target, and counts as a change when it names another one

#### Scenario: A clean build ends
- **WHEN** a local build ends well and the only changes of its worktree are files still as the preparation left them
- **THEN** the worktree is removed; with any other change it is kept

#### Scenario: A name with accents
- **WHEN** the preparation writes a file whose name has non-ASCII characters, or a folder with more names than fit in one megabyte
- **THEN** the preflight compares each of them with the record, and reports uncommitted changes, not an unreadable tree, for any other

#### Scenario: A file made executable
- **WHEN** only the executable bit of a recorded file differs from what was recorded
- **THEN** it counts as a change, and the move of a kept worktree does not discard it

#### Scenario: A file marked to be added
- **WHEN** a kept worktree holds a file that is only marked with `git add --intent-to-add` and moves to the base
- **THEN** its content is not overwritten

#### Scenario: The branch tracks a file the setup writes again
- **WHEN** the switch to the branch of the issue finds, where the branch tracks a path, an untracked file still as the preparation left it
- **THEN** it is set aside like an ignored file in the way, and the switch goes on; a file that differs from the record still stops the switch

#### Scenario: The end of the build looks at the worktree it built in
- **WHEN** `go-local.mjs` runs from a linked worktree, or in a repository whose git folder is elsewhere, and the build ends with work not committed
- **THEN** the worktree it built in is kept, and every check of stranded work looks at that same folder

#### Scenario: The worktree cannot be read at the end
- **WHEN** the state of the worktree cannot be read when the build ends
- **THEN** the worktree is kept

#### Scenario: Changes under a folder that a rescue leaves out
- **WHEN** a clean build ends with a change under `node_modules/`, `.relevo-receipt/`, `.relevo-plugin/` or `.relevo-design/` that git does not ignore and the record does not hold
- **THEN** the worktree is kept

#### Scenario: Only a link comes with the branch
- **WHEN** the branch of the issue holds a new symbolic link and no tracked file left by the preparation has to be restored
- **THEN** the switch is not refused for the link, and an untracked file of the preparation that the branch tracks is set aside

#### Scenario: The preparation fails after writing a file the branch tracks
- **WHEN** a kept worktree is entered again, the preparation writes a file that the branch of the worktree tracks and then fails
- **THEN** the file is set aside and the worktree goes back to its branch; when it cannot go back, the file is put back where it was

#### Scenario: A kept folder that is no longer a worktree of the repository
- **WHEN** the folder of a kept worktree has lost its link to the repository, so that git there answers for another one
- **THEN** nothing is read, moved or written in any repository through it, and the run stops and says so

#### Scenario: Work left by a build started in a linked worktree
- **WHEN** a kept worktree of the issue was made from a linked worktree and the command is run from the main checkout
- **THEN** every check of stranded work finds that worktree and gives the same answer as from the linked one

#### Scenario: A file renamed and marked to be added
- **WHEN** a run is cut after a file was renamed and marked with `git add --intent-to-add`
- **THEN** its work is saved and a later resume accepts it

#### Scenario: The preparation writes under a folder that a rescue leaves out
- **WHEN** the install or `worktree.setup` changes a file under `node_modules/` or a `.relevo-*` folder that git does not ignore
- **THEN** it is recorded like any other file of the preparation

#### Scenario: The base now tracks a file the preparation had written
- **WHEN** a kept worktree moves to a base that tracks a path where an untracked file still as the preparation left it sits
- **THEN** the file is set aside and the worktree moves; when the move fails, the file is put back

#### Scenario: A refusal keeps the work it protects
- **WHEN** a kept worktree is not moved because it holds changes or commits that would be lost
- **THEN** the message does not tell the person to run `git worktree remove --force`

#### Scenario: A file that only the person's configuration restricts
- **WHEN** `restricted_paths` of the configuration in use names a file that the `relevo.yml` of the worktree does not
- **THEN** the file is not opened to record it

#### Scenario: An edit that was there before the preparation
- **WHEN** a kept worktree already holds a change when it is entered and prepared again
- **THEN** that change is not recorded as the preparation's and is never restored away, also under `node_modules/`, and also when the preparation fails

#### Scenario: A worktree with a submodule that was initialised
- **WHEN** a build would remove a worktree that holds an initialised submodule
- **THEN** the worktree is kept, because commits made inside it would be removed with it

#### Scenario: A copied folder
- **WHEN** a folder of a kept worktree is a copy of another one, so that both share one head
- **THEN** it is not taken for a worktree, and nothing is moved or written through it

#### Scenario: The linked worktree it was made from is gone
- **WHEN** a kept worktree was made from a linked worktree that has since been removed
- **THEN** it is still recognised as a worktree of the repository, and the message gives the real reason it is kept

#### Scenario: The progress of a build that continues in another folder's worktree
- **WHEN** a build runs in a kept worktree made from another folder of the repository
- **THEN** `go-local.mjs status` and `/relevo:status` show its progress from the folder that started it

#### Scenario: A restricted file that the configuration allows
- **WHEN** `restricted_paths_allow` names a file that the preparation changed
- **THEN** the preflight compares it with the record using the same list as the one that recorded it

#### Scenario: A name with accents in the safe commit
- **WHEN** the work to commit holds a restricted or protected file under a folder with a non-ASCII name, or an accented file of the platform
- **THEN** the first is refused and the second is committed

#### Scenario: A renamed file in the safe commit
- **WHEN** a staged rename moves a file from outside the platform, or renames a dependency file that the issue does not allow
- **THEN** the old name is checked like the new one and the commit is refused

#### Scenario: A file named like a property of the language
- **WHEN** an uncommitted file is called `constructor` or `toString` and the record does not hold it
- **THEN** it counts as uncommitted work

#### Scenario: A copied folder given to a script
- **WHEN** `adopt-stranded.mjs` is run in a copy of the folder of a worktree
- **THEN** it commits nothing

#### Scenario: The list of the folder that started the run
- **WHEN** a run continues a kept worktree that another folder of the repository made, and only the configuration it was started with restricts a file
- **THEN** every step of that run uses that list: the file is neither moved, opened nor committed

#### Scenario: The rescue reads the list of the worktree too
- **WHEN** the `relevo.yml` of the worktree restricts a file that the configuration passed with `--config` does not
- **THEN** the rescue of a cut run and the check of stranded work refuse it, and nothing is pushed

#### Scenario: A line break in a folder name
- **WHEN** a restricted or protected file sits under a folder whose name has a line break
- **THEN** the safe commit and the gate find it

#### Scenario: A specification file renamed during a fix
- **WHEN** `fix-guard.mjs` runs after a file of the change was renamed or removed with git
- **THEN** it answers with its reasons or that the specification is ready, without failing

#### Scenario: A later run keeps the earlier restrictions
- **WHEN** a kept worktree is entered again from a folder whose configuration does not restrict a file that the run that left the work restricted
- **THEN** the file stays restricted for every step of the new run: the plan refuses it and nothing commits it

#### Scenario: The record of the list cannot be read
- **WHEN** the record exists and cannot be read or is damaged
- **THEN** the step stops and says so, rather than going on without its restrictions

#### Scenario: A task that names a restricted file
- **WHEN** only the recorded list restricts a file that a task names
- **THEN** the check before the developer refuses it

#### Scenario: A new file whose name is a pattern
- **WHEN** a new file with brackets in its name is marked for review, once or twice
- **THEN** only that file is marked

#### Scenario: A damaged record and the tool hook
- **WHEN** the record of the list cannot be read and a tool is used in that worktree
- **THEN** the hook of Relevo lets the call through, as on any error of its own

#### Scenario: A script that promises an answer meets a damaged record
- **WHEN** a script that never fails a run cannot read the record
- **THEN** it says why on the error output and still prints the answer it documents for a case it cannot decide, never one that lets work go unchecked

#### Scenario: A check meets a damaged record
- **WHEN** a script that refuses work cannot read the record
- **THEN** it refuses with one message that names the file, without a stack trace and without the exit code it uses for findings or for still running

#### Scenario: A worktree behind a link
- **WHEN** `.relevo-worktrees` or the folder of one issue is a link, to another name or inside the repository, also with a submodule or a separate git folder, and the worktree was made from any folder of the clone
- **THEN** every step inside it, from a session opened there too, finds the list, the progress and the baseline, and nothing commits a restricted file

#### Scenario: The written place is gone
- **WHEN** the data of git names a record folder that is not there or cannot be read
- **THEN** the step stops and names it, and never goes on with a shorter list

#### Scenario: The record folder disappears during a local build
- **WHEN** the agent of a local build runs a step after its record folder is gone, even with the folder named in its environment
- **THEN** the step stops and names it, and no step makes the folder again empty

#### Scenario: A record that belongs to another worktree
- **WHEN** the written folder now holds the record of another worktree, as after the project was moved and cloned again at the old place
- **THEN** the step stops and names it

#### Scenario: A run cut during the install
- **WHEN** a worktree was created and the run was cut during its install or setup
- **THEN** its place and its list are already written

#### Scenario: A new worktree over a damaged record
- **WHEN** there is no worktree and an earlier build left a damaged record
- **THEN** the worktree is created and the record is written again

#### Scenario: A checkout hook that fails
- **WHEN** the `post-checkout` hook fails and git leaves the new worktree behind, behind a link too
- **THEN** that worktree has its place, and nothing commits a restricted file in it

#### Scenario: What a failed preparation left is not an abandoned build
- **WHEN** a preparation failed or was cut, with or without a worktree left, this machine holds only the list and owner of that run, however old, and the issue is being built
- **THEN** `go-local`, with or without `--resume` or `--retry`, says the build has no state on this machine, starts no agent and changes no label

#### Scenario: The place cannot be written
- **WHEN** writing the place fails
- **THEN** the message names that file, and no half-written place is left

#### Scenario: A repository that holds its own state folder
- **WHEN** a repository holds a `.state` folder beside a worktree whose written place is elsewhere
- **THEN** the written place is used

#### Scenario: A kept worktree moved
- **WHEN** a kept worktree moved to the base and installed again, even when that preparation failed
- **THEN** the baseline is recorded again

### Requirement: A local build publishes a Build report on the issue
A local build in a project with `tracker: github` SHALL create one Build report comment on the issue when it starts, with the GitHub login of the person who runs it, the phase and the minutes so far, and SHALL edit that same comment, adding no other, when the phase, the group, the tasks done or an agent change, with at least 60 seconds between two edits. A change that arrives inside those 60 seconds SHALL be published by the next edit once they have passed, or by the closing edit. The comment SHALL show the time of its last edit. It SHALL be written in the configured language of the project.

#### Scenario: The build starts
- **WHEN** a local build of issue 42 starts in a project with `tracker: github`
- **THEN** one Build report comment is created on #42 with the login of the person who runs it, the phase and the minutes so far

#### Scenario: The build progresses
- **WHEN** the phase, the group, the tasks done or an agent of that build change
- **THEN** the same comment is edited and no other comment is added, with at least 60 seconds between two edits

#### Scenario: Two changes within 60 seconds
- **WHEN** two changes happen within 60 seconds
- **THEN** the first is published, and the later state is published by the next edit once 60 seconds have passed, or by the closing one

#### Scenario: A files project
- **WHEN** the project has `tracker: files`
- **THEN** nothing is published

#### Scenario: The build is killed
- **WHEN** the build is killed or the machine goes off
- **THEN** the comment stays as its last edit and shows the time of that edit

### Requirement: The Build report ends holding the consumption of the run
When a local build ends, whatever the outcome, the Build report SHALL be edited one last time without waiting for the 60 seconds, and it SHALL then hold the sentence and the hidden `relevo:usage` marker of the cloud usage comment with the turns, cost, tokens, agents and models, the quota windows of the account when the runner reported them, and a note that it was a local build run by that login. The marker SHALL say that the run was local and by whom. When the runner reports no quota windows the comment SHALL leave them out without error. When the runner reports no usage the comment SHALL say that the usage of the run is unknown and SHALL carry no marker. While the build runs the comment SHALL show turns, minutes and tokens, and the cost only once the run ends.

#### Scenario: The build ends with usage
- **WHEN** the local build ends and the runner reported usage
- **THEN** the comment is edited at once and holds the usage sentence, the marker and the note of the local build and its login

#### Scenario: No quota windows
- **WHEN** the runner reports no quota windows
- **THEN** the comment leaves the quota out, with no error

#### Scenario: No usage
- **WHEN** the runner reports no usage when the build ends
- **THEN** the comment says that the usage of the run is unknown and carries no marker

### Requirement: Resume and retry reuse the Build report
When a failed local build is continued with `--resume` or started again with `--retry`, the same Build report SHALL be edited: its totals SHALL be added and each attempt SHALL be listed with its result.

#### Scenario: A retry
- **WHEN** a build that failed is started again with `--retry`
- **THEN** the same comment is edited, the totals of both attempts are added, and each attempt is listed with its result

#### Scenario: A resume
- **WHEN** a build that failed is continued with `--resume`
- **THEN** the same comment is edited with the totals added and the attempts listed

### Requirement: A failure to publish never stops the build
A failure to create or edit the Build report SHALL NOT fail or stop the build. The terminal SHALL say so once, and the next change SHALL try again. When the Build report was deleted while the build runs, the next edit SHALL create a new one.

#### Scenario: GitHub refuses
- **WHEN** the comment cannot be created or edited (no network, no permission, GitHub refuses)
- **THEN** the terminal says so once, the build goes on, and the next change tries again

#### Scenario: The comment was deleted
- **WHEN** the Build report was deleted while the build runs
- **THEN** the next edit creates a new one and the build goes on

### Requirement: The Build report carries its progress in its hidden marker
The hidden marker `relevo:build-report` of the Build report SHALL also carry the progress of the build while it runs (phase, group, tasks done and minutes), so that a reader does not depend on the wording. Readers that do not know the key SHALL ignore it.

#### Scenario: Progress in the marker
- **WHEN** a local build edits its Build report while it runs
- **THEN** the marker holds the phase, the group, the tasks done and the minutes of that moment

### Requirement: A local build cut by a limit keeps its work
When the runner of a local build ends with an error, `go-local` SHALL commit what the worktree holds through the safe commit as `wip: stopped by limit (#N)` with the `Issue-hash:` trailer, push it to the branch of the issue as a fast-forward, never forced and never over a remote branch that has commits this build lacks, and move the issue from `building` and `local` to `build-failed` without posting a comment. The one exception is a resumed run, with or without `--resume`, that a limit of `relevo.yml` cut with no task finished (the turns or the cost with Claude, the turns with Antigravity): it SHALL post the comment that says resuming again will not help and records the limits. While such a record is in force, a later run that finished a task or did not resume also posts a comment, without the record. The rescue SHALL NOT depend on the runner and SHALL work with `tracker: files`, where the state of the issue changes through the tracker of the project. When the rescue cannot commit or push, no work SHALL be deleted and the message SHALL say why.

#### Scenario: The runner ends with an error and the worktree has work
- **WHEN** the runner of a local build ends with an error and the worktree has uncommitted work
- **THEN** the work is committed as `wip: stopped by limit (#N)` with the `Issue-hash:` trailer, pushed to the branch of the issue without force, and the issue moves from `building` and `local` to `build-failed` with no comment

#### Scenario: The runner ends with an error and the worktree is clean
- **WHEN** the runner of a local build ends with an error and nothing is uncommitted
- **THEN** nothing is committed and the issue still moves from `building` and `local` to `build-failed`

#### Scenario: The scans refuse the work
- **WHEN** a protected path, a restricted file, a temporary marker or a possible credential is found in the work
- **THEN** nothing is pushed, the worktree is kept and the message names the file and the line that were refused

#### Scenario: The remote branch is ahead
- **WHEN** the branch on the remote has commits that this build does not have
- **THEN** nothing is pushed and the worktree is kept

#### Scenario: The build ran on Antigravity
- **WHEN** the runner that ended with an error is Antigravity
- **THEN** the rescue behaves as with Claude

#### Scenario: A resumed run cut at a limit with no task finished
- **WHEN** a run of `go-local <n>` that resumes, with or without `--resume`, is cut at a limit of `relevo.yml` and no task of `tasks.md` was finished
- **THEN** the work is kept, the comment records the limits, and every command answers to raise a limit until one is higher

#### Scenario: A run cut while the specification is still being written
- **WHEN** a run of `go-local <n>` is cut at a limit of `relevo.yml` and leaves a branch with no `tasks.md` for its change
- **THEN** the work is kept, no stall is recorded, and the message gives `/relevo:go <n> --retry`; `go-local <n> --resume` starts no agent and says the same line

#### Scenario: A resumed run that ends with another error
- **WHEN** a resumed local run ends with an error that is not a limit of `relevo.yml` (the fixed time of the Antigravity guard is not one), or it finished a task
- **THEN** no stall is recorded

#### Scenario: A ready issue that resumes from its branch
- **WHEN** a run of `go-local <n>` on an issue made `ready` again continues from its branch and is cut at a limit of `relevo.yml` with no task finished
- **THEN** the stall is recorded as for any other resumed run

#### Scenario: A later local run makes progress or starts over
- **WHEN** a stall is recorded on the issue and a later local run, kept as `build-failed`, finished a task or did not resume
- **THEN** it posts a failure comment without the stall record, so that the recovery no longer asks to raise a limit; a resumed run that finished no task leaves the record in force

#### Scenario: A branch that the remote no longer has
- **WHEN** the branch of the issue was deleted on the remote and this machine still holds its old tracking ref
- **THEN** the run does not count as resumed: no stall is recorded and a record in force is superseded

#### Scenario: Text of a branch or a title in the comment
- **WHEN** the branch name or the title of the issue holds a mention, markup or the text of a stall record
- **THEN** the branch name is posted with what would make it work removed or broken, and only the record that Relevo writes on a line of its own is read

### Requirement: The message for an existing worktree does not offer to delete work
When `go-local <n>` finds the worktree of the issue and it has uncommitted changes, the message SHALL NOT tell the person to run `git worktree remove --force`; when the recovery of the issue is to resume, it SHALL say that `go-local <n> --resume` saves that work before it continues, and otherwise it SHALL say what the recovery says. When the worktree has no uncommitted changes, its run has ended and the recovery is to build in it, `go-local` SHALL enter it again. When it has no uncommitted changes and its run has not ended, the message SHALL be that the worktree already exists and that the run is to be finished or removed first.

#### Scenario: The worktree has uncommitted changes
- **WHEN** the person runs `go-local <n>` without `--resume`, the worktree of the issue has uncommitted changes and the recovery is to resume
- **THEN** the message says that `go-local <n> --resume` saves that work before it continues and does not mention `git worktree remove --force`

#### Scenario: The recovery is not to resume
- **WHEN** the person runs `go-local <n>`, with or without `--resume` and without `--retry`, on a failed build with a kept worktree and the recovery is to fix, to raise a limit, undecided or to retry
- **THEN** it prints the line of the recovery and changes nothing: nothing is committed, moved or started

#### Scenario: The worktree is clean
- **WHEN** the worktree of the issue exists with no uncommitted changes and its run has not ended
- **THEN** the message is the one `go-local` prints today

#### Scenario: The worktree is clean and its run has ended
- **WHEN** the worktree of the issue exists with no uncommitted changes, its run has ended and the recovery is to build in it
- **THEN** the run enters that worktree again

#### Scenario: No recovery applies
- **WHEN** `go-local <n>` finds uncommitted work in the worktree of an issue that is neither `build-failed` nor an abandoned build
- **THEN** the message names the folder, says to commit or move that work and run it again, does not name `--resume` and does not mention deleting it

### Requirement: A local build with Claude keeps the quota windows
A local build with Claude SHALL read what the run used from the stream of entries that `claude -p` prints, which includes its rate-limit events, so that the quota windows of the account are kept in the state of the build, in the format the cloud usage uses, whenever Claude reports them. The text printed as the answer SHALL be the result of the final entry of the stream, not the stream. The flags of the cloud workflow SHALL NOT change.

#### Scenario: The stream has rate-limit events
- **WHEN** a local build with Claude ends and its output has rate-limit events with windows and a final result entry
- **THEN** the state keeps the quota windows with their utilisation at the start and at the end, and the terminal prints the text of the final result, not the stream

#### Scenario: The stream has no rate-limit events
- **WHEN** the output of a local build with Claude has a final result and no rate-limit events (an API-key repository)
- **THEN** the state keeps the totals and no quota, with no error

#### Scenario: The output is not a stream
- **WHEN** the output is one JSON object or plain text
- **THEN** it is read as before: the object gives the answer and the usage, plain text is printed as it came with no usage
