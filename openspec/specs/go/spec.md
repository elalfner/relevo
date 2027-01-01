# go Specification

## Purpose
Builds an approved issue into a branch: a build request starts the run, a script plans the models, the limits and the checks before the agent starts, the developer works group by group with a checkpoint after each, and the validation gate and the QA lenses review the result with one retry. A run reports its progress in one comment, keeps its work when it stops at a limit, can be resumed, and ends in a hand-off or in a single `build-failed` state with its reason.

## Requirements

### Requirement: Trigger
A cloud build SHALL start only for an issue that carries the `ready` label and receives the `go` label, when both labels were applied by users with write permission on the repository, and that has an assignee or can be given one. The `ready` label alone SHALL start nothing. A milestone SHALL NOT be required: an issue without one is evaluated like any other.

#### Scenario: Authorised label
- **WHEN** a collaborator with write access applies `go` to a `ready` issue that a collaborator with write access approved
- **THEN** the issue is evaluated by the gates

#### Scenario: Unauthorised label
- **WHEN** the `ready` label of the issue was applied by a user without write access and a build is requested or started
- **THEN** no run starts, and the `ready` and `go` labels are removed

#### Scenario: No milestone
- **WHEN** a build is requested for a `ready` issue with an assignee and no milestone
- **THEN** the issue passes this gate and is evaluated by the others, and no comment asks for a milestone

#### Scenario: No assignee
- **WHEN** a build is requested for an approved issue with no assignee and the person who asks for it can be assigned
- **THEN** `go` assigns it to that person, says so, keeps `ready` and goes on, without asking

#### Scenario: No assignee and an issue that says its route
- **WHEN** a build is requested for an approved issue with no assignee whose text has a `Route:` line, and the person who asks for it can be assigned
- **THEN** `go` assigns it to that person, says so, and builds it by the route of that line

#### Scenario: No assignee and nobody can be assigned
- **WHEN** a build is requested for an approved issue with no assignee and the person who asks for it cannot be assigned, or is not known
- **THEN** nothing is built, only `go` is removed, `ready` stays and a comment asks to assign the issue and request the build again

#### Scenario: The queue evaluates an issue with no assignee
- **WHEN** the queue in the cloud evaluates an approved `queued` or `blocked` issue with no assignee, such as one whose `go` was just refused for that reason
- **THEN** nothing is built, its labels stay and no comment is posted

#### Scenario: Who is assigned
- **WHEN** an issue with no assignee is built on a machine or on the web, or in the cloud
- **THEN** the person assigned is the one who runs `go` there, or in the cloud the one who applied `go`

#### Scenario: Approval alone
- **WHEN** a collaborator with write access applies `ready` to an issue and nobody applies `go`
- **THEN** no workflow run builds the issue

### Requirement: Gate 1, spec
Before building, `go` SHALL verify that the issue states scenarios and edge cases. It SHALL NOT invent them.

#### Scenario: Spec incomplete
- **WHEN** the issue has no scenarios or no edge cases
- **THEN** it is labelled `needs-spec`, assigned back to the spec writer with a comment listing what is missing, and no build starts

### Requirement: Gate 2, dependencies
`go` SHALL NOT build an issue whose `Depends-on` issues are not all merged, whether they are in this repository or in a linked one.

#### Scenario: Blocked
- **WHEN** a dependency is open
- **THEN** the issue is labelled `blocked` and the queue moves to the next eligible issue

#### Scenario: Blocked by another repository
- **WHEN** a dependency is `acme/api#12` and it is open
- **THEN** the issue is labelled `blocked` and the notice names `acme/api#12`

### Requirement: Gate 3, capacity
A cloud build SHALL NOT start for an assignee who already has `limits.built_unreviewed_per_person` issues in `built`, unless the issue carries a valid `urgent` label. A valid `urgent` label SHALL skip this gate only: every other gate and the limit `limits.concurrent_agents` still apply to the issue. The gate SHALL NOT apply to a local build.

#### Scenario: Assignee at capacity
- **WHEN** the assignee has 2 issues in `built` and the limit is 2
- **THEN** the issue is labelled `queued`, one comment says the assignee is at the limit (without mentioning anyone), and it starts when the assignee's count drops below the limit

#### Scenario: Urgent issue for an assignee at capacity
- **WHEN** the assignee has 2 issues in `built`, the limit is 2, the issue carries a valid `urgent` label and an agent slot is free
- **THEN** the issue starts, and the assignee then has 3 issues in `built` once it finishes

#### Scenario: Urgent issue is still blocked by a dependency
- **WHEN** the issue carries a valid `urgent` label and a `Depends-on` issue is not merged
- **THEN** the issue is labelled `blocked`, and the notice says that `urgent` does not skip dependencies

#### Scenario: Urgent issue with an incomplete spec
- **WHEN** the issue carries a valid `urgent` label and its spec is incomplete
- **THEN** the issue is labelled `needs-spec` as for any other issue

#### Scenario: Urgent issue and no free agent slot
- **WHEN** the issue carries a valid `urgent` label and `limits.concurrent_agents` agents are already running
- **THEN** the issue is labelled `queued`, one comment says it waits for a free agent slot, and it is the first to start when a slot frees up

#### Scenario: Local build for an assignee at capacity
- **WHEN** the assignee has 2 issues in `built`, the limit is 2, and a person starts a local build of an issue assigned to them
- **THEN** the build starts

### Requirement: Queue order
Eligible issues SHALL be started in first-in-first-out order of the time `ready` was applied, except that issues with a valid `urgent` label SHALL be considered before all the others, and in first-in-first-out order among themselves. An ineligible issue SHALL be skipped without blocking the others and SHALL keep its position.

#### Scenario: Head of line is blocked
- **WHEN** the oldest issue is `blocked` and a newer issue is eligible
- **THEN** the newer issue starts, and the older one starts first once it becomes eligible

#### Scenario: Urgent issue jumps the line
- **WHEN** one agent slot is free, an older `queued` issue has no `urgent` label and a newer issue has a valid one
- **THEN** the newer issue takes the slot and the older one stays `queued`

#### Scenario: Several urgent issues
- **WHEN** two issues carry a valid `urgent` label and only one agent slot is free
- **THEN** the one whose `ready` label is older starts

#### Scenario: Urgent label added to a queued issue
- **WHEN** a person with the required permission applies `urgent` to a `queued` issue
- **THEN** the queue is evaluated at once, without waiting for the next scheduled run

### Requirement: Concurrency and cost limits
`go` SHALL run at most one agent per issue and at most `limits.concurrent_agents` agents overall. A run that exceeds `limits.run_max_turns` or `limits.run_max_cost` SHALL be stopped by the runner: the agent cannot see its own counters and does not try to stop itself.

#### Scenario: Duplicate trigger
- **WHEN** the label event fires twice for the same issue
- **THEN** only one run executes

#### Scenario: Run exceeds its budget
- **WHEN** a run reaches its turn or cost limit
- **THEN** the runner stops it, the agent pushes nothing, and the final step of the workflow labels the issue `build-failed` and comments with the job status and a link to the run

#### Scenario: Retry after a budget cut
- **WHEN** the person applies `ready` again after a run was cut by its limits
- **THEN** the issue is evaluated like any other, because the cut run pushed no branch

### Requirement: The workflow enforces the limits
The workflow that runs `go` SHALL start only when a person (not an automation account) applies the `ready` label, SHALL group runs per issue without cancelling a run in progress, SHALL pass the turn and cost limits to the agent runner, and SHALL end a run after a fixed time limit. The cost limit is enforced by the runner, not by the agent.

#### Scenario: Label applied by an automation
- **WHEN** an automation account applies `ready`
- **THEN** the workflow does not start

#### Scenario: Run takes too long
- **WHEN** a run exceeds the workflow time limit
- **THEN** the runner stops it; if the workflow can still run its final step, that step reports the run on the issue (see "A run that ends without an outcome is reported"), otherwise the issue stays `building` until a person resets it

### Requirement: The gates run before the build setup
The workflow that runs `go` SHALL run the gates and claim the issue in a light job that installs no platform toolchain and starts no agent, and SHALL start the build job, with the toolchain and the agent, only when the decision is `start`. The decision SHALL travel to the build job so that it does not plan again.

#### Scenario: Issue not ready to build
- **WHEN** the gates decide `needs-spec`, `blocked`, `queued`, `denied` or no assignee
- **THEN** the light job applies the outcome and its comment, and the build job does not start

#### Scenario: Gates pass
- **WHEN** the gates decide `start`
- **THEN** the light job marks the issue `building`, the build job starts, and the agent receives the decision instead of planning again

#### Scenario: Second dispatch for the same issue
- **WHEN** a second run is dispatched for an issue that the first run already claimed or built
- **THEN** it waits for the first run, finds nothing to start in the light job, and the build job does not start

#### Scenario: The light job fails
- **WHEN** the light job fails and the issue is still `ready`, `queued` or `building`
- **THEN** the issue is labelled `build-failed` and a comment links the run

### Requirement: Builds started by the queue are accepted
The workflow SHALL accept a build dispatched by the queue workflow, whose actor is the Actions bot, and SHALL allow that one bot only. It SHALL NOT allow every bot, because that would let outside applications start runs.

#### Scenario: The queue starts a build
- **WHEN** the queue dispatches the `go` workflow for an eligible issue
- **THEN** the agent runner accepts the run although its actor is the Actions bot

#### Scenario: Another bot starts a run
- **WHEN** a bot other than the Actions bot starts the workflow
- **THEN** the agent runner refuses it

### Requirement: A run that ends without an outcome is reported
The workflow that runs `go` SHALL end with a step that always runs. When the issue is still `ready` or `building` after the agent step, that step SHALL replace the label with `build-failed` and SHALL comment, mentioning the assignee, with the job status and a link to the run, so no failure before or during the agent is silent. When the issue carries any other state, the step SHALL NOT change it. A build job that never started is not such a failure: the issue returns to `queued` instead.

#### Scenario: The plugin cannot be installed
- **WHEN** the run fails before `go` starts and the issue is still `ready`
- **THEN** the issue is labelled `build-failed` and a comment links the run

#### Scenario: The agent ends its session early
- **WHEN** the job succeeds but the issue is still `building`
- **THEN** the issue is labelled `build-failed` and a comment links the run

#### Scenario: A dispatched run fails before claiming the issue
- **WHEN** the job fails and the issue is still `queued`
- **THEN** the issue is labelled `build-failed` and a comment links the run, so the queue does not dispatch it again every evaluation

#### Scenario: A run ends normally with the issue queued
- **WHEN** the job succeeds and the issue is `queued` because there was no capacity
- **THEN** the final step changes nothing

#### Scenario: The run recorded its outcome
- **WHEN** the issue is `built`, `queued`, `blocked`, `needs-spec` or `build-failed` when the job ends
- **THEN** the final step changes nothing

#### Scenario: The build job never started
- **WHEN** the issue is `building`, its progress comment still says that the build waits for a runner, and the build job ended
- **THEN** the issue is returned to `queued` and is not labelled `build-failed`

### Requirement: Labels follow the run
`go` SHALL set `queued` while an issue waits for capacity, `building` when its run starts, and `built` when it finishes successfully, removing the previous lifecycle label each time.

#### Scenario: Run starts
- **WHEN** a run starts for a `queued` issue
- **THEN** `queued` is replaced by `building`

### Requirement: Build without pauses
After the gates pass, `go` SHALL create the change specification from the issue, create the branch from the base branch, implement the tasks, and run QA, without waiting for human approval of the generated specification.

#### Scenario: Happy path
- **WHEN** all gates pass
- **THEN** a branch `feature/<n>-<slug>` is created from the current base branch, the tasks are implemented and QA passes

### Requirement: Adversarial QA with one retry
QA SHALL compare the diff against the issue's scenarios and the project rules in `qa.rules_from` through its lenses, after the validation gate has run the platform's static analysis and tests once, and return `QA PASSED` or `QA REJECTED` with file, line and reason. On rejection, by the gate or by a lens, the developer agent SHALL get exactly `qa.retries` attempts to fix, then QA SHALL run again.

#### Scenario: QA passes after a retry
- **WHEN** the first QA run rejects and the second passes
- **THEN** the build proceeds as passed

#### Scenario: QA still rejects
- **WHEN** QA rejects after the allowed retries
- **THEN** the branch is pushed, the issue is labelled `build-failed`, the assignee is mentioned with the QA report, no pull request is opened and the state does not advance

#### Scenario: Task marked done without code
- **WHEN** a task is checked off without code that implements it
- **THEN** QA rejects and names the task

#### Scenario: Validation tooling missing
- **WHEN** the gate cannot run static analysis or tests because the tooling is not available
- **THEN** the run ends with the reason "automated validation could not run" and no lens passes code whose checks did not run

#### Scenario: Device-only scenario
- **WHEN** a scenario can only be observed on a device or in another app
- **THEN** QA does not reject it for lacking a test, checks that the code plausibly produces it, and lists it as left for on-device review

#### Scenario: Verdict line
- **WHEN** a lens or the aggregation finishes
- **THEN** the first line of its output is exactly `QA PASSED` or `QA REJECTED`

#### Scenario: A red gate
- **WHEN** the gate reports that the tests fail
- **THEN** no lens runs, the developer agent receives the output of the gate and one of its attempts is used

### Requirement: Safe commits
Every commit `go` makes SHALL stage named files only (never "add all"), scan the staged diff for temporary markers (`NOCOMMIT`, `TEMP`, `DO NOT COMMIT`) and credential patterns, and refuse protected paths. It SHALL stop at the first finding without committing.

#### Scenario: Temporary marker staged
- **WHEN** the staged diff contains `NOCOMMIT`
- **THEN** the commit is aborted and the assignee is told which file

#### Scenario: Credential found before pushing
- **WHEN** the staged diff contains a possible credential
- **THEN** nothing is pushed, the issue is labelled `build-failed` with that reason, and the comment states that the branch was not pushed

#### Scenario: Protected path staged
- **WHEN** the staged diff touches a protected path the issue does not allow
- **THEN** nothing is committed or pushed and the issue is labelled `build-failed` with the reason "protected path in the diff"

### Requirement: A reviewed false positive of the credential scan can be listed with a reason
A person SHALL be able to list a credential finding as reviewed in `.relevo/scan-exceptions.json`, a list of entries each with a `path`, a `pattern` and a `reason`. The scan of a diff (the safe commit and the validation gate) SHALL NOT report a credential finding whose file matches the `path` and which the `pattern` describes: the pattern is found in the added line on the text that the finding matched (the pattern holds that text or lies inside it). An entry excuses that finding only: another credential on the same line, one the pattern does not touch, SHALL be reported and the line is not excused. The match SHALL NOT depend on the line number. When it cannot be told which finding an entry covers, the finding SHALL be reported. Every other finding SHALL be reported and refused as before. Temporary markers SHALL NOT be excepted. The list SHALL be read from the committed file (HEAD for a commit, the base ref for the gate), never from the working tree, and `.relevo/` is a protected path, so an unattended run cannot change it.

#### Scenario: A listed line goes through
- **WHEN** the staged diff holds a credential finding on a line that an entry lists by path and pattern, with a reason
- **THEN** the commit is made and the report says one exception was applied, with its path and reason

#### Scenario: The line moved
- **WHEN** the listed line is at another line number of the same file
- **THEN** the exception still applies

#### Scenario: A finding that is not listed
- **WHEN** the scan flags a line no entry covers, or a listed path with another line
- **THEN** the commit is refused and nothing is pushed, as before

#### Scenario: A second credential on the listed line
- **WHEN** an entry has the path `config/sample.env` and the pattern `AKIAIOSFODNN7EXAMPLE`, and a change adds a line in that file with that example key and a second, different credential
- **THEN** the second credential is reported, the line is not excused and the commit is refused

#### Scenario: A second key of the same kind on the listed line
- **WHEN** the line holds the listed example key and another key of the same kind that the pattern does not touch
- **THEN** the other key is reported

#### Scenario: A pattern that is not on the finding
- **WHEN** the pattern is found on the line but not on the text that the credential matched
- **THEN** the credential is reported

#### Scenario: Too broad an entry
- **WHEN** an entry names a folder, uses `**` or a bare `*` file name, has a pattern of fewer than 8 characters, or has no reason
- **THEN** it is never applied and the report names it as refused

#### Scenario: An edit that is not committed
- **WHEN** the working tree holds an exception that the committed file does not
- **THEN** it is not applied

#### Scenario: A marker
- **WHEN** a temporary marker is flagged on a listed line
- **THEN** it is still refused

#### Scenario: The gate
- **WHEN** the validation gate scans a diff with a listed finding
- **THEN** the scan passes and its detail says the exception was applied

### Requirement: Unrecoverable problems end in build-failed
Any problem `go` cannot recover from SHALL end in the `build-failed` exit with a stated reason, and SHALL push the branch except when the reason is a possible credential, a temporary marker, a protected path in the diff or an issue that changed after `ready`, or when the branch already exists with a commit of its own that `go` cannot resume, which `go` never touches. When the reason is that QA rejected the work after the retries or that tasks were left unfinished, `go` SHALL first commit the work in progress, through the same safe commit as a successful build and with a message that says it is not approved, so that the push keeps it; if that commit is refused, `go` SHALL push nothing. It SHALL NOT open a pull request or advance the state. In a files project, which has no remote, the text SHALL name no push and no remote, whatever else this requirement says.

#### Scenario: Branch already exists
- **WHEN** the feature branch already exists on the remote, holds a commit over the base and cannot be resumed
- **THEN** `go` leaves it untouched and ends in `build-failed` with the reason "branch already exists"

#### Scenario: Branch already exists with implementation commits
- **WHEN** the feature branch already exists on the remote and holds commits other than the specification commit
- **THEN** `go` leaves it untouched, ends in `build-failed` with the reason "branch already exists", and the comment shows the line of the recovery, which for judged or finished work is `/relevo:fix <n>`

#### Scenario: Branch already exists with only the specification
- **WHEN** the feature branch already exists on the remote and holds only the specification commit
- **THEN** `go` leaves it untouched, ends in `build-failed` with the reason "branch already exists", and the comment names `/relevo:go <n> --retry`

#### Scenario: Specification invalid
- **WHEN** the generated change specification still fails validation after two corrections
- **THEN** `go` ends in `build-failed` with the reason "specification invalid"

#### Scenario: Ambiguity that changes behaviour
- **WHEN** the issue is ambiguous in a way that changes observable behaviour
- **THEN** `go` does not guess: the issue is labelled `needs-spec`, assigned to the spec writer, and nothing is pushed

#### Scenario: QA rejects after the retries
- **WHEN** QA still rejects the work after the retries and the safe commit accepts it
- **THEN** the branch is pushed with a commit `wip: rejected by QA (#<n>)` that holds the work, the issue is `build-failed`, no pull request is opened, and the comment says the branch holds work that QA did not approve

#### Scenario: QA could not run the checks
- **WHEN** QA rejected only because the analysis and the tests could not run
- **THEN** the work is kept in the same way and the comment says what QA could not check

#### Scenario: Tasks left unfinished
- **WHEN** the developer finished with tasks still open
- **THEN** the work done is committed and pushed as work in progress, and the comment says how many tasks are done

#### Scenario: The safe commit refuses the work
- **WHEN** the work in progress contains a protected path, a file outside the platform, a temporary marker or a possible credential
- **THEN** nothing is committed or pushed, and the comment says the branch was not pushed and why

### Requirement: Successful hand-off
On `QA PASSED`, `go` SHALL push the branch, label the issue `built`, and post the hand-off message to the assignee. When the issue was started by skipping the capacity gate because of a valid `urgent` label, the message SHALL say so and SHALL state how many issues the assignee has in `built`.

#### Scenario: Built
- **WHEN** QA passes
- **THEN** the issue is `built`, the branch is pushed and the assignee is mentioned once

#### Scenario: Built after an urgent start
- **WHEN** QA passes for an issue that started over the assignee's capacity because of `urgent`
- **THEN** the message tells the assignee that the issue skipped the queue and how many issues are now waiting for their review

### Requirement: Queue re-evaluation
The queue SHALL be re-evaluated, by the `requeue` job of `relevo-queue`, only on the events that can free a place for a waiting issue: an issue closed, `building` removed, `built` removed, `urgent` added, `workflow_dispatch` (sent by the `go` and `ship` workflows) and a schedule at minute 41 of every second hour (`41 */2 * * *`), so a lost event does not stall the queue. Any other `labeled` or `unlabeled` event SHALL skip the job through its job-level condition, together with the condition on `RELEVO_CLOUD_GO`.

#### Scenario: Capacity frees up
- **WHEN** the assignee's `built` issue moves to `in-review` (set by `review` when the person starts the review)
- **THEN** the `requeue` job runs and the oldest eligible `queued` issue for that assignee starts

#### Scenario: A label that cannot free a slot
- **WHEN** a person, or a local command with their token, adds `building`, adds `local` or removes `ready`, or a label that is not Relevo's is added or removed
- **THEN** the `requeue` job is skipped and no minute is billed

#### Scenario: A slot is freed
- **WHEN** `building` is removed from an issue, `urgent` is added, or an issue is closed
- **THEN** the `requeue` job runs and re-evaluates the queue

#### Scenario: Dispatch and schedule
- **WHEN** the `go` or `ship` workflow dispatches `relevo-queue`, or its schedule fires
- **THEN** the `requeue` job runs

#### Scenario: Cloud paused
- **WHEN** the repository variable `RELEVO_CLOUD_GO` is `off`
- **THEN** the `requeue` job is skipped for every event

### Requirement: A finished build starts the queue
When a cloud build run ends, whatever its outcome, the `go` workflow SHALL start a queue evaluation (`relevo-queue`) after the labels of the outcome are set, because labels changed with the workflow token start no workflow by themselves. It SHALL also do so when the light job fails after claiming the issue.

#### Scenario: A build ends with `built`
- **WHEN** a build finishes and the issue is `built` while other issues are `queued`
- **THEN** the queue is evaluated right away and the oldest eligible `queued` issue starts, without waiting for the schedule

