# Where `go` runs

English · [Español](execution.es.md)

`go` can build an issue in the cloud, on a person's machine, or both. There is no setting for it in `relevo.yml`: it follows from what is installed, which secret exists and one repository variable. This page explains each piece and what it means for the limits.

## The three places

- **Both** is the default: the `go` workflow is installed and a model secret exists, so the `go` label on a `ready` issue starts a cloud build, and anyone can still run `/relevo:go <n>` on their machine for another approved issue. The `ready` label alone is the approval and starts nothing: which of the two builds one issue follows from what a person does with it, the `go` label asks the cloud and the `go` command builds on the machine where it is run.
- **Cloud only** is the same, with people choosing not to build by hand. Use it to build without anyone waiting.
- **Machines only**: `/relevo:init` does not add the `go` and queue workflows. Each person builds with their own Claude session and quota, with no model secret in the repository. A `go` label has no effect there: nothing answers it, and `/relevo:doctor` and `/relevo:status` say so.

## Which branch the cloud reads

A label event runs the workflows of the repository's default branch, and those workflows check out that branch, so the cloud also reads `relevo.yml` from the default branch. A build on your machine reads the `relevo.yml` of your working copy instead.

Where a build starts does not depend on the default branch: the branch of an issue always starts from `origin/<branches.base>`, in the cloud and on a machine, and its pull request targets the base branch.

With `main` as the default branch and `dev` as the base, a build still branches from `dev`, but a change to `relevo.yml` or to a workflow on `dev` reaches the cloud only after `dev` is promoted to `main`. Making the base branch the default branch makes those changes apply as soon as they are merged into it, and a pull request body with `Closes #<n>` then closes the issue too. `/relevo:doctor` warns when `relevo.yml` on the default branch differs from the one on the base branch.

## Pause the cloud without a pull request

Set the repository variable `RELEVO_CLOUD_GO` to `off` (Settings > Secrets and variables > Actions > Variables). A `go` label then starts nothing and the queue dispatches nothing. The label stays on the issue as a pending request, and the issue stays `ready`, which a local build can still take. Delete the variable, or set anything else, to resume: the queue serves the requests made during the pause at its next evaluation (a `go` label older than 15 minutes that nothing answered), with nothing applied again; run the queue workflow by hand to serve them at once. It has to be a variable and not a file because a label event runs the workflows of the default branch, so a change to a file would need a pull request first.

Building by hand while the cloud is on needs no pause: a local build applies no label that starts the cloud, claims the issue with `building` and `local`, takes no slot of `limits.concurrent_agents`, and never puts an issue in the queue of the cloud (a build that would have to wait reports why and leaves the labels as they were). It can take a `queued` issue; a `blocked` one is refused.

## When the cloud has no credential

A repository with the `go` workflow but no `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` does not fail. A `go` label is removed, the issue stays `ready`, and one comment says that the cloud is not configured, naming `/relevo:go <n>` for a local run and the two secrets for the cloud. `/relevo:doctor` warns about it.

## Two credentials

| | API key | Subscription token |
|---|---|---|
| Secret | `ANTHROPIC_API_KEY` | `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`, with all whitespace removed) |
| `limits.run_max_cost` | a real ceiling on spending | only a notional ceiling |
| Main control | the cost | `limits.run_max_turns` and a low `limits.concurrent_agents` |
| When it runs out | an error from the provider | the usage window of the account is used up |

- With a subscription the quota is shared by every run and by the interactive use of the account that owns the token, so `/relevo:init` sets `limits.concurrent_agents` to 1 for it.
- The mode is deduced from the name of the secret. If both exist, `/relevo:doctor` warns and says which one the workflow uses.
- The secret and the credential line of `relevo-go.yml` (the one that is not commented out) must be for the same mode. If only one secret exists and the workflow passes the other one, a cloud build stops with no credential, so `/relevo:doctor` warns before the first build and says which line to put. `/relevo:init` switches that line for you, and keeps one you already switched.
- Read the current Anthropic terms on automated use of a subscription, and the README of `claude-code-action`, before relying on a subscription token for a team. Relevo does not judge them; `/relevo:doctor` leaves a one-line reminder.

## What the build installs

The agent of the build loads the Relevo plugin from the package that the job unpacks at the version `RELEVO_VERSION` pins (`--plugin-dir` in `claude_args`), not from a marketplace: one pin decides the scripts and the skills, nothing is cloned from the plugin repository, and a private plugin repository needs no `RELEVO_PLUGIN_TOKEN`. A workflow copied from an older version still adds the marketplace; `/relevo:init` updates it. The build job of the go workflow installs the toolchain of the stack of the platform of the issue, so that the agent and QA can run the checks of your project: Flutter with `subosito/flutter-action` and PHP with Composer for Laravel with `shivammathur/setup-php`. Each step is guarded by the stack, so only the one for the issue runs. Vue needs only Node, which the job already has. Change the versions and the caching in `relevo-go.yml` to suit the project. Installing the dependencies is yours to add (`npm ci --ignore-scripts`, `composer install --no-scripts`), because the package manager and the lockfile vary. `/relevo:doctor` fails when a Flutter or Laravel platform has no active step, because every cloud build would then fail QA after spending the run. As a second guard, the build job checks, right before the agent starts, that every tool the profile of the platform lists (`flutter`; `php` and `composer`) is on the path of the runner. If one is missing, no model turn is spent: the issue becomes `relevo:build-failed` with a comment that names the missing tools and says to enable the toolchain step and then to apply `relevo:go`, which builds a `build-failed` issue with no branch again.

## The validation gate and its receipt

Before any reviewer starts, a script (`scripts/validation-gate.mjs`) runs the checks that need no judgement, once: the `analyze` and `test` commands of the stack profile from the folder of the platform, the diff scanner for temporary markers and credentials, and the check for restricted files. It prints `green`, `red` or `could-not-run`, and no agent runs it. A `red` gate goes back to the developer agent with the end of the failing output and uses one of its attempts; a `could-not-run` gate (a tool is missing) ends the run with "automated validation could not run" and names the tool, because the developer agent cannot install one.

The gate writes a **receipt** under `.relevo-receipt/` in the working folder. Git ignores that folder, so the receipt is never in the diff or in a commit. It holds a hash of the diff against the base branch (without the generated files of the profile), the base commit, each command with its exit code, duration and the last 4,000 characters of its output (with a marker that says how much was left out), and the status. Before each reviewer starts, `scripts/receipt-check.mjs` recomputes the hash of the diff as it is now; if a file changed since the receipt was written, or the status is not `green`, no reviewer starts and the gate runs again.

The receipt guards against an omission or a mistake: a reviewer cannot start on code whose checks did not run. It is not a defence against an agent that writes a false file; the guards of the commit remain the enforcement.

A command that takes minutes does not depend on the 2-minute limit that the tool of the agent puts on a foreground command: `scripts/long-run.mjs` runs it in the background with a log and a status (`start`, then `wait` or `status`, which print one line: `running`, `passed`, `failed` or `interrupted`), and the output goes to the log file directly, so it stays readable if the job is killed. `go` runs the gate through it, and the developer runs the full test suite with it as the `test` check of the profile (the command comes from the profile, not from the agent). When that run passes on a diff that did not change while it ran, the gate does not run the suite again and the receipt marks the command `reused`, with the seconds it took when it ran. The reuse key is the diff hash, the command and the folder of the platform; a check that ever failed on that key is always run again, so reuse never hides a red result, and no option records a result without running the command. The record is `.relevo-receipt/checks.json`: like the receipt it is a convenience in the working folder, not a security boundary, and the CI of the pull request runs the checks again. The reviewers read the results from the receipt and never run the tests. The key counts the files git does not track yet and does not ignore as part of the diff, so a new file does not break the reuse between the developer's run and the gate; a suite that leaves new files that git does not ignore changes the key, and the gate then runs it again (the safe direction).

## Checks before the agent

The build job reads the issue before the agent starts and stops, without a model turn, when something it needs is plainly missing: a reference that could not be fetched, a file or variable declared under `External inputs` that is not there, or a path listed in the `installed:` key of the stack profile that the install step did not create. The issue returns to `needs-spec` (or `build-failed` for the missing install) with a comment that names what is missing. The specification is checked again once it is written, before any code: a task that edits a protected path or adds a dependency the issue does not allow stops the run there.

