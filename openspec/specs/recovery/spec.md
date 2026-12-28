# recovery Specification

## Purpose

Decides what follows a build that failed or was cut: one recovery that `status`, `go`, `fix` and the failure comment share, so they recommend the same command. It chooses between resuming, correcting and starting over, asks once before deleting a branch, and says when it cannot decide.

## Requirements

### Requirement: One recovery decides what follows a failed build
One script SHALL decide the recovery of a failed build from the labels, the branch (local in a files project) and the review state as they are now. It SHALL return at most one command. `go`, `fix`, `review` and `status` SHALL show that command and SHALL NOT word or derive a recovery of their own. The recovery SHALL take from the failure comment only what failed, never what to do. A command that a comment, a report or a next step shows for a failed build SHALL be the one the recovery gives for the issue and its branch as they are. A comment for a failure that needs a person first, such as a protected path or a finding of class `spec` or `policy`, MAY name that step first and SHALL end with the command of the recovery.

#### Scenario: Every command shows the recovery
- **WHEN** `go`, `fix`, `review` or `status` has to say how a `build-failed` issue continues
- **THEN** it shows the one command the recovery gives, and no skill words or derives a recovery of its own

#### Scenario: The comment and the branch disagree
- **WHEN** the failure comment names fix and the last commit of the branch is `wip: stopped by limit`
- **THEN** the recovery follows the labels and the branch as they are now, and takes from the comment only what failed

#### Scenario: The failure comment is missing or cannot be read
- **WHEN** there is no readable failure comment
- **THEN** the recovery decides from the labels and the branch alone

#### Scenario: The cloud comment of a go label shows the recovery
- **WHEN** the `go` label is applied to a `build-failed` issue whose recovery is fix, retry, raise a limit or undecided
- **THEN** the posted comment, in English and in Spanish, shows the recovery's line, and names no command when the recovery gives none

#### Scenario: The failure comment of a build shows the recovery's command
- **WHEN** a `build_failed` comment is posted for a branch whose tip is a checkpoint, a limit commit, a QA rejection or only the specification
- **THEN** its next step is the command the recovery gives for that branch, after any step a person has to take first, and no skill or table words another one or asks the person to delete the branch by hand

#### Scenario: A next step read from the labels alone
- **WHEN** the next step of a `build-failed` issue is printed from its labels, with no recovery read
- **THEN** it names `/relevo:go <n>`, which chooses, and does not send the person to the failure comment for what to do

#### Scenario: A branch whose specification was not finished
- **WHEN** the branch of a `build-failed` issue holds no code and no `tasks.md` for its change, its last commit being a limit commit or a checkpoint, whatever the flags, the labels or a stall on record
- **THEN** `status`, `go`, `go-local`, `fix` and the failure comment give `/relevo:go <n> --retry`, none resumes it or asks to raise a limit, and `--resume` or the `go` label builds nothing and says that line

#### Scenario: A branch whose tasks cannot be read
- **WHEN** whether the branch holds `tasks.md` cannot be read
- **THEN** the branch is not taken as unfinished: the recovery says it cannot decide or keeps what it answered, and nothing is deleted

#### Scenario: A specification that was never committed
- **WHEN** the only uncommitted work of the kept worktree is under the change folder of the issue, its specification was never committed and the branch holds no code
- **THEN** the recovery does not say to resume: it says that the specification was not finished, names the kept worktree and names no command, and nothing is removed

#### Scenario: A stalled resume that left work
- **WHEN** a resume finished no task and left uncommitted work
- **THEN** every command and message says to raise a limit, and none resumes until one is higher

#### Scenario: An abandoned local build with only an unfinished specification
- **WHEN** a local build was abandoned while `building` and its kept worktree holds only a specification that was never committed
- **THEN** `go-local`, with any flag or none, says what the recovery says and does not tell the person to run a command that is then refused