#### Scenario: A build fails or is cut
- **WHEN** a build ends as `build-failed`, `needs-spec`, cancelled or timed out
- **THEN** the queue is evaluated right away

#### Scenario: The light job fails after the claim
- **WHEN** the gates claim the issue as `building` and the light job then fails, leaving it `build-failed`
- **THEN** the queue is evaluated right away

#### Scenario: No build ran
- **WHEN** the decision is `needs-spec`, `blocked`, `queued`, `denied` or no assignee, and the light job succeeds
- **THEN** no queue evaluation is started, because no slot was freed

#### Scenario: The queue workflow is missing
- **WHEN** the repository has no `relevo-queue` workflow
- **THEN** the start fails without failing the run or changing any label

### Requirement: Starting the queue does not widen the agent's token
The permission to start workflows SHALL be held only by a job that runs no agent and no project code. The job that runs the agent SHALL NOT have it.

#### Scenario: Permissions of the jobs
- **WHEN** the workflow template is read
- **THEN** only the job that starts the queue has `actions: write`, and the `decide` and `build` jobs do not

### Requirement: Documentation from the issue is built
When the issue has a `Documentation` section, `go` SHALL add a task for it to the change's `tasks.md`, and the developer agent SHALL write exactly the text the issue gives: glossary entries appended to `GLOSSARY.md` after the existing ones, and each decision record as a new file in `docs/adr/` numbered with the highest existing number plus one. The files SHALL arrive in the same pull request as the rest of the build. When the issue has no such section, no documentation task SHALL be added.

#### Scenario: Glossary entries
- **WHEN** the issue gives two glossary entries
- **THEN** the change has a task for them, and `GLOSSARY.md` ends with those two entries exactly as written and is otherwise unchanged

#### Scenario: A decision record
- **WHEN** the issue gives a decision record and `docs/adr/` already holds records up to `0003`
- **THEN** a file `0004-<short-title>.md` is created with the text of the issue

#### Scenario: No documentation section
- **WHEN** the issue has no `Documentation` section
- **THEN** the change has no documentation task and `GLOSSARY.md` and `docs/adr/` are not touched

### Requirement: QA checks that the documentation is what the issue gave
When the issue has a `Documentation` section, QA SHALL compare the lines added to `GLOSSARY.md` and `docs/adr/` with the text in the issue and SHALL reject when they differ or when any other line of those files changed. When the issue has no such section, QA SHALL reject a change that touches those files.

#### Scenario: The agent rewords an entry
- **WHEN** an added glossary entry differs from the issue's text
- **THEN** QA rejects it, citing the entry and the line of the issue

#### Scenario: Other lines of the glossary change
- **WHEN** an existing entry of `GLOSSARY.md` is edited or removed
- **THEN** QA rejects it

#### Scenario: Documentation nobody asked for
- **WHEN** the issue has no `Documentation` section and the diff touches `GLOSSARY.md` or `docs/adr/`
- **THEN** QA rejects it

### Requirement: The specification is complete before it is validated
After writing the last artifact, `go` SHALL confirm with OpenSpec that every artifact of the change is done. It SHALL NOT validate or build while one is missing.

#### Scenario: All artifacts done
- **WHEN** OpenSpec reports every artifact of the change as done
- **THEN** `go` validates the specification and continues

#### Scenario: An artifact is missing
- **WHEN** OpenSpec reports an artifact that is not done
- **THEN** `go` writes it and checks again; if it is still missing, the run ends in `build-failed` with the reason "specification incomplete"

### Requirement: The developer starts from the OpenSpec apply instructions
Before the developer agent runs, `go` SHALL obtain the apply instructions of the change from OpenSpec and give the developer its context files and pending tasks. Whether tasks remain SHALL be read from OpenSpec's progress, not counted by hand.

#### Scenario: Pending tasks handed over
- **WHEN** the apply instructions list pending tasks
- **THEN** the developer receives those tasks and the files to read, and does not scan the change for them

#### Scenario: Tasks left after the build
- **WHEN** OpenSpec reports tasks remaining after the developer finished
- **THEN** the run ends in `build-failed` with the reason "tasks left unfinished"

#### Scenario: Apply is blocked
- **WHEN** the apply instructions report that the change cannot be applied yet
- **THEN** the run ends in `build-failed` with the reason "specification incomplete"

### Requirement: QA reviews the work in progress
The diff QA reviews SHALL be the difference between the working tree and the base branch, including the developer's new files and excluding generated files. `go` SHALL make new files visible without staging their content, and QA SHALL NOT change the index or any file.

#### Scenario: New file in the diff
- **WHEN** the developer created a file that is not tracked yet
- **THEN** the diff QA reviews contains it

#### Scenario: Generated files
- **WHEN** the work includes generated files such as `*.g.dart` or `*.freezed.dart`
- **THEN** they are not in the diff QA reviews

#### Scenario: Specification commit is not the build
- **WHEN** the specification was committed before the build
- **THEN** the diff QA reviews still shows the developer's uncommitted work against the base branch

### Requirement: QA retries look only at what changed
On a retry, each lens SHALL audit the files in the developer's report and every finding of its own previous report, and the gate SHALL still run the static analysis and the full test suite.

#### Scenario: Retry scope
- **WHEN** QA runs again after the developer fixed the findings of the first run
- **THEN** the gate runs analysis and all tests again, and each lens checks each earlier finding of its own first, then reviews the diff of the reported files

### Requirement: OpenSpec commands come from a closed list
`go`, `dev` and `qa` SHALL use only the OpenSpec commands on their own list. They SHALL NOT create files under `openspec/changes/` by hand. When an OpenSpec command fails they SHALL show its output and take the failure path, without trying other options.

#### Scenario: Command fails
- **WHEN** an OpenSpec command exits with an error during `go`
- **THEN** its output is shown and the run takes the failure path

#### Scenario: A skill or agent uses a command outside its list
- **WHEN** the text of `go`, `dev` or `qa` names an OpenSpec subcommand that is not on its list
- **THEN** the structure test of the plugin fails

### Requirement: Go checks its environment before changing anything
Before claiming work or creating a branch, `go` SHALL check that the configuration is valid, that OpenSpec runs and finds a root for the repository, and that the working tree is clean. When a check fails it SHALL stop with a clear message and change nothing.

#### Scenario: Invalid configuration
- **WHEN** `relevo.yml` does not validate
- **THEN** `go` shows the validation output and stops

#### Scenario: No OpenSpec root
- **WHEN** OpenSpec reports no root for the repository
- **THEN** `go` stops and tells the person to run `/relevo:doctor`

#### Scenario: Uncommitted changes
- **WHEN** the working tree has uncommitted changes
- **THEN** `go` stops and changes nothing

### Requirement: The agents are generic and the stack comes from the profile
`go` SHALL resolve the profile of the platform of the issue with the resolution command and give it to `relevo:dev` and to each lens agent, each lens with the sections it reads, together with the paths of the role skills. The agents SHALL NOT contain commands, file patterns or hygiene rules of one stack. The commands that verify the code and the generated files left out of the diff under review SHALL come from the profile.

#### Scenario: Flutter repository
- **WHEN** `go` builds an issue in a repository whose platform has stack `flutter`
- **THEN** the developer and the lenses receive the Flutter profile, the gate runs its `analyze` and `test` commands, and the diff leaves out the profile's generated files

#### Scenario: Profile cannot be resolved
- **WHEN** the resolution command fails
- **THEN** `go` takes the failure path with the reason `profile not resolved` and builds nothing

### Requirement: The agents leave configuration alone
`relevo:dev` SHALL NOT edit `relevo.yml`, anything under `.relevo/` or `skills-lock.json`, and the `spec` lens SHALL reject a diff that touches them, as it already does for `GLOSSARY.md` and `docs/adr/`.

#### Scenario: Developer edits the configuration
- **WHEN** the diff touches `relevo.yml`
- **THEN** the `spec` lens rejects it citing the file, and the commit script would refuse it anyway

### Requirement: The gate resolves the platform of the issue
Before claiming an issue, the planner SHALL resolve its platform. When it cannot (a missing `Platform:` line with several platforms, an unknown name, two different lines) the issue SHALL go to `needs-spec` with the reason `missing`, the specification writer SHALL be assigned, and the comment SHALL say which of the three it is and list the platforms. When it can, the `start` decision SHALL carry `platform`, `stack`, `path` and `targets`.

#### Scenario: Platform resolved
- **WHEN** a ready issue says `Platform: web` and `web` has stack `vue` at `apps/web`
- **THEN** the decision is `start` and carries `platform` `web`, `stack` `vue`, `path` `apps/web`

#### Scenario: Several platforms and no line
- **WHEN** a ready issue has no `Platform:` line and the repository has two platforms
- **THEN** the decision is `needs-spec`, the comment names both platforms and says to add the line, and no run starts

#### Scenario: One platform and no line
- **WHEN** a ready issue has no `Platform:` line and the repository has one platform
- **THEN** the decision is `start` and carries that platform

### Requirement: An issue changes only its platform
A commit of an unattended run SHALL touch only files inside the folder of the platform of the issue, the change's own specification folder, `GLOSSARY.md` and `docs/adr/`. Any other path SHALL end the run in `build-failed` with the reason "outside the platform", and nothing is pushed, unless the issue lists the path in an `Allow-paths:` line. A platform whose folder is `.` is not restricted.

#### Scenario: Front issue touches the back
- **WHEN** the diff of an issue for `web` (`apps/web`) touches `apps/api/app/User.php`
- **THEN** the commit is refused as outside the platform

#### Scenario: Shared package authorized
- **WHEN** the issue says `Allow-paths: packages/shared/**` and the diff touches `packages/shared/a.ts`
- **THEN** the commit is accepted

#### Scenario: Whole repository platform
- **WHEN** the platform folder is `.`
- **THEN** no path is refused for being outside it

### Requirement: Commands run from the folder of the platform
`go` SHALL resolve the profile and the role skills for the platform of the decision and tell `relevo:dev` and the lenses the folder of the platform, and run the commands of the profile from it in the gate.

#### Scenario: Monorepo
- **WHEN** `go` builds an issue for `api` at `apps/api`
- **THEN** the agents receive the profile of the stack of `api` and the folder `apps/api`

### Requirement: The workflow output names the platform
`go-plan.mjs` SHALL write `platform`, `stack` and `path` to the workflow output next to the action, so that the build job installs only the toolchain of that stack.

#### Scenario: Output for a start
- **WHEN** the decision is `start` for a Vue platform
- **THEN** the output has `stack=vue`, and a setup step guarded by that value runs while the Flutter one does not

### Requirement: The go workflow template installs the Supabase CLI
The `go` workflow template SHALL include a build-job step, guarded by the stack `supabase`, that installs the Supabase CLI. The step SHALL be active, not a comment, and SHALL be skipped for any other stack. Docker is not installed by the template: the hosted runner already has it.

#### Scenario: Issue for a Supabase platform
- **WHEN** the decision is `start` for a platform with stack `supabase`
- **THEN** the build job installs the Supabase CLI before the toolchain check, and the check does not report `supabase` as missing

#### Scenario: Issue for another platform
- **WHEN** the decision is `start` for a platform with stack `flutter`
- **THEN** the Supabase step is skipped and costs nothing

#### Scenario: Repository with a Flutter and a Supabase platform
- **WHEN** one issue says `Platform: app` (Flutter) and another says `Platform: backend` (Supabase)
- **THEN** each build installs only the toolchain of the stack of its own platform

### Requirement: The gate resolves external dependencies against the linked repositories
Before gate 2, the planner SHALL check every external reference against `links`. A reference outside the list SHALL send the issue to `needs-spec` with the reason `missing`, and the comment SHALL name the repository and list the linked ones.

#### Scenario: Not linked
- **WHEN** the ready issue says `Depends-on: other/repo#4` and `other/repo` is not in `links`
- **THEN** the decision is `needs-spec`, nothing is read from `other/repo`, and no run starts

### Requirement: Without a credential the gate does not claim the issue
When the workflow tells the gate that no model credential exists, a `start` decision SHALL NOT claim the issue, SHALL leave it `ready`, SHALL remove the `go` label and SHALL produce the local-run comment instead; every other decision SHALL be applied as usual.

#### Scenario: Start without credential
- **WHEN** the gates pass and no credential exists
- **THEN** the output action is `local`, the issue keeps `relevo:ready` and loses `relevo:go`, and the comment names `/relevo:go <n>`

#### Scenario: Other decisions
- **WHEN** the issue is blocked, needs a spec or is queued and no credential exists
- **THEN** the decision is applied as without the flag

### Requirement: The limits of a run are written once
The turn and cost limits and the closed lists of allowed and disallowed tools SHALL be produced by one function from `relevo.yml`, used by the local run, and the go workflow SHALL take the turn and cost limits from `relevo.yml` through the decision of the `decide` job, so no number is written in the workflow. A limit that is `none` SHALL produce no flag. A test SHALL compare the tool lists of the template and the function.

#### Scenario: Template and local run agree
- **WHEN** the tool lists of the template and the shared function differ
- **THEN** a test fails

#### Scenario: The workflow carries no number
- **WHEN** `relevo.yml` has numbers in both limits and the installed go workflow is the current one
- **THEN** the agent step of the cloud build receives those numbers, read from `relevo.yml`, with nothing to edit in the workflow file

#### Scenario: A workflow of an earlier version
- **WHEN** the installed go workflow was installed by an earlier version
- **THEN** it keeps the numbers written in it until `/relevo:init` updates it

### Requirement: Sections of the issue are copied word for word
`go` SHALL copy the sections `Decisions`, `Constraints`, `Code pointers`, `Screens and behaviour`, `Data contract`, `Verification` and `Assumptions` of the issue into `design.md`, each under the heading `From the issue: <Section>`, using a script that copies the text unchanged. The `Documentation` section keeps its own task and heading.

#### Scenario: Decisions in the issue
- **WHEN** the issue has a `Decisions` section
- **THEN** `design.md` has "From the issue: Decisions" with that text unchanged

#### Scenario: Section absent
- **WHEN** the issue has no `Constraints` section
- **THEN** `design.md` has no such heading

### Requirement: An issue with open questions is sent back as ambiguous
When the issue has an `Open questions` section with content or the text `NEEDS CLARIFICATION`, `go` SHALL NOT build it: it SHALL move it to `needs-spec` with the reason `ambiguous`, naming the question.

#### Scenario: Question left in the issue
- **WHEN** a `ready` issue has a question under `Open questions`
- **THEN** it becomes `needs-spec` with the reason `ambiguous` and nothing is built

### Requirement: QA applies what the issue decided
QA SHALL reject a change that breaks a decision or a constraint copied from the issue, citing its id, and SHALL reject when the sections in `design.md` differ from the ones in the issue.

#### Scenario: Decision broken
- **WHEN** the issue decided `D2` (sort by date) and the diff sorts by name
- **THEN** QA rejects it citing `D2`

#### Scenario: Section reworded
- **WHEN** a copied section in `design.md` differs from the issue
- **THEN** QA rejects it citing the section

### Requirement: The references of the issue reach the builder
`go` SHALL run a fetcher that reads the references from the issue itself, downloads the attachments and the files of linked repositories into a local folder that git ignores, and gives the builder the list. The references are the bullets of `Design reference` and the bullets of `Code pointers` that name a file of a linked repository. It SHALL copy the sections into `design.md` and add one scenario per design reference, "Matches the reference <name>", so the review checklist has a line for it. A linked code pointer SHALL get no scenario.

#### Scenario: Reference in the repository
- **WHEN** the issue has a reference to a file of the repository
- **THEN** `design.md` has the section and the specification has a scenario for it

#### Scenario: Attachment
- **WHEN** the issue has a pasted attachment and `design.images` is on
- **THEN** the image is downloaded to the local folder and the builder reads it from there

#### Scenario: Image of a linked repository
- **WHEN** the issue has a design reference `acme/design:screens/home.webp`, `acme/design` is in `links`, and the file is a WebP image under 5 MB
- **THEN** the image is downloaded to the local folder whether `design.images` is on or off, the builder reads it from there, and the specification has a scenario for it

#### Scenario: Linked code pointer
- **WHEN** the issue lists `acme/api:src/billing/charge.ts` under `Code pointers` and `acme/api` is in `links`
- **THEN** the file is downloaded to the local folder, the builder reads it from there, and the specification has no "Matches the reference" scenario for it

### Requirement: A reference that cannot be fetched is a defect in the specification
When a reference cannot be fetched (not found, not allowed, over the limits, or `design.images` off for an attachment), `go` SHALL NOT build: the issue goes to `needs-spec`, naming the reference and the reason. The reason SHALL reach the issue exactly as the fetcher wrote it, without being reworded or translated.

#### Scenario: Images turned off
- **WHEN** the issue has an attachment and `design.images` is off
- **THEN** the issue goes to `needs-spec` saying that the attachment needs `design.images` or a file in the repository

#### Scenario: Reason word for word
- **WHEN** the fetcher refuses `acme/design:home.webp` with a reason that names the secret `RELEVO_LINKS_TOKEN`
- **THEN** the `needs-spec` comment carries that same reason, in English, naming the secret

### Requirement: The fetcher stays inside fixed limits
The fetcher SHALL take its references only from the issue, download only from the GitHub attachment domains and the linked repositories, follow redirects only to those domains, send the token only to GitHub, accept only PNG, JPEG, GIF and WebP images up to 5 MB and text files up to 200 KB from either source, recognize an image by its bytes and never by its name, and stop at five files across both sections.

#### Scenario: Address outside the domains
- **WHEN** a link points to another domain
- **THEN** nothing is downloaded and the reference is reported as refused

#### Scenario: Redirect to another host
- **WHEN** an attachment redirects to a host that is not on the list
- **THEN** the download stops and the reference is reported as refused

#### Scenario: Too large
- **WHEN** an image is larger than the limit
- **THEN** it is not kept and the reference is reported

#### Scenario: Linked file over the limit
- **WHEN** a linked file is larger than 5 MB
- **THEN** it is refused without its contents being downloaded

#### Scenario: Linked binary that is not an image
- **WHEN** a linked file is neither a recognized image nor UTF-8 text
- **THEN** it is refused, whatever its extension says

### Requirement: The builder reproduces the reference without inventing
`dev` SHALL read the images, reuse the theme tokens and components of the project, invent no asset, and report what it could not match. `qa` SHALL compare the code with example code, and check that the code plausibly respects an image, citing the reference.

#### Scenario: Asset not available
- **WHEN** the design needs an icon the project does not have
- **THEN** `dev` reports it instead of inventing one

### Requirement: The build checks the toolchain before the agent starts
The build job of the go workflow SHALL check, before the agent step, that every tool listed by the profile of the platform of the issue is on the path of the runner, and when one is missing SHALL stop without running the agent, move the issue to `build-failed` and post one comment that names the missing tools, says that nothing was built and what to do. It SHALL check nothing for a stack whose profile lists no tools, and SHALL run the check from a copy of the package outside the workspace.

#### Scenario: A runner without the Flutter SDK
- **WHEN** the platform is Flutter and `flutter` is not on the path of the runner
- **THEN** the agent does not run, the issue is `build-failed`, and the comment says `flutter` is missing, that no model turns were spent and that the toolchain step of `relevo-go.yml` must be enabled

#### Scenario: A complete toolchain
- **WHEN** every tool of the profile answers `--version`
- **THEN** the check passes silently and the agent runs

#### Scenario: A stack with no tools listed
- **WHEN** the profile lists no tools
- **THEN** nothing is checked and the agent runs

#### Scenario: A clean working tree
- **WHEN** the check runs
- **THEN** it leaves nothing inside the workspace, so the agent's own preflight still finds a clean tree

### Requirement: Without OpenSpec go does not continue from memory
When the environment check finds that the OpenSpec command line does not run, `go` SHALL stop, show the command that installs it, and say that the change files must not be written by hand. It SHALL NOT create anything under `openspec/changes/`, and SHALL NOT go on by reading the code and recalling the format.

#### Scenario: OpenSpec is missing
- **WHEN** `go` runs and `openspec` does not run
- **THEN** it stops before claiming work or creating a branch
- **AND** the message gives the install command and says that nothing is written under `openspec/changes/` by hand

#### Scenario: The agent is tempted to continue
- **WHEN** the check has failed for OpenSpec
- **THEN** the text of the skill forbids going on, and the structure test of the plugin fails if it does not

### Requirement: A build leaves nothing behind on the runner
A Relevo workflow SHALL NOT assume that its runner is a new machine. It SHALL install the tools it needs in the temporary folder of the job at a pinned version, not globally and not in the home folder of the runner's user, and SHALL end each job with a step that always runs and removes from the workspace what the job added. On a GitHub-hosted runner this SHALL change nothing a person can observe.

#### Scenario: OpenSpec is installed per job
- **WHEN** a build job needs OpenSpec
- **THEN** it installs the pinned version under the temporary folder of the job and puts it on the path of that job only

#### Scenario: A failed job still cleans up
- **WHEN** the agent step fails or the job is cancelled
- **THEN** the final step still removes the files the job added to the workspace

#### Scenario: Two jobs on the same machine
- **WHEN** two Relevo jobs run one after the other on the same self-hosted runner
- **THEN** the second finds no tool, setting or credential file that the first one wrote outside the workspace and the temporary folder

### Requirement: The workflows name the tools they assume
A Relevo workflow SHALL list the tools it needs on the runner beyond what it installs (`git`, `gh`, `jq` and Node), and the toolchain check of the build job SHALL fail before the agent starts, without a model turn, when one is not on the path of the runner.

#### Scenario: A runner without jq
- **WHEN** the runner has no `jq` on its path
- **THEN** the build job stops before the agent, the issue becomes `relevo:build-failed` and the comment names `jq` and says nothing was built

### Requirement: The agent's settings do not outlive the job
When the agent is configured through a user-level settings file written by the workflow, that file SHALL be written under the temporary folder of the job, or removed by the final step, so that a later job on the same runner does not run with it.

#### Scenario: Antigravity settings
- **WHEN** the Antigravity build step writes its settings file
- **THEN** the file is gone once the job ends, whether it succeeded or not