- **It is a step of the workflow that is new.** A project takes it by running `/relevo:init` (it updates the workflow in place) and raising `RELEVO_VERSION`. A workflow copied from an older version keeps working without the check.
- **Dependencies need an install step.** Where the profile lists `installed:` paths, enable the install step for your stack in the workflow (the template has commented examples for Flutter and Laravel). Without it a run now stops early instead of letting QA fail late.
- **It only saves work.** The checks never replace the guards that already exist; see [Security](security.md).

## Files that two issues share

The planner that the queue and `go` both use holds an issue that names a file another issue also names, until that other issue is merged. It reads the issue bodies only, so it needs no extra permission, but it does read the issues in `relevo:in-review`, `relevo:pr-open` and `relevo:changes-requested`, besides the ones it already read. The comment that says why carries a hidden marker with the file and the issue: its time is when the wait began, which is how `limits.shared_file_wait_hours` is counted without any state outside the issue.

Before the hand-off `go` runs `scripts/integrate-base.mjs`: it probes the merge in memory, merges the base branch when it is safe and runs the gate again. `integration.regenerate` is a shell command that runs from the folder of the platform when a generated file conflicts; it comes from your `relevo.yml`, which a person reviews, never from an issue.

## Pinned actions and cached downloads

The workflows pin the actions they use for the checkout, Node, the cache, Bun and the App token to a full commit and write the release in a comment (`uses: actions/checkout@3d3c42e5… # v7.0.1`), so a moved tag cannot change what a run executes. These releases run on Node.js 24; the earlier ones printed a deprecation warning on every run. A self-hosted runner has to be recent enough for them (Actions Runner v2.329.0 or later). To raise a pin, read the commit of the release in the repository of the action, replace both the commit and the comment, and run the workflow once. `/relevo:doctor` warns when a workflow still uses an action that runs on Node.js 20 and never edits it; `/relevo:init` merges the new text and keeps a pin that you chose.

The build job installs Bun (`BUN_VERSION`, the version `claude-code-action` installs by itself) and OpenSpec (`OPENSPEC_VERSION`) and keeps both in the cache, under a key that holds the pinned version, the operating system and the architecture: raising a pin installs the new version and restores nothing of the old one. Bun is given to the action through `path_to_bun_executable`, which avoids the download that the action makes on every run, and the job stops before the agent if the restored binary does not report `BUN_VERSION`. The caches are saved right after the install and **before the agent starts**, never when the job ends: the agent has a shell, and a cache saved afterwards could hold files that it changed. If you pin another release of `claude-code-action` that needs another Bun, change `BUN_VERSION` with it.

## Self-hosted runners

The Relevo workflows run on `ubuntu-latest` unless `relevo.yml` names another runner. To use your own, list its labels:

```yaml
runner:
  labels: [self-hosted, linux-build]
```

`/relevo:init` asks whether you use a self-hosted runner and writes the labels into `relevo.yml` and into every `runs-on` of the workflows it adds. `runs-on` is read before any step runs, so a workflow cannot read `relevo.yml` itself: the file and the workflows have to agree, and `/relevo:doctor` fails and names the file when they do not (for example after you edited a workflow by hand, or when the ship workflow comes from a newer template). To change the runner later, change `runner.labels` and each `runs-on`.

What Relevo assumes of the runner:

- **It has `git`, `gh` and `jq`.** GitHub's images have them and yours may not. The build job checks them with the tools of the stack, and a runner that lacks one stops before the agent, without a model turn, with a comment on the issue that names the tool. Node is installed by the job.
- **It keeps its files between jobs.** Relevo never asks whether the runner is ephemeral, because it cannot check the answer. Each job installs OpenSpec under the temporary folder of the job at the version in `OPENSPEC_VERSION`, not globally; the Antigravity run keeps its binary, plugin and settings in a home folder of the job; and a last step, which runs even when the job fails, removes what the job added to the workspace. It does not clean the rest of the workspace, because your own jobs may rely on its caches.
- **Toolchains are yours to provide.** On a self-hosted runner you can keep the Flutter or PHP steps of `relevo-go.yml` (they install the toolchain per job) or preinstall the SDKs on the machine and comment the steps out; the toolchain check of the build job passes either way as long as the tools are on the path. `/relevo:doctor` cannot see an SDK on the machine, so with the step commented out it still reports that the go workflow installs no toolchain; that failure can be ignored in this case, so keep a note of why the step is off.
- **Antigravity needs x86-64 Linux.** The pinned binary is `linux-x64`.

A runner with `limits.concurrent_agents: 1` is the same machine that runs your pull request checks, so a build of up to 60 minutes holds them up. Add runners with the same labels rather than raising the limit.

An iOS build needs macOS with Xcode, so a cloud run for an iOS platform needs `runner.labels` that name a Mac runner. `review` is a local step: the iOS review runs on your Mac against a booted simulator and never on the Linux runner.

### Several runners on one machine

Each runner process runs one job at a time, so several runners on one machine are how builds run in parallel there. What they keep apart and what they share:

| Kept apart by each runner | Shared by every runner of the machine |
|---|---|
| The workspace (its own `_work` folder) | The home of the runner's user (`~/.claude` and the files the tools keep there) |
| `$RUNNER_TEMP`, where each job installs OpenSpec and the plugin | The package caches of the tools (pub, composer, gradle, npm) |
| The tool cache of the toolchain actions | The Docker daemon |
| The branch of the issue (one build per issue) | The ports of the machine |

A runner registered under your own user also shares `~/.claude` with your interactive Claude Code sessions. Concurrent writes to a shared cache or settings file can collide; this was not tried here. Registering each runner under its own user of the machine, or in its own container, removes the shared home and caches. It does not remove the Docker daemon or the ports.

- **Builds that can run at once** are at most the smaller of `limits.concurrent_agents` and the free runners that can take a build job. Every job of the Relevo workflows runs on `runner.labels`, except the build job of `go`, which runs on `runner.build_labels` when it is set. When the builds share the runners of the other jobs, register more runners than `limits.concurrent_agents`: with three runners and a limit of 3, three builds take every runner and hold up the checks of your pull requests and the other workflows.
- **The Supabase stack does not parallelise on one machine.** Its checks start containers on the machine (see [Stacks](stacks.md)), and two such builds at the same time can collide on the ports and the containers. Do not let two builds for a Supabase platform run together on one machine, or give each runner its own machine.
- **`limits.concurrent_agents` is not exact when gates overlap.** The gate of an issue counts the issues labelled `relevo:building`, and the gate of one issue does not wait for another's. With a single runner the gates queue behind the running job and the limit holds. With two or more runners, or on the runners of GitHub, two issues labelled together can both find a free slot and start, so the limit can be exceeded by the number of gates that overlap. The next evaluation of the queue sees the real count and starts nothing more until a slot frees. This is a known limit, not a setting to tune.
- **An edit of an approved issue withdraws the approval at once.** `relevo-queue.yml` also listens to `issues: edited`, in a job of its own (`withdraw`): when the title or body of a `ready`, `queued` or `blocked` issue really changes, by anyone, it removes the lifecycle label and `go` and comments who edited, who approved and the next step (read it and approve it with `ready`). It reads no secret, needs no model credential and is not paused by `RELEVO_CLOUD_GO`, because a local `go` still reads the approval. Labels, assignees, milestone and comments, or a save with the same text, change nothing. If the job fails, its run fails in Actions and `go` still withdraws the approval when it plans the build. A repository whose workflows predate this gets it when `/relevo:init` updates them. On a machine, `/relevo:go <n>` in a session you can answer, on an issue edited after `ready`, says who approved it and when and what was edited, and asks once: approve the current text and build, or stop (a stop, a run nobody can answer, the cloud and a session on the web withdraw the approval as before).
- **The queue starts when a build ends.** The labels that a run sets use the workflow token, and GitHub starts no workflow from an event made with it, so `go` has a last job, `requeue`, that starts `relevo-queue` once the build ended (built, failed or cut) and when the light job fails after claiming the issue. It is a job of its own so that only it holds `actions: write`; the job that runs the agent does not. If the repository has no `relevo-queue.yml`, it warns and the schedule is the only path.