#### Scenario: The message after a local rescue
- **WHEN** a local run is cut and its work is saved
- **THEN** the message names the command of the recovery for what the branch then holds, or none when the recovery names none

### Requirement: go with no flag chooses
`/relevo:go <n>` with no flag on a `build-failed` issue SHALL resume when the branch holds work that QA did not judge, and SHALL build from the beginning when there is no branch. The flags only force.

#### Scenario: Unjudged work is resumed without a flag
- **WHEN** `/relevo:go <n>` runs with no flag on a `build-failed` issue whose branch holds work that QA did not judge
- **THEN** it resumes, building only the open tasks, without asking for `--resume`

#### Scenario: No branch is built from the beginning without a flag
- **WHEN** `/relevo:go <n>` runs with no flag on a `build-failed` issue whose failed build left no branch
- **THEN** it builds from the beginning, without asking for `--retry`

#### Scenario: Resume forced on judged work
- **WHEN** `--resume` is given for work that QA judged
- **THEN** it says once that this is a fix and gives the fix command

#### Scenario: The last resume finished no task
- **WHEN** the last resume finished no task and stopped at a limit again, and no limit was raised since
- **THEN** the recovery asks to raise a limit or split the issue and names no command to run again

### Requirement: The wrong command says it once
A command run in the wrong case SHALL change nothing and SHALL say once which case this is and the command of the recovery, in full. The command the recovery gave SHALL accept the issue. If a command would answer with a different recovery after the person ran the one given, it SHALL say that this is a defect of Relevo and SHALL NOT send the person to another command.

#### Scenario: Fix on a resume, or go on a fix
- **WHEN** `/relevo:fix <n>` runs on an issue whose recovery is to resume, or `/relevo:go <n>` on one whose recovery is to fix
- **THEN** it changes nothing and says once which case this is and the command the recovery gives

#### Scenario: The given command is accepted
- **WHEN** the person runs the command the recovery gave
- **THEN** that command accepts the issue and does not answer with a different recovery

#### Scenario: A contradiction is a defect
- **WHEN** a command would report a different recovery after the person ran the one given
- **THEN** the message says it is a defect of Relevo and names no other command

#### Scenario: fix asks the recovery before anything else
- **WHEN** `/relevo:fix <n>` runs on an issue whose recovery is to resume or to build again, with or without a branch on the remote
- **THEN** it says the recovery's line right after the state check, before it looks for the branch, chooses a folder or switches, and changes nothing

#### Scenario: fix with no description, on a build that is not to be fixed
- **WHEN** `/relevo:fix <n>` runs with nothing after the issue number
- **THEN** it does not ask what is wrong before it has asked the recovery: on a recovery other than `fix` or none it says the line and stops, and it asks for the description only after that

#### Scenario: A branch with no commit of its own does not stop the next build
- **WHEN** a build made the branch of the issue and sent the issue back to `needs-spec` before any commit, the text is approved again and `/relevo:go <n>` runs with no flag, in a files project or with a remote
- **THEN** it builds from the current base instead of failing because the branch already exists, asks for no `--retry`, and no commit is lost: a branch on the remote with a commit of its own is never taken as empty

#### Scenario: An empty remote branch beside local commits
- **WHEN** the branch on the remote has no commit over the base, the branch of this machine holds commits that the remote does not have, and the person runs the command the recovery gave
- **THEN** the run starts from the base, keeps those commits on a branch under `relevo-backup/` and says its name

#### Scenario: Moving an empty branch destroys no file
- **WHEN** the empty branch is at an older base commit that tracks a file, the base no longer tracks it and ignores it, and the person holds their own copy
- **THEN** the run leaves that copy as it is, because it never checks out the old commit

#### Scenario: An ignored file in the way of the branch is set aside
- **WHEN** the branch that the run switches to tracks a path where the worktree holds an ignored file that git does not track, written by the install step, by `worktree.setup` or by the person
- **THEN** the switch goes on, that file is first moved to a backup inside the git folder, not deleted or overwritten, and the message names the file and where it is; when the switch then fails, the file is back in its place, unless something else is there by then, and then the message names the file and its backup