### Requirement: The urgent label requires the permission of ready
The `urgent` label SHALL be valid only when the person who last applied it has the permission that `ready` requires: write or maintain access, and maintain access only when `trust` is `public`. When the label is not valid, `go` SHALL remove it, post one comment that says why and names who applied it, and evaluate the issue as a normal one.

#### Scenario: Applied by someone with write access
- **WHEN** a collaborator with write access applies `urgent` and `trust` is `private-team`
- **THEN** the label is valid

#### Scenario: Applied without permission
- **WHEN** a user without write access applies `urgent` to a `queued` issue
- **THEN** the label is removed, one comment says that `urgent` needs the permission of `ready`, and the issue stays `queued` in its normal position

#### Scenario: Public repository
- **WHEN** `trust` is `public` and a collaborator with write but not maintain access applies `urgent`
- **THEN** the label is removed and the comment says that only a maintainer may apply it

#### Scenario: Applied by a bot
- **WHEN** an application or bot applies `urgent`
- **THEN** the label is not valid and is removed, as for a person without permission

### Requirement: A cloud build shows its progress in one comment
From the moment a cloud build is claimed, `go` SHALL keep one progress comment on the issue, found by a hidden marker and edited in place. It SHALL NOT add a comment for each step or each check. The comment SHALL show the state now and SHALL NOT accumulate history: that the build waits for a runner until the build job starts, and then the phase of the build, the tasks done out of the total and how long the run has lasted, in whole minutes.

#### Scenario: First report
- **WHEN** the decision job claims the issue
- **THEN** one progress comment with the marker is created on the issue, and it says that the build waits for a runner

#### Scenario: A step finishes
- **WHEN** the number of tasks done or the phase changes
- **THEN** the existing progress comment is edited and no new comment is posted

#### Scenario: Marker already present
- **WHEN** a progress comment with the marker already exists for the issue
- **THEN** it is edited and no second one is created

#### Scenario: The build job starts
- **WHEN** a runner takes the build job
- **THEN** the same comment is edited to show the phase, and the minutes count from that start

### Requirement: The phase of the build is announced and checked
At the start of each step of a build, `go` SHALL announce the phase it enters: planning, specification, development, QA, the new attempt of development or QA with its number out of the allowed retries, and delivery. The announcement SHALL be kept outside the working tree of the repository so that it never appears in the diff of the change. When no announcement has been made, the phase SHALL be deduced from what exists in the working tree, and the progress comment SHALL still be kept.

#### Scenario: QA starts
- **WHEN** the agent starts the validation gate for the first time
- **THEN** the progress comment shows the QA phase

#### Scenario: Retry after a rejection
- **WHEN** QA rejects the work and development starts again
- **THEN** the progress comment shows development with its attempt number out of the allowed retries

#### Scenario: No announcement
- **WHEN** the agent has announced no phase
- **THEN** the progress comment shows the phase deduced from the working tree, and the elapsed time keeps growing

#### Scenario: The announcement stays out of the diff
- **WHEN** the phase has been announced and the work is committed
- **THEN** the announcement is not among the files of the commit and the working tree has no file added for it

### Requirement: The workflow signals that the run is alive
Every 30 seconds the workflow SHALL read the announced phase and the tasks done, without depending on the agent, and SHALL edit the progress comment only when the text it would show differs from the text it shows. A run that stops advancing SHALL be recognisable because its elapsed time grows while its tasks and phase do not.

#### Scenario: The agent is silent
- **WHEN** the agent announces nothing and completes no task for several minutes
- **THEN** the elapsed time keeps growing in the progress comment while the tasks and the phase stay as they were

#### Scenario: Nothing changed
- **WHEN** a check finds the same phase, the same tasks and the same minute as the comment already shows
- **THEN** no write is made

#### Scenario: The check stops with the job
- **WHEN** the build job ends, whatever its outcome
- **THEN** no further check is made

### Requirement: The progress comment is closed when the run ends
When the run ends, whether it succeeded, failed or was stopped, the progress comment SHALL be replaced by a single line that points to the result, and no progress detail SHALL remain on the issue. This SHALL hold too when the runner of the build is lost and none of the steps of the build job ran after it was lost: the closing SHALL NOT depend on the machine that ran the build.

#### Scenario: Run ends with a result
- **WHEN** the build finishes and the result comment is posted
- **THEN** the progress comment is edited to one line that points to the result

#### Scenario: Run ends without an outcome
- **WHEN** the job ends and the issue is still `building`
- **THEN** the progress comment is closed with a line that says the run ended without an outcome, next to the existing failure report

#### Scenario: The runner of the build is lost
- **WHEN** the build job ends as failed or cancelled and the progress comment is still open because no step of that job could close it
- **THEN** a job that runs on another runner closes it with one line that says the runner stopped answering and the build left no result, and links the run
- **AND** no progress detail (phase, tasks or minutes) remains on the issue

#### Scenario: The close of the build job already ran
- **WHEN** the build job ends as failed or cancelled and its own steps already closed the progress comment
- **THEN** the job that runs afterwards finds it closed and writes nothing

#### Scenario: There is no progress comment
- **WHEN** the build job ends as failed or cancelled and the issue has no progress comment
- **THEN** nothing is created and nothing is edited

#### Scenario: A build that ended in success
- **WHEN** the build job ends in success
- **THEN** the job that runs afterwards does not touch the progress comment

#### Scenario: The labels are not changed
- **WHEN** the progress comment is closed because the runner was lost
- **THEN** the labels of the issue stay as they were and no comment is added

#### Scenario: Closing never fails the run
- **WHEN** GitHub refuses the edit that closes the comment
- **THEN** the job continues and the result of the run does not change

### Requirement: A closed progress comment is not edited again
Once the progress comment has been closed, no check of the run SHALL edit it, so that a late check cannot replace the closing line with a progress text. The comment SHALL say that it is closed in a way the checks can read before they write.

#### Scenario: A check runs after the closing
- **WHEN** a check finds that the progress comment is closed
- **THEN** it makes no write and the closing line stays as it was

#### Scenario: Closing while a check is running
- **WHEN** the run ends while a check is about to write
- **THEN** the progress comment ends closed, whichever of the two writes came last

### Requirement: Reporting progress never fails the run
Announcing the phase, checking the progress and editing the progress comment SHALL NOT fail the job and SHALL NOT change the outcome of the run. When the progress cannot be read or written, the run SHALL continue and nothing SHALL be reported as failed because of it.

#### Scenario: GitHub refuses the edit
- **WHEN** an edit of the progress comment fails
- **THEN** the build continues and its result is unchanged

#### Scenario: The announcement cannot be written
- **WHEN** the agent cannot write the announcement of a phase
- **THEN** the build continues and the phase is deduced from the working tree

### Requirement: The cloud fetches the references before the agent
In the cloud, a step of the build SHALL run the fetcher before the agent starts, and only that step SHALL have the token for linked repositories. The agent SHALL use what that step fetched and SHALL NOT fetch again. A local run SHALL run the fetcher itself, with the person's own access.

#### Scenario: Private linked repository in the cloud
- **WHEN** `acme/design` is private and in `links`, the secret `RELEVO_LINKS_TOKEN` can read its contents, and the issue has a design reference `acme/design:screens/home.webp`
- **THEN** the reference is fetched, the check passes, the file is not copied into the repository, and the agent's environment never holds the token

#### Scenario: Refused reference in the cloud
- **WHEN** the fetch step refuses a reference
- **THEN** the step itself does not fail, and the agent takes the `needs-spec` path with the refused reference and its reason

#### Scenario: Local run
- **WHEN** `/relevo:go` runs on the person's machine
- **THEN** the fetcher runs with the person's `gh` login and no token for linked repositories is needed

### Requirement: The reason for an unreadable linked file names what to fix
When GitHub answers 404 or 403 for a file of a linked repository, the reason SHALL depend on how it was read: with the token, that the secret `RELEVO_LINKS_TOKEN` cannot read that repository and needs read access to its contents; in the cloud without it, that a private repository needs that secret with read access to its contents; locally, that the person's `gh` login cannot read it. Every reason SHALL name the repository and GitHub's status code.

#### Scenario: Token without access
- **WHEN** the secret is set, and GitHub answers 404 for `acme/design:home.webp`
- **THEN** the reason says that `RELEVO_LINKS_TOKEN` cannot read `acme/design`, gives the 404, and says to give it read access to the contents

#### Scenario: No token in the cloud
- **WHEN** the secret is empty, and GitHub answers 404 for `acme/design:home.webp`
- **THEN** the reason says that `acme/design` could not be read without a token and to store one with read access to its contents as `RELEVO_LINKS_TOKEN`

#### Scenario: Local run without access
- **WHEN** a local run gets 404 for `acme/design:home.webp`
- **THEN** the reason says that the person's `gh` login cannot read `acme/design`

### Requirement: The failure comment does not offer fix when nothing was pushed
When `go` ends in `build-failed` with the branch not pushed (`unsafe` or `not_pushed`) and gives no explicit recovery, the comment SHALL show the next step of the `rebuild` variant and SHALL NOT suggest `/relevo:fix <n>`. A comment for a pushed branch, for kept work and for an existing branch SHALL keep its current next step. These defaults apply only when no recovery was read; with one, the next step is the command of the recovery. In a files project, which has no remote, the text SHALL name no push and no remote, whatever else this requirement says.

#### Scenario: Commit refused by the scanner
- **WHEN** QA rejected the build, the safe commit of the work in progress was refused because of a possible credential, and `branch_state` is `unsafe`
- **THEN** the comment says the branch was not pushed, ends with the rebuild step, and does not contain `/relevo:fix`

#### Scenario: Not pushed for another reason
- **WHEN** the issue changed after `ready` and `branch_state` is `not_pushed`
- **THEN** the comment ends with the rebuild step and does not contain `/relevo:fix`

#### Scenario: Pushed branch unchanged
- **WHEN** `branch_state` is `pushed` and no recovery was read
- **THEN** the next step is still `/relevo:fix <n>`

### Requirement: A build-failed issue without a branch can be retried
When the planner is asked to retry an issue (`--retry`, together with `--only <n>`), it SHALL treat that issue, when it is `build-failed`, as if it were `ready`: the same gates apply and the claim SHALL move it from `build-failed` to `building`. It SHALL NOT add or require the `ready` label, and the claim SHALL post no comment of its own. In place of the person who applied `ready` it SHALL use the person who runs the retry: only write access, or a maintainer when `trust` is `public`, may retry.

#### Scenario: Retry of a qa-failed issue without a branch
- **WHEN** issue 67 is `build-failed`, has no remote branch, and a person with write access runs the planner with `--only 67 --retry --apply --claim`
- **THEN** the decision is `start`, the issue loses `build-failed` and gains `building`, no `ready` label is added and no comment is posted

#### Scenario: The person may not start work
- **WHEN** the person who runs the retry has only read access, or `trust` is `public` and the person is not a maintainer
- **THEN** the decision is `denied` and nothing is claimed

#### Scenario: Gates still apply
- **WHEN** the retried issue has no assignee or an incomplete specification
- **THEN** the same decision as for a `ready` issue is returned: with no assignee, whoever retries it is assigned and the build goes on, and nothing is built when they cannot be assigned or the specification is incomplete

#### Scenario: A retried issue without a milestone
- **WHEN** the retried issue has no milestone and passes the other gates
- **THEN** the decision is `start`, as for a `ready` issue without one

#### Scenario: Without the flag
- **WHEN** the planner runs without `--retry` and without naming the issue
- **THEN** a `build-failed` issue is still ignored

#### Scenario: Named without a flag
- **WHEN** `/relevo:go 67` runs with no flag on a `build-failed` issue whose recovery is to resume or to build from the beginning
- **THEN** it does what the recovery says, with the gates of a retry

### Requirement: A literal assigned to a secret name is a possible credential
When the scan of a diff, an issue body or a configuration value finds a name such as `api_key`, `secret`, `token`, `password` or `passwd` assigned with `:` or `=`, it SHALL report a possible credential when the value is quoted and has 16 or more characters, or when the value is unquoted and looks like a literal secret: it mixes letters and digits, or contains `/`, `+` or `=`, and it is not followed by `(`, `.` or `[`.

#### Scenario: Quoted literal
- **WHEN** an added line is `api_key = "abcdefghijklmnopqrstuvwx"`
- **THEN** the scan reports a possible credential of the kind `assigned-secret`

#### Scenario: Unquoted literal with the look of a secret
- **WHEN** an added line is `password: hunter2hunter2hunter2`
- **THEN** the scan reports a possible credential of the kind `assigned-secret`

### Requirement: Code that only names a secret is not a possible credential
The scan SHALL NOT report an unquoted value that is a plain identifier, a call or a member access. The provider patterns and the opaque-token check of configuration values SHALL NOT change, and a finding SHALL name the kind and the place, never the value.

#### Scenario: Reference to a variable
- **WHEN** an added line is `token: someLongVariableName`
- **THEN** the scan reports nothing

#### Scenario: Call
- **WHEN** an added line is `password = readPasswordFromVault(options)`
- **THEN** the scan reports nothing

#### Scenario: Member access
- **WHEN** an added line is `secret = config.clientSecretValue`
- **THEN** the scan reports nothing

#### Scenario: Provider key
- **WHEN** an added line contains `ghp_` followed by 36 letters and digits, even assigned to a variable with another name
- **THEN** the scan reports the provider kind, as before

### Requirement: No agent starts after a limit of the run
After each agent that `go` launches finishes, `go` SHALL record its tool calls and time, read from the usage block that ends its report. Before launching another agent, `go` SHALL ask the budget guard, and SHALL NOT launch it when the turns of the subagents together reached `limits.run_max_turns` or the time of the run reached `limits.run_max_minutes`. It SHALL take the failure path with the reason `run limit reached`, naming the agents that did not run.

#### Scenario: The turns of the subagents reach the limit between two lenses
- **WHEN** the developer and two QA lenses finished and their turns together reach `limits.run_max_turns`
- **THEN** `go` launches no further lens, takes the failure path with the reason `run limit reached`, and the comment names the lenses that did not run

#### Scenario: The time of the run reaches its limit before a retry
- **WHEN** QA rejected the work and `limits.run_max_minutes` have passed since the run entered `planning`
- **THEN** the developer is not launched again and the failure path is taken with the reason `run limit reached`

#### Scenario: The run is within its limits
- **WHEN** the turns of the subagents and the minutes of the run are below their limits
- **THEN** the next agent is launched as before

### Requirement: The budget guard stops a run only on what it can read
The guard SHALL record only whole numbers, and SHALL say that it does not know, and let the run go on, when it cannot read its inputs. An error of the guard SHALL NOT fail or stop a run.

#### Scenario: The guard cannot read its inputs
- **WHEN** the ledger or the phase log is missing or unreadable, or the run has no progress directory
- **THEN** the guard says that it does not know, exits as within limits and no agent is stopped

#### Scenario: Only numbers are recorded
- **WHEN** the figures passed to the guard are not whole numbers
- **THEN** nothing is recorded and the run goes on

### Requirement: The work is kept when go stops at a limit
When `go` stops because of a limit, it SHALL commit the work in progress with the subject `wip: stopped by limit (#N)` through the same script and with the same refusals as any commit, and push it to the branch of the issue without opening a pull request. The comment SHALL say whether the work was kept.

#### Scenario: `go` stops at a limit
- **WHEN** the budget guard says a limit was reached and the developer's work is in the working tree
- **THEN** the work is committed as `wip: stopped by limit (#N)`, pushed to the branch of the issue, the issue goes to `build-failed` with the reason `run limit reached`, and the comment says the work was kept

#### Scenario: `fix` continues from the kept work
- **WHEN** the last commit of the branch is `wip: stopped by limit (#N)`
- **THEN** the recovery is to resume: `/relevo:go <n>` continues it, and `/relevo:fix <n>` changes nothing and says so

### Requirement: The work is kept when the runner cuts the run
When the agent step is cut by the runner or the job is cancelled or times out, and the issue is still `building` or `ready`, a step that always runs SHALL commit and push the working tree the same way, before the report of the run and before the cleanup. It SHALL NOT push when a commit is refused, SHALL NOT force-push and SHALL NOT overwrite a remote branch: it pushes only a fast-forward of what the remote has. When the work is kept on the branch of the issue, the comment SHALL name `/relevo:go <n>`, say that it resumes from the last checkpoint and builds only the pending tasks (with the number of checkpoints when it is known, and what it resumes from when there is none), and that a changed issue text or a commit by a person stops the run instead. It SHALL NOT say that the run builds from the start. When the work is on a branch of its own because the run was not on the branch of the issue, the comment MAY say that the run builds from the start. The one exception is a branch of the issue that holds no code and no `tasks.md` for its change: no run can continue it, so the comment SHALL NOT say that it resumes, SHALL show the line of the recovery, which is `/relevo:go <n> --retry`, and at a usage limit the issue SHALL NOT be returned to the queue but SHALL end in `build-failed` with that comment. The number of checkpoints SHALL be the number the branch holds over the base branch, counted by the same rule the resume check uses; when it cannot be counted the comment SHALL NOT state a number and SHALL NOT say that none exists. The count SHALL be written in the correct number in each language (in Spanish, one checkpoint is "guardado" and several are "guardados").

#### Scenario: The job is cut and the run recorded no outcome
- **WHEN** the agent step is cancelled or ends without an outcome and the working tree holds changes
- **THEN** the changes are committed and pushed to the branch of the issue, and the comment says the work was kept and names `/relevo:go <n>` to continue from it

#### Scenario: The branch holds a checkpoint
- **WHEN** the work was kept on the branch of the issue and the branch has checkpoints
- **THEN** the comment says that it resumes from the last checkpoint, and does not say "from the start"

#### Scenario: The branch holds no checkpoint
- **WHEN** the work was kept on the branch of the issue and no checkpoint exists, or their number is not known
- **THEN** the comment says that it resumes from the work kept on the branch, and does not say "from the start"

#### Scenario: The number of checkpoints is known
- **WHEN** the work was kept on the branch of the issue and the branch holds 2 checkpoints over the base branch
- **THEN** the comment says that it resumes from the last checkpoint and that 2 are saved

#### Scenario: The kept branch holds only an unfinished specification
- **WHEN** a cloud run is cut while it writes the specification, at a usage limit or not, and the work is kept on the branch of the issue with no code and no `tasks.md`
- **THEN** the issue is `build-failed` and not `queued`, and the comment, in English and in Spanish, says that the specification was not finished and gives `/relevo:go <n> --retry`, and does not say that a run resumes

#### Scenario: The number of checkpoints cannot be counted
- **WHEN** the count fails or the base branch is not known
- **THEN** the comment uses the wording for an unknown count and does not say that no checkpoint was saved

#### Scenario: One checkpoint is saved
- **WHEN** the work was kept on the branch of the issue and the branch holds one checkpoint, in Spanish
- **THEN** the comment says the count in the singular ("1 guardado"), and in English "1 saved"

#### Scenario: Several checkpoints are saved
- **WHEN** the branch holds more than one checkpoint, in Spanish
- **THEN** the comment says the count in the plural ("2 guardados"), and in English "2 saved"

#### Scenario: The scans refuse the rescue commit
- **WHEN** the changes include a protected path, a restricted file, a temporary marker or a possible credential
- **THEN** nothing is pushed and the comment names the file and why

#### Scenario: Nothing changed
- **WHEN** the working tree has no change to keep
- **THEN** no commit is made, nothing is pushed and the comment says nothing was built

#### Scenario: The remote branch has commits this run does not have
- **WHEN** `origin/<branch>` has a commit that the working branch lacks
- **THEN** it is not touched and the comment says so

#### Scenario: The run never left the base branch
- **WHEN** the working tree holds changes and the run is on the base branch or a detached head, not on the branch of the issue
- **THEN** the changes are carried to a new branch of the issue and kept there, and the base branch receives no commit

#### Scenario: The run is on some other branch
- **WHEN** the run is on a branch that is neither the base nor the branch of the issue
- **THEN** the changes are kept on a separate `rescue/<branch>` branch from where the run stands, nothing is pushed to the base branch, and the comment says the work is not on the branch of the issue

#### Scenario: The install step rewrote a lockfile
- **WHEN** a file already differed from the commit before the agent started (the install step rewrote a lockfile) and the agent has not changed it since
- **THEN** the rescue and the checkpoints leave it out, so that the refusal of a dependency file the issue did not list does not take the work of the agent with it

#### Scenario: The agent changed that file again
- **WHEN** the agent changed a file that was in the state recorded before it started
- **THEN** it is judged like any change, and a dependency file the issue did not list still refuses the commit

#### Scenario: The agent already took the failure path
- **WHEN** the issue is no longer `building` or `ready` because the run recorded its outcome
- **THEN** the always-running step does nothing

### Requirement: The clean-tree check ignores what the install step left
The `clean-tree` check that `go` makes before it claims work SHALL NOT count a file that the install step of the cloud job rewrote before the agent started and that still has the content recorded then. A file changed after that, and every change of a run without a record (a local run), SHALL still stop the run.

#### Scenario: The install step rewrote a lockfile and a configuration file
- **WHEN** `flutter pub get` rewrote `pubspec.lock` and `analysis_options.yaml` before the agent started, and nothing else changed
- **THEN** the check passes and the run goes on

#### Scenario: Another file changed
- **WHEN** a file that is not in the record, or that changed after it was recorded, differs from the commit
- **THEN** the check fails and lists only that file

#### Scenario: A local run
- **WHEN** there is no record of the state before the agent
- **THEN** every change counts, as before

### Requirement: The QA lenses leave out what the install step left
Before the first lens of a round, `go` SHALL list the files that are still as the install step of the cloud job left them, and SHALL give that list to every lens, which SHALL leave those files out of the diff it reads and SHALL report no finding about them. A file changed after the install SHALL NOT be in the list.

#### Scenario: A lockfile rewritten by the install
- **WHEN** the install step rewrote `pubspec.lock` and `analysis_options.yaml` and the developer did not touch them
- **THEN** no lens reports them, and the rejection of the work never rests on them

