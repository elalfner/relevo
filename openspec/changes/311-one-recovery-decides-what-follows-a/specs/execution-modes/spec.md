## MODIFIED Requirements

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

#### Scenario: A resumed run cut while the specification is still being written
- **WHEN** a run of `go-local <n>` resumes a branch that holds no `tasks.md` yet, and is cut at a limit of `relevo.yml` with no task finished
- **THEN** no task counts as done at the start: the work is kept, the comment records the limits, and every command answers to raise a limit until one is higher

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
