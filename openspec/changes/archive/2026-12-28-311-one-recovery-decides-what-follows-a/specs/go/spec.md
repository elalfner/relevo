## REMOVED Requirements

### Requirement: A retry is refused when there is something to fix instead
**Reason**: a retry is a request to start over: with a branch it now asks a confirmation and deletes it (`recovery`).
**Migration**: a retry of an issue that is not `build-failed` is still refused.

### Requirement: A refused retry says how to recover from a specification-only branch
**Reason**: a retry no longer refuses because of a branch.
**Migration**: `/relevo:go <n> --retry` asks and deletes it.

### Requirement: A refused retry on a branch with checkpoints says to use fix
**Reason**: a retry no longer refuses because of a branch, and unfinished work is a resume, not a fix.
**Migration**: `/relevo:go <n>` resumes it.

## MODIFIED Requirements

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

### Requirement: The work is kept when go stops at a limit
When `go` stops because of a limit, it SHALL commit the work in progress with the subject `wip: stopped by limit (#N)` through the same script and with the same refusals as any commit, and push it to the branch of the issue without opening a pull request. The comment SHALL say whether the work was kept.

#### Scenario: `go` stops at a limit
- **WHEN** the budget guard says a limit was reached and the developer's work is in the working tree
- **THEN** the work is committed as `wip: stopped by limit (#N)`, pushed to the branch of the issue, the issue goes to `build-failed` with the reason `run limit reached`, and the comment says the work was kept

#### Scenario: `fix` continues from the kept work
- **WHEN** the last commit of the branch is `wip: stopped by limit (#N)`
- **THEN** the recovery is to resume: `/relevo:go <n>` continues it, and `/relevo:fix <n>` changes nothing and says so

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

### Requirement: A failure that leaves only the specification on the branch names the way out
When a run ends in `build-failed` with a branch that it pushed and that holds only the specification, the comment SHALL give the recovery `delete-branch` and SHALL NOT suggest `/relevo:fix <n>`. The next step SHALL be `/relevo:go <n> --retry`, which asks once, deletes the branch and builds from the beginning. A branch that holds implementation, kept work or checkpoints SHALL keep the next step it has.

#### Scenario: Failure between the specification and the build
- **WHEN** a run fails after it pushed the commit of the specification and before the developer ran, and the branch holds only files of the change
- **THEN** the comment says the branch holds only the specification, names `/relevo:go <n> --retry`, and does not contain `/relevo:fix`

#### Scenario: Failure after work was kept
- **WHEN** the run kept work in progress on the branch
- **THEN** the next step is still the one for kept work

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
- **THEN** the same decision as for a `ready` issue is returned, and nothing is built

#### Scenario: A retried issue without a milestone
- **WHEN** the retried issue has no milestone and passes the other gates
- **THEN** the decision is `start`, as for a `ready` issue without one

#### Scenario: Without the flag
- **WHEN** the planner runs without `--retry` and without naming the issue
- **THEN** a `build-failed` issue is still ignored

#### Scenario: Named without a flag
- **WHEN** `/relevo:go 67` runs with no flag on a `build-failed` issue whose recovery is to resume or to build from the beginning
- **THEN** it does what the recovery says, with the gates of a retry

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

### Requirement: An interactive go offers to approve the text that was edited
When `/relevo:go <n>` runs interactively on an issue edited after `ready` and the person may approve issues, it SHALL say who approved it and when and what was edited and when, and ask one question before claiming anything: approve the current text and build, or stop. Approving applies `ready` again; any other case withdraws the approval as before. For a `build-failed` issue that is recovered on a machine, or with `--retry`, any other case changes no label and deletes nothing.

#### Scenario: The person approves
- **WHEN** the person answers approve
- **THEN** `ready` is applied again, the planner runs again and the build goes on if the other gates pass

#### Scenario: The person stops
- **WHEN** the person answers stop on an issue that is not `build-failed`
- **THEN** the labels leave and the `approval_withdrawn` comment is posted

#### Scenario: Nobody can answer
- **WHEN** `go` runs in the cloud or a non-interactive session on an issue that is not `build-failed`
- **THEN** the approval is withdrawn as before and nothing is asked

#### Scenario: The person may not approve
- **WHEN** a person who may not build or approve issues runs `go`
- **THEN** nothing is asked and nothing is built, as before

#### Scenario: A session on the web
- **WHEN** the planner can only date the last change of the whole issue, and the issue is not `build-failed`
- **THEN** nothing is asked and the approval is withdrawn as before

#### Scenario: A failed build and no approval
- **WHEN** the recovery of a `build-failed` issue meets an edited text and the person answers stop, or nobody can be asked
- **THEN** nothing is built, no label changes and no comment withdraws the approval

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

## ADDED Requirements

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
