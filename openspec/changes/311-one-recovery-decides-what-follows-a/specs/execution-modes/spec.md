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
When the install of a local build left tracked files changed (a lock file, `analysis_options.yaml`), Relevo SHALL record the state of the working tree before the agent starts, as the cloud build does, so that the clean-tree preflight, the rescue and the checkpoints leave out a file still as the install left it. A failure to record SHALL NOT stop the build.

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
- **WHEN** the worktree installed nothing, or the build resumes a kept worktree that did not move
- **THEN** no baseline is recorded again and the one kept in the state folder, if any, stays

#### Scenario: The baseline cannot be recorded
- **WHEN** recording the state of the working tree fails
- **THEN** the build goes on with an empty baseline, so every change counts as before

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
- **THEN** the session returns to the original folder, and the worktree is removed when this run created it; a re-entered one is kept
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