### Giving the builds their own runners

Only one job of Relevo is heavy: the build job of `go`, which installs a toolchain, runs the agents and can last an hour. The others (the decision of an issue, the queue, the label sync of a review, `ship`, the reminders and the digest) last seconds or only wait. `limits.concurrent_agents` limits the builds of **one repository**; nothing limits builds across repositories except the number of runners that can take a build job. If four runners on one server are shared by every repository, four builds can start there at once, and each one holds a runner that the pull request checks and the light jobs need.

To keep builds on their own runners, label some runners for them and name the label in `relevo.yml`:

```yaml
runner:
  labels: [self-hosted, linux]            # the light jobs
  build_labels: [self-hosted, relevo-build]   # only the build job of go
```

`/relevo:init` asks, after you say that the repository uses a self-hosted runner, whether the builds have runners of their own, and writes the labels into `runner.build_labels` and into the `runs-on` of the build job and of no other job. `/relevo:doctor` compares each job with its own setting and reports both runners. Without the key nothing changes: every job runs on `runner.labels`.

- **The number of build runners is the limit of the machine.** If one runner carries the build labels, one cloud build runs at once on it, across every repository that uses those labels; the others wait in GitHub's queue of the job. Relevo's own queue is not changed: it still dispatches up to `limits.concurrent_agents` and does not look at which runners are free (that needs administration permissions that the workflow does not have). A claimed issue counts as `building` while it waits.
- **The light jobs can stay on the runners of GitHub.** To make your server do nothing but build, leave `runner.labels` unset and name the server only in `runner.build_labels`: the light jobs run on `ubuntu-latest` and the machine runs builds only.
- **The checks of your project are yours.** The workflows of your project (its CI) are not Relevo's and there is no setting for them. If they run on the labels of the build job, a build can hold the runner that a pull request check needs: give them labels that the build job does not use. `/relevo:doctor` names the workflows that share the labels, as advice, and changes nothing.
- **Runners on one machine share its memory and processors** whatever their labels. Separate labels decide which job takes which runner; they do not reserve capacity, so size the number of build runners to what the machine can build at once.
- **A build that waits says so.** When the issue is claimed, the progress comment says that the build waits for a runner; when a runner takes the job, that same comment shows the phase, and the minutes count from that start, so the wait does not count against `limits.run_max_minutes`. After `limits.building_alert_hours`, `/relevo:status` reports the issue as waiting for a runner, for how long, and the two ways forward: look at the build runners, or build the issue on a machine.
- **A build that no runner took returns to the queue.** GitHub cancels a job that waits too long for a self-hosted runner: a job can be in the queue for 24 hours before it is automatically cancelled ([usage limits of GitHub Actions](https://docs.github.com/en/actions/reference/limits), "Job queue time", self-hosted; read on 2026-11-17). The `requeue` job then returns the issue to `queued` with a line that says that no runner took it, instead of ending it as a failed build, and the queue tries again. A build that started and was then cut is reported as before.
- **Antigravity** replaces blocks inside the build job, so it runs where that job runs: its build runner must be Linux x86-64, as its step already requires.

The agent's code runs with the permissions of the runner's user, which on your own machine can reach your network. An ephemeral runner, or a container, is the barrier; see [Security](security.md#what-it-does-not-protect). Checked on one self-hosted runner: `$RUNNER_TEMP` is emptied between jobs, but `claude-code-action` keeps its state in the home of the runner's user (settings, caches and the transcripts of its sessions under `~/.claude/projects`), which Relevo does not remove; clean it yourself if the transcripts, which hold what the agent read and wrote, should not stay.

## What a cloud run reports

After each cloud run a comment gives the turns, the cost and the tokens that the agent runner's log reports (the cost is notional with a subscription). When the log does not have them nothing is posted. When the log has them, the comment also lists each agent (the main agent and every subagent) with its model, effort, turns, minutes and an estimated cost, and the real cost of each model. The cost of an agent is a share of the cost of its model by the weighted input side of its messages (the output tokens of a streamed message are a snapshot taken before the answer is complete), so it is written as "about"; the estimates of a model add up to its real cost. The hidden marker carries the same figures under `agents` and `models`, which the digest ignores. A run that stopped because the usage limit or the credit was reached says so and says when the issue will retry (see below); any other failure keeps the generic comment with the link to the run. When a role is on `auto` or the issue asked for a model, the comment also says, for each role, the model and the effort it was launched with, whether the choice came from the configuration, from `auto` or from the issue, and why (`Models chosen: ...`), and the marker holds the same under `plan`; a run made without a model plan gives the comment it always gave. When the developer went up on a retry, the comment says each step (`The developer went up on a retry: haiku to sonnet on attempt 2 (QA rejected)`) and the marker holds it under `escalated`.

The same comment holds a hidden marker with those figures, which the daily digest adds up: it ends with a line such as `Usage, last 7 days: 3 runs, 35 turns, about $3.75, 1,350 tokens.` and says when the cost is notional (for all the runs, or `notional for 1 of 2 runs`). Only the runs of the last seven days that left a marker are counted. Runs made before your project raised `RELEVO_VERSION` to the release that writes the marker have none and are not counted, and the figures are never guessed from the text of the comment, so the line fills in during the first week. The digest still posts nothing when nobody is waiting, whatever the usage.

**The main agent's share.** When some of those runs have the list of agents in their marker, the digest adds one line after the usage: `Main agent: about 55 % of the cost and 300 of 420 turns (3 of 4 runs).` The main agent is the orchestrator of `go`, which reads the issue, launches the developer and the reviewers and relays what they say. The figures come from the agents listed in the usage comment of each run, and only the runs that list them count (the line says how many of the runs of the usage line); a run without the list is left out, never guessed. The cost of an agent is an estimate, so the share is written as "about", and it is a ratio over the same runs, so it holds when the cost is notional. When the share is above half the line says so: that is a prompt to decide, not a decision. The options are a cheaper model for the orchestrator, fewer turns for it (less to read and relay), or leaving it as it is, and none of them is applied automatically; the model plan chooses the model of the developer and of the reviewers, not of the orchestrator. Turns matter too: the runner counts only the turns of the main agent against `limits.run_max_turns`, so a main agent with many turns is also what reaches that limit. A week of runs may be few, so judge the share by the number of runs it covers.

The same marker also holds the seconds each phase of the build took (with the attempt of each QA cycle) and the class of the outcome: `built`, `inputs`, `policy`, `qa-non-fixable`, `qa-fixable-after-retries`, `conflict`, `limit` (the run stopped at a limit or was cut by the runner or the job) or `other` (it ended with no result of its own, for example when the agent stopped by itself). `/relevo:status` and the digest print a line such as `Outcomes, last 7 days: 4 built, 1 stopped for missing inputs; seconds per phase: development 1,200s, QA 400s; 2 without a phase record.` Runs made before your project raised `RELEVO_VERSION` have no phases or class and are counted as `without a phase record`. Nothing is stored for it; the line is read from the markers each time. The time of a phase is announced by the `go` skill, so the figures are as good as that announcement. The marker also holds, apart from the phases, the seconds of each QA lens with its attempt (`spec`, `security`, `code`, `interface`), announced by the `go` skill when it launches each lens. A lens lasts until the next lens or the next phase begins, so its figure includes the receipt check before the one after it. `/relevo:status` and the digest do not add these up; read them from the marker of the run.

When the gate wrote a receipt in the working folder, the comment also lists the seconds of each check (`Checks of the gate: analyze 12s, test reused (454s when it ran).`), and the marker holds them under `checks`; the digest ignores that key. A run with no readable receipt gives the comment it always gave.

Every comment that Relevo posts follows `language` in `relevo.yml`, including this one and the comments about a run that failed before it decided, that ended without a result, that stopped at a usage limit or that was cut. The words are in the message catalog and the commands and labels in them are the same in both languages. Text that comes from elsewhere (a finding of QA, a branch name, the detail of a commit the guard refused) is quoted as it is. The one exception is a run that fails so early that the Relevo scripts could not be installed: then the workflow posts a single English sentence, so that the issue is still told.

An issue that waits for a free agent gets a comment that says how many runs are active and which issues they are, how many issues are ahead of it, and how long the recent builds took (the median of the last ten builds that the go workflow ran, looked for among its last 30 runs, with how many there were). Those figures are read from the issues and from the runs of the repository when the issue is queued; a figure that cannot be read is written `unknown`, and nothing is estimated. Reading the runs needs `actions: read` on the light `decide` job, which is read only; without it the duration is `unknown`. The comment is not updated while the issue waits.

### A usage limit retries by itself, and the quota is visible

When the log of a cloud run shows that the usage limit, the quota or the credit of the model account was reached, the final step of the go workflow does not mark the issue `build-failed`. It puts the issue back in `queued` and posts one comment that says when it will retry, with a hidden marker (`<!-- relevo:retry ... -->`) that holds the time and the number of the retry. The time is the reset time that the rate-limit event of the log gives, plus a minute, when it is in the future and at most 8 days away. When the log has none, or it is not credible, nothing is invented: the retry is after a back-off of 30 minutes, then 2 hours, then 5 hours, and the comment says that the time is a back-off and not a prediction. The waits are minimum waits: the queue looks every 2 hours and after every build, so the retry starts at the first look after its time, which can be up to about 2 hours later.

- The planner (the queue and the decision of the go workflow) does not start a `queued` issue before its time and posts nothing about it. Building it on your machine with `/relevo:go <n>` overrides the wait.
- Only one issue that is retrying after a limit starts at a time, and none while another is building: the first shows whether the quota is back. The others wait, and the queue is evaluated when it ends.
- The retry is bounded: after 3 retries that again end at a usage limit the issue is `build-failed` and the comment asks a person. A marker older than 24 hours is an earlier episode and does not count. Only a comment of a bot counts as a marker. When the comments of the issue cannot be read, the step cannot check the bound and stops instead of retrying.
- A retry never discards work. The issue goes back to the queue only when the rescue step kept the work (the retry resumes from that branch) or there was none; when the work was refused by a scan, could not be pushed or the remote branch holds other commits, the issue is `build-failed` and the comment says what was not kept. Every guard works as in any other run.
- When the queue starts several builds in one evaluation it waits 60 seconds between one and the next (less when the dispatch would last over 5 minutes), so that they do not reach the quota together. It is not a setting.
- The usage comment adds the quota the log reports: for each window (`five_hour`, `seven_day`, other) the utilisation at the start and at the end of the run, and the reset time when the log gives it, and the marker carries it under `quota`. A log without these events, such as an API-key repository (it has no weekly window), gets no quota phrase. The fields come from the `rate_limit_event` entries of the log; a figure that is not a number from 0 to 1 is left out, and nothing is estimated.

An installed go workflow must be the version with this step (`/relevo:init` reports an older one); an older one keeps ending in `build-failed`.

## When a run stops at a limit or is cut

A cloud run has four limits (the turn and cost limits can be turned off with `none`; the other two cannot): `limits.run_max_turns` (the runner counts the main agent, Relevo the subagents together), `limits.run_max_minutes`, `limits.run_max_cost` and the `timeout-minutes` of the build job. Before it launches another agent `go` asks `run-budget.mjs`, which counts the turns of the subagents from the usage block that ends each report and the minutes since the run entered `planning`. When one limit was reached no other agent starts: the run takes the failure path with the reason `run limit reached`, commits the work as `wip: stopped by limit (#N)`, pushes it to the branch of the issue and names the agents that did not run. The guard fails open: when it cannot read its inputs it says so and the run goes on.

**The hard stop.** The minutes limit stops the start of an agent; what is already running has until the hard stop, which is the limit plus 10 minutes. In a cloud build it is never later than 5 minutes before the `timeout-minutes` of the build job (with the defaults, 55 minutes after the job starts), when the installed workflow is the current one and that value can be read. No setting changes the margin. At the hard stop:

- a long command (the test suite, the validation gate) is ended with the processes it started, its status says `cut` and no result of a check is recorded;
- a subagent's next tool calls are refused, so that it writes its report and ends;
- the run takes the same path as at any limit, and the comment says what was cut.

A hook of the plugin (`hooks/hooks.json`) does the refusals, and also refuses to launch a Relevo agent after the minutes limit, so this does not depend on the model remembering to ask. It runs before every tool call of every session where the plugin is enabled and says nothing outside a build in progress. What can still run past the hard stop is a command that a subagent started in the foreground just before it, for as long as the shell tool of the runner allows (up to 10 minutes).

**What the developer sees.** In a build of `go`, every launch of the developer (build, fix, replica and integrate) gives it the UTC time of the minutes limit and of the hard stop, the same times the hook enforces (a resumed run and an earlier job deadline are already counted), when the budget guard can read the limits. The QA lenses and the orchestrator do not get them, and neither do `/relevo:fix` and `/relevo:review`, which have no minutes limit. A cut loses no work: the checkpoint keeps it and a resume continues from it, so the developer is told to use the time it has and not to wrap up early. It uses the clock only to decide whether the full test run can still end before the hard stop; when it judges that it cannot, it does not start it and says so in its report, and the gate runs the checks afterwards in any case.

When a cloud run has no usage figures to report (a cut run can leave none), the usage comment says that the usage is unknown, why, and links the run.

When the runner itself cuts the agent (its turn or cost limit) or the job is cancelled or times out, the failure path never runs. A step of the go workflow that always runs, **Keep the work of a run that was cut**, looks at the issue: if it is still `building` or `ready` no outcome was recorded, so it commits what is left in the working tree and pushes it, through the same scans as every commit of Relevo. Its result says in the comment what happened to the work:

- **kept**: the work is on the branch of the issue; `/relevo:go <n>` continues the build from there (`/relevo:fix <n>` is for work that QA rejected).
- **not kept**, with the file and the reason: a protected path, a restricted file, a temporary marker or a possible credential was found, and nothing was pushed.
- **not pushed**: the commit was made but the push failed.
- **existing branch**: the branch was already on the remote, so it was not touched.
- **nothing**: the working tree had nothing to keep, (the run is on a branch that is not the issue's and holds no edits). When the run never left the base branch, its edits are carried to a new branch of the issue and kept there; the base branch is never committed to. From any other branch, or when the issue's branch already exists, the edits are kept on a separate `rescue/<branch>` branch and the comment says so.

When the log of the runner says which of its limits cut the agent, the comment names it: the turn limit (`--max-turns`) or the cost limit (`--max-budget-usd`). A cancelled or timed-out job has no such result and keeps the general wording.

The install step of the job (`flutter pub get`, `npm ci`) can rewrite a lockfile before the agent starts. The step "Record the state of the working tree before the agent" records a fingerprint of every file that already differs from the commit, and the rescue and the checkpoints leave out the files that still have that content: otherwise the safe commit would refuse the lockfile, and the real work with it. `scripts/tree-baseline.mjs list` prints the files that are still as the install step left them, and QA gives that list to its lenses so that they leave those files out of the diff and report no finding about them. The `clean-tree` check of the preflight that `go` runs first uses the same record, so the files the install step rewrote do not stop the run before it starts. A local build (`go-local.mjs` and the worktree of an interactive `go`) records the same baseline itself, in its state folder, right after it installs the dependencies of the new worktree, so the `clean-tree` check does not stop it either. A file the agent changes afterwards is judged like any change, and a restricted file is never opened for this.

It never forces a push. The job has to live long enough for the step to run, so keep `limits.run_max_minutes` at least five minutes below the `timeout-minutes` of the build job (`/relevo:doctor` warns when it is not).

## Checkpoints and resuming

The developer does not build everything in one launch. `go` splits the pending tasks into groups, one per section of `tasks.md` (three tasks or fewer are one group), launches the developer for one group at a time, and after each group commits the files that changed as `wip: checkpoint <k>/<n> (#N)` and pushes the branch of the issue. The commit has the hash of the issue text as a trailer (`Issue-hash:`) and the numbers of the tasks of the group (`Relevo-Tasks:`, which is how a resumed run finds the template of a replicated build, since it numbers its groups again) and goes through the same safe commit as every commit (protected paths, restricted files, markers, credentials); the push is a fast-forward and is never forced. Each launch starts with a shorter context, and a cut or a limit loses at most the group in progress. The work that a run leaves when it is cut or stops at a limit is committed as `wip: stopped by limit (#N)` and names the tasks it holds in the same trailer: the ones checked in the `tasks.md` of the change that no commit of the branch names yet. So a template that the run left unfinished is found by its section too (`replica-plan.mjs template --section K`), and a commit with no checked task has no trailer. The commit after a QA rejection (`wip: rejected by QA`) does not name tasks.

`/relevo:go <n>` on a `build-failed` issue whose branch can be continued (or the `go` label on it, or the `--resume` flag, which forces it) and an issue made `ready` again both end in the same check: when its branch exists on the remote, `go` asks `resume-check.mjs`. The planner asks it first for `--resume` and the label, through the API when it has no checkout, so that a branch that cannot be continued is refused before the issue is claimed, with the reason and the step that fits. It **resumes** from the branch, builds only the pending tasks and writes no specification when every commit over the base is one that Relevo made for this issue (the specification, a checkpoint, or the work kept at a limit), the tip is a checkpoint or a limit commit with the hash of the issue text, and the text has not changed. Anything else stops the run with `branch already exists`, as before: a commit of a person, an issue whose text changed, work that QA rejected (that is for `/relevo:fix`), or a branch with only the specification. A branch with no commit over the base (a run that stopped before its first commit) holds nothing: the run starts it from the current base. To start over, run `/relevo:go <n> --retry`: it asks once, deletes the branch and builds from the beginning.

A resumed run records how many tasks were done when it started. If it stops at a limit again with the same tasks done, its comment says that resuming again will not help, names the limits to raise or the option to split the issue, and carries a hidden marker with the three limits that were in force (`<!-- relevo:stalled ... -->`, read only from a line of its own in a comment of a bot or of a person with a role in the repository). A resume (`/relevo:go <n>`, `--resume` or the `go` label) is refused until a limit in `relevo.yml` is higher than the recorded one; a resume that finished at least one task writes no marker. A local run that resumes, with or without `--resume`, and that its runner cuts at the turn or cost limit (only the turn limit with Antigravity) with no task finished posts the same comment; the token limit and the fixed time of the Antigravity guard record nothing. A later local run that finishes a task, or that does not resume, posts a failure comment without the marker, so the record no longer holds.

The checkpoints stay in the history of the branch, because squashing them would need a force push; the squash of `/relevo:ship` removes them from the base branch.

## The schema and how the tasks are counted

Relevo builds with the `spec-driven` schema of OpenSpec, the one `openspec init` sets: the tasks are in `tasks.md`, in numbered sections, each task a box (`- [ ] 1.1 ...`). Another schema may track other files in another shape, and the groups and the progress would be wrong without a message, so the schema is checked twice, before any model is spent. `go` runs `scripts/schema-guard.mjs` before it launches the developer, and a schema that is not `spec-driven`, or one whose tasks OpenSpec does not track, ends the run as `build-failed` with the reason `unsupported schema: <name>`; the comment says to set `schema: spec-driven` in `openspec/config.yaml` (and in the `.openspec.yaml` of the change if it names another), merge that into the base branch and build again. `/relevo:doctor` reports the same problem earlier, as a failure of `openspec.schema` when the default schema of `openspec/config.yaml` is another one (and a warning when its `schema:` line has no usable name).

The tasks are counted as OpenSpec counts them, by one rule for every script of Relevo (`scripts/lib/tasks-file.mjs`): a list item (`-`, `*`, `+`, `1.` or `1)`, indented or not) with a box that holds at most one marker is a task, and only `x` (either case, with or without spaces) means done. A box with any other marker (`[~]`, `[-]`, `[]`) is unfinished and still part of the total, a bullet that is a link, or a bullet with no box, is not a task, and a task in a code fence counts like any other. A test compares the count with the one that `openspec instructions apply` reports, on a set of files, so the two cannot drift apart unnoticed.

## Replicated builds

The specification writes the recipe into `tasks.md`, and a script checks it (see also `Pattern:` in [Writing an issue](issue-format.md)):

```markdown
## Replication recipe

- Template: `section 1`          (or `pattern`, or `src/a.vue`, `tests/a.test.ts`)

## 2. Replicas

- [ ] 2.1 [replica] Invoices screen
  - Rename: Orders -> Invoices, orders -> invoices
  - Differences: a total column; no status filter       (or `none`)
```

Every task marked `[replica]` needs a `Rename:` and a `Differences:` line. `go` builds the groups that are not replicas first, then runs the gate and the QA lenses on that template with their own retries, and only then replicates. Each replica is its own group: one launch of the developer in replica mode with only its template, rename map and differences, on `replica-plan.mjs model` (one name below the planned model, not below `agents.dev.floor`; the planned model after the same target failed the gate twice; `model-plan.mjs escalate` after a third failure, or after the second when the planned model is already the cheapest, in which case a replica saves nothing), its own checkpoint, and the gate before the next one starts. The lenses run once at the end on the whole branch, so a replicated build runs them twice. Checkpoints, protected paths, the credential scan, the budget guard and `limits.run_max_cost` apply to a replica exactly as to any other work, and no configuration key was added. `replica-plan.mjs check` validates the recipe and `pattern-check.mjs` finds the merged change of `Pattern:`. When replicas ran, the usage comment lists them apart from the other agents (each target with its model, why it ran on that model, its attempts, turns and an estimated cost, and what the replicas cost against the rest of the run), and the marker carries them under `replicas`; a run with no replica gets no such phrase.

**A replica is cheaper only when the developer is on `auto`.** The model of a replica is one name below the planned model of the developer, and the planned model is only chosen for a developer on `auto` (see [Choosing the model for each issue](configuration.md#choosing-the-model-for-each-issue-auto)). The default configuration writes the developer's model, `agents.dev.model: sonnet`: the repository decided it, so every replica runs on `sonnet` and replication saves nothing. To get the cheaper replicas, set the developer to `auto`:

```yaml
agents:
  dev:
    model: auto
```

On `auto` the planned model follows the size of the change (pending tasks plus scenarios: up to 6 takes the floor, `haiku` with the default range; more takes `sonnet`). A small change is therefore planned on `haiku` already and its replicas have nothing cheaper to use (`replica-plan.mjs model` says that the developer is already at the floor), while a medium one is planned on `sonnet` and its replicas run on `haiku`. The usage comment shows the model that each replica ran on and why (the reason that `replica-plan.mjs model` gave, kept for the report through `--task`, and quoted in English), which is how to check it.

## When a run stops without a result

A run that is cancelled (for example at `timeout-minutes: 60`), times out or ends without an outcome used to leave nothing to learn from. Now the last commands of the agent are written, redacted, to the summary of the run page, and the comment on the issue says so. To see the output of a run that did finish, turn on `run.full_output` or start `relevo-go` by hand with `full_output` ticked: the log then has a group "Agent output (redacted)". Both appear after the agent step ends, not while it runs, and neither exists for `trust: public`. What is printed and saved, and what the redactor cannot promise, is in [Seeing what the agent did](security.md#seeing-what-the-agent-did).

**A runner that stops answering.** When a self-hosted runner loses its connection with GitHub in the middle of a build, none of the steps of the build job runs, so the job cannot close its own progress comment. The `requeue` job, which runs on another runner once the build ended as failed or cancelled, then replaces the comment that is still open by one line that says the build ended without an outcome because its runner stopped answering, with the link to the run. It changes no label and adds no comment: the issue stays `building`, and `status` alerts when a build shows no activity for `limits.building_alert_hours`. If every job of the repository runs on that one machine, `requeue` waits for it to come back, so the line appears late, not never.

## How long each stage takes

The digest ends with one line that tells where the time of an issue goes: the median of each stage that finished in the last seven days, and in brackets how many finished. The five stages follow the labels of the lifecycle:

| Stage in the line | From | To |
|---|---|---|
| gate | `relevo:ready` (or `relevo:queued`) | `relevo:building` |
| build | `relevo:building` | `relevo:built` |
| waiting for you | `relevo:built` | `relevo:in-review` |
| device review | `relevo:in-review` | `relevo:pr-open` |
| peer review | `relevo:pr-open` | the issue closed as completed |

- **Only the normal path counts.** A build that QA rejects, an issue sent back to the spec writer, a block or a request for changes is not a stage, and the days spent there are not part of any of them. An issue built again after a failure adds the build that worked.
- **A stage with no sample is not in the line.** In a solo review the stages are skipped and there is nothing to show; a digest with no stage at all has no such line, and it is still not posted when nobody is waiting.
- **A stage counts in the week it finished**, however long it lasted: a review that began nine days ago and finished two days ago counts with its whole length.
- **Nothing is stored for it.** The times are read from the events that GitHub keeps for the issues, newest first and until the end of the week, and then from the events of each issue that finished a stage. A read that fails leaves the digest without the line. A project gets the line when it raises `RELEVO_VERSION` in `relevo-digest.yml` to the release that has it.

## Following a cloud run

While a cloud build runs, one comment on the issue shows how far it is. It is edited in place, never added to, and looks like this:

```text
Relevo build in progress: QA (attempt 2 of 3)
Tasks: 6 of 9
Group 2 of 3
Running for 7 min
```

- **The phase** is planning, specification, development, QA or delivery. The `go` skill announces it when it enters each step, with the attempt number out of the allowed retries (`qa_retries`) when QA rejects the work and development starts again. If it announces nothing, the phase is deduced from the working tree, which cannot tell QA from a new attempt of development.
- **The tasks** are the checked boxes of `tasks.md` out of all of them. The workflow counts them itself every 30 seconds, so they do not depend on the agent.
- **The group** is the one in progress, out of the groups of the run (`Group 2 of 3`), shown while the phase is development. `go` builds the pending tasks one group at a time; the script that splits them records how many there are and the script that commits each checkpoint records the one it committed, so the group costs no turn. The developer marks each task as soon as it finishes it, so the tasks rise one by one, inside a group as well as from group to group, and a build small enough to be one group shows `Group 1 of 1` with its tasks rising while it works. A resumed run counts only the groups it still has to build.
- **The minutes** are whole minutes since the run started. A run whose minutes keep growing while its tasks and phase stay the same is stuck, or in a long step: open the run to read its log. The comment is edited only when its text changes, about once a minute.
- **When the run ends**, whatever the outcome, the comment is replaced by one line that points to the result (or, for a run that left none, says so) and links the run. The result itself is the comment that was always posted.

It shows the phase and the attempt, not what a subagent is doing inside them. A build on a machine posts no comment on the issue; it shows the same facts on that machine, as [the next section](#building-on-your-machine) says. To get the cloud comment in a project that already has the workflow, take the new `relevo-go.yml` through `/relevo:init`, which merges it with your changes, and raise `RELEVO_VERSION`; until then the runs build as before without it. The report never fails a run: if GitHub refuses an edit, the build goes on.

## Building on your machine

```bash
/relevo:go 42 --local
/relevo:go 42 --local --agent antigravity
```

It runs `scripts/go-local.mjs` of the plugin, which runs `claude -p "/relevo:go 42"` (or `agy -p` when `agent.build: antigravity`, `--agent antigravity` is passed, or the Antigravity runtime is detected via `ANTIGRAVITY_AGENT` / `ANTIGRAVITY_CONVERSATION_ID`) in a separate git worktree next to your repository, so your uncommitted changes do not matter, with the same turn and cost/token limits and the same closed tool lists as the workflow. Passing `--agent claude|antigravity` lets a dual-tool team build locally with either agent without editing `relevo.yml`; an Antigravity local run checks that `limits.run_max_tokens` is set before creating a worktree. For a single-person `tracker: files` project, `/relevo:init --local` lets you choose `claude`, `antigravity`, or both and writes the matching limit(s). A new worktree is removed when the run ends cleanly; it is kept, with its path printed, when it does not or when the run entered it again. `--dry-run` shows what it would do. For an issue that is `build-failed` and has no branch, `go-local.mjs 42 --retry` builds it again without approving it again. Nothing a local build does starts the cloud, so `RELEVO_CLOUD_GO` can stay on and `go-local.mjs` gives no warning about it.

In a Claude Code session, running `/relevo:go <issue>` without `--local` builds in a worktree of its own too, so you can run two at once and keep working in your checkout. The skill makes it with `scripts/go-worktree.mjs` (next to your repository, in `.relevo-worktrees/`, from `origin/<base>`, the same place as `--local`), enters it, and builds there; you see the build in your session. When the issue ends `built`, or a gate stops it before anything is built, the worktree is removed, unless the run entered a kept one again; after a failed run it stays. A worktree that stays has its path printed. The next `go` of that issue enters the kept worktree again once its run has ended (it recorded how it ended), unless `review` or `fix` made that worktree, the issue is built or later, or the recovery of its failed build is to fix, to raise a limit or undecided: ignored files stay, and it goes to the base branch, as a new one starts, unless it holds work that no commit has, which the run adopts. When that moves it to another commit, also when a confirmed `--retry` moved it before the run, the dependencies are installed again if an installed path is missing or the lock file differs, and `worktree.setup` runs again; what they write does not count as your uncommitted work, and if one fails nothing is removed and the worktree goes back to the branch or commit it was on. Otherwise nothing is installed or run again. `go-local.mjs` asks the recovery first and, when it is not to build in that worktree, prints its line and commits, moves and starts nothing. `--local --resume` first commits and pushes the uncommitted work of that worktree and enters it the same way; it also takes a run that recorded no end and has been quiet for more than 15 minutes. A run never removes a worktree it entered again, also when it ends well, with `--local` too: it says where the worktree is, and you remove it when you need nothing in it. A worktree whose run has not ended (another run may be building it) stops the new run, which tells you the command that removes it. A branch of the issue that your machine already has is fast-forwarded to the remote one. A local branch with no commit of its own, when the remote has none with commits, is moved to the base. In a project with a remote, one with commits, when the remote has none, or one with no commit of its own, is renamed under `relevo-backup/`, keeping its commits, and the run says so. A file that git ignores and that sits where the branch tracks a path (written by the install step, by `worktree.setup` or by you) is first moved to `relevo/set-aside/` inside the git folder, never deleted or overwritten, and the run names it and where it is; when the switch then fails it goes back, unless something else is in its place. A restricted file is not moved, nor a folder that holds one: the run stops, moves nothing and names it. When the run cannot switch it stops and says why, naming the files git listed. Inside a worktree that already exists, such as one made by `--local`, it builds where it is. When to use each is in [In the session or on its own](commands.md#in-the-session-or-on-its-own). `/relevo:review` still runs in your main checkout; the review of a Laravel backend needs no device, only the project's tests and its `vendor/`, and that of a Supabase database needs the Supabase CLI and a running Docker, and only touches the local containers.

**Dependencies of a new worktree.** A new worktree has no installed dependencies, so the checks could not run and the build would stop after the developer had spent tokens. Both local builds (`--local` and the interactive one) therefore install them before the developer runs: when a path that the profile of the stack of the issue's platform lists as `installed` (such as `node_modules`, `vendor` or `.dart_tool/package_config.json`) is missing, Relevo says so and installs from the lock file with the frozen command of its tool and with install scripts disabled (`npm ci --ignore-scripts`, `pnpm install --frozen-lockfile --ignore-scripts`, Yarn with `--immutable --mode=skip-build` or `--frozen-lockfile --ignore-scripts`, `composer install --no-scripts`, `flutter pub get`, which keeps the versions of the lock that your SDK allows: a frozen install would refuse every lock made with another Flutter SDK). Only the platform of the issue is installed; nothing is installed when the paths exist or the stack lists none. A `node_modules` that links to your main checkout is replaced by an installation of its own, and your checkout is not touched. If the installation fails, its tool is not on the machine, or the folder has no lock file, the build stops before the developer, shows the error, removes the worktree and changes nothing on the issue; build it again with `/relevo:go <issue>`: with no flag it chooses how a failed build continues. Cloud builds, `fix` and `review` do not do this, and Relevo never installs a missing tool or SDK. One later install is the same in every build of `go`, in the cloud too: when `go` switches to the branch of the issue and a file that the install rewrote differs there, it restores it, installs again in this way and, in a worktree, runs `worktree.setup` again; a file that changed after the install is never discarded. It does none of this, and does not switch, when the commit to check out holds a symbolic link that the base branch does not hold with the same target, because the install or the setup command could write through it: the message names the link and nothing is touched. If the switch fails after files were restored, nothing more is written or deleted, apart from the ignored files that go back from their backup: the message names the restored files, which are as committed now (or says which one is missing), and you install the dependencies and run `worktree.setup` again.

In Antigravity interactive chat sessions, running `/relevo:go <issue>` automatically runs the build inside an isolated subagent with `Workspace: 'share'`. This creates an ephemeral worktree automatically, allowing multiple chat tabs to build different issues concurrently without branch or OpenSpec collisions. The main repository root remains clean on the base branch, reserved for the developer and interactive `/relevo:review` sessions with connected devices. Upon opening a pull request, `review` restores the root workspace to the base branch, only in the main checkout and only when no other worktree holds that branch; it never fails the review for it.

`/relevo:status` lists the `ready` issues assigned to you that nobody asked to build, with `/relevo:go <n>` and, where the cloud builds, the `go` label, and alerts about an issue that has been `building` with no activity for `limits.building_alert_hours` hours, with how to restart it: return it to `ready`, which starts nothing, then request the build or run it on a machine. A stuck build with the `local` label is a local build, and the alert says who started it.

### In a session of Claude Code on the web

A session on the web does not build by default: its container has no hard limits of turns or cost, a build there would run on the model and the context of the conversation, and tools of the project may be missing. For a `ready` issue, `/relevo:go <n>` there builds nothing, says why, names the ways out (`--here`, the `go` label, a session on your own machine) and asks one question: whether to apply the `go` label so that the cloud builds the issue. It applies it only on a yes, to a `ready` issue, with the permission of `ready`. Where the cloud cannot build (no workflow, no credential, paused), it says that the issue needs a machine or the cloud, still names `--here`, and applies nothing. `--local` does not work on the web, with or without `--here`: it starts a separate process with hard limits, and the message says so and names the same ways out. A `build-failed` or `changes-requested` issue is different: without `--here`, `go` shows the line of its recovery. Only when the recovery is to resume does it also name the ways out and, where the cloud can build, ask whether to apply the `go` label, which it applies only on a yes and with the permission of `ready`; otherwise it offers and asks nothing, also with `--local`.

**`/relevo:go <n> --here`** builds in the container of the session, for a person who works only on the web and cannot or does not want to use the cloud. Only a person types it: no command offers it or adds it. The issue must be `ready`, or a `build-failed` one whose recovery is to resume (the build then continues from the branch), and its approval must hold, as in any session; the build then plans, claims (`building` and `local`, so the cloud does not take it), makes a worktree, builds group by group, runs the gate and the five QA lenses, and ends in `built` like any other build. It prints one notice, with no question and no wait: the turn and cost limits are not enforced for the main agent, there are no closed tool lists, it uses the model and the context of the conversation, the budget guard of the subagents still applies, and the build depends on the session staying alive. It spends your own usage. If a tool of the project is missing or its dependencies cannot be installed, nothing is claimed or built and the message names the `go` label and a session on your own machine. `--here` with `--resume` and `--retry` behaves as a web session defines them: `--resume` continues only if the text of the issue equals the hash on the branch, and `--retry` is refused (apply `ready` again and run `go` without `--retry`). Outside a web session `--here` is accepted and ignored, with one line that says it was not needed.

**If the container is lost during a `--here` build.** Each group of tasks is pushed when it ends, so the groups already done stay on the branch, but the issue stays in `building` and `local`, and nothing marks the build as stopped. To recover it, on GitHub remove `building` and `local` from the issue and add `build-failed`, then in a new web session run `/relevo:go <n> --here --resume`: it continues from the branch and builds only the pending tasks, if the text of the issue has not changed. To start again instead, delete the branch of the issue on the branches page of the repository on GitHub (a web session cannot delete it), remove `building` and `local`, apply `ready` again, and run `/relevo:go <n> --here`.

`/relevo:review`, `/relevo:fix` and `/relevo:ship` find the folder of the issue on their own, so two issues can be reviewed or fixed at the same time and nobody opens a worktree by hand. The rule is the same for the three, in this order:

1. **The folder where the issue already is.** If the branch, or the open review, of the issue is in a folder of the clone (a failed `go` keeps its worktree, for example), they work in that folder.
2. **This checkout, when it is not occupied.** A person who works on one issue at a time sees no change.
3. **A worktree that Relevo makes.** If the issue is in no folder and this checkout is occupied (see [`/relevo:review`](commands.md#relevoreview-issue-number---close)), Relevo makes a worktree beside the repository, in `.relevo-worktrees/`, installs the dependencies of the platform as `go` does, runs the setup command of the project if there is one, works there and says so in one line with the path. It does not ask.

If the session cannot enter that folder (it already runs inside another worktree, for example), the command stops with the path for you to open there and changes nothing. If the dependencies cannot be installed, or the setup command fails, it stops, shows why, removes the new worktree and changes no label or comment. In Antigravity, `review` and `fix` make the worktree and stop with its path, because an interactive session cannot change folders on its own. When the command tells you how to start the app of an issue that lives in a worktree, the command includes the full path of that folder.

**The setup command.** A new folder needs things only the project knows: environment files, ports, a local database. Declare `worktree.setup` in `relevo.yml` ([configuration](configuration.md)) and Relevo runs it in every worktree it makes, for `go`, `review`, `fix` and `ship`, before anything else. It is always read from the base branch, never from the branch of an issue, because it runs code on your machine and a branch or a pull request of someone else must not be able to change it. Without it, Relevo does not copy anything (it never reads environment files): it only says, by name, which files the main checkout has and the new worktree lacks.

**Removal.** A worktree that Relevo made is removed when `review` or `fix` ends well in it and nothing in it would be lost, and by `ship` after the merge when it runs on that machine. "Nothing would be lost" means: no uncommitted change or untracked file, every commit on the remote or in a merged pull request (in a project with no remote the commits stay in the local branch), and no review or evidence waiting. A worktree that holds an environment file or another restricted file that the main checkout does not have is kept, and the message says so; Relevo compares them by name and never opens them. A worktree that Relevo did not make, a locked one and the one your session is in are never removed. When it cannot be removed you are told why.

**Cleanup.** A merge made by the `ship` label runs on a runner and cannot reach your machine, so `status`, `go` and `review` also remove the worktrees that Relevo made whose issue is closed, when nothing in them would be lost, and say in one line how much space that freed. Without network a worktree is kept and the command goes on; one that cannot be removed is named with the reason and the command goes on. `go` keeps its own worktree and removes the one it made when the build ends well.

### What each way to build shows, limits and spends

| | Cloud build | Local build (`--local`) | Interactive build (`/relevo:go <n>` in a session) |
|---|---|---|---|
| Where it runs | A runner of the repository | A child process on your machine, in its own worktree | Your session, in a worktree of its own |
| What you see while it runs | One progress comment on the issue (phase, tasks, group, minutes) | A line in the terminal when the phase, the group, the tasks or an agent changes, and the command `go-local.mjs status <issue>` | The subagents in your session, and the same status command from another terminal |
| Limits | The turn and cost limits of the runner, and the guard of the subagents and of the minutes | The same limits and the same closed tool lists | The guard of the subagents and of the minutes; **no turn or cost limit on the main agent**, which runs on the model and the accumulated context of your session |
| What it spends | The account of the repository's secret; the usage comment says what | Your own account; the build prints one sentence with the turns, the estimated cost and the tokens, and keeps them in its state | Your own session; nothing says what the build used |
| What others see | The progress comment and the usage comment | Only the `building` label | Only the `building` label |

Choose the local build when you want to watch a build and bound what it spends: it has the limits of the cloud and prints what it used. The interactive build is the one to use when you want to watch the agents work and steer, and it has no hard limit.

**Reading the progress of a build on your machine.** A local build prints a line like `[12 min] development · group 2 of 3 · tasks 3 of 6` each time something changes, in the language of `relevo.yml`, from the files its scripts write and not from the model, with either agent. Its state lives in `.relevo-worktrees/.state/<repository>-<issue>/`, beside the worktrees and outside every working tree, so a commit never picks it up. It stays when the worktree is removed and is replaced when the same issue is built again on that machine. From another terminal:

```bash
node scripts/go-local.mjs status 42
```

It prints the phase, the group, the tasks, the minutes, when the progress last changed and, once the build ended, how it ended and what it used. It only reads. `/relevo:status` shows the builds running on this machine in one section, and lists without progress a local build (`building` with `local`) that has no state here, which runs on another machine; a cloud build is not in that list, its progress is the comment on the issue; the state of other machines is not visible to it. The same folder serves an interactive build: its scripts find it from the worktree, so `go-local.mjs status` and the budget guard work for it without a variable. `--local` from a session starts the build in the background, prints that command and ends its turn; you are told when it ends.

**Permission prompts in an interactive build.** A session with the default permissions asks before each command and each edit, and a build makes hundreds. The `go` skill does not declare a tool list of its own: it is not yet recorded that a session honours one, and a list nobody checked could allow a tool that the unattended run refuses. Until a check is recorded in `docs/pilot-findings.md`, allow the tools by hand, with the same list as the workflow (`Bash`, `Read`, `Write`, `Edit`, `Glob`, `Grep`, `Task`) in `.claude/settings.local.json`, or build with `--local`, which asks for nothing. Do not allow the web tools or the download commands, which the workflow refuses.

### Worktrees from your base branch

The Worktree button of Claude Code branches from the default branch of the remote (`origin/HEAD`) and cannot be given a branch name. If you work on `dev` and the default branch is `main`, every worktree it makes starts from `main`. `go` is not affected: it always builds from `origin/<branches.base>`. Setting `worktree.baseRef` to `"head"` starts from your local `HEAD` instead, which is stale unless the main checkout sits on the base branch and is up to date, so it is not the answer here.

If you want the button to start from your base branch, a `WorktreeCreate` hook can create the worktree itself. This is optional and Relevo does not install it. Save this script (change `dev` to your `branches.base`) as `~/.claude/hooks/worktree-from-base.sh` and make it executable:

```bash
#!/bin/bash
in=$(cat)
name=$(echo "$in" | jq -r .name)
cwd=$(echo "$in" | jq -r .cwd)
common=$(git -C "$cwd" rev-parse --path-format=absolute --git-common-dir) || exit 1
root=$(dirname "$common")
git -C "$root" fetch -q origin dev >&2 || exit 1
git -C "$root" worktree add -q -b "worktree-$name" "$root/.claude/worktrees/$name" origin/dev >&2 || exit 1
echo "$root/.claude/worktrees/$name"
```

Then register it in `.claude/settings.local.json` (a new session is needed for a hook to load):

```json
{
  "hooks": {
    "WorktreeCreate": [
      { "hooks": [{ "type": "command", "command": "$HOME/.claude/hooks/worktree-from-base.sh" }] }
    ]
  }
}
```

The hook prints only the path of the worktree on stdout; everything else goes to stderr. What it gives up: it replaces the default creation, so `.worktreeinclude` is no longer processed (copy files such as `.env` by hand) and the branch is `worktree-<name>`, not the prefix of the app. Checked with Claude Desktop on one machine: the Worktree button ran the hook with `session_id`, `cwd` and `name` as input and created the worktree from `origin/dev`. The Claude Code documentation describes the same event for the command line, which was not tried here.

## With Antigravity

`agent.build: antigravity` makes the cloud build run `agy` instead of `claude-code-action`; the rest of the workflow, the gates and the reports are the same file. The secret is `GEMINI_API_KEY`, and the limit is `limits.run_max_tokens` instead of `limits.run_max_cost`, because Antigravity has no cost limit: a run guard that Relevo starts around the agent enforces the turn and token limits of `relevo.yml`, and the quota of the Google Cloud project that owns the key is the ceiling that really holds. What it can and cannot enforce is in [Security](security.md#which-agent-builds). `/relevo:init` asks which agent builds and writes the workflow and `relevo.yml` for it. Local end-to-end builds (`go-local.mjs --agent antigravity` on `agy 1.5.19` with Gemini 4 defaults) and cloud runner setup, verified CLI download and quota-limit requeue have been verified live; a full cloud build completing with a billed `GEMINI_API_KEY` has not been run yet (`docs/pilot-findings.md`).

## Shipping with a label

`relevo-ship.yml` ships an approved issue when a person applies the label `relevo:ship` to it, with the same checks as `/relevo:ship` and no model, so it needs no model credential and no local copy. `/relevo:init` adds it in every setup, also when `go` runs only on machines. Like the other workflows it runs from the default branch, so it works once it is there: GitHub runs the workflows of an `issues` event only from that branch, so a copy on `dev` does nothing while `main` is the default. On a private repository on the free plan, where GitHub offers no branch rules, it counts the base branch as requiring no checks; a repository with no CI at all still needs `review.ship_without_ci: true`. The repository variable `RELEVO_CLOUD_SHIP` set to `off` pauses it: the label then does nothing until you delete the variable and apply the label again.

**The checks of the archive commit.** Shipping commits the archived specification to the branch and pushes it before the merge. A push made with the workflow's own token starts no workflow, so that commit gets no checks of its own. Because it changes only `openspec/`, the checks of the approved head count for it, and the comment after the merge says so: it names the commit whose checks it relied on (the merged commit, or the approved head when the archive commit had none) and says that the merged commit had no checks of its own, or that its checks had finished and passed, when it was merged. The same rule applies to `/relevo:ship`.

**GitHub has not computed whether it can be merged.** Right after a push GitHub may answer that it has not finished checking. The run waits and looks again for about 90 seconds, keeping the `relevo:ship` label; if the state never settles it stops, removes the label and says so, and applying the label again retries.

**Checks that are still running, and a base branch that moved.** If the only thing in the way is that the checks of the approved head have not finished, the run keeps the `relevo:ship` label and waits for them before archiving, then goes on. All the waiting of a run (these checks, the state GitHub is computing and the checks of the archive commit) shares one limit of 30 minutes, which ends inside the job's time limit. A check that fails, a conflict or a missing approval still stop at once, and they are never waited for together with running checks. If GitHub refuses the merge because another pull request entered the base branch a moment before, the run reads the pull request again, decides again and tries the merge once more; a second refusal stops it. When a run stops for a reason that only needs time (checks still running after the limit, a state that never settled, a merge refused twice), the comment says that applying the label again retries; for a conflict, an approval on older code or a failed archive it says what to do first. `/relevo:ship` waits for the checks and tries the merge a second time on the same terms.

**A specification that no longer fits the base.** Before it archives, the run checks the change's specification against the main specifications on the branch. If a requirement it adds already exists, or one it modifies is gone, the archive would stop, so the run stops first, before anything is pushed, names the capability and the requirement, and says that applying the label again does not help until `/relevo:fix` corrects the specification. `/relevo:review` runs the same check after it merges the base, so it usually shows up there.

**When the base branch requires checks.** Then GitHub refuses to merge a commit without them, and the run stops before archiving, naming what is missing. Set up a GitHub App once:

1. Create a GitHub App owned by your account or organization (Settings > Developer settings > GitHub Apps), with no webhook, and the repository permissions Contents, Pull requests and Issues set to read and write.
2. Install it on this repository only.
3. Store its App ID as the repository secret `RELEVO_SHIP_APP_ID` and a private key it generated as `RELEVO_SHIP_APP_KEY`.
4. Do not add the App to any ruleset's bypass list: it must follow the same rules as everyone.

With the App, the run pushes, merges and closes with the App's token, so your CI runs on the archive commit, and the run waits up to 30 minutes for it. If the checks take longer, the run stops without merging, and applying the label again resumes from the merge. The App is also worth it when you rely on workflows that run on pushes to the base branch, because a merge made with the workflow's token starts none. `/relevo:doctor` says whether the App is needed and whether its secrets exist.

**No checks at all.** If no check ran on the approved code, the label stops, because only the review vouches for it and a label cannot confirm that. Run `/relevo:ship <n>`, which asks you, or set `review.ship_without_ci: true` in `relevo.yml`.