#### Scenario: The developer changed a file of the list
- **WHEN** the developer changed `pubspec.lock` after the install
- **THEN** the file is not in the list and the lenses review it like any change

#### Scenario: A local run
- **WHEN** there is no record of the state before the agent
- **THEN** the list is empty and the lenses review the whole diff, as before

### Requirement: A run that stopped at a limit is a class of its own
The outcome of a run that stopped at a limit or was cut SHALL be recorded with the class `limit`, apart from the classes of QA, inputs, policy and conflict.

#### Scenario: The class is recorded
- **WHEN** a run takes the failure path with the reason `run limit reached`
- **THEN** its usage record carries the class `limit`

#### Scenario: The runner or the job cut the run
- **WHEN** the run ended with no outcome and the log says the runner cut the agent at its turn or cost limit, or the agent step failed, was cancelled or timed out
- **THEN** its usage record carries the class `limit`

#### Scenario: The agent ended by itself with no result
- **WHEN** the run ended with no outcome, the runner did not cut it and the agent step succeeded
- **THEN** its usage record carries the class `other`, not `limit`

### Requirement: The developer builds one section of tasks at a time
`go` SHALL split the pending tasks of the change into groups, one per section of `tasks.md` in file order, and one group when three tasks or fewer are pending. It SHALL launch the developer with the groups that "One launch builds several groups" gives that launch, and only their tasks.

#### Scenario: A change with three sections
- **WHEN** `tasks.md` has sections 1, 2 and 3 with pending tasks in each, 8 tasks or fewer in all
- **THEN** the developer is launched once, with the tasks of the three sections in order

#### Scenario: A small change
- **WHEN** three tasks or fewer are pending
- **THEN** the developer is launched once with all of them

### Requirement: A checkpoint is committed and pushed after each group
After each group `go` SHALL commit the files that changed as `wip: checkpoint <k>/<n> (#N)`, with the hash of the issue text and the numbers of the tasks of the group (`Relevo-Tasks:`) as trailers, through the same safe commit as every commit, and push the branch of the issue without force.

#### Scenario: A group finishes
- **WHEN** the developer finishes the tasks of a group
- **THEN** its files are committed as a checkpoint that names the tasks of the group, and the branch is pushed

#### Scenario: The scans refuse a checkpoint
- **WHEN** a protected path, a restricted file, a marker or a credential is found
- **THEN** nothing is pushed and the build takes the failure path with that reason

#### Scenario: A cut after a checkpoint
- **WHEN** the runner cuts the run during the second group
- **THEN** the first group is on the remote branch and the rescue keeps what the second one had done

#### Scenario: A task list that is not task numbers
- **WHEN** the tasks given to the checkpoint are not numbers like `1.1`
- **THEN** the checkpoint is made without the trailer, and no other behaviour changes

### Requirement: A later run resumes from the checkpoints
When the branch of the issue exists on the remote, `go` SHALL continue from it and build only the pending tasks if every commit over the base is a specification, checkpoint or limit commit of this issue, its tip is a checkpoint or limit commit that carries the hash of the issue text, and the text has not changed. A branch with no commit over the base holds no work: `go` SHALL build from the current base on it. Otherwise it SHALL stop with the reason `branch already exists`.

#### Scenario: A run resumes
- **WHEN** a run was cut after two of three groups and the issue is made `ready` again with the same text
- **THEN** the new run continues from the branch and builds the third group only

#### Scenario: A person committed on the branch
- **WHEN** one commit over the base is not one of Relevo's
- **THEN** the run stops with `branch already exists`

#### Scenario: The issue text changed
- **WHEN** the hash on the tip differs from the hash of the issue
- **THEN** the run stops with `branch already exists`

#### Scenario: The work was rejected by QA
- **WHEN** the tip is `wip: rejected by QA`
- **THEN** the run stops with `branch already exists` and the recovery is `/relevo:fix`

#### Scenario: A branch with no commit of its own
- **WHEN** the branch of the issue has no commit over the base
- **THEN** the run builds from the current base and does not stop with `branch already exists`

### Requirement: A branch created by the run is not an existing branch
The rescue and the failure path SHALL push the branch of the issue when the remote tip is an ancestor of the local branch, and SHALL NOT push when the remote has commits that the local branch lacks.

#### Scenario: The remote holds the checkpoints of this run
- **WHEN** the rescue runs and the remote tip is an ancestor of the working branch
- **THEN** the work is committed and pushed as a fast-forward

#### Scenario: The remote holds other commits
- **WHEN** the remote branch has a commit that the working branch lacks
- **THEN** nothing is pushed and the comment says the branch was not touched

### Requirement: The model plan is made by a script before the first launch
Before it launches the developer, `go` SHALL run the model plan, a script that prints for each role the model, the effort, the source of the choice (`config`, `auto` or `issue`) and the reason. `go` SHALL launch every agent with the model and the effort of the plan, and SHALL NOT choose a model itself. The plan SHALL be the same for the same inputs.

#### Scenario: A small issue with the developer on auto
- **WHEN** `agents.dev.model` is `auto`, the change has 3 tasks and 5 scenarios, and nothing in the issue is sensitive
- **THEN** the plan gives the developer the floor of its range and says the issue is small

#### Scenario: A large issue
- **WHEN** the change has 20 tasks and scenarios together
- **THEN** the plan gives the developer the ceiling of its range

#### Scenario: A role that is not on auto
- **WHEN** `agents.qa.code.model` is `sonnet`
- **THEN** the plan gives the code lens `sonnet` with the source `config`, whatever the issue says

### Requirement: The plan fails open
When the model plan cannot be made, `go` SHALL launch every agent with the model and the effort of the configuration and SHALL say so in its report. An error of the plan SHALL NOT stop or fail a build.

#### Scenario: The plan cannot be made
- **WHEN** the script fails or prints something that is not a plan
- **THEN** `go` launches every agent with the model and the effort of the configuration and says so in its report

### Requirement: The plan scores the size of the change and two raises
For a role on `auto`, the plan SHALL place the model in the range of the role by the size of the change (tasks plus scenarios: up to 6 takes the floor, up to 14 the middle rounded up, more the ceiling). It SHALL raise the pick one step, up to the ceiling, when the issue lists a dependency file in `Allow-paths:` or names a security-sensitive area, and the security lens SHALL go to the ceiling in both cases. With nothing to score, it SHALL use the default model of the role, kept inside the range of the role (a default below the floor is raised to it, one above the ceiling or not in the ladder is not used as it is), and SHALL SAY so.

#### Scenario: A security-sensitive issue
- **WHEN** the issue mentions an authentication or a credential and the security lens is on `auto`
- **THEN** the security lens runs on its ceiling

#### Scenario: Too few signals
- **WHEN** the change has no tasks and no scenarios
- **THEN** every role on `auto` uses the default model of the role and the reason says there was nothing to score

#### Scenario: Too few signals and a default outside the range
- **WHEN** the change has no tasks and no scenarios and the floor of a role on `auto` is above the default model of the role
- **THEN** the role runs on its floor and the reason says the default was raised to it

### Requirement: What the issue asks for is clamped
The issue MAY carry `Model:` for the developer and `QA-model:` for the lenses. For a role on `auto`, the plan SHALL use the value, SHALL NOT go above the ceiling of the role, and SHALL NOT go below its floor: a value outside the range of the role is replaced by the nearest end of it, and the plan says so. Each lens is clamped by its own range. It SHALL ignore the value, and say why in the plan, when `trust` is `public` or the name is not in the ladder. A role that is not on `auto` is never changed by the issue.

#### Scenario: The issue asks for a lower model
- **WHEN** the issue says `Model: haiku` and the developer is on `auto` with the floor `haiku` and the ceiling `sonnet`
- **THEN** the developer runs on `haiku` with the source `issue`

#### Scenario: The issue asks for a model above the ceiling
- **WHEN** the issue says `Model: opus` and the ceiling of the developer is `sonnet`
- **THEN** the developer runs on `sonnet` and the plan says the value was clamped to the ceiling

#### Scenario: The issue asks for a model below the floor
- **WHEN** the lenses are on `auto` with the floor `sonnet` and the issue says `QA-model: haiku`
- **THEN** every lens runs on `sonnet` with the source `issue` and the plan says the value was raised to the floor

#### Scenario: One QA-model, lenses with different ranges
- **WHEN** the issue says `QA-model: sonnet`, the `security` lens has the floor `opus` and the `code` lens has the floor `haiku`
- **THEN** `security` runs on `opus` and `code` runs on `sonnet`

#### Scenario: Public trust
- **WHEN** `trust` is `public` and the issue carries `Model: haiku`
- **THEN** the line is ignored and the plan says why

#### Scenario: A name the ladder does not have
- **WHEN** the issue says `Model: gpt-5`
- **THEN** the line is ignored and the plan names the value and the ladder

### Requirement: The plan never raises the cost limit
The model plan SHALL NOT change `limits.run_max_cost`, `limits.run_max_turns` or `limits.run_max_minutes`, and no value of the issue SHALL bypass them.

#### Scenario: A cheaper plan
- **WHEN** the plan lowers the models of a small issue
- **THEN** the limits of the run are the ones in `relevo.yml`

#### Scenario: A line in the issue
- **WHEN** the issue says `Model: opus` and the ceiling allows it
- **THEN** the run is still stopped by `limits.run_max_cost`

### Requirement: A retry of the developer runs one level up
Before each launch of the developer in fix mode after a red gate or a rejection, `go` SHALL ask `scripts/model-plan.mjs escalate` for its model. For a developer on `auto` the script SHALL give the next name of `agents.ladder` after the model of the failed attempt, never past the `ceiling` of the role. In every other case it SHALL give the same model back. The lenses SHALL keep the model of the plan, and no limit of the run SHALL change.

#### Scenario: QA rejects and the developer is on auto
- **WHEN** the attempt 1 ran on `haiku`, QA rejected it and the ceiling of the developer is `opus`
- **THEN** the retry runs on `sonnet`, and a second retry would run on `opus`

#### Scenario: The developer is at its ceiling
- **WHEN** the developer already runs on its ceiling and QA rejects the attempt
- **THEN** the retry runs on the same model

#### Scenario: The model of the developer is set in the configuration
- **WHEN** `agents.dev.model` is a name and not `auto`
- **THEN** the retry runs on that name

#### Scenario: The red gate
- **WHEN** the gate is red on an attempt that is not the last one
- **THEN** the retry runs one name up, as after a rejection

#### Scenario: The step cannot be made
- **WHEN** the configuration cannot be read or the model is not in the ladder
- **THEN** the retry runs on the model of the failed attempt and the run goes on

### Requirement: The QA lenses run together
When the gate receipt is valid, `go` SHALL launch every active lens in the same turn, each in the foreground and with the model and effort of the plan, and SHALL wait for all the reports before it aggregates. The lens plan SHALL list the launch batches: all the active lenses in one batch, or batches of at most the concurrency limit of the runtime when one is given. A run that cannot launch the lenses together SHALL launch them in those batches, one batch after another.

#### Scenario: Several active lenses
- **WHEN** the receipt is valid and the plan lists `spec`, `security`, `code` and `interface` as active
- **THEN** the four are launched together and the build waits for the four reports

#### Scenario: A concurrency limit
- **WHEN** the runtime allows only two subagents at a time and four lenses are active
- **THEN** the plan lists two batches of two and the second batch starts after the first has reported

#### Scenario: An inactive lens
- **WHEN** the plan records `interface` as `SKIPPED`
- **THEN** no agent is launched for it and it is in no batch

### Requirement: No lens starts without a valid receipt, in parallel as in sequence
The receipt SHALL be checked immediately before each launch of lenses (each batch), and no lens SHALL start when that check fails: the gate runs again first. All the lenses of a batch SHALL be launched in the same turn, with no step between them that can change the diff.

#### Scenario: The diff changed since the gate
- **WHEN** the receipt check fails before a batch
- **THEN** no lens of the batch starts and the gate runs again

#### Scenario: A second batch
- **WHEN** the lenses are launched in two batches
- **THEN** the receipt is checked again before the second batch

### Requirement: One failed lens does not stop the others
When a lens ends with no report, the other lenses SHALL finish and keep their reports. `go` SHALL ask that lens again once, alone, after the receipt check, and when it still gives no report SHALL take the failure path with the reason `lens report invalid`, naming the lens and not retrying the developer.

#### Scenario: One lens ends with no report
- **WHEN** `code` fails and `spec` and `security` report
- **THEN** their reports are kept, `code` is asked again once, and if it fails again the comment names `code`

### Requirement: The seconds of each lens are right when lenses overlap
The record of a lens SHALL have its own start and its own end. The seconds of a lens SHALL be the time between them; a lens that has no end SHALL last until the next phase is announced or the run ends, never until another lens begins.

#### Scenario: Two lenses overlap
- **WHEN** `spec` runs from 0 to 200 seconds and `security` from 1 to 30 seconds
- **THEN** the usage record has 200 seconds for `spec` and 29 for `security`

#### Scenario: A lens has no end
- **WHEN** a lens was started and never ended, and the next phase begins at 90 seconds
- **THEN** its seconds are counted to that phase

### Requirement: An agent is given the path of the Relevo scripts it runs
When an agent has to run a script of Relevo, `go` SHALL give it the resolved path of that script (from `CLAUDE_PLUGIN_ROOT`), and the instructions of the agent SHALL NOT make it search the filesystem for one.

#### Scenario: The spec lens checks the decisions of the issue
- **WHEN** `go` launches the `spec` lens
- **THEN** it gives the lens the path of `issue-sections.mjs`, and the lens runs that path with no search

### Requirement: The configured OpenSpec guidance reaches the developer
When the repository's `openspec/config.yaml` sets a `context`, `rules` for `tasks`, or apply guidance, `go` SHALL give them to the developer agent explicitly, read from the output of `openspec instructions apply` and `openspec instructions tasks`. It SHALL NOT rely on the developer finding the file, and SHALL NOT copy them into the change's files.

#### Scenario: Config with a context
- **WHEN** `openspec/config.yaml` sets a `context` or rules for `tasks`
- **THEN** each developer launch is given that text as the project guidance, word for word

#### Scenario: Config with apply guidance
- **WHEN** the apply instructions carry operation guidance
- **THEN** the developer is given it along with the context and the rules

#### Scenario: No config
- **WHEN** the repository has no `openspec/config.yaml`, or it sets none of them
- **THEN** the developer is given no project guidance, only its default cost guide, and the report says so

#### Scenario: Retries get it too
- **WHEN** the developer is launched again in fix or integrate mode
- **THEN** it is given the same project guidance

### Requirement: Inputs that the issue declares are checked before the agent starts
Before the agent starts, the build job SHALL check each input listed in the `External inputs` section of the issue that a script can verify, and SHALL NOT start the agent when one is missing. It SHALL send the issue to `needs-spec` with the reason `inputs` and a comment that names each missing input.

#### Scenario: A declared file does not exist
- **WHEN** the issue lists a file of this repository as an input and the file does not exist on the base branch
- **THEN** the agent does not start, the issue goes to `needs-spec` with the reason `inputs`, and the comment names the file

#### Scenario: An issue without the section
- **WHEN** the issue has no `External inputs` section
- **THEN** this check passes and the build goes on

#### Scenario: An input that a person confirms
- **WHEN** the issue lists an input of the kind `manual`, or of a kind that the job cannot verify
- **THEN** the build is not blocked and the hand-off lists the input for a person to confirm

#### Scenario: A secret is never shown
- **WHEN** the check looks at an input that is a secret or a variable
- **THEN** it learns only whether it is present, and neither the value nor part of it appears in a comment, a log or a file

### Requirement: A refused reference ends the run before the agent starts
When the fetcher refuses a reference of the issue, the cloud build SHALL end without starting the agent. It SHALL send the issue to `needs-spec` with the reason and the text of the refusal, and SHALL NOT spend a model turn. A workflow that lacks this step SHALL keep working as it did.

#### Scenario: A reference cannot be read
- **WHEN** the fetch step refuses a reference because the file is not found or access is denied
- **THEN** the agent step is skipped and the `needs-spec` comment names the reference and gives the reason of the refusal

#### Scenario: An older workflow
- **WHEN** a repository still has a workflow without the step
- **THEN** `go` takes the `needs-spec` path itself, as before

### Requirement: Installed dependencies are checked before the agent starts
When the profile of the platform lists paths that must exist once its dependencies are installed, the build job SHALL check them right after the check of the tools. When one is missing, the run SHALL end as a missing tool does: no model turn, the issue `build-failed`, and a comment that names the missing path and the step to enable.

#### Scenario: Dependencies were not installed
- **WHEN** a listed path does not exist after the install step
- **THEN** the agent does not start, the issue becomes `build-failed` and the comment names the path and says to enable the install step

#### Scenario: A profile that lists no paths
- **WHEN** the profile of the platform lists none
- **THEN** no check is made

### Requirement: The specification is checked before the developer agent runs
After the specification is complete and before the developer agent runs, `go` SHALL check the task lines of `tasks.md` for a protected path and for a dependency manifest that the issue does not allow with `Allow-paths:`. A path of the soft tier and any other path SHALL count as changed only when it follows a verb that changes something. A hard-protected path SHALL count as changed whenever a task line names it, whatever the verb, unless the path sits inside a phrase that only points to a source (for example `as`, `per`, `según`, `como`). When it finds one it SHALL end in `needs-spec` with the reason `policy` and SHALL name the task and the path. A hard-protected path is never allowed: when `Allow-paths:` lists it, the check SHALL still block and the comment SHALL say that a person makes that edit and the task leaves it out.

#### Scenario: A task edits a protected file
- **WHEN** a task line says to change a file that no unattended run may change
- **THEN** the developer agent does not run, the issue goes to `needs-spec` with the reason `policy`, and the comment quotes the task and names the path

#### Scenario: A hard-protected path with a verb outside the list
- **WHEN** a task line names a hard-protected path and its verb is not in the verb list (for example "Declarar archivo_invalido en review.expected_errors de .relevo/stacks/nhost.md")
- **THEN** the developer agent does not run, the issue goes to `needs-spec` with the reason `policy`, and the comment quotes the task and names the path

#### Scenario: A hard-protected path after a verb of the list
- **WHEN** a task line names a hard-protected path after a verb of the list
- **THEN** the result is `needs-spec` with the reason `policy`, as before

#### Scenario: A hard-protected path as a source
- **WHEN** a task line names a hard-protected path inside a phrase that only points to a source (for example "según .relevo/stacks/nhost.md" or "as in .relevo/stacks/nhost.md")
- **THEN** the check does not block the build

#### Scenario: A dependency the issue allowed
- **WHEN** a task adds a dependency and the issue lists the manifest in `Allow-paths:`
- **THEN** the check passes

#### Scenario: A path only mentioned
- **WHEN** a protected path appears in the design, or inside a source phrase of a task line, but no task line changes it or names it as a hard-protected path
- **THEN** the check does not block the build

#### Scenario: A hard-protected path in Allow-paths
- **WHEN** the issue lists a hard-protected path in `Allow-paths:` and a task line names it
- **THEN** the check still blocks, and the comment says that a person makes that edit and the task leaves it out

#### Scenario: Another path with a verb outside the list
- **WHEN** a task line names a path that is not hard-protected and its verb is not in the verb list
- **THEN** the check behaves as before: only the verb list decides

#### Scenario: A line with several paths
- **WHEN** a task line names several paths and only one is hard-protected
- **THEN** the finding names that path only

#### Scenario: A line with no path
- **WHEN** a task line has no path-like token
- **THEN** nothing changes

### Requirement: The checks that need no model are never a security control
Every rule that these checks apply SHALL be applied again by the guard that already enforces it, so that a defect in a check can cost a build or a late rejection and SHALL NOT let a protected change through.

#### Scenario: The check misses a protected path
- **WHEN** a task changes a protected path and the check does not detect it
- **THEN** QA and the guards of the commit still refuse the change

#### Scenario: The checks are absent
- **WHEN** a workflow or a plugin version does not run these checks
- **THEN** every guard behaves exactly as it did before

### Requirement: Each QA finding carries a class
Each numbered finding of a QA report SHALL carry a class: `fixable` when the developer agent can correct it, or `input`, `spec` or `policy` when it needs something that the issue, the project or a person must supply. A finding without a valid class SHALL count as `fixable`.

#### Scenario: A finding of a missing input
- **WHEN** QA rejects because a key or a file the issue depends on does not exist
- **THEN** the finding has the class `input`

#### Scenario: A report without classes
- **WHEN** a QA report has no class on its findings
- **THEN** every finding counts as `fixable` and the retries run as before

### Requirement: Retries are skipped when no finding can be fixed by the developer agent
When QA rejects and no finding is `fixable`, `go` SHALL skip the retries and end in the usual failure exit with the work kept as it is kept today. The comment SHALL state the class and the next step. When the findings are mixed, `go` SHALL retry as before and, if QA still rejects, SHALL name the class of the first finding that is not `fixable`.

#### Scenario: Nothing the developer can fix
- **WHEN** every finding of the report has the class `input`, `spec` or `policy`
- **THEN** no second developer or QA cycle runs, the issue ends in the usual failure exit, and the comment says the class and what to supply

#### Scenario: A mixed report
- **WHEN** a report has a `fixable` finding and an `input` finding
- **THEN** the developer agent is retried as before, and if QA still rejects the comment names the `input` class

### Requirement: The usage record carries the phases and the class of the outcome
The machine-readable usage comment of a run SHALL carry, besides its present figures, the seconds that each phase took with its attempt number and the class of the outcome: `built`, `inputs`, `policy`, `qa-non-fixable`, `qa-fixable-after-retries`, `conflict` or `other`. A reader that does not know these keys SHALL ignore them, and the visible progress comment SHALL NOT change.

#### Scenario: A run that built the issue
- **WHEN** a run ends with the issue built after one QA retry
- **THEN** the record lists the phases in order with the attempt of each and the class `built`