#### Scenario: A restricted file is not set aside
- **WHEN** a file that would have to be set aside is on the restricted list, or a folder that holds one
- **THEN** nothing is moved, the run stops and the message names the path

#### Scenario: A switch that is refused names the files
- **WHEN** git refuses the switch because files are in the way
- **THEN** the message names those files

#### Scenario: A files project names no remote
- **WHEN** a failure comment of a files project reports a branch that already existed or that was not pushed
- **THEN** neither the English nor the Spanish text says that the branch is, was or existed on a remote, or that it was or was not pushed; this holds over any other requirement that asks a comment to say that nothing was pushed, which speaks of a project with a remote

#### Scenario: An empty branch in a session on the web
- **WHEN** the recovery of a `build-failed` issue whose branch has no commit over the base is asked in a session on the web
- **THEN** it does not ask the person to delete that branch

### Requirement: Retry asks once and deletes the branch
`/relevo:go <n> --retry` on an issue with a branch SHALL ask one confirmation that names the branch, SHALL delete it and build from the beginning on a yes, and SHALL change nothing on a no. Nothing SHALL be deleted without that yes. A run nobody watches SHALL never delete a branch and SHALL say that a person runs it on a machine.

#### Scenario: Retry with a branch
- **WHEN** the person runs `--retry` and the issue has a branch
- **THEN** one question names the branch; yes deletes it and builds from the beginning, no changes nothing

#### Scenario: Retry in a run nobody watches
- **WHEN** `--retry` meets a branch in a run nobody watches
- **THEN** no branch is deleted and the message says a person runs it on a machine

#### Scenario: The local branch goes too
- **WHEN** the person confirms a retry and this machine also holds the local branch of the issue
- **THEN** the remote and the local branch of that issue are deleted and the build starts from the base; when another worktree holds the branch, nothing is deleted and the message names that folder, except the clean kept worktree of an ended run that `review` or `fix` did not make, which is taken off the branch

#### Scenario: Retry from a local build or a worktree of the person
- **WHEN** a person runs `--retry` with `--local`, or in a linked worktree they made
- **THEN** the confirmation is asked in their session; only a run nobody watches is refused

#### Scenario: The text changed after the approval
- **WHEN** `--retry` runs on a `build-failed` issue whose title or body was edited after `ready` was applied
- **THEN** a person who may approve is shown that the text changed and asked to approve the current text before anything is deleted or built; on no, or when nobody can be asked, nothing changes: no branch is deleted and no label is removed

#### Scenario: The text changed before a rebuild or a resume
- **WHEN** a run on a machine recovers a `build-failed` issue by rebuilding or resuming it, with or without a flag, and the text of the issue is not the approved one
- **THEN** a person who may approve is asked to approve the current text, and the run goes on with the same flags; on no, or when nobody can be asked, nothing is built and no label changes

#### Scenario: Approving keeps what the recovery chose
- **WHEN** the recovery of a `build-failed` issue is to resume, a person runs `go` with no flag, and approves the edited text
- **THEN** the run that follows resumes: stranded work in a kept worktree is assessed and adopted as before the edit, and no ordinary build is planned over it

#### Scenario: Declining after approving again
- **WHEN** a person approves the edited text of a failed build, answers no to the deletion of the branch, and `ready` is removed
- **THEN** the approval of that text stays on record, and a later edit is asked about again

#### Scenario: Retry and resume are never given together
- **WHEN** the person gives `--retry` and the recovery is to resume
- **THEN** `go` adds no `--resume`

#### Scenario: A files project listed without an issue number
- **WHEN** the planner of a files project runs without `--only` and meets a `build-failed` issue
- **THEN** it says that `/relevo:go <n>` chooses what follows, not that something could not be read