#### Scenario: An older reader
- **WHEN** a reader that predates these keys reads the record
- **THEN** it reads the figures it knows and ignores the rest

#### Scenario: A comment from an older run
- **WHEN** a usage comment has no phases or class
- **THEN** it is read as it was, without an error

### Requirement: The developer agent and QA receive the interface rules that the change touches
After the specification is complete and before the developer agent runs, `go` SHALL select the interface rules for the stack and the text of the tasks and the design, and SHALL give the developer agent their "build it like this" lines and QA their "check this" lines, within the budget of the selection, with the number of rules left out.

#### Scenario: A change that touches a form
- **WHEN** the tasks mention a form on a stack with an interface
- **THEN** the developer agent receives the core rules and the form rules, and QA receives the same rules in their "check this" form

#### Scenario: A stack with no interface
- **WHEN** the profile of the platform has no interface
- **THEN** no interface rule is selected and the run goes on as before

#### Scenario: Over the budget
- **WHEN** more rules match than the budget holds
- **THEN** the output says how many were left out and no blocking core rule is among them

### Requirement: QA rejects on a blocking rule only with evidence
QA SHALL treat a blocking interface rule as a reason to reject only with the evidence that every finding needs, and SHALL list the advisory rules and the rules that only a person can check under "left for on-device review" instead of rejecting for them.

#### Scenario: A blocking rule broken
- **WHEN** the diff shows an icon-only button with no accessible name on a stack where that rule is blocking
- **THEN** QA rejects with the file and line and the rule

#### Scenario: A rule only a person can check
- **WHEN** a rule can be checked only by looking at the screen
- **THEN** QA lists it for the on-device review and does not reject

### Requirement: QA treats a mobile sketch like an image reference
When a `Design reference` holds a sketch for a mobile stack, QA SHALL check that the code plausibly respects the layout, the states and the roles of the colours, and SHALL NOT compare the markup of the sketch with the widget tree of the code.

#### Scenario: A sketch as a reference
- **WHEN** the reference is a mobile sketch and the code shows the same states in the same order with the colours in the same roles
- **THEN** QA does not reject for a difference in markup

### Requirement: QA is the gate followed by the lenses
After the developer agent finishes, `go` SHALL run the validation gate, and SHALL run the lenses only when the gate is green and its receipt is valid. It SHALL then aggregate the reports with a script, and SHALL end the run or hand the findings to the developer agent as the result says.

#### Scenario: A green gate
- **WHEN** the gate is green and its receipt matches the diff
- **THEN** the active lenses run one after another and their reports are aggregated

#### Scenario: A receipt that does not match
- **WHEN** the diff changed after the receipt was written
- **THEN** the gate runs again before any lens

### Requirement: The limits of a run count every subagent
The limits on the turns and the cost of a run, and the limit on its tokens with an agent that has no cost limit, SHALL include the turns, cost and tokens of the lens agents. Where the runtime does not count a subagent, Relevo SHALL count it from the log of the run.

#### Scenario: Lenses use turns
- **WHEN** the lenses of a run use turns
- **THEN** those turns count towards `limits.run_max_turns`

#### Scenario: A runtime that does not count subagents
- **WHEN** the runtime leaves the turns of a subagent out of its count
- **THEN** Relevo adds them from the log and applies the limit to the total

### Requirement: A contradiction is found before any agent turn
Before the agent starts, `build-preflight.mjs --stage issue` SHALL run the same comparison as the check of a draft, against the files of `qa.rules_from`, and SHALL report each conflict as a finding of the kind `conflict`. With a finding the decision is `needs-spec`, the reason is `conflict`, and `missing` quotes both lines of each pair. No model turn is spent. A scenario that the words say needs an excluded line is listed in `notes` and never changes the decision. Without a rules file or without `relevo.yml` only that comparison with the scenarios runs. This stage is an optimisation: QA still reads the rules.

#### Scenario: Conflict found at the preflight
- **WHEN** the issue excludes in `Out of scope` something that a hard rule of `CLAUDE.md` requires
- **THEN** the preflight exits 1 with the reason `conflict` and the agent does not start

#### Scenario: Notes reach the hand-off
- **WHEN** the preflight decides `ok` and has notes (a scenario clash, a rules file that could not be read)
- **THEN** the workflow adds each as `check: <note>` on one line to the "Inputs to confirm" line of the hand-off, and the build goes on

#### Scenario: Override recorded
- **WHEN** the issue has a decision with `Overrides: CLAUDE.md:12` for that rule
- **THEN** the preflight does not report it

### Requirement: A violation of a hard rule blocks
A QA finding that cites a rule as `Rule: <file>:<line> "<quoted text>"` SHALL be blocking when the quoted text is found on that line of a file of `qa.rules_from` and the rule is not marked `[advice]`. It blocks whichever lens wrote it and on every attempt, including the `interface` lens on its last attempt, and a report whose first line is `QA PASSED` that contains such a citation SHALL make the result `QA REJECTED`. A citation that does not match the file is not trusted: the finding is treated as it was before and the output lists it as `unverified`. A rule marked `[advice]` blocks nothing, and a finding that cites it is an advisory note, except in a lens that always blocks (`spec`, `security`, `code`): there the finding is a note only when its own text names the advice rule, that is, repeats the words quoted from every advice line it cites; otherwise it blocks, because a real problem must not become a note by carrying an advice line. A rule is marked by `[advice]` on its line, or on a heading that holds it.

#### Scenario: Interface lens on the last attempt cites a hard rule
- **WHEN** the `interface` lens, on the last attempt, reports a finding with `Rule: CLAUDE.md:30 "..."` that matches the file
- **THEN** the result is `QA REJECTED` and the finding is in `findings`, not in `advisory`

#### Scenario: A pass that carries a citation
- **WHEN** a report starts with `QA PASSED` and contains a verified `Rule:` citation of a hard rule
- **THEN** the result is `QA REJECTED`

#### Scenario: The quote is not on that line
- **WHEN** a citation names a line whose text does not contain the quote
- **THEN** it is listed as unverified and does not change the result by itself

#### Scenario: Advice
- **WHEN** the cited rule line is marked `[advice]`
- **THEN** the finding is an advisory note and does not block

#### Scenario: A real problem that cites advice on the side
- **WHEN** the `security` lens rejects with a finding that describes a vulnerability and also cites an `[advice]` line such as `CLAUDE.md:12 "prefer small functions"`, which the text of the finding does not name
- **THEN** the finding is in `findings`, the result is `QA REJECTED`, and the finding is not in `advisory`

#### Scenario: An always-blocking lens reports only that advice was not followed
- **WHEN** the `spec` lens reports a finding whose text says that "prefer small functions" was not followed and cites that `[advice]` line
- **THEN** the finding is an advisory note and does not block

#### Scenario: Advice and a hard rule, or advice and an unverified line
- **WHEN** a finding cites an advice line and a verified hard rule, or an advice line and a line whose quote is not on it
- **THEN** the hard rule blocks as before, and the unverified line is listed as `unverified` and the finding is treated as one without a trusted advice citation

### Requirement: The spec check lists assumptions that nothing in the repository settles
`build-preflight.mjs --stage spec` SHALL read the assumptions of `design.md` (the ones the specification wrote and the ones copied from the issue), pick those that name something outside the repository, look for each name in the repository outside `openspec/`, drop the ones it finds, and print the rest as `assumptions` and as a line `assumed` for the hand-off. It SHALL NOT change the decision: an assumption never stops the build, because a lexical match is not reliable enough to stop one. A person who wants the build to wait turns the assumption into an open question of the issue, which sends it back before the build.

#### Scenario: A permission name is not in the repository
- **WHEN** `design.md` assumes the permission `orders.export` and no file of the repository holds it
- **THEN** the output lists it, the `assumed` line names it, and the decision is still `ok`

#### Scenario: The repository settles it
- **WHEN** the name is found in a file outside `openspec/`
- **THEN** it is not listed

#### Scenario: No assumptions
- **WHEN** `design.md` has no assumptions
- **THEN** `assumptions` is empty and `assumed` is empty

### Requirement: A script lists the shared code a build touched
`scripts/shared-code.mjs` SHALL list, from the diff of the branch against the base, the added and modified source files that are shared: a file that lives in a shared folder (a path rule) or that is imported by more than one other file of the repository that is not a test. The import graph SHALL be read from the files of the repository, with relative, alias and package imports of the languages of the stacks of Relevo; the model SHALL NOT decide what is shared. Each entry SHALL say whether the file was added or modified and why it counts. `go` SHALL put the line of the output in the hand-off as `shared_code`. Nothing SHALL be blocked and the script SHALL fail open: when it cannot read the diff it prints that it could not and exits 0.

#### Scenario: A modified component used by two screens
- **WHEN** the diff modifies `src/components/Table.vue` and two other files import it
- **THEN** it is listed as modified, used by two files

#### Scenario: A new component in a shared folder
- **WHEN** the diff adds `src/components/Badge.vue`
- **THEN** it is listed as added, with the path rule as the reason, even before anything imports it

#### Scenario: A new component of one screen
- **WHEN** the diff adds `src/views/orders/Row.vue` and only `src/views/orders/List.vue` imports it
- **THEN** it is not listed

#### Scenario: Tests and documents
- **WHEN** the diff changes a test, a document or a file of `openspec/`
- **THEN** it is not listed

#### Scenario: The diff cannot be read
- **WHEN** the base branch cannot be resolved
- **THEN** the script says so in `notes`, lists nothing and exits 0

### Requirement: The recipe of a replicated build is declared in tasks.md
A task of `tasks.md` marked `[replica]` SHALL be a replica of a template, and no agent SHALL decide that a task is a replica. The `## Replication recipe` section SHALL name the template as `section K`, `pattern` or backticked paths. Each replica task SHALL have a `Rename:` line (`old -> new` pairs) and a `Differences:` line (or `none`).

#### Scenario: A marked task
- **WHEN** a task line starts with `[replica]` after its number
- **THEN** it is a replica task, and an unmarked task is built normally

### Requirement: A script checks the recipe before the build
`scripts/replica-plan.mjs check` SHALL validate the recipe with no model, and the specification stage of the build preflight SHALL send the issue back with the reason `missing` when it fails. `section K` SHALL be a group that is not a replica and comes before the replicas; `pattern` SHALL need a `Pattern:` line in the issue.

#### Scenario: A complete recipe
- **WHEN** the recipe names `section 1` and every replica task has a rename map and differences
- **THEN** the check passes and lists the replica tasks

#### Scenario: The differences are not listed
- **WHEN** a replica task has no `Differences:` line
- **THEN** the check names the task and the issue goes back with the reason `missing`

#### Scenario: The template cannot exist
- **WHEN** the recipe names `pattern` and the issue has no `Pattern:`, or names a section that holds replicas or comes after the first replica
- **THEN** the check names the problem

### Requirement: A replica task is built by its own cheaper launch
`task-groups.mjs` SHALL make every replica task a group of its own, flagged `replica`, and the rule that joins the groups of a change of three tasks or fewer SHALL NOT join them. `go` SHALL launch one `relevo:dev` agent per replica group, in **replica** mode, giving it only the template, the rename map and the differences of that target, the project rules, the profile and the guidance; it SHALL make the checkpoint of the group as for every group. `replica-plan.mjs template --section K` SHALL find the template of `section K` by the tasks that each checkpoint names, never by the number of a group, so that a resumed run, which numbers its groups again, finds it.

#### Scenario: Three replicas
- **WHEN** a change has one normal task and three replica tasks
- **THEN** there are four groups, the last three flagged `replica`, and each is launched alone

#### Scenario: A resumed build finds the template
- **WHEN** a run built section 1 as group 1 of 4, was cut, and the resumed run lists only the two replica groups
- **THEN** `replica-plan.mjs template --section 1` prints the files of the checkpoint that covered the tasks of section 1

#### Scenario: A checkpoint with no marker
- **WHEN** no checkpoint names a task of the section (made before the marker existed, or a group that changed no file)
- **THEN** the command exits 1 and says so, and `go` has the developer read the checkpoints with `git log`

### Requirement: The model of a replica comes from the ladder and the model plan
`scripts/replica-plan.mjs model` SHALL give a replica the name one below the planned model of the developer in `agents.ladder`, never below `agents.dev.floor`, and the planned model of the developer once the same target failed twice. A developer not on `auto` SHALL keep its configured model for every launch. No configuration key SHALL be added, and no limit SHALL change.

#### Scenario: The first launch
- **WHEN** the developer is planned on `sonnet`, the ladder is `haiku, sonnet, opus` and the floor is `haiku`
- **THEN** the replica runs on `haiku`

#### Scenario: Two failures
- **WHEN** the same replica failed twice
- **THEN** it is built on `sonnet`; a later retry goes up through `model-plan.mjs escalate`

#### Scenario: Already at the floor
- **WHEN** the planned model is the floor
- **THEN** the replica runs on it and the reason says that nothing is saved, and after two failures the script asks for an escalation from it, because the plan has no stronger model

#### Scenario: The developer is set in the configuration
- **WHEN** `agents.dev.model` is a name
- **THEN** every replica runs on that name

### Requirement: The template passes the gate and QA before it is replicated
Before the first replica launches, `go` SHALL run the gate and the QA lenses on the work built so far, with the same retries as step 5. A template that does not pass SHALL end the run through the failure path and SHALL NOT be replicated.

#### Scenario: The template passes
- **WHEN** section 1 built the template and the gate and QA pass
- **THEN** the replicas start

#### Scenario: The template is rejected
- **WHEN** QA still rejects it after the retries
- **THEN** no replica is launched and the run fails with the normal reason

### Requirement: Replicated work meets every guard of any other work
Each replica SHALL be checkpointed through `checkpoint.mjs`, SHALL be checked by the gate before the next launch, and SHALL be reviewed by the QA lenses at the end with the rest of the work. The budget check SHALL run before each replica launch.

#### Scenario: A replica touches a protected path
- **WHEN** a replica changes a protected path
- **THEN** its checkpoint is refused and the run takes the failure path

#### Scenario: The cost limit
- **WHEN** the run reaches `run_max_cost` or the budget guard between two replicas
- **THEN** no other replica starts and the work done is kept

### Requirement: The work kept at a limit names the tasks it holds
The commit `wip: stopped by limit (#N)` SHALL name, in a `Relevo-Tasks:` trailer, the tasks that are checked in the `tasks.md` of the change and that no earlier commit of the branch over the base names. With none, or when that file cannot be read, it SHALL carry no trailer. A lookup of the template by section SHALL also find such a commit.

#### Scenario: A task finished after the last checkpoint
- **WHEN** a run is cut after the checkpoint of tasks 1.1 and 1.2 with the task 2.1 checked and not committed
- **THEN** the commit `wip: stopped by limit (#N)` carries `Relevo-Tasks: 2.1`

#### Scenario: A task that a commit already names
- **WHEN** the checked tasks are 1.1, 1.2 and 2.1 and a checkpoint already names 1.1 and 1.2
- **THEN** the trailer names only 2.1

#### Scenario: No task was finished
- **WHEN** no task is checked beyond those that earlier commits name
- **THEN** the commit is made as before, with no trailer

#### Scenario: The task list cannot be read
- **WHEN** the `tasks.md` of the change is missing or unreadable
- **THEN** the commit is made as before and the rescue does not fail

#### Scenario: The template was in the work that was kept
- **WHEN** a run is cut during the template group, which is in the limit commit with its tasks named
- **THEN** the lookup of the template by that section finds it in that commit

#### Scenario: The checkpoints and the QA rejection do not change
- **WHEN** a checkpoint is made, or the work is kept after a QA rejection
- **THEN** their commits are made as before

### Requirement: The agent output of a run can be shown, redacted
The cloud workflow SHALL be able to print the output of the agent in the log of the run, but only when the full output is on for that run, and it SHALL print a redacted rendering of the runner's execution log after the agent step ends. It SHALL NOT pass the action's `show_full_output` input, whose output is printed as it happens and cannot be redacted. The output SHALL be on for a run when `run.full_output` is true in `relevo.yml` or when the run was started by hand with its `full_output` input true, and SHALL be off otherwise.

#### Scenario: Output off
- **WHEN** neither `run.full_output` nor the `full_output` input is true
- **THEN** the log has no rendering of the agent's tool calls or results

#### Scenario: Output turned on for one run
- **WHEN** a person starts the workflow by hand with `full_output` true and `relevo.yml` does not set `run.full_output`
- **THEN** the log of that run has the redacted rendering and the next run does not

#### Scenario: Output turned on for the repository
- **WHEN** `run.full_output` is true and `trust` is not `public`
- **THEN** every run prints the redacted rendering after its agent step

#### Scenario: The rendering is printed even when the run fails
- **WHEN** the agent step is cancelled, times out or fails and the output is on
- **THEN** the rendering of whatever the execution log holds is still printed

### Requirement: A run that ends abnormally leaves a trimmed transcript
When a run ends cancelled, timed out or without an outcome, and `trust` is not `public`, the workflow SHALL write the last part of what the agent did to the summary of the run, with a step that uses no action, and SHALL say where it is in the comment that reports the run. The transcript SHALL hold the commands of the agent, redacted. When the full output is on, it SHALL also hold the first part of each result, redacted. When the full output is off, no result SHALL be kept. A run that ends with an outcome SHALL NOT save a transcript.

#### Scenario: Run cancelled at the time limit
- **WHEN** the job reaches its timeout with the output off
- **THEN** the summary of the run holds the last commands of the agent, redacted and with no results, and the comment on the issue says so

#### Scenario: Output on
- **WHEN** a run ends without an outcome and the full output is on
- **THEN** the summary also holds a short, redacted excerpt of each result

#### Scenario: Run with an outcome
- **WHEN** the run ends with `built` or `build-failed` through the skill's own exit
- **THEN** no transcript is saved

#### Scenario: The log is missing
- **WHEN** the execution log does not exist or has no entries the reader understands
- **THEN** no transcript is written, the comment does not mention one, and the step does not fail the job

### Requirement: The transcript steps never change the outcome of a run
The step that prints the rendering and the step that saves the transcript SHALL run whatever the result of the agent step, SHALL NOT fail the job, and SHALL NOT change a label or the outcome that the run recorded.

#### Scenario: Unreadable log
- **WHEN** the execution log cannot be parsed
- **THEN** both steps end successfully with a notice in the log

### Requirement: Gate 4, files shared with another issue
`go` SHALL NOT start an issue that names a file which an earlier issue also names, while that issue is active (`building`, `built`, `in-review`, `pr-open` or `changes-requested`) or is ahead of it in the queue. The files an issue names are the local paths of its "Code pointers" and "Design reference", the `file:` inputs of "External inputs" and the entries of `Allow-paths:`. The gate comes after the dependencies and before the limits.

#### Scenario: Two issues name the same registry file
- **WHEN** issue 12 is `building` and issue 15, which is eligible, names the same router file
- **THEN** issue 15 is labelled `queued`, one comment names the file and issue 12 and mentions nobody, and no build starts for it

#### Scenario: The first issue merges
- **WHEN** issue 12 is merged and issue 15 was waiting only for the shared file
- **THEN** the queue evaluates it and, if every other gate passes, issue 15 starts

#### Scenario: The first issue is still ahead in the queue
- **WHEN** issues 12 and 15 both wait and name the same file
- **THEN** only the one whose `ready` label is older may start, and the other waits for it to be merged

#### Scenario: An issue that names no file
- **WHEN** an issue has no path in any of those places
- **THEN** this gate never holds it

#### Scenario: A blocked issue ahead does not hold the line
- **WHEN** the older issue is `blocked` by a dependency and the newer one names the same file
- **THEN** the newer one starts, because the older one is not active and will pass the gate again when it can start

### Requirement: Append-only files do not count as shared
A file that matches an entry of `queue.append_only` SHALL NOT make two issues wait for each other, because a merge of added lines is trivial. A file that matches `integration.generated` SHALL NOT either, because the integration step regenerates it.

#### Scenario: A shared append-only list
- **WHEN** two issues name only `src/nav/items.ts`, and `queue.append_only` lists it
- **THEN** both are eligible and start as the limits allow

#### Scenario: A shared generated file
- **WHEN** two issues name only `src/gql/types.ts`, and `integration.generated` lists it
- **THEN** both are eligible, and the integration step of the second one regenerates the file if the merge conflicts

#### Scenario: Only files outside both lists are compared
- **WHEN** two issues name `router.ts` and `src/nav/items.ts`, and `src/nav/items.ts` is in `queue.append_only`
- **THEN** the issues share only `router.ts`, and the comment names it

### Requirement: The wait for a shared file has a bound
An issue SHALL wait for a shared file for at most `limits.shared_file_wait_hours`, counted from the first evaluation that held it for that reason. When the time passes, the issue SHALL start when the other gates allow it, and its hand-off message SHALL list the shared files and the issues that shared them.

#### Scenario: The first issue takes too long
- **WHEN** issue 15 has waited `limits.shared_file_wait_hours` for issue 12 to be merged and a slot is free
- **THEN** issue 15 starts, and its hand-off says it shares `router.ts` with issue 12

#### Scenario: The bound is not a dependency
- **WHEN** an issue's wait for a shared file ends because of the bound
- **THEN** its labels and its place in the queue are those of any other eligible issue, and nothing records a dependency

#### Scenario: The wait restarts
- **WHEN** an issue stops waiting because the other issue was merged and later waits for a different file of another issue
- **THEN** the bound is counted again from the first evaluation of that new wait

### Requirement: The base branch is integrated before the hand-off
After QA passes and before it pushes the branch, `go` SHALL check whether the base branch moved. When it did and the merge has no conflict, `go` SHALL merge the base branch, run the gate again and hand off only if it passes. A conflict in a generated file SHALL be resolved by running the command in `integration.regenerate`; a conflict in any other file ends in the `conflict` outcome with the files named.

#### Scenario: The base moved without a conflict
- **WHEN** QA passes and the base branch has new commits that merge cleanly
- **THEN** the base is merged, the gate runs again, and the issue is `built` with the merged branch pushed

#### Scenario: The merged branch fails the gate
- **WHEN** the gate fails after the merge
- **THEN** the run takes the failure path of a rejected build, and the message says the failure came after merging the base

#### Scenario: A generated file conflicts
- **WHEN** the merge conflicts only in files that `integration.generated` lists
- **THEN** `integration.regenerate` runs, the regenerated files are added, the merge is completed and the gate runs again

#### Scenario: Another file conflicts
- **WHEN** the merge conflicts in a file that is not generated
- **THEN** the branch is pushed without the merge, the issue goes to `build-failed` with the outcome `conflict`, and the message lists the conflicted files

#### Scenario: The merge cannot be probed
- **WHEN** the installed git cannot probe the merge
- **THEN** the result is treated as unknown, not as clean, and the merge is attempted in the working tree with the same outcomes

#### Scenario: The base did not move
- **WHEN** the base branch has no new commits since the build started
- **THEN** nothing is merged and the hand-off is the usual one

### Requirement: The stack profile is resolved before the specification is committed
Before it commits the specification, `go` SHALL resolve the stack profile of the platform of the issue. When it cannot, the run SHALL take the failure path with the reason `profile not resolved` before anything is committed or pushed, so that the remote has no branch for the issue.

#### Scenario: The profile cannot be resolved
- **WHEN** the stack profile of the platform fails to resolve at the start of a run
- **THEN** the run ends with `profile not resolved`, no commit of the specification is made, nothing is pushed and the comment says the branch was not pushed

#### Scenario: The profile resolves
- **WHEN** the profile resolves
- **THEN** the specification is committed and the build goes on with that same profile

### Requirement: A failure that leaves only the specification on the branch names the way out
When a run ends in `build-failed` with a branch that it pushed and that holds only the specification, the comment SHALL give the recovery `delete-branch` and SHALL NOT suggest `/relevo:fix <n>`. The next step SHALL be `/relevo:go <n> --retry`, which asks once, deletes the branch and builds from the beginning. A branch that holds implementation, kept work or checkpoints SHALL keep the next step it has.

#### Scenario: Failure between the specification and the build
- **WHEN** a run fails after it pushed the commit of the specification and before the developer ran, and the branch holds only files of the change
- **THEN** the comment says the branch holds only the specification, names `/relevo:go <n> --retry`, and does not contain `/relevo:fix`

#### Scenario: Failure after work was kept
- **WHEN** the run kept work in progress on the branch
- **THEN** the next step is still the one for kept work

### Requirement: A hand-off leaves the branch free in a worktree that go did not create
When a run of `go` that builds in a worktree it did not create (it builds where it is, for example in a worktree of the Claude app) ends in a hand-off, it SHALL leave that worktree on the commit of the hand-off with no branch checked out, so that the branch can be checked out by `review` elsewhere. A worktree that this run of `go` created SHALL still be removed at the end of a hand-off. A kept worktree that the run entered again SHALL be kept and left with no branch checked out. A run that ends in a failure SHALL keep the branch checked out where its work is.

#### Scenario: Built in a worktree of the app
- **WHEN** a run ends in a hand-off and the worktree it ran in was not created by `go`
- **THEN** the worktree is detached at the commit that was pushed and `git switch <branch>` works in another worktree

#### Scenario: Built in a worktree of its own
- **WHEN** a run ends in a hand-off and the worktree was created by this run
- **THEN** the worktree is removed as before

#### Scenario: The run failed
- **WHEN** the run ends in a failure
- **THEN** the branch stays checked out in the worktree of the run

#### Scenario: Built in a re-entered worktree
- **WHEN** a run ends in a hand-off in a kept worktree of an earlier run
- **THEN** the worktree is kept, detached at the commit that was pushed

### Requirement: A refused checkpoint after earlier checkpoints is reported as a partial push
When a checkpoint is refused by the commit guard (a path outside the platform, a protected path, a restricted file, a temporary marker or a possible credential) and checkpoints of the same run are already on the remote branch, the `build_failed` comment SHALL say that the groups already pushed are on the branch and that the refused group is not, SHALL give the refused path and the reason, SHALL give the line `Allow-paths: <path>` when an `Allow-paths:` line of the issue would allow that path, and SHALL recommend `/relevo:go <issue>`, which continues from the pushed groups. It SHALL NOT say that nothing was pushed and SHALL NOT recommend `/relevo:go <issue> --retry`. When no checkpoint was pushed before the refusal, the comment SHALL say that the branch was not pushed and that the work is kept in the worktree, SHALL NOT say to build again, and SHALL recommend `/relevo:go <issue>` when the refusal is for a path that an `Allow-paths:` line can allow (giving that line), or explain the step of a person when the path is hard-protected; for a restricted file, a temporary marker or a possible credential it SHALL say that such a file is never adopted. The push of each checkpoint SHALL NOT change. The files of the refused group stay uncommitted in the worktree of the run. In a files project, which has no remote, the text SHALL name no push and no remote, whatever else this requirement says.

#### Scenario: Group 4 of 4 refused after three pushed
- **WHEN** checkpoints 1 to 3 were pushed and checkpoint 4 is refused because `docs/x.md` is outside the platform
- **THEN** the comment names groups 1 to 3 as pushed and 4 as not, names `docs/x.md` with `Allow-paths: docs/x.md`, and recommends `/relevo:go <issue>` in English and in Spanish

#### Scenario: The first checkpoint is refused
- **WHEN** the first checkpoint is refused for `docs/x.md` and nothing was pushed
- **THEN** the comment says the branch was not pushed, names `docs/x.md` with `Allow-paths: docs/x.md`, recommends `/relevo:go <issue>`, and does not say to build again

#### Scenario: The first checkpoint is refused for a hard-protected path
- **WHEN** the first checkpoint is refused for a hard-protected path and nothing was pushed
- **THEN** the comment explains that a person makes that edit on the base branch and reverts the change in the worktree before running `/relevo:go <issue>`, and does not say to build again

#### Scenario: A refusal that no Allow-paths line can fix
- **WHEN** the refusal is for a restricted file or a possible credential
- **THEN** the comment names the path and the reason, gives no `Allow-paths:` line and still recommends `/relevo:go <issue>` for the pushed groups

### Requirement: A build request needs the permission of ready
A `go` label SHALL be valid only when the person who last applied it has the permission that `ready` requires: write or maintain access, and maintain access only when `trust` is `public`. When it is not valid, the label SHALL be removed, one comment SHALL say why and name who applied it, and the issue SHALL stay `ready`. A label applied by an application or a bot SHALL NOT be valid.

#### Scenario: Request by someone without write access
- **WHEN** a user without write access applies `go` to a `ready` issue
- **THEN** no run starts, `go` is removed, the issue stays `ready` and one comment says that `go` needs the permission of `ready`

#### Scenario: Public repository
- **WHEN** `trust` is `public` and a collaborator with write but not maintain access applies `go`
- **THEN** `go` is removed and the comment says that only a maintainer may request a build

#### Scenario: Applied by a bot
- **WHEN** an application applies `go`
- **THEN** no run starts and the label is removed

### Requirement: A build request is refused on an issue that cannot take it
A `go` label on an issue that is not `ready` SHALL start nothing and SHALL be removed, with one comment that says why and what applies instead, except on a failed build that left no code, which is rebuilt, and on a failed build whose branch can be resumed, which is continued. `go` SHALL NOT stand in for the approval.

#### Scenario: Draft
- **WHEN** a person applies `go` to an issue with no lifecycle label
- **THEN** `go` is removed and the comment says that the issue needs `ready` first

#### Scenario: Already building
- **WHEN** a person applies `go` to a `building` issue
- **THEN** `go` is removed, the comment says that the issue is being built, and the build in progress is not touched

#### Scenario: Failed build with code
- **WHEN** a person applies `go` to a `build-failed` issue whose branch holds implementation that the resume check refuses
- **THEN** `go` is removed and the comment shows the line of the recovery, which for work that QA judged is `/relevo:fix <n>`

#### Scenario: Already built
- **WHEN** a person applies `go` to a `built`, `in-review` or `pr-open` issue
- **THEN** `go` is removed and the comment says that the issue is already built

### Requirement: A build request rebuilds a failed build that left no code
A valid `go` label on a `build-failed` issue that has no branch on the remote SHALL be planned as a retry in the cloud, with the gates of any other issue and without passing through `ready` again, provided that the text has not changed since the approval. The claim SHALL move the issue from `build-failed` to `building`.

#### Scenario: Rebuild in the cloud
- **WHEN** issue 67 is `build-failed` with no branch, its text is the approved one, and a person with write access applies `go`
- **THEN** the gates run, the issue becomes `building` and the cloud builds it

#### Scenario: Text changed since the approval
- **WHEN** the body of that issue was edited after `ready` was last applied
- **THEN** nothing is built, `go` is removed and the comment asks for a new approval

### Requirement: A build request is consumed by the first decision
The `go` label SHALL be removed by the decision the cloud takes about the issue, whatever it is: start, queue, block, send back, refuse. An issue that the decision left `queued` or `blocked` SHALL be built by the cloud when it becomes eligible, with no second request. An issue that the decision sent back SHALL need a new request after it is approved again.

#### Scenario: Left waiting
- **WHEN** `go` is applied to a `ready` issue and the limit of agents is reached
- **THEN** the issue is `queued` without `go`, and it starts when a slot frees up

#### Scenario: Sent back and corrected
- **WHEN** `go` is applied, the gate sends the issue to `needs-spec`, and the writer corrects it and applies `ready`
- **THEN** nothing starts until `go` is applied again

### Requirement: The queue acts on waiting issues and on unanswered requests
The queue SHALL act on issues that are `queued` or `blocked`, and on a `ready` issue whose `go` label the `go` workflow did not answer. A request that has just been made SHALL belong to the `go` workflow that the label started: the queue SHALL NOT apply its decision or dispatch a build for it. Two runs for one issue SHALL NOT build it twice.

#### Scenario: Request just made
- **WHEN** `go` is applied and the queue and the `go` workflow both start on that event
- **THEN** only the `go` workflow decides about the issue, and its comment is posted once

#### Scenario: Waiting issue becomes eligible
- **WHEN** a `queued` or `blocked` issue becomes eligible
- **THEN** the queue starts it

#### Scenario: Request made while the cloud was paused
- **WHEN** `go` was applied while `RELEVO_CLOUD_GO` was `off`, the issue is still `ready` with `go`, and the cloud resumes
- **THEN** the queue serves the request at its next evaluation, with nothing applied again

#### Scenario: Approved issue with no request
- **WHEN** an issue is `ready` and carries no `go` label
- **THEN** the queue does not look at it

### Requirement: The limit of agents counts cloud builds only
`limits.concurrent_agents` SHALL limit the builds of the cloud. An issue that is `building` with the `local` label SHALL NOT count against it, and a local build SHALL NOT wait for it.

#### Scenario: Local builds do not take slots
- **WHEN** the limit is 2, two issues are `building` with `local`, and `go` is applied to a third issue
- **THEN** the third issue starts in the cloud

#### Scenario: Cloud builds do
- **WHEN** the limit is 2, two issues are `building` without `local`, and `go` is applied to a third issue
- **THEN** the third issue is `queued`

### Requirement: The progress shows the group in progress
The progress of a build, in the comment of a cloud build and in the lines of a local one, SHALL show the group in progress out of the groups of the run. The numbers SHALL be recorded by the scripts that split the tasks into groups and that commit the checkpoint of each group. `go` SHALL announce nothing for it and no turn SHALL be added.

#### Scenario: Second group of three
- **WHEN** the first checkpoint of a run with three groups was committed and the developer works on the next group
- **THEN** the progress shows "group 2 of 3"

#### Scenario: One group
- **WHEN** the change is built as one group
- **THEN** the progress shows "group 1 of 1"

#### Scenario: A resumed run
- **WHEN** a run resumes with two groups still pending
- **THEN** the progress counts the groups of this run, from 1 of 2

#### Scenario: The numbers cannot be recorded
- **WHEN** the progress folder cannot be written
- **THEN** the checkpoint is made as today and the progress shows no group

### Requirement: Every launch of the developer is explicit and named
`go` SHALL launch the developer agent, in every mode, as one call in the foreground, SHALL NOT start it in the background and SHALL NOT end its turn while it runs. The launch of a group SHALL carry a description that names the group and its tasks (`build 2/3: 2.1, 2.2`), and the launch of a correction a description that names its attempt. The usage comment SHALL show that description with the entry of the launch.

#### Scenario: Launch of a group
- **WHEN** `go` launches the developer for the second of three groups, with tasks 2.1 and 2.2
- **THEN** the launch is one foreground call whose description is `build 2/3: 2.1, 2.2`

#### Scenario: Usage of a run with three groups
- **WHEN** the usage comment of that run lists its agents
- **THEN** the three launches of the developer are told apart by their descriptions

#### Scenario: A replica
- **WHEN** `go` launches a replica
- **THEN** its description stays `replica <task id>`, as today

### Requirement: Unmarked tasks are found at their group
After each group, the script that commits its checkpoint SHALL also say which tasks of that group are still unmarked in `tasks.md`. A task the developer reported it could not finish SHALL be handled as an open question, at that group. For the others `go` SHALL launch the developer once more, for those tasks alone; if any is still unmarked afterwards, the run SHALL take the failure path with the reason `tasks left unfinished` without building the later groups.

#### Scenario: Every task marked
- **WHEN** the tasks of the group are all marked
- **THEN** the checkpoint is made and the next group starts

#### Scenario: Unmarked with no reason given
- **WHEN** task 2.2 is unmarked and the report of the developer has no open question
- **THEN** the developer is launched once more with task 2.2 alone

#### Scenario: Still unmarked
- **WHEN** task 2.2 is still unmarked after that launch
- **THEN** the run ends with `tasks left unfinished`, the work is kept, and group 3 is not built

#### Scenario: Unmarked with a reason
- **WHEN** the developer reported that task 2.2 cannot be done as specified
- **THEN** the developer is not launched again for it, and the report is handled as an open question

### Requirement: The build job runs on the build runner
The build job of the `go` workflow SHALL run on the labels of `runner.build_labels` when it is set, and every other job of that workflow SHALL run on `runner.labels`. How many runners carry the labels of the build job SHALL be how many cloud builds a machine runs at once, across the repositories that use them; a build job that finds none free SHALL wait in the queue of GitHub. The queue of Relevo SHALL NOT look at which runners are free.

#### Scenario: One build runner, two repositories
- **WHEN** two repositories use the same single build runner and a build is requested in each at the same time
- **THEN** one build runs and the other waits for the runner, while the light jobs of both run on the other runners

#### Scenario: A build does not hold the light jobs
- **WHEN** a build is running and a review event arrives
- **THEN** the job that syncs the label runs at once, on a runner of `runner.labels`

### Requirement: A build that never found a runner returns to the queue
When the build job of an issue that was claimed ends without having started, because no runner took it, the workflow SHALL return the issue to `queued` and post one comment that says that no runner took the build. It SHALL NOT label it `build-failed`. A build job that started and was then cancelled or cut SHALL be reported as today.

#### Scenario: GitHub cancels a job that waited too long
- **WHEN** the build job of issue 42 is cancelled while it waits for a runner
- **THEN** issue 42 is `queued`, one comment says that no runner took the build, and the queue tries again at its next evaluation

#### Scenario: Cancelled while running
- **WHEN** the build job of issue 42 started, and is then cancelled
- **THEN** the issue is handled as a run that was cut, not returned to the queue for this reason

### Requirement: Go reads and moves the issue through the tracker
`/relevo:go` SHALL read the issue, check its gates, claim it and record its outcome through the tracker of the project, so that with `tracker: files` it reads the file and the state record and with `tracker: github` it does what the other requirements of this capability describe. The gates that belong to a team (milestone, assignee, review capacity) SHALL apply only to `github`.

#### Scenario: Files project
- **WHEN** `/relevo:go 3` runs in a files project with issue 3 `ready` and its hash unchanged
- **THEN** it claims the issue as `building`, builds it in a worktree and leaves it `built` or `build-failed`

#### Scenario: GitHub project
- **WHEN** it runs in a GitHub project
- **THEN** its behavior is the one it had before this change

### Requirement: A hand-off in a files project is a local branch
When a build ends in a hand-off in a files project, the result SHALL be the branch of the issue with its commits, the state `built` and a hand-off report recorded in the state of the issue, and no pull request, comment on GitHub or push SHALL be attempted.

#### Scenario: Built
- **WHEN** QA passes
- **THEN** the branch exists locally, the issue is `built` and the report names the branch and what the run used

### Requirement: A run of go in a files project can be local only
`go` in a files project SHALL always build on the machine; the `go` label, the cloud workflows and `RELEVO_CLOUD_GO` SHALL NOT apply, and `/relevo:go` SHALL NOT warn that the cloud may build the same issue.

#### Scenario: No cloud
- **WHEN** a person runs `/relevo:go 3 --local` in a files project
- **THEN** the build runs as `go-local.mjs` does and no message mentions the cloud

### Requirement: A build that stopped before it finished is continued with resume
`go` SHALL accept `--resume` with the number of a `build-failed` issue whose branch `feature/<n>-*` exists, and SHALL continue from that branch, building only the pending tasks and writing no specification. The planner SHALL apply the gates of a retry and move the issue from `build-failed` to `building`. `--retry` SHALL build from the beginning, asking once before it deletes a branch of the issue, as the `recovery` capability says. With no flag, `go` SHALL choose between the two. When there is no remote branch but the kept worktree of the issue holds stranded work, `--resume` SHALL adopt it as another requirement says.

#### Scenario: A build cut at a limit is resumed
- **WHEN** issue 42 is `build-failed`, its branch ends at `wip: stopped by limit (#42)` with the hash of the current text, and a person with write access runs `/relevo:go 42 --resume`
- **THEN** the issue becomes `building`, the run continues from the branch and builds only the tasks that are still open

#### Scenario: Resume on an issue that is not build-failed
- **WHEN** `--resume` is requested for an issue that is `built`
- **THEN** nothing changes and the message says that only a `build-failed` issue can be resumed

#### Scenario: Resume with a remote on an issue that is not build-failed
- **WHEN** `--resume` is requested, with a remote, for an open issue that is not being built and is neither `build-failed` nor `changes-requested`, such as one that is `built`, `in-review`, `ready` or `needs-spec`
- **THEN** nothing is claimed or built and the message says that only an open issue labelled `build-failed` can be resumed

#### Scenario: Resume in a files project on an issue that is not build-failed
- **WHEN** `--resume` is requested in a files project for an open issue that is not being built and is neither `build-failed` nor `changes-requested`, such as one that is `built`, `in-review`, `ready` or `needs-spec`
- **THEN** nothing changes and the message says that only an open issue labelled `build-failed` can be resumed, as with a remote

#### Scenario: Resume on an issue with no branch
- **WHEN** `--resume` is requested for a `build-failed` issue that has no branch on the remote and no kept worktree with stranded work
- **THEN** nothing changes and the message says that there is nothing to continue and gives the command of the recovery, `/relevo:go 42`

### Requirement: A resume is refused before the issue is claimed when the branch cannot be resumed
Before it claims the issue, the planner SHALL ask the resume check whether the branch can be continued, and SHALL refuse the resume, changing nothing, when it cannot. The message SHALL be the line of the recovery, which names the step that fits, or SHALL say the reason when no recovery was read. The planner SHALL NOT delete, reset or overwrite the branch.

#### Scenario: The text changed after the stop
- **WHEN** `--resume` is requested and the hash on the tip of the branch differs from the hash of the issue text
- **THEN** nothing changes, the issue stays `build-failed` and the message is the line of the recovery, which builds from the beginning with `/relevo:go <n> --retry`

#### Scenario: Only the specification is on the branch
- **WHEN** `--resume` is requested and the branch holds only the specification
- **THEN** nothing changes and the message names `/relevo:go <n> --retry`, which asks before it deletes the branch

#### Scenario: QA rejected the work
- **WHEN** `--resume` is requested and the tip is `wip: rejected by QA`
- **THEN** nothing changes and the message sends the person to `/relevo:fix <n>`

#### Scenario: A person committed on the branch
- **WHEN** one commit over the base is not one of Relevo's
- **THEN** nothing changes and the message names that commit, says that it cannot decide and names no command

#### Scenario: The branch cannot be read
- **WHEN** the content of the branch cannot be read
- **THEN** nothing is claimed, nothing is deleted and the message says that the branch could not be read

### Requirement: A build request resumes a failed build whose branch can be continued
A valid `go` label on a `build-failed` issue whose branch the resume check accepts SHALL be planned as a resume in the cloud, with the gates of a retry and without passing through `ready` again. When the branch cannot be resumed, the label SHALL be removed with a comment that shows the line of the recovery. When the branch cannot be looked for, nothing SHALL be built and nothing SHALL change.

#### Scenario: Resume in the cloud
- **WHEN** issue 42 is `build-failed`, its branch ends at a checkpoint with the hash of the current text and a person with write access applies `go`
- **THEN** the gates run, the issue becomes `building` and the cloud continues from the branch

#### Scenario: The branch cannot be resumed
- **WHEN** a person applies `go` to a `build-failed` issue whose branch ends at `wip: rejected by QA`
- **THEN** `go` is removed and the comment says to run `/relevo:fix <n>`

#### Scenario: Local and cloud follow one rule
- **WHEN** the same branch is offered to `--resume` on a machine and to the `go` label in the cloud
- **THEN** both resume it, or both refuse it for the same reason

### Requirement: A resume that finishes no task stops the loop
When a resumed run stops again at a limit with no task finished, the `build-failed` comment SHALL say that resuming again will not help and what to change, SHALL NOT name `--resume`, and SHALL record the limits in force. A later `--resume` or `go` label SHALL be refused until a limit of `relevo.yml` is higher than the recorded one, where turning a limit to `none` counts as higher.

#### Scenario: A resume makes no progress
- **WHEN** a resumed run ends at the minutes limit with the same tasks done as when it started
- **THEN** the comment says that resuming again will not help, names the limits to raise and the option to split the issue, and does not name `--resume`