#### Scenario: Text from a branch in a posted line
- **WHEN** a commit subject or a branch name that the recovery shows holds a mention, markup, a link, an image, a web address or a backtick
- **THEN** the line carries it with what would make any of them work in a posted comment removed or broken

#### Scenario: A branch name that Relevo never gives
- **WHEN** `--retry` meets a branch of the issue whose name holds a character other than letters, digits, `.`, `_` and `-` after `feature/`
- **THEN** nothing is asked and nothing is deleted, the message says that it is not a branch Relevo made, and the name is never part of a command to run

#### Scenario: go in a session on the web for a failed build
- **WHEN** `/relevo:go <n>` runs in a session on the web without `--here` on a `build-failed` or `changes-requested` issue
- **THEN** it shows the line of the recovery and builds nothing; when the recovery is to resume and the cloud can build, it asks whether to apply `relevo:go`, as for a ready issue; when the recovery is not to build it does not offer `--here`

#### Scenario: A refused abandoned build
- **WHEN** `go-local`, with `--retry`, `--resume` or neither, refuses an abandoned local build and names a command
- **THEN** the issue is left `build-failed` with the run recorded as ended, so that command is accepted, and no agent is started on an issue that is still `building`

#### Scenario: A session on the web gets one answer
- **WHEN** a `build-failed` issue is asked about in a session on the web, where a build from the beginning needs `ready` applied again
- **THEN** `recovery`, `go`, `fix`, `review`, `status` and the failure comment give the same kind, command and line, and the issue is read over the interface that the session allows

#### Scenario: A stalled resume on a person's machine
- **WHEN** a resume run by a person on their machine, in a project with a remote, finishes no task and stops at a limit
- **THEN** its comment says that resuming again will not help and records the limits, and every command answers to raise a limit until one is higher
- **THEN** a record is read from a comment of a bot or of a person with a role in the repository, and one written by anyone else changes nothing

#### Scenario: The comment being posted counts
- **WHEN** a failure comment is written for a run that made progress and an older comment of the issue records a resume that finished no task
- **THEN** its line is the one the recovery gives once that comment is posted

#### Scenario: Retry of an issue that has not failed
- **WHEN** the person runs `--retry` on an issue that is not labelled `build-failed` and has a branch
- **THEN** it is refused, no question is asked and nothing is deleted

### Requirement: The recovery says when it cannot decide
When the branch has commits that are not Relevo's, or a fact cannot be read, the recovery SHALL say once that it cannot decide, SHALL list the facts it saw and ask one question, and SHALL NOT name a command.

#### Scenario: Foreign commits or unreadable facts
- **WHEN** the recovery cannot decide
- **THEN** it says so once, lists the facts and asks one question, and names no command

### Requirement: The glossary describes resume as it behaves
`GLOSSARY.md` SHALL describe Resume as continuing a build from its branch only while the text of the issue is the one the branch was built from, and SHALL say that uncommitted work kept in a worktree is continued with a changed text once that text is approved.

#### Scenario: The glossary on a changed text
- **WHEN** a person reads Resume in `GLOSSARY.md`
- **THEN** it does not say that a build is continued after the text of the issue changed, and says that it is continued while the text is unchanged

#### Scenario: The glossary on uncommitted work
- **WHEN** a person reads Resume in `GLOSSARY.md`
- **THEN** it says that uncommitted work kept in a worktree is continued after the text changed, once the current text is approved

#### Scenario: An issue that does not exist
- **WHEN** the recovery is asked about a number that the tracker answers it has no issue for
- **THEN** its kind is `none`, it names no command, asks no question and says that there is no such issue (for a GitHub project, that it does not exist or the session cannot see it), in the language of the repository; an issue that exists and cannot be read is still answered as one the recovery cannot decide
- **AND** `go` shows that line and stops: it makes no worktree and starts no agent, with or without `--local`, `--resume` or `--retry`, and the planner skips the issue with that line