#### Scenario: Resume after the limit was raised
- **WHEN** the previous resume made no progress, `limits.run_max_minutes` is now higher than the recorded value and `--resume` is requested
- **THEN** the planner accepts it

#### Scenario: Resume with the same limits
- **WHEN** the previous resume made no progress, no limit is higher than the recorded one and `--resume` is requested
- **THEN** nothing changes and the message says which limits to raise

#### Scenario: A resume that finished tasks
- **WHEN** a resumed run finishes two tasks and then stops at a limit
- **THEN** the comment names `/relevo:go <n>` as the next step with the tasks done

#### Scenario: A limit turned off
- **WHEN** a resume finished no task and was stopped, and a person then changes one of the recorded limits to `none`
- **THEN** the resume is allowed, as when the limit is raised

#### Scenario: Stopped by time with turns and cost off
- **WHEN** a run is stopped by the time limit while `limits.run_max_turns` and `limits.run_max_cost` are `none`
- **THEN** the comments and the next step show no number for a turn or cost limit and do not ask the person to raise one, because a limit that is `none` is never shown as a number nor asked to be raised

### Requirement: The developer marks each task when it finishes it
The developer agent SHALL mark a task `[x]` in `tasks.md` as soon as the code of that task exists and its own checks pass, with one edit per task and before it starts the next, and SHALL NOT leave the marks for the end of its launch. A task whose content is the full test run SHALL be marked when that run passes. The checkbox SHALL remain the only edit the developer makes to the files of the change, in every mode. A task that cannot be finished SHALL stay unchecked, and the report SHALL say why.

#### Scenario: A task finishes in the middle of a launch
- **WHEN** the developer finishes task 1.1 of a group of three
- **THEN** task 1.1 is `[x]` in the working tree before the developer starts task 1.2

#### Scenario: The progress rises inside one group
- **WHEN** a build of three tasks, which is one group, is in development and the developer finishes the first task
- **THEN** the progress shows one task done out of three while the launch is still running, and not `0 of 3` until the launch ends

#### Scenario: A task that cannot be finished
- **WHEN** the developer cannot finish a task
- **THEN** its box stays unchecked and the report says why, as before

#### Scenario: A correction in fix mode
- **WHEN** the developer corrects the findings of QA, which are tasks added to `tasks.md`
- **THEN** each correction is marked when it is corrected, by the same rule

### Requirement: A mark is never taken back
The developer agent SHALL NOT remove a `[x]` mark it or an earlier launch made. When it finds that a task it marked earlier is wrong, it SHALL correct the code and leave the box checked, and the QA lenses remain who judge whether the work is right.

#### Scenario: An earlier task turns out wrong
- **WHEN** the developer, building task 1.3, finds that task 1.2 was wrong
- **THEN** it corrects the code of task 1.2 and task 1.2 stays `[x]`

### Requirement: The tasks are counted as OpenSpec counts them
Every script of Relevo that reads the boxes of `tasks.md` SHALL decide which lines are tracked tasks and which are done with one shared rule, the one OpenSpec states: a box holding only `x`, in either case and with any spacing, is done; any other marker (`~`, `-`, an empty box) is unfinished and counts in the total; a line with no box is not a task. The total and the done count of Relevo SHALL equal the ones OpenSpec reports for the same file.

#### Scenario: A box with spacing
- **WHEN** a task line is `- [ x] 1.1 ...`
- **THEN** it counts as done and as part of the total

#### Scenario: An unfinished marker
- **WHEN** a task line is `- [~] 1.2 ...` or `- [] 1.3 ...`
- **THEN** it counts in the total, is not done and is listed among the tasks still open

#### Scenario: A line with no box
- **WHEN** a line of `tasks.md` has no box, such as a plain bullet of a follow-up section
- **THEN** it is not a task and counts nowhere

#### Scenario: Relevo and OpenSpec agree
- **WHEN** the same `tasks.md` is read by Relevo and by `openspec instructions apply`
- **THEN** both give the same total and the same number of tasks done

### Requirement: A build stops on a schema it does not understand
Before the developer agent starts, `go` SHALL read the schema of the change and whether task tracking is configured from the apply instructions of OpenSpec. When the schema is not `spec-driven`, or the tasks are not tracked, the run SHALL end in `build-failed` with the reason `unsupported schema: <name>`, which names the schema found, and with the recovery `schema`, whose next step says to use `spec-driven`, and no developer agent SHALL start. The next step SHALL exist in English and Spanish.

#### Scenario: Another schema
- **WHEN** the apply instructions report a schema other than `spec-driven`
- **THEN** the run ends in `build-failed` with the reason `unsupported schema: <name>` naming that schema and the recovery `schema`, and no agent starts

#### Scenario: Tasks not tracked
- **WHEN** the apply instructions report that task tracking is not configured
- **THEN** the run ends in `build-failed` with the reason `unsupported schema: task tracking is not configured`, and no agent starts

#### Scenario: The supported schema
- **WHEN** the apply instructions report `spec-driven` with its tasks tracked
- **THEN** the build goes on as before

### Requirement: A build has a hard stop for what is already running
A build with a progress folder SHALL have a hard stop at `limits.run_max_minutes` plus 10 minutes, counted as the limit is. In a cloud build it SHALL be no later than 5 minutes before the `timeout-minutes` of the build job, when the installed workflow lets that be read. No setting changes the margin.

#### Scenario: Default values
- **WHEN** a cloud build runs with `limits.run_max_minutes` 50 in a job with `timeout-minutes: 60`
- **THEN** the hard stop is 55 minutes after the start of the job

#### Scenario: A build on a machine
- **WHEN** a local build runs with `limits.run_max_minutes` 50
- **THEN** the hard stop is 60 minutes after the run entered `planning`

#### Scenario: The job timeout cannot be read
- **WHEN** the build job has no readable `timeout-minutes`
- **THEN** the hard stop is the limit plus the margin

### Requirement: A subagent past the hard stop is made to end
After the hard stop, a tool call of a subagent of the build SHALL be refused with a reason that says that the time limit passed and asks for the final report now. The tool calls of the orchestrator, other than the launch of an agent, SHALL NOT be refused, so that it can keep the work and report.

#### Scenario: The developer is still working
- **WHEN** the developer agent calls a tool after the hard stop
- **THEN** the call is refused with that reason

#### Scenario: Between the limit and the hard stop
- **WHEN** a subagent calls a tool after the limit and before the hard stop
- **THEN** the call is allowed

#### Scenario: The work is kept afterwards
- **WHEN** a subagent ends because of the hard stop
- **THEN** `go` takes the failure path with the reason `run limit reached`, keeps the work, and does not treat the cut report as a defect of the specification

#### Scenario: The comment says what was cut
- **WHEN** the run stops after something was cut
- **THEN** the finding gives the minutes that passed and names what was cut and what did not run

### Requirement: An agent launch after the limit is refused
In a build with a progress folder, the launch of a Relevo agent after `limits.run_max_minutes` SHALL be refused even when the orchestrator did not ask the budget guard.

#### Scenario: The check was skipped
- **WHEN** the orchestrator launches a Relevo agent after the limit without asking the guard
- **THEN** the launch is refused with a reason that names the limit

### Requirement: The time guard acts only inside a running build
The time guard SHALL do nothing in a session that is not a build in progress, and SHALL allow the call when it cannot read its inputs. An error of the guard SHALL NOT fail or stop a run.

#### Scenario: An ordinary session
- **WHEN** a person with the plugin enabled uses tools outside a build
- **THEN** no call is refused or changed

#### Scenario: A build that already ended
- **WHEN** the build has recorded how it ended and a tool is called in its folder
- **THEN** no call is refused

#### Scenario: Unreadable state
- **WHEN** the state of the build is missing or cannot be read
- **THEN** the call is allowed

### Requirement: An interactive build warns once about the conversation
`/relevo:go <n>` started by a person in an interactive session without `--local` SHALL say once, before it builds and in the language of the repository, that if this conversation already had history a new one or `--local` spends fewer tokens and that the orchestrator uses the model of the chat. It SHALL go on without waiting for an answer. It SHALL NOT say it with `--local`, in the cloud, in the process that `--local` starts or in a session on the web.

#### Scenario: Interactive build
- **WHEN** `/relevo:go <n>` starts in an interactive session without `--local`
- **THEN** it says the warning once and goes on without waiting

#### Scenario: A new conversation
- **WHEN** the command is the first one of its conversation
- **THEN** the warning still appears, worded as a condition

#### Scenario: With --local
- **WHEN** `/relevo:go <n> --local` is typed in a conversation
- **THEN** no warning is shown

#### Scenario: Nobody watching
- **WHEN** the build runs in the cloud or in the process that `--local` starts
- **THEN** no warning is printed

### Requirement: Go refuses an OpenSpec below the minimum version
The environment check of `go` SHALL fail when the installed OpenSpec is older than 1.13.2, naming the installed version, the minimum and the command that upgrades it, before anything is claimed or written. A version output with no readable version SHALL NOT fail the check for its age.

#### Scenario: Too old
- **WHEN** `openspec --version` answers `1.6.0`
- **THEN** the `openspec` check fails and names 1.6.0, 1.13.2 and the install command

#### Scenario: The minimum and newer
- **WHEN** it answers `1.13.2`, `1.14.3` or `2.2.0`
- **THEN** the check passes

#### Scenario: A longer output or a pre-release
- **WHEN** the output holds the version among other text, or with a pre-release suffix
- **THEN** the version number is read from it

#### Scenario: An unreadable version
- **WHEN** the command runs and its output holds no version
- **THEN** the check does not fail for its age

### Requirement: The developer checks its own work once before it reports
In `build`, `fix` and `replica` mode, the developer agent SHALL, once at the end of a launch and before its report, check only the files it wrote in that launch: that each test can fail, that no scenario is tested twice, that nothing dead is left, that each task it marked is done and that the rules of the project are met. A rule of the project that asks for something else SHALL win.

#### Scenario: A launch in build mode ends
- **WHEN** the developer finishes a launch in `build`, `fix` or `replica` mode
- **THEN** it runs the check once, over the files it wrote in that launch, before its report

#### Scenario: Integrate mode
- **WHEN** the developer runs in `integrate` mode
- **THEN** it does not run the self-check

#### Scenario: The time limit was reached
- **WHEN** the time limit of the run was reached
- **THEN** it does not run the self-check and writes the report as it does today

#### Scenario: A rule of the project asks for something else
- **WHEN** a rule of the project contradicts an item of the list
- **THEN** the rule of the project wins

### Requirement: The developer corrects what the self-check finds
A problem in the developer's own files and inside the scope of its tasks SHALL be corrected, and the affected checks run again. A problem it cannot correct SHALL be reported as an open question. No new agent and no second launch SHALL be added, and what the QA lenses check SHALL NOT change.

#### Scenario: A problem in its own files
- **WHEN** the check finds a test that cannot fail
- **THEN** the developer corrects it and runs the affected checks again before its report

#### Scenario: A problem it cannot correct
- **WHEN** the check finds a problem outside the scope of its tasks
- **THEN** it reports it as an open question

#### Scenario: A problem that comes from the template
- **WHEN** in `replica` mode the problem comes from the template
- **THEN** it is reported as an open question and the template is not corrected

### Requirement: The report says what the self-check did
The report of the developer SHALL carry one line saying what the self-check checked and what it corrected.

#### Scenario: Nothing to correct
- **WHEN** the self-check finds nothing to correct
- **THEN** the report line says so

### Requirement: The glossary defines a first-pass build
`GLOSSARY.md` SHALL have the entry **First-pass build** after the existing entries, as the issue gives it.

#### Scenario: The entry is added
- **WHEN** the change is built
- **THEN** `GLOSSARY.md` ends with the entry **First-pass build** and nothing else in the file changes

### Requirement: Resume adopts the stranded work of a kept worktree
In a local run, `go --resume` SHALL look, before the resume check and before claiming the issue, for the kept worktree of the issue with uncommitted work whose branch holds only Relevo commits for the issue. When it finds one and the work can be adopted, it SHALL commit the work through `commit-change.mjs` as one Relevo commit for the issue with the `Allow-paths:` line of the issue as it is now, the hash of the current issue text and the tasks that `tasks.md` shows as checked and no earlier commit names, push the branch without force, and continue building only the pending tasks. The commit SHALL be one that the resume check accepts as a tip. It applies to the GitHub tracker and to the files tracker, and not to cloud runs. The work SHALL never be deleted by `go`.

#### Scenario: Stranded work is adopted
- **WHEN** the first checkpoint of a local build was refused for a path that the current `Allow-paths:` line of the issue now covers, the worktree of the issue is kept with uncommitted work, its branch holds only Relevo commits for this issue, and a person with write access runs `/relevo:go <n> --resume`
- **THEN** go commits the stranded work as one Relevo commit for this issue, pushes the branch without force, and continues building only the tasks that are still pending

#### Scenario: The adopted work names no checked task
- **WHEN** the adopted work names no checked task in `tasks.md`
- **THEN** the commit is made without the tasks trailer

#### Scenario: The work was edited by hand
- **WHEN** a person edited the worktree by hand
- **THEN** the work is adopted like any other stranded work, and the scans of the commit and the final QA are the defence

#### Scenario: The worktree or the branch cannot be read
- **WHEN** the branch or the worktree cannot be read
- **THEN** nothing is claimed or changed and the message says what could not be read

#### Scenario: A cloud run
- **WHEN** a cloud run refuses a checkpoint
- **THEN** nothing is adopted and the refusal stays as it is

### Requirement: Stranded work that cannot be adopted is refused with the step to take
Before the issue is claimed, `--resume` SHALL refuse the adoption, changing nothing and leaving the worktree as it is, when the stranded work includes a hard-protected path, a restricted file, a temporary marker, a possible credential, or a path outside the platform or a dependency file that `Allow-paths:` does not list, or when the branch holds a `wip: rejected by QA` commit. No `Allow-paths:` line SHALL allow a hard-protected path. The message SHALL name the path and the reason, and the step that fits: for a hard-protected path, that a person makes that edit on the base branch and reverts the change in the worktree before running `/relevo:go <n>` again; for a restricted file, a temporary marker or a possible credential, that such a file is never adopted; for a path outside the platform or a dependency file, the `Allow-paths:` line to add with `/relevo:issue <n>`; for a QA rejection, `/relevo:fix <n>`. A hard-protected path SHALL refuse the whole adoption.

#### Scenario: A hard-protected path
- **WHEN** the stranded work includes a hard-protected path
- **THEN** the resume is refused before the issue is claimed, nothing changes, and the message names the path and says that a person makes that edit on the base branch and reverts the change in the worktree before running `/relevo:go <n>` again

#### Scenario: A restricted file, a temporary marker or a possible credential
- **WHEN** the stranded work includes a restricted file, a temporary marker or a possible credential
- **THEN** the resume is refused naming the file and the reason, the worktree stays as it is, and the message says that such a file is never adopted

#### Scenario: A path the issue does not allow
- **WHEN** the stranded work includes a path outside the platform or a dependency file that the issue does not list in `Allow-paths:`
- **THEN** the resume is refused naming the path and the `Allow-paths:` line to add with `/relevo:issue <n>`

#### Scenario: A branch rejected by QA
- **WHEN** the branch has a commit `wip: rejected by QA`
- **THEN** the resume is refused and the message sends the person to `/relevo:fix <n>`

### Requirement: Resume saves the work of an old worktree before it continues
`go-local <n> --resume` SHALL, when the kept worktree of the issue has uncommitted work and its branch holds only Relevo commits for this issue, commit that work first through the adoption step of stranded work as `wip: stopped by limit (#N)` with the `Issue-hash:` trailer, push it without force, and continue in that same worktree building only the tasks that are still pending. When the old worktree has no uncommitted changes the resume SHALL enter it without a rescue. A resume SHALL NOT remove the worktree or a file that git ignores in it. When the scans of the safe commit refuse the work, nothing SHALL be pushed, the worktree SHALL NOT be removed and the resume SHALL stop naming the file and the line that were refused. When the remote branch has commits that this build does not have, nothing SHALL be pushed, the worktree SHALL stay and the resume SHALL stop with the message of the resume check. When the rescue fails for another reason no work SHALL be deleted and the message SHALL say why.

#### Scenario: The old worktree has work
- **WHEN** the person runs `go-local <n> --resume` and the worktree is kept with uncommitted work whose branch holds only Relevo commits for the issue
- **THEN** the work is committed as `wip: stopped by limit (#N)`, pushed without force, the worktree and its ignored files are kept, and the resume builds only the pending tasks in it

#### Scenario: The old worktree is clean
- **WHEN** the old worktree is kept with no uncommitted changes
- **THEN** the resume enters it without a rescue, and its ignored files are still there

#### Scenario: A scan refuses the work
- **WHEN** the safe commit refuses the work of the old worktree
- **THEN** nothing is pushed, the worktree is not removed and the resume stops naming the file and the line

#### Scenario: The remote branch is ahead
- **WHEN** the remote branch has commits this build does not have
- **THEN** nothing is pushed, the worktree stays and the resume stops with the message of the resume check

### Requirement: Resume accepts a local build that was abandoned
`--resume` SHALL accept an issue that is `building` and `local` as it accepts a `build-failed` one when `ended.json` of its local state exists, or when it does not exist and the last change of the build is more than 15 minutes old. When `ended.json` does not exist and the last change is 15 minutes old or less (exactly 15 included), it SHALL refuse, say that a build seems to be running and how many minutes ago it last changed, and change nothing. There SHALL be no way to force it.

#### Scenario: The build ended
- **WHEN** the issue is `building` and `local` and `ended.json` of its local state exists
- **THEN** `--resume` accepts it

#### Scenario: The build has been quiet
- **WHEN** `ended.json` does not exist and the last change is more than 15 minutes old
- **THEN** `--resume` accepts it

#### Scenario: The build seems to be running
- **WHEN** `ended.json` does not exist and the last change is 15 minutes old or less
- **THEN** `--resume` refuses, says that a build seems to be running and how many minutes ago it last changed, and changes nothing

### Requirement: A worktree of go runs the setup command
When `go` creates a worktree and `worktree.setup` is declared on the base branch, it SHALL run that command there before anything else and, if it fails, SHALL stop, show its output, remove the worktree and change no label or comment. When none is declared it SHALL name the files that the main checkout has and the worktree lacks. `go` SHALL keep its own worktree and remove it when the build ends well, except a worktree that the run entered again, which it SHALL keep.

#### Scenario: Setup before the build
- **WHEN** `go` creates the worktree of an issue and a setup command is declared
- **THEN** the command runs there before the dependencies are used

#### Scenario: Setup fails
- **WHEN** the setup command fails
- **THEN** `go` stops, shows the output, removes the worktree and leaves the labels and comments as they were

#### Scenario: Build ends well
- **WHEN** a build ends well in the worktree of `go`
- **THEN** the worktree the run created is removed as before

#### Scenario: A file the install rewrote differs on the issue branch
- **WHEN** `go` switches to the branch of the issue and a tracked file, still as the install left it, differs on that branch
- **THEN** the file is restored, the switch goes on, and the dependencies are installed and the setup command runs again; a file that changed after the install is never discarded

#### Scenario: The issue branch brings a symbolic link
- **WHEN** such a file differs and the branch to be checked out holds a symbolic link that the base branch does not hold with the same target
- **THEN** `go` restores, installs, sets up and switches nothing, names the link and says that nothing was discarded

#### Scenario: A folder above a file the install rewrote is now a link
- **WHEN** a folder above such a file is already a symbolic link or a file in the worktree
- **THEN** `go` restores nothing, does not switch, names the path and says that nothing was discarded

#### Scenario: A switch that fails after files were restored
- **WHEN** `go` restored files to switch to the branch of the issue and the switch or the fast-forward fails
- **THEN** `go` writes and deletes nothing more, apart from putting back from their backup the files it set aside: it says that the switch failed, names the restored files as being as committed now and says to install the dependencies and run the setup command again, and does not say that nothing was discarded

### Requirement: A build reports a local instance in use
When `go` builds for a platform whose local instance an open review holds, the build SHALL go on, because it runs unattended, and its report SHALL say that the instance was in use.

#### Scenario: The instance is held by a review
- **WHEN** `go` builds for a platform whose local instance an open review holds
- **THEN** the build goes on and its report says that the instance was in use

### Requirement: In a remote session the approval is checked against the record of the approved text
In a remote session the planner SHALL compare the title and the body of the issue with the record of the text that was approved. It SHALL trust only a record written by the workflow, never edited, and made for the latest `ready`; any other counts as no record. With no record it SHALL treat a change after `ready` as not known to be an edit of the text, and SHALL NOT build it without an approval of the current text. Outside a remote session the rule of the last edit of the text and the title is unchanged.

#### Scenario: The record matches
- **WHEN** the record matches the current title and body
- **THEN** the approval holds and the build goes on with no question, even if a milestone, assignee, label or comment changed after `ready`

#### Scenario: The record does not match and the person can be asked
- **WHEN** the record does not match and the person may approve and can be asked
- **THEN** `go` asks them to approve the current text and changes nothing before the answer

#### Scenario: The record does not match and nobody can be asked
- **WHEN** the record does not match and nobody can be asked, on an issue that is not `build-failed`
- **THEN** nothing is built and the approval is withdrawn as for a known edit

#### Scenario: Something changed
- **WHEN** there is no record, something changed after `ready`, and the person may approve and can be asked
- **THEN** `go` says it cannot tell whether the text changed, points to the edit history of the issue on github.com, and asks to approve the current text and build, or stop

#### Scenario: The person stops
- **WHEN** the person stops or does not answer that question
- **THEN** `ready` stays, no comment is posted and no label or branch changes

#### Scenario: No record and nobody to ask
- **WHEN** there is no record, something changed after `ready`, and nobody can be asked or the person may not approve
- **THEN** nothing is built, the labels stay and the message says to apply `ready` again and run `/relevo:go <n> --here`, or to apply `go` only where the cloud can build

#### Scenario: The notice of an unreadable dependency carries the answer of GitHub
- **WHEN** GitHub refuses the read of a dependency in another repository with an error, such as 404 or 403
- **THEN** the report, or the comment of the blocked issue, names the dependency, gives the status code and the message of that answer on one bounded line, and still says which secret or access to check

#### Scenario: Only a comment, a label or the assignee changed
- **WHEN** only a comment, a label or the assignee changed after `ready`
- **THEN** with a matching record it is built, and with no record it counts as a change that may be an edit

#### Scenario: A renamed title and no record
- **WHEN** there is no record and the title was renamed after `ready`
- **THEN** it is a known edit: `go` asks if it can and otherwise withdraws the approval, except for a `build-failed` issue, where nothing changes

#### Scenario: A record of an earlier approval
- **WHEN** `ready` was applied again and only the record of an earlier approval exists
- **THEN** it counts as no record

#### Scenario: A record that cannot be trusted
- **WHEN** the record was not written by the workflow, or was edited
- **THEN** it counts as no record

#### Scenario: Nothing changed
- **WHEN** there is no record and nothing changed after `ready`
- **THEN** the approval holds

#### Scenario: A failed build
- **WHEN** a failed build is resumed in a web session
- **THEN** the text is compared with the hash its branch carries and not with the moment of the last change, so an unchanged text is resumed even if something else changed after `ready` and a changed text is refused, and a rebuild follows the rules of this requirement

#### Scenario: A dependency in a repository the session cannot reach
- **WHEN** a dependency lives in another repository that the session cannot read
- **THEN** nothing is claimed and the answer of GitHub is shown

#### Scenario: The moment cannot be read
- **WHEN** there is no matching record and the moment of the last change or of the approval cannot be read
- **THEN** nothing is claimed, the labels stay and the reason is said

### Requirement: Editing an approved issue withdraws the approval when the edit happens
The queue workflow SHALL withdraw the approval of an issue that is `ready`, `queued` or `blocked` when its title or body is edited, by anyone, with a job of its own that uses only the token of its run, reads no secret and is not paused by `RELEVO_CLOUD_GO`. It SHALL remove the lifecycle label and `go`, and comment who edited, who approved and the next step: read the issue and approve it with `ready`.

#### Scenario: An approved issue is edited
- **WHEN** the title or body of an issue that is `ready`, `queued` or `blocked` is edited in a repository with the Relevo workflows
- **THEN** the lifecycle label and `go` are removed and the comment names the editor, the approver, what was edited and the next step

#### Scenario: The text is saved unchanged
- **WHEN** the event holds the same value as the text the issue already had
- **THEN** nothing is withdrawn and nothing is posted

#### Scenario: Something other than the text changes
- **WHEN** labels, assignees, milestone or comments change
- **THEN** the approval stays

#### Scenario: An issue that is not approved or is already claimed
- **WHEN** the edited issue is `building` or later, has no lifecycle label, or is `needs-spec`
- **THEN** the workflow does nothing

#### Scenario: The cloud is paused
- **WHEN** the text of an approved issue is edited while `RELEVO_CLOUD_GO` is `off`
- **THEN** the approval is still withdrawn

#### Scenario: The workflow fails
- **WHEN** the job cannot remove the label or post the comment
- **THEN** its run fails visibly in Actions, and `go` still withdraws the approval at build time

### Requirement: An interactive go offers to approve the text that was edited
When `/relevo:go <n>` runs interactively on an issue edited after `ready`, or in a remote session on an issue whose text cannot be known to be the approved one, and the person may approve issues, it SHALL ask one question before claiming anything: approve the current text and build, or stop. For a known edit it SHALL say who approved it and when and what was edited and when, and a stop withdraws the approval. Approving applies `ready` again. For a `build-failed` issue that is recovered on a machine, or with `--retry`, and when it is not known that the text was edited, any other answer changes no label and deletes nothing.

#### Scenario: The person approves
- **WHEN** the person answers approve
- **THEN** `ready` is applied again, the planner runs again and the build goes on if the other gates pass

#### Scenario: The person stops
- **WHEN** the person answers stop on a known edit of an issue that is not `build-failed`
- **THEN** the labels leave and the `approval_withdrawn` comment is posted

#### Scenario: Nobody can answer
- **WHEN** `go` runs in the cloud or a non-interactive session on a known edit of an issue that is not `build-failed`
- **THEN** the approval is withdrawn and nothing is asked

#### Scenario: The person may not approve
- **WHEN** a person who may not build or approve issues runs `go`
- **THEN** nothing is asked and nothing is built

#### Scenario: A session on the web
- **WHEN** a session on the web has no record and only knows that something changed
- **THEN** the question says so and points to the edit history, and a stop changes nothing

#### Scenario: A failed build and no approval
- **WHEN** the recovery of a `build-failed` issue meets an edited text and the person answers stop, or nobody can be asked
- **THEN** nothing is built, no label changes and no comment withdraws the approval; on a stop the skill runs nothing more, not even the planner without `--can-ask`

### Requirement: The developer sees the time limit of the run
Every launch of `relevo:dev` by `go` in build, fix, replica or integrate mode, in a build whose limits the budget guard can read, SHALL give the UTC time of the minutes limit and of the hard stop, the same times the time guard enforces. The budget guard (`run-budget.mjs check`) SHALL print both times. The instructions of the developer SHALL say that a cut loses no work, because the checkpoint keeps it and a resume continues from it, that it uses the time it has instead of wrapping up early, that it reads the current time with `date`, and that it uses the times only to decide whether the full test run can still end before the hard stop. The QA lenses and the orchestrator SHALL NOT receive the times. `limits.run_max_minutes` and the time guard hook SHALL NOT change.

#### Scenario: A launch of the developer in a build
- **WHEN** `go` launches `relevo:dev` in build, fix, replica or integrate mode, in a build whose limits can be read
- **THEN** the launch gives the UTC time of the minutes limit and of the hard stop, equal to the ones the time guard enforces

#### Scenario: The developer works with time left
- **WHEN** the developer works with time left
- **THEN** its instructions say that a cut loses no work and that it uses the time it has instead of wrapping up early

#### Scenario: The full test run cannot end in time
- **WHEN** the developer judges, from what it knows (for example the seconds the full test run took in the receipt), that the full test run will not end before the hard stop
- **THEN** it does not start that run and says so in its report, and it still builds its tasks

#### Scenario: The developer needs the current time
- **WHEN** the developer needs the current time
- **THEN** it reads it with `date`

#### Scenario: The limits cannot be read
- **WHEN** the budget guard cannot read the limits (`known: false`)
- **THEN** the launch gives no times and the developer works as before

#### Scenario: No minutes limit
- **WHEN** `/relevo:fix` or `/relevo:review` launches the developer
- **THEN** the launch gives no times

#### Scenario: Antigravity
- **WHEN** a build runs on Antigravity
- **THEN** the launch of the developer gives the same two times as on Claude Code

#### Scenario: A resumed run
- **WHEN** a run is resumed
- **THEN** the times given are the ones the time guard enforces for that run

#### Scenario: The job timeout is earlier
- **WHEN** the job timeout of a cloud build puts the hard stop earlier than the limit plus 10 minutes
- **THEN** the hard stop given is that earlier one

#### Scenario: Only the developer
- **WHEN** `go` launches a QA lens
- **THEN** the launch gives no times

#### Scenario: The documentation
- **WHEN** a person reads the section on limits of `docs/execution.md` or `docs/execution.es.md`
- **THEN** it says that the developer receives the time of the minutes limit and of the hard stop, and that a cut loses no work

### Requirement: A limit of none passes no flag
A cloud or local run SHALL be started without `--max-turns` when `limits.run_max_turns` is `none` and without `--max-budget-usd` when `limits.run_max_cost` is `none`, and no turn or cost limit SHALL stop it; the time limit still applies.

#### Scenario: Both limits off
- **WHEN** `relevo.yml` sets `limits.run_max_turns: none` and `limits.run_max_cost: none`, and a cloud or local build runs
- **THEN** the run is started without `--max-turns` and `--max-budget-usd`, and no turn or cost limit stops it

#### Scenario: Only one limit off
- **WHEN** only `limits.run_max_cost` is `none`
- **THEN** the run keeps `--max-turns` with its number and has no `--max-budget-usd`

### Requirement: The budget guard of the subagents honours none
When `limits.run_max_turns` is `none`, the budget guard SHALL NOT stop the launch of the next agent for the turns of the subagents, in a cloud, local or interactive run, and SHALL still stop it when the time limit is reached.

#### Scenario: Many turns with no limit
- **WHEN** `limits.run_max_turns` is `none` and the subagents of a run have used more than 100 turns
- **THEN** the next agent is launched, unless the time limit was reached

### Requirement: A session that cannot enter the worktree leaves nothing in the way
When an interactive `go` made or entered the worktree of the issue and the session cannot enter it, because `EnterWorktree` is refused or fails, `go` SHALL build nothing and record no failure on the issue. It SHALL NOT remove the worktree or anything in it: it SHALL record the run as ended, so that the next `go` can enter it, and say where the worktree is. When the worktree holds commits that no branch holds, it SHALL say instead that they need a branch before the next `go` can enter it. Only the run that `create` answered SHALL be able to mark it: `create` SHALL give that run an identifier, and `abandon` SHALL mark nothing without it, so that a run of another session, also one that is still planning or preparing, is never marked as ended. A worktree that `review` or `fix` made SHALL NOT be marked as ended.

#### Scenario: The session cannot enter a new worktree
- **WHEN** `go` made the worktree of the issue, also after the yes of `--retry`, and `EnterWorktree` is refused or fails
- **THEN** the worktree stays, its run is recorded as ended, nothing is claimed or built, and the next `go` for the issue can enter it

#### Scenario: The session cannot enter a worktree that was there
- **WHEN** `go` entered a worktree that an earlier run left, and `EnterWorktree` is refused or fails
- **THEN** the worktree and what it holds stay, its run is recorded as ended, and the next `go` for the issue can enter it

#### Scenario: The worktree holds commits that no branch holds
- **WHEN** the worktree that cannot be entered holds commits that no branch or remote ref holds
- **THEN** the message says that they need a branch before the next `go` can enter it, not that the next `go` can enter it

#### Scenario: A worktree that another run or a review holds
- **WHEN** `go-worktree.mjs abandon` is asked for a worktree that `review` or `fix` made, or without the identifier of the run that holds it, or with that of an earlier run, while another session plans, prepares or builds in it
- **THEN** it is not marked as ended and nothing of that run changes

### Requirement: The route of a build
`go` SHALL build an issue with `Route: direct` as a Direct build and any other issue as a Pipeline build, which is the build unchanged. A Direct build SHALL build all the pending tasks in one developer launch, run the validation gate and each active lens once, and start no retry by itself. A rejection SHALL end as a failed QA with its findings and the next step `/relevo:fix <n>`. A limit of the run SHALL stop it as it stops any build. No lens SHALL be turned off.

#### Scenario: A Direct build in the cloud
- **WHEN** the body of an approved issue has `Route: direct` and the cloud builds it
- **THEN** one developer launch builds all the tasks, the gate runs, each active lens runs once, and no retry starts by itself

#### Scenario: No route line
- **WHEN** the body has no `Route:` line
- **THEN** the build is a Pipeline build

#### Scenario: A lens rejects a Direct build
- **WHEN** a lens rejects a Direct build
- **THEN** the build ends as a failed QA with its findings and the next step `/relevo:fix <n>`

#### Scenario: A Direct build reaches a limit before QA
- **WHEN** a Direct build reaches a limit of the run before QA
- **THEN** it stops as any build does, with the same message

#### Scenario: A build on a machine follows the line
- **WHEN** a person runs `/relevo:go <n>` on a machine for an issue with `Route: direct`
- **THEN** the build follows the line and says so before it starts

#### Scenario: The route line changes after approval
- **WHEN** the line `Route:` is added, changed or removed in an approved issue
- **THEN** the approval is withdrawn, as for any edit of the text

### Requirement: A run can override the route
On a machine `/relevo:go <n> --route pipeline|direct` SHALL use that route for that run only, without changing the text of the issue or its approval. Any other value SHALL be refused before anything is planned, naming the two accepted values. A cloud build SHALL NOT take the flag.

#### Scenario: Override for one run
- **WHEN** a person runs `/relevo:go <n> --route pipeline` or `--route direct`
- **THEN** that run uses that route, the text of the issue does not change and the approval stays

#### Scenario: A value that is not a route
- **WHEN** `--route` has a value other than `pipeline` or `direct`
- **THEN** `go` refuses before it plans anything and names the two accepted values

### Requirement: The developer handles a retry after a lost answer
The developer SHALL treat a write that a person can retry and whose answer can be lost as one whose retry MUST NOT report success for an input that the server did not save. It SHALL report an open question, and not guess, when neither the specification nor the code settles what the person sees and the choice changes visible behaviour.

#### Scenario: A retry with a different input
- **WHEN** the developer builds a write that a person can retry and whose answer can be lost
- **THEN** a retry with a different input does not report success as if that input had been saved

#### Scenario: Nothing settles what the person sees
- **WHEN** neither the specification nor the code settles what the person should see after a lost answer, and the choice changes visible behaviour
- **THEN** the developer reports it as an open question and does not guess

#### Scenario: The same input or a refusal
- **WHEN** the retry carries the same input, or the server refuses a second write with the same key
- **THEN** reporting success for the same input is right, and the screen shows the refusal

#### Scenario: Nothing to retry
- **WHEN** the change writes nothing, or the write is not repeatable and nothing lets the person retry it
- **THEN** nothing changes and no open question is raised

### Requirement: The built comment shows the time by phase
The system SHALL record the duration of the phases of a run that are not agents (preflight, the validation gate, CI) in the same ledger as the agents' figures, and the `built` comment SHALL show one line per phase that ran (preflight, each developer group, the validation gate, each QA lens, CI) with its duration and, for the phases that run an agent, its tokens. The lines carry figures only and are written in the configured language.

#### Scenario: One line per phase that ran
- **WHEN** a build ends and passes to `built`
- **THEN** the `built` comment shows one line per phase that ran (preflight, each developer group, the validation gate, each QA lens, CI) with its duration, and with its tokens for the phases that run an agent

#### Scenario: A phase that is not an agent is recorded with the agents
- **WHEN** a phase that is not an agent (preflight, the validation gate, CI) runs in a build
- **THEN** its duration is recorded in the same place as the agents' figures and appears in that summary

#### Scenario: A phase did not run
- **WHEN** a phase did not run, such as the lenses after a red gate
- **THEN** it has no line, and no zero stands in for it

#### Scenario: Duration without tokens
- **WHEN** a runner reports a duration but no tokens
- **THEN** the line shows the duration only

#### Scenario: Figures that cannot be recorded or read
- **WHEN** the figures cannot be recorded or read
- **THEN** the build goes on and nothing fails because of it, and the comment leaves the lines out

#### Scenario: A local build
- **WHEN** a local build has no progress folder of a cloud run
- **THEN** the figures are kept in the local state of the build and the summary reads them from there

### Requirement: Hand-off time is recorded apart from work time
The system SHALL give the time between a hand-off and the action of the person it names apart from the time a run works. It SHALL read it from the dates of the state labels of the issue and, for a `fix` run, from the start that the comment ending the run records. A time it cannot read SHALL be shown as not recorded and never as zero.

#### Scenario: A fix or a resume after a failure
- **WHEN** a build stops with a failed QA or a limit and a person later runs `/relevo:fix` or `/relevo:go --resume`
- **THEN** the time between the failure and that command is recorded as hand-off time, apart from the time the run worked

#### Scenario: The start of a review
- **WHEN** an issue is `built` and a person later starts its review
- **THEN** the time between `built` and the start of the review is recorded as hand-off time, apart from the time the run worked

#### Scenario: An abandoned local build
- **WHEN** a local build ends without saying so and a later command marks the issue `build-failed`
- **THEN** neither the work time of that build nor the hand-off time after it is recorded

#### Scenario: A fix that stops before its commit
- **WHEN** a `fix` stops after its iteration started and before it commits
- **THEN** the run records that it ran, so that its time is not counted as hand-off time

#### Scenario: Reading the runs of an issue
- **WHEN** a person reads the figures of #300 and #311
- **THEN** the work time of each run and the hand-off time between its runs can be read apart, and a time that was never recorded says so

### Requirement: Applying ready records the approved text
In a repository with the Relevo workflows, applying `ready` SHALL record a fingerprint of the title and the body as they were at that moment, in a short comment on the issue. The job SHALL use only the token of its run, read no secret and SHALL NOT be paused by `RELEVO_CLOUD_GO`. It SHALL follow the name of the `ready` label in `relevo.yml`.

#### Scenario: Ready is applied
- **WHEN** `ready` is applied to an issue
- **THEN** a comment on the issue records the fingerprint of the title and body that were approved

#### Scenario: The text is edited before the record is written
- **WHEN** the text is edited after `ready` was applied and before the job runs
- **THEN** the record is of the text as it was when `ready` was applied, so the edited text does not match

#### Scenario: No record can be made
- **WHEN** the project has no Relevo workflows or the job fails
- **THEN** there is no record and `go` follows the rules without one

### Requirement: The withdrawal at edit time ignores the signature
When it compares the text before and after an edit, the withdrawal SHALL leave out the last lines of the body when they are exactly `---` and `_Generated by [Claude Code](https://claude.ai/code)_`. Blank lines and line endings around them SHALL NOT count as a change. Any other change SHALL withdraw the approval as before. The check of the approval that `go` makes does not change.

#### Scenario: Only the signature is added or removed
- **WHEN** the body of an approved issue is edited and the only difference is the signature at its end, added or removed
- **THEN** the approval stays and no comment is posted

#### Scenario: The signature and another change
- **WHEN** an edit adds the signature to the body of an approved issue and changes anything else in the text
- **THEN** the approval is withdrawn with its usual comment

#### Scenario: The signature is not at the end
- **WHEN** the line of the signature is in the middle of the body or has text after it, and a change is made there
- **THEN** the approval is withdrawn

#### Scenario: The title changes too
- **WHEN** the title changes in the same edit as the signature
- **THEN** the approval is withdrawn

### Requirement: One launch builds several groups
A Pipeline build SHALL give each launch of the developer the next groups in order while their pending tasks add up to 8 or fewer. A group with more than 8 pending tasks SHALL be a launch of its own. A change with a pending `[replica]` task, and a build with Antigravity, SHALL launch one group at a time.

#### Scenario: Eight tasks in three sections
- **WHEN** `go` runs a Pipeline build with 8 pending tasks in 3 sections
- **THEN** the developer is launched once, with the tasks of the 3 sections in order

#### Scenario: Twenty tasks in six sections
- **WHEN** `go` runs a Pipeline build with 20 pending tasks in sections of 4, 4, 3, 3, 4 and 2 tasks
- **THEN** the developer is launched three times: sections 1 and 2, sections 3 and 4, sections 5 and 6

#### Scenario: A section with more than 8 tasks
- **WHEN** a section has more than 8 pending tasks
- **THEN** it is built whole in a launch of its own

#### Scenario: A resumed build
- **WHEN** a build is resumed
- **THEN** the launches are made from the pending tasks only

#### Scenario: Replicas and Antigravity
- **WHEN** the change has `[replica]` tasks, or the build uses Antigravity
- **THEN** the launches are the groups of today and no checkpoint is made in the middle of a launch

### Requirement: The work is saved while the developer builds
During a build or fix launch of the developer a script run by a plugin hook after each of its tool calls SHALL commit, through the safe commit, and push without force. It SHALL never fail or block the tool call, SHALL run no git command in the developer's name other than the safe commit and push, and SHALL do nothing and print nothing when no launch of a build is in progress or the call is not of the developer.

#### Scenario: A section is finished
- **WHEN** the developer marks the last pending task of a section and its launch has more sections to build
- **THEN** a checkpoint that names the tasks of that section is committed and pushed, and the developer goes on in the same launch

#### Scenario: Several sections are finished at once
- **WHEN** the developer finishes sections in another order, or marks several tasks in one edit
- **THEN** each complete section is named by one checkpoint

#### Scenario: Five minutes without a checkpoint
- **WHEN** 5 minutes have passed since the last checkpoint, or since the launch began, and there are changes that no commit holds
- **THEN** a checkpoint is committed and pushed after the next tool call of the developer, whether or not a task is marked

#### Scenario: A refused path
- **WHEN** a checkpoint in the middle of a launch is refused for a protected path, a restricted file or a file outside the platform
- **THEN** the developer is told which file and why and goes on; if the file is still there when the launch ends, the build stops as it does today

#### Scenario: A possible credential
- **WHEN** a checkpoint in the middle of a launch is refused for a possible credential or temporary marker
- **THEN** the developer is told nothing about it, and the build stops when the launch ends if the finding is still there

#### Scenario: The script or the push fails
- **WHEN** the script fails, or the push does not go out
- **THEN** the tool call of the developer does not fail and a later checkpoint tries again

#### Scenario: No build in progress
- **WHEN** a session has no build in progress
- **THEN** the script does nothing and prints nothing

#### Scenario: A Direct build
- **WHEN** a Direct build runs
- **THEN** its only launch gets the same checkpoints and it still has no automatic retry

#### Scenario: A retry after QA
- **WHEN** the developer corrects the findings of QA in a retry of `go`
- **THEN** the 5 minute checkpoints also apply

#### Scenario: The machine dies in the middle of a launch
- **WHEN** the machine dies in the middle of a launch and the build is resumed
- **THEN** the work of the last checkpoint is on the branch and only the unmarked tasks are built

#### Scenario: A section already saved when the launch ends
- **WHEN** the last section is already saved when the launch ends
- **THEN** the final checkpoint commits only what is left, or nothing

#### Scenario: A launch ends with unmarked tasks
- **WHEN** a launch ends with unmarked tasks
- **THEN** they are handled as today in each route

### Requirement: The records follow the launches
The progress comment SHALL keep counting groups and move on as each one is saved. Time and tokens SHALL be recorded per launch, with its tasks.

#### Scenario: A launch of several groups
- **WHEN** a launch builds several groups
- **THEN** the progress moves as each is saved and the usage record names the tasks of the launch
